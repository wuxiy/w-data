#!/usr/bin/env python3
"""Exercise only a disposable DS/Zeta environment exposed over loopback SSH tunnels."""
import argparse
import datetime
import http.cookiejar
import json
import os
from pathlib import Path
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid

DS = 'http://127.0.0.1:19123/dolphinscheduler'
ZETA = 'http://127.0.0.1:19080'
JOB_BASE = 8_000_000_000_000_000_000
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def request(base, endpoint, params=None, method='GET'):
    encoded = urllib.parse.urlencode(params or {}).encode()
    url = base + endpoint
    if method == 'GET' and encoded:
        url += '?' + encoded.decode()
    req = urllib.request.Request(url, data=encoded if method == 'POST' else None, method=method)
    try:
        with opener.open(req, timeout=12) as response:
            result = json.load(response)
    except urllib.error.HTTPError as exc:
        message = exc.read(2048).decode('utf-8', errors='replace')
        raise RuntimeError(f'HTTP {exc.code}: {message}') from exc
    if base == DS and isinstance(result, dict) and result.get('code') not in (None, 0):
        raise RuntimeError(f'DS error code={result.get("code")} message={result.get("msg")}')
    return result


def login():
    password = os.environ.get('POC_DS_PASSWORD')
    if not password:
        raise RuntimeError('POC_DS_PASSWORD must contain the disposable DS test password')
    request(DS, '/login', {'userName': 'admin', 'userPassword': password}, 'POST')
    print('DS test login succeeded', flush=True)


def data(result):
    return result.get('data') if isinstance(result, dict) else result


def records(value):
    if isinstance(value, list):
        return value
    if isinstance(value, dict):
        for key in ('totalList', 'records', 'items', 'data'):
            if isinstance(value.get(key), list):
                return value[key]
    raise RuntimeError(f'Unknown list response shape: {list(value) if isinstance(value, dict) else type(value)}')


def setup(state_file, fault_mode, delay, job_profile):
    name = 'wdata-observe-' + uuid.uuid4().hex[:8]
    project = data(request(DS, '/projects', {'projectName': name, 'description': 'isolated observability PoC'}, 'POST'))
    if not isinstance(project, dict) or 'code' not in project:
        raise RuntimeError(f'Unexpected project response: {project!r}')
    project_code = int(project['code'])
    task_codes = data(request(DS, f'/projects/{project_code}/task-definition/gen-task-codes', {'genNum': 1}))
    task_code = int(task_codes[0])
    raw_script = ('bash /opt/poc/worker.sh ${system.workflow.instance.id} '
                  '${system.task.instance.id} ' + fault_mode + ' ' + str(delay) + ' ' + job_profile)
    task = {
        'code': task_code, 'delayTime': '0', 'description': '', 'environmentCode': -1,
        'failRetryInterval': '1', 'failRetryTimes': '0', 'flag': 'YES',
        'name': 'observe-shell', 'taskParams': {'localParams': [], 'rawScript': raw_script, 'resourceList': []},
        'taskPriority': 'MEDIUM', 'taskType': 'SHELL', 'timeout': 0,
        'timeoutFlag': 'CLOSE', 'timeoutNotifyStrategy': '', 'workerGroup': 'default',
        'cpuQuota': -1, 'memoryMax': -1, 'taskExecuteType': 'BATCH',
    }
    relation = {'name': '', 'preTaskCode': 0, 'preTaskVersion': 0,
                'postTaskCode': task_code, 'postTaskVersion': 0,
                'conditionType': 'NONE', 'conditionParams': {}}
    workflow = data(request(DS, f'/projects/{project_code}/workflow-definition', {
        'name': name, 'description': 'isolated observability PoC', 'globalParams': '[]',
        'locations': '[]', 'timeout': 0, 'executionType': 'PARALLEL',
        'taskDefinitionJson': json.dumps([task]), 'taskRelationJson': json.dumps([relation]),
    }, 'POST'))
    if not isinstance(workflow, dict) or 'code' not in workflow:
        raise RuntimeError(f'Unexpected workflow response: {workflow!r}')
    workflow_code = int(workflow['code'])
    request(DS, f'/projects/{project_code}/workflow-definition/{workflow_code}/release', {'releaseState': 'ONLINE'}, 'POST')
    state = {'projectCode': project_code, 'workflowCode': workflow_code, 'taskCode': task_code,
             'faultMode': fault_mode, 'projectName': name}
    state_file.write_text(json.dumps(state, indent=2) + '\n')
    print(json.dumps(state, ensure_ascii=False), flush=True)


def start(state_file):
    state = json.loads(state_file.read_text())
    project_code, workflow_code = state['projectCode'], state['workflowCode']
    result = request(DS, f'/projects/{project_code}/executors/start-workflow-instance', {
        'workflowDefinitionCode': workflow_code, 'scheduleTime': '', 'failureStrategy': 'END',
        'warningType': 'NONE', 'taskDependType': 'TASK_POST', 'execType': 'START_PROCESS',
        'workerGroup': 'default', 'tenantCode': 'default', 'environmentCode': -1,
        'startParams': json.dumps({'poc_request_key': 'manual-' + uuid.uuid4().hex}),
    }, 'POST')
    state['startReceipt'] = data(result)
    state_file.write_text(json.dumps(state, indent=2) + '\n')
    print('Start accepted; receipt is not assumed to be a workflow ID: ' + json.dumps(state['startReceipt']), flush=True)


