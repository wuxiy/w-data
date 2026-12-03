#!/usr/bin/env python3
"""Forward an isolated DS API, dropping responses to project creation requests."""
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import threading

upstream_host = os.environ.get("WDATA_POC_DS_HOST", "127.0.0.1")
upstream_port = int(os.environ.get("WDATA_POC_DS_PORT", "19123"))
listen_port = int(os.environ.get("WDATA_POC_PROXY_PORT", "19124"))
evidence = Path(os.environ["WDATA_POC_EVIDENCE"])
lock = threading.Lock()
summary = {"createRequests": 0, "upstreamSuccesses": 0}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass  # Tokens and session headers must never reach the logs.

    def do_GET(self):
        self.forward(False)

    def do_POST(self):
        self.forward(self.path.split("?", 1)[0] == "/dolphinscheduler/projects")

    def forward(self, drop):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        headers = {key: self.headers[key] for key in ("token", "Content-Type", "Accept") if key in self.headers}
        connection = http.client.HTTPConnection(upstream_host, upstream_port, timeout=12)
        connection.request(self.command, self.path, body=body, headers=headers)
        response = connection.getresponse()
        content = response.read()
        if drop:
            try:
                result = json.loads(content)
                success = 200 <= response.status < 300 and result.get("code") == 0
            except (ValueError, TypeError):
                success = False
            with lock:
                summary["createRequests"] += 1
                summary["upstreamSuccesses"] += int(success)
                evidence.write_text(json.dumps(summary) + "\n", encoding="utf-8")
            connection.close()
            self.close_connection = True
            return
        self.send_response(response.status)
        self.send_header("Content-Type", response.getheader("Content-Type", "application/json"))
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)
        connection.close()


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", listen_port), Handler).serve_forever()
