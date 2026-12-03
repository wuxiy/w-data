#!/usr/bin/env python3
"""Check same-name project creation against an explicitly disposable local DS tunnel."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
import urllib.error
import urllib.parse
import urllib.request
import uuid

base = os.environ["WDATA_TEST_DS_BASE_URL"].rstrip("/")
parsed = urllib.parse.urlparse(base)
if (os.environ.get("WDATA_DS_EXPERIMENT_ACK") != "disposable"
        or parsed.scheme != "http" or parsed.hostname not in ("127.0.0.1", "localhost")
        or parsed.username or parsed.password or parsed.query or parsed.fragment
        or parsed.path != "/dolphinscheduler"):
    raise SystemExit("A disposable loopback DS tunnel and explicit test acknowledgement are required")
token = os.environ["WDATA_TEST_DS_TOKEN"]
key = str(uuid.uuid4())
name = "wd-" + key.replace("-", "")
marker = "wdata-project:" + key


def request(method, path, params):
    encoded = urllib.parse.urlencode(params).encode("utf-8")
    url = base + path + ("?" + encoded.decode() if method == "GET" else "")
    req = urllib.request.Request(url, data=encoded if method == "POST" else None,
                                 method=method, headers={"token": token})
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as exc:
        return exc.code, json.load(exc)


def create(_):
    return request("POST", "/projects", {"projectName": name, "description": marker})


with ThreadPoolExecutor(max_workers=8) as pool:
    replies = list(pool.map(create, range(8)))
http_status, payload = request("GET", "/projects", {"pageNo": 1, "pageSize": 100, "searchVal": name})
if http_status != 200 or payload.get("code") != 0:
    raise RuntimeError("Project query was unsuccessful")
matches = [p for p in payload["data"]["totalList"] if p.get("name") == name]
if len(matches) != 1 or matches[0].get("description") != marker:
    raise RuntimeError("Project was not uniquely confirmed")
codes = [reply.get("code") for _, reply in replies]
if codes.count(0) != 1:
    raise RuntimeError("Unexpected successful create count")
counts = {str(code): codes.count(code) for code in sorted(set(codes))}
print(json.dumps({"requests": 8, "responseCodes": counts, "exactMatches": len(matches),
                  "markerMatched": True}, ensure_ascii=False))
