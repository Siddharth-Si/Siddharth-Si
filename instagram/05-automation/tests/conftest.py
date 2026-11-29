import json
import re
import sys
from datetime import datetime
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from fsc_auto.config import load_settings  # noqa: E402
from fsc_auto.context import build_ctx  # noqa: E402
from fsc_auto.specs import IST  # noqa: E402

FIX = ROOT / "tests" / "fixtures"

ALL_CREDS = {
    "IG_USER_ID": "17841400000000000", "IG_ACCESS_TOKEN": "ig-test-token",
    "FB_PAGE_ID": "100000000000001", "FB_PAGE_ACCESS_TOKEN": "fb-test-token",
    "THREADS_USER_ID": "2000000001", "THREADS_ACCESS_TOKEN": "th-test-token",
    "BSKY_HANDLE": "fsc.bsky.social", "BSKY_APP_PASSWORD": "abcd-efgh-ijkl-mnop",
    "TELEGRAM_BOT_TOKEN": "123456:TEST-token", "TELEGRAM_CHANNEL_ID": "@fsc_test",
    "TELEGRAM_ALERT_CHAT_ID": "999",
    "MEDIA_HOST_KIND": "github_raw", "MEDIA_GITHUB_OWNER": "fsc", "MEDIA_GITHUB_REPO": "fsc-media",
}

NOW = datetime(2026, 12, 2, 13, 0, tzinfo=IST)


class FakeResp:
    def __init__(self, status=200, body=None):
        self.status_code = status
        self._body = {} if body is None else body
        self.text = json.dumps(self._body)

    def json(self):
        return self._body


class FakeSession:
    """Routes (method, url) to responses via a list of (METHOD, regex, body|callable) rules."""

    def __init__(self, rules=None):
        self.rules = list(rules or [])
        self.calls = []

    def add(self, method, pattern, body, status=200):
        self.rules.insert(0, (method, pattern, body, status))

    def request(self, method, url, **kw):
        self.calls.append({"method": method, "url": url, **kw})
        for m, pat, body, status in self.rules:
            if m == method and re.search(pat, url):
                b = body(method, url, kw) if callable(body) else body
                if isinstance(b, FakeResp):
                    return b
                return FakeResp(status, b)
        return FakeResp(404, {"error": {"message": f"no fake route for {method} {url}", "code": 100}})

    def posts(self):
        return [c for c in self.calls if c["method"] == "POST"]


def make_env(tmp_path, creds=None):
    env = dict(creds if creds is not None else ALL_CREDS)
    env.update({
        "FSC_CONTENT_DIR": str(FIX / "content"),
        "FSC_RENDER_DIR": str(FIX / "out"),
        "FSC_STATE_FILE": str(tmp_path / "state.json"),
        "FSC_LINKS_FILE": str(FIX / "content" / "links.json"),
        "FSC_LOCAL_SECRETS_FILE": str(tmp_path / "secrets.local.json"),
    })
    return env


@pytest.fixture
def mkctx(tmp_path):
    def _mk(live=True, creds=None, session=None, now=NOW):
        settings = load_settings(environ=make_env(tmp_path, creds))
        sleeps = []
        ctx = build_ctx(settings, live=live, session=session, sleep=sleeps.append, now=lambda: now)
        ctx.sleeps = sleeps
        return ctx
    return _mk


@pytest.fixture
def settings_for(tmp_path):
    def _s(creds=None):
        return load_settings(environ=make_env(tmp_path, creds))
    return _s
