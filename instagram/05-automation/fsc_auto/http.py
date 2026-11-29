"""HTTP wrapper. In dry-run mode NO network request is ever made: calls are
recorded and a synthetic response is returned so the full flow can be rehearsed."""
from __future__ import annotations

import itertools
import json
import re
import time
from typing import Any

import requests

_SECRET_PARAMS = re.compile(r"(access_token|client_secret|fb_exchange_token|password|input_token)=([^&\s]+)", re.I)
_BOT_TOKEN = re.compile(r"/bot\d+:[A-Za-z0-9_-]+")


def redact(text: str) -> str:
    text = _SECRET_PARAMS.sub(lambda m: f"{m.group(1)}=***", str(text))
    return _BOT_TOKEN.sub("/bot***", text)


class ApiError(Exception):
    def __init__(self, platform: str, status: int, body: Any, url: str = ""):
        self.platform = platform
        self.status = status
        self.body = body
        self.url = redact(url)
        super().__init__(f"[{platform}] HTTP {status} {redact(json.dumps(body)[:500] if not isinstance(body, str) else body[:500])}")

    @property
    def is_rate_limit(self) -> bool:
        if self.status == 429:
            return True
        err = self.body.get("error", {}) if isinstance(self.body, dict) else {}
        code = err.get("code") if isinstance(err, dict) else None
        if code in (4, 17, 32, 613, 80001, 80002, 80006):
            return True
        return isinstance(self.body, dict) and self.body.get("error_code") == 429  # telegram

    @property
    def is_auth(self) -> bool:
        err = self.body.get("error", {}) if isinstance(self.body, dict) else {}
        return self.status in (401,) or (isinstance(err, dict) and err.get("code") in (102, 190))


class DryRunResponse(dict):
    """Generic fake payload that satisfies every publisher's happy path."""


class Http:
    def __init__(self, live: bool = False, session: requests.Session | None = None, timeout: int = 120):
        self.live = live
        self.session = session if session is not None else (requests.Session() if live else None)
        self.timeout = timeout
        self.calls: list[dict] = []  # record of every call (dry-run and live), secrets redacted
        self._ids = itertools.count(1)

    def _fake(self, url: str) -> DryRunResponse:
        n = next(self._ids)
        fid = f"dryrun-{n}"
        return DryRunResponse(
            id=fid, status_code="FINISHED", status="FINISHED", ok=True, success=True,
            result={"message_id": n, "id": n, "username": "dryrun_bot"}, video_id=fid, post_id=fid,
            accessJwt="dryrun-jwt", did="did:plc:dryrun", uri=f"at://did:plc:dryrun/app.bsky.feed.post/{n}", cid="dryrun-cid",
            blob={"$type": "blob", "ref": {"$link": fid}, "mimeType": "image/jpeg", "size": 1},
            data=[], config={"quota_total": 100}, quota_usage=0, access_token="dryrun-token", expires_in=5184000,
            username="dryrun", name="dryrun", dry_run=True,
        )

    def request(self, method: str, url: str, *, platform: str = "", params: dict | None = None, data: Any = None,
                json_body: Any = None, files: Any = None, headers: dict | None = None, raw: bool = False) -> Any:
        record = {"method": method.upper(), "url": redact(url), "platform": platform,
                  "params": {k: ("***" if "token" in k or "secret" in k else v) for k, v in (params or {}).items()},
                  "data": _safe_data(data), "json": _safe_data(json_body), "files": list(files.keys()) if isinstance(files, dict) else None,
                  "live": self.live}
        self.calls.append(record)
        if not self.live:
            return self._fake(url)
        resp = self.session.request(method.upper(), url, params=params, data=data, json=json_body, files=files,
                                    headers=headers, timeout=self.timeout)
        try:
            body = resp.json()
        except ValueError:
            body = resp.text
        if resp.status_code >= 400 or (isinstance(body, dict) and body.get("ok") is False):
            raise ApiError(platform, resp.status_code, body, url)
        return resp if raw else body

    def get(self, url: str, **kw):
        return self.request("GET", url, **kw)

    def post(self, url: str, **kw):
        return self.request("POST", url, **kw)

    def head_ok(self, url: str, platform: str = "media") -> bool:
        """Check a media URL is publicly reachable (live only)."""
        self.calls.append({"method": "HEAD", "url": url, "platform": platform, "live": self.live})
        if not self.live:
            return True
        try:
            r = self.session.request("HEAD", url, timeout=30, allow_redirects=True)
            return r.status_code < 400
        except requests.RequestException:
            return False


def _safe_data(d: Any) -> Any:
    if isinstance(d, dict):
        return {k: ("***" if any(s in k.lower() for s in ("token", "secret", "password")) else v) for k, v in d.items()}
    if isinstance(d, (bytes, bytearray)):
        return f"<{len(d)} bytes>"
    return d


def sleeper(seconds: float) -> None:
    time.sleep(seconds)
