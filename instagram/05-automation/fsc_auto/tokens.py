"""Token inspection and refresh.

Meta (Instagram / Facebook): a long-lived USER token lasts ~60 days and can be re-exchanged
(grant_type=fb_exchange_token). A PAGE token obtained from a long-lived user token does
not expire (expires_at=0) - recommended for IG_ACCESS_TOKEN and FB_PAGE_ACCESS_TOKEN.
Threads: long-lived tokens last 60 days; refresh with grant_type=th_refresh_token
(token must be at least 24h old and still valid).

Refreshed tokens are written to state/secrets.local.json (gitignored, chmod 600) and used
by later commands in the same machine. Cloud sessions are ephemeral, so the health report
also tells you to paste the new value into the environment secret before expiry. Token
values are never printed or logged."""
from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone

from .context import Ctx
from .http import ApiError, redact
from .state import utcnow_iso


def _iso_from_epoch(ts: int | None) -> str | None:
    if ts is None:
        return None
    if int(ts) == 0:
        return "never"
    return datetime.fromtimestamp(int(ts), timezone.utc).replace(microsecond=0).isoformat()


def _write_local_secret(ctx: Ctx, name: str, value: str) -> None:
    if not ctx.live:
        return
    f = ctx.settings.local_secrets_file
    f.parent.mkdir(parents=True, exist_ok=True)
    data = {}
    if f.exists():
        try:
            data = json.loads(f.read_text())
        except ValueError:
            data = {}
    data[name] = value
    f.write_text(json.dumps(data, indent=2))
    os.chmod(f, 0o600)


def debug_meta_token(ctx: Ctx, name: str) -> dict:
    s = ctx.settings
    tok = s.secret(name)
    app_id, secret = s.secret("META_APP_ID"), s.secret("META_APP_SECRET")
    inspector = f"{app_id}|{secret}" if app_id and secret else tok
    r = ctx.http.get(f"{s.graph_base}/debug_token", platform="meta-token",
                     params={"input_token": tok, "access_token": inspector})
    d = r.get("data") or {}
    return {"valid": bool(d.get("is_valid", ctx.live is False)), "type": d.get("type"),
            "expires_at": _iso_from_epoch(d.get("expires_at", d.get("data_access_expires_at"))),
            "scopes": d.get("scopes", [])}


def refresh_tokens(ctx: Ctx) -> list[str]:
    s, st = ctx.settings, ctx.state
    lines: list[str] = []
    tokens = st.data["tokens"]
    for name in ("IG_ACCESS_TOKEN", "FB_PAGE_ACCESS_TOKEN"):
        if not s.secret(name):
            lines.append(f"{name}: not set, skipped")
            continue
        try:
            info = debug_meta_token(ctx, name)
            rec = {**info, "checked_at": utcnow_iso()}
            exp = info.get("expires_at")
            needs = exp not in (None, "never") and datetime.fromisoformat(exp) - ctx.now() < timedelta(days=30)
            if info.get("type") == "USER" and needs and s.secret("META_APP_ID") and s.secret("META_APP_SECRET"):
                r = ctx.http.get(f"{s.graph_base}/oauth/access_token", platform="meta-token", params={
                    "grant_type": "fb_exchange_token", "client_id": s.secret("META_APP_ID"),
                    "client_secret": s.secret("META_APP_SECRET"), "fb_exchange_token": s.secret(name)})
                if r.get("access_token"):
                    _write_local_secret(ctx, name, r["access_token"])
                    exp_in = int(r.get("expires_in") or 5184000)
                    rec.update(expires_at=(ctx.now() + timedelta(seconds=exp_in)).replace(microsecond=0).isoformat(),
                               refreshed_at=utcnow_iso(), needs_secret_update=True)
                    lines.append(f"{name}: exchanged for a new long-lived token (update the env secret from state/secrets.local.json)")
            else:
                lines.append(f"{name}: valid={info['valid']} type={info.get('type')} expires={exp}")
            tokens[name] = rec
        except ApiError as e:
            tokens[name] = {"valid": False, "checked_at": utcnow_iso(), "error": redact(str(e))[:200]}
            st.add_failure("token", f"{name}: {redact(str(e))}", None, "refresh-tokens")
            lines.append(f"{name}: ERROR {redact(str(e))[:200]}")

    if s.secret("THREADS_ACCESS_TOKEN"):
        try:
            r = ctx.http.get(f"{s.get('endpoints.threads')}/refresh_access_token", platform="threads-token",
                             params={"grant_type": "th_refresh_token", "access_token": s.secret("THREADS_ACCESS_TOKEN")})
            exp_in = int(r.get("expires_in") or 5184000)
            changed = r.get("access_token") and r["access_token"] != s.secret("THREADS_ACCESS_TOKEN")
            if changed:
                _write_local_secret(ctx, "THREADS_ACCESS_TOKEN", r["access_token"])
            tokens["THREADS_ACCESS_TOKEN"] = {
                "valid": True, "checked_at": utcnow_iso(), "refreshed_at": utcnow_iso(),
                "expires_at": (ctx.now() + timedelta(seconds=exp_in)).replace(microsecond=0).isoformat(),
                "needs_secret_update": bool(changed)}
            lines.append(f"THREADS_ACCESS_TOKEN: refreshed, valid ~{exp_in // 86400} days"
                         + (" (new value: update the env secret)" if changed else ""))
        except ApiError as e:
            tokens["THREADS_ACCESS_TOKEN"] = {**tokens.get("THREADS_ACCESS_TOKEN", {}), "valid": False,
                                              "checked_at": utcnow_iso(), "error": redact(str(e))[:200]}
            st.add_failure("token", f"THREADS_ACCESS_TOKEN: {redact(str(e))}", None, "refresh-tokens")
            lines.append(f"THREADS_ACCESS_TOKEN: ERROR {redact(str(e))[:200]}")
    else:
        lines.append("THREADS_ACCESS_TOKEN: not set, skipped")
    lines.append("Bluesky app passwords and Telegram bot tokens do not expire.")
    st.save()
    return lines
