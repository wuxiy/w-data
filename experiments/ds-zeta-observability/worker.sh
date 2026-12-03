#!/usr/bin/env bash
set -euo pipefail

workflow_id=${1:?workflow instance ID required}
task_id=${2:?task instance ID required}
fault_mode=${3:-normal}
wait_seconds=${4:-15}
job_profile=${5:-standard}

if ! [[ "$workflow_id" =~ ^[0-9]+$ && "$task_id" =~ ^[0-9]+$ ]]; then
  echo "POC_INVALID_INSTANCE_ID"
  exit 64
fi
case "$job_profile" in
  standard) config=/opt/poc/fake-to-console.conf ;;
  slow) config=/opt/poc/fake-slow-to-console.conf ;;
  *) echo "POC_INVALID_PROFILE"; exit 64 ;;
esac
if ! [[ "$wait_seconds" =~ ^[0-9]+$ ]] || (( wait_seconds > 90 )); then
  echo "POC_INVALID_WAIT"
  exit 64
fi

if ! job_id=$(curl --config /run/poc-secrets/bridge-curl.conf --fail --silent --show-error \
  --connect-timeout 3 --max-time 8 \
  --data-urlencode "workflow=$workflow_id" --data-urlencode "task=$task_id" \
  --data-urlencode "mode=$fault_mode" http://bridge:18081/register); then
  echo "POC_REGISTRATION_UNCERTAIN_NO_SUBMISSION"
  exit 71
fi

if ! [[ "$job_id" =~ ^8[0-9]{18}$ ]]; then
  echo "POC_INVALID_JOB_ID"
  exit 65
fi

echo "POC_REGISTRATION_OK workflow=$workflow_id task=$task_id job=$job_id"
for number in $(seq 1 40); do
  printf 'POC_LOG_%03d 状态观察\n' "$number"
done
echo "POC_WAIT_BEFORE_SUBMIT"
sleep "$wait_seconds"

export JAVA_HOME=/opt/jre
export PATH="$JAVA_HOME/bin:/usr/bin:/bin"
cd /opt/st-client
if ./bin/seatunnel.sh -m cluster -c "$config" --set-job-id "$job_id"; then
  echo "POC_SEATUNNEL_CLIENT_EXIT=0"
else
  result=$?
  echo "POC_SEATUNNEL_CLIENT_EXIT=$result"
  exit "$result"
fi