def schedule(state_file):
    state = json.loads(state_file.read_text())
    now = datetime.datetime.now(datetime.timezone.utc)
    schedule_spec = {
        'startTime': (now - datetime.timedelta(minutes=1)).strftime('%Y-%m-%d %H:%M:%S'),
        'endTime': (now + datetime.timedelta(minutes=3)).strftime('%Y-%m-%d %H:%M:%S'),
        'timezoneId': 'UTC', 'crontab': '0/30 * * * * ? *',
    }
    project_code, workflow_code = state['projectCode'], state['workflowCode']
    created = data(request(DS, f'/projects/{project_code}/schedules', {
        'workflowDefinitionCode': workflow_code, 'schedule': json.dumps(schedule_spec),
        'warningType': 'NONE', 'failureStrategy': 'END', 'workerGroup': 'default',
        'tenantCode': 'default', 'environmentCode': -1, 'workflowInstancePriority': 'MEDIUM',
    }, 'POST'))
    if not isinstance(created, dict) or 'id' not in created:
        raise RuntimeError(f'Unexpected schedule response: {created!r}')
    schedule_id = int(created['id'])
    state['scheduleId'] = schedule_id
    state_file.write_text(json.dumps(state, indent=2) + '\n')
    request(DS, f'/projects/{project_code}/schedules/{schedule_id}/online', {}, 'POST')
    print(f'Schedule {schedule_id} online; test cron every 30 seconds', flush=True)


def unschedule(state_file):
    state = json.loads(state_file.read_text())
    request(DS, f'/projects/{state["projectCode"]}/schedules/{state["scheduleId"]}/offline', {}, 'POST')
    print(f'Schedule {state["scheduleId"]} offline', flush=True)


def status(state_file):
    state = json.loads(state_file.read_text())
    project_code, workflow_code = state['projectCode'], state['workflowCode']
    workflows = records(data(request(DS, f'/projects/{project_code}/workflow-instances', {
        'workflowDefinitionCode': workflow_code, 'pageNo': 1, 'pageSize': 20})))
    if not workflows:
        print('No workflow instance observed yet', flush=True)
        return
    workflows.sort(key=lambda item: item.get('id', 0), reverse=True)
    workflow = workflows[0]
    workflow_id = int(workflow['id'])
    tasks = records(data(request(DS, f'/projects/{project_code}/task-instances', {
        'workflowInstanceId': workflow_id, 'pageNo': 1, 'pageSize': 20})))
    view = {'workflowId': workflow_id, 'workflowState': workflow.get('state'),
            'workflowCount': len(workflows), 'tasks': []}
    for task in tasks:
        task_id = int(task['id'])
        item = {'id': task_id, 'state': task.get('state'), 'name': task.get('name')}
        try:
            log_result = data(request(DS, '/log/detail', {'taskInstanceId': task_id, 'skipLineNum': 0, 'limit': 300}))
            log_text = json.dumps(log_result, ensure_ascii=False)
            markers = re.findall(r'POC_LOG_(\d{3})', log_text)
            item['logMarkerCount'] = len(markers)
            item['logDistinctMarkers'] = len(set(markers))
            item['utf8MarkerCount'] = log_text.count('状态观察')
            item['replacementCharacters'] = log_text.count('\ufffd')
            item['registrationSeen'] = 'POC_REGISTRATION_OK' in log_text
            item['uncertainSeen'] = 'POC_REGISTRATION_UNCERTAIN_NO_SUBMISSION' in log_text
            item['clientExitZero'] = 'POC_SEATUNNEL_CLIENT_EXIT=0' in log_text
        except Exception as exc:
            item['logError'] = str(exc)
        try:
            job = request(ZETA, f'/job-info/{JOB_BASE + task_id}')
            item['zetaJobId'] = str(job.get('jobId', JOB_BASE + task_id))
            item['zetaState'] = job.get('jobStatus', 'UNKNOWN')
        except Exception as exc:
            item['zetaError'] = str(exc)
        view['tasks'].append(item)
    state['lastView'] = view
    state_file.write_text(json.dumps(state, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps(view, ensure_ascii=False), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=('setup', 'start', 'status', 'schedule', 'unschedule'))
    parser.add_argument('--state', type=Path, required=True)
    parser.add_argument('--fault-mode', choices=('normal', 'drop'), default='normal')
    parser.add_argument('--delay', type=int, choices=range(0, 91), default=15)
    parser.add_argument('--job-profile', choices=('standard', 'slow'), default='standard')
    args = parser.parse_args()
    login()
    {'setup': lambda: setup(args.state, args.fault_mode, args.delay, args.job_profile),
     'start': lambda: start(args.state), 'status': lambda: status(args.state),
     'schedule': lambda: schedule(args.state), 'unschedule': lambda: unschedule(args.state)}[args.action]()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print(f'PoC failed: {exc}', file=sys.stderr)
        sys.exit(1)
