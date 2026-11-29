"""Health report: token validity/expiry, last successful post per platform, recent
failures, stuck items. Sent to the private Telegram alert chat (the emergency channel)."""
from __future__ import annotations

from datetime import datetime, timedelta

from .config import PLATFORM_NAMES, PLATFORMS
from .context import Ctx
from .http import ApiError, redact
from .keywords import load_links
from .specs import IST, load_posts
from .tokens import debug_meta_token

OK, WARN, FAIL = "OK", "WARN", "FAIL"
_RANK = {OK: 0, WARN: 1, FAIL: 2}


def _ago(iso: str | None, now: datetime) -> str:
    if not iso:
        return "never"
    try:
        d = now - datetime.fromisoformat(iso)
    except ValueError:
        return iso
    h = int(d.total_seconds() // 3600)
    return f"{h // 24}d {h % 24}h ago" if h >= 24 else f"{h}h ago"


def check_remote(ctx: Ctx, platform: str) -> tuple[str, str]:
    """Live API probe that the credentials work. Returns (level, detail)."""
    s, http = ctx.settings, ctx.http
    try:
        if platform == "ig":
            r = http.get(f"{s.graph_base}/{s.secret('IG_USER_ID')}", platform="ig", params={"fields": "username"},
                         headers={"Authorization": f"Bearer {s.secret('IG_ACCESS_TOKEN')}"})
            q = http.get(f"{s.graph_base}/{s.secret('IG_USER_ID')}/content_publishing_limit", platform="ig",
                         params={"fields": "config,quota_usage"},
                         headers={"Authorization": f"Bearer {s.secret('IG_ACCESS_TOKEN')}"})
            row = (q.get("data") or [q])[0]
            return OK, f"@{r.get('username')} quota {row.get('quota_usage', '?')}/{(row.get('config') or {}).get('quota_total', '?')}"
        if platform == "fb":
            r = http.get(f"{s.graph_base}/{s.secret('FB_PAGE_ID')}", platform="fb", params={"fields": "name"},
                         headers={"Authorization": f"Bearer {s.secret('FB_PAGE_ACCESS_TOKEN')}"})
            return OK, f"page '{r.get('name')}'"
        if platform == "threads":
            r = http.get(f"{s.threads_base}/me", platform="threads", params={"fields": "username"},
                         headers={"Authorization": f"Bearer {s.secret('THREADS_ACCESS_TOKEN')}"})
            return OK, f"@{r.get('username')}"
        if platform == "bsky":
            http.post(f"{s.get('endpoints.bluesky_pds')}/xrpc/com.atproto.server.createSession", platform="bsky",
                      json_body={"identifier": s.secret("BSKY_HANDLE"), "password": s.secret("BSKY_APP_PASSWORD")})
            return OK, f"{s.secret('BSKY_HANDLE')}"
        if platform == "tg":
            r = http.get(f"{s.get('endpoints.telegram')}/bot{s.secret('TELEGRAM_BOT_TOKEN')}/getMe", platform="tg")
            return OK, f"@{(r.get('result') or {}).get('username')}"
    except ApiError as e:
        return FAIL, ("TOKEN INVALID/EXPIRED: " if e.is_auth else "") + redact(str(e))[:160]
    except Exception as e:  # network etc.
        return FAIL, redact(str(e))[:160]
    return WARN, "unknown platform"


def collect(ctx: Ctx, remote: bool | None = None) -> dict:
    s, st = ctx.settings, ctx.state
    now = ctx.now()
    remote = ctx.live if remote is None else remote
    hc = s.get("health", {})
    rep: dict = {"now": now, "live": ctx.live, "platforms": [], "tokens": [], "failures": [], "stuck": [], "other": []}

    stale = timedelta(hours=hc.get("stale_post_hours", 36))
    for p in PLATFORMS:
        missing = s.missing_creds(p)
        last = st.data["last_success"].get(p)
        if missing:
            rep["platforms"].append({"p": p, "level": WARN if p in ("ig",) else OK, "detail": "disabled (no credentials)",
                                     "last": last})
            continue
        level, detail = check_remote(ctx, p) if remote else (OK, "credentials present (not probed in dry-run)")
        if level == OK and last and now - datetime.fromisoformat(last) > stale:
            level, detail = WARN, detail + f"; no successful post for >{stale.total_seconds() // 3600:.0f}h"
        rep["platforms"].append({"p": p, "level": level, "detail": detail, "last": last})

    # token expiry (from refresh-tokens / debug_token records)
    warn_days = hc.get("token_warn_days", 10)
    if remote:
        for name in ("IG_ACCESS_TOKEN", "FB_PAGE_ACCESS_TOKEN"):
            if s.secret(name):
                try:
                    info = debug_meta_token(ctx, name)
                    st.data["tokens"].setdefault(name, {}).update(info)
                except ApiError:
                    pass
    for name, rec in sorted(st.data["tokens"].items()):
        exp = rec.get("expires_at")
        if rec.get("valid") is False:
            rep["tokens"].append({"name": name, "level": FAIL, "detail": f"invalid ({rec.get('error', 'see logs')})"})
        elif exp and exp != "never":
            left = datetime.fromisoformat(exp) - now
            lvl = FAIL if left.total_seconds() <= 0 else WARN if left < timedelta(days=warn_days) else OK
            detail = f"expires {exp[:10]} ({left.days}d left)"
            if lvl != OK:
                detail += " - run refresh-tokens --live and update the secret"
            if rec.get("needs_secret_update"):
                lvl = max(lvl, WARN, key=_RANK.get)
                detail += "; NEW VALUE in state/secrets.local.json must be copied to the env secret"
            rep["tokens"].append({"name": name, "level": lvl, "detail": detail})
        elif exp == "never":
            rep["tokens"].append({"name": name, "level": OK, "detail": "never expires"})

    lookback = timedelta(hours=hc.get("failure_lookback_hours", 48))
    for f in st.data["failures"]:
        try:
            if now - datetime.fromisoformat(f["at"]) <= lookback:
                rep["failures"].append(f)
        except (ValueError, KeyError):
            continue

    for pid, plats in st.data["posts"].items():
        for p, e in plats.items():
            if e.get("status") in ("uncertain", "failed", "missed"):
                rep["stuck"].append(f"{pid}/{p}: {e['status']} {e.get('last_error', '')[:100]}")
    for cid in st.data["comments"].get("dm_pending", {}):
        rep["stuck"].append(f"DM to comment {cid} interrupted - check the IG inbox manually")

    links = load_links(s.links_file)
    if any("REPLACE_ME" in v.upper() for v in links.values()):
        rep["other"].append(("WARN", "config/links.json still has REPLACE_ME placeholders; keyword DMs are not sent"))
    posts, errs = load_posts(s.posts_dir)
    upcoming = sorted((p for p in posts if _safe_due(p) and _safe_due(p) > now), key=_safe_due)
    if upcoming:
        nxt = upcoming[0]
        rep["other"].append(("OK", f"next post: {nxt.id} at {nxt.due_at.astimezone(IST):%d %b %H:%M} IST; {len(upcoming)} queued"))
    else:
        rep["other"].append(("WARN", "no upcoming posts queued - generate content"))
    for e in errs:
        rep["other"].append(("WARN", e))
    return rep


def _safe_due(p):
    try:
        return p.due_at
    except (ValueError, KeyError):
        return None


def overall(rep: dict) -> str:
    levels = [x["level"] for x in rep["platforms"]] + [t["level"] for t in rep["tokens"]] + [o[0] for o in rep["other"]]
    if rep["stuck"]:
        levels.append(WARN)
    if rep["failures"]:
        levels.append(WARN if len(rep["failures"]) < 3 else FAIL)
    return max(levels or [OK], key=_RANK.get)


def format_health(rep: dict) -> str:
    now = rep["now"].astimezone(IST)
    lvl = overall(rep)
    mark = {OK: "[OK]", WARN: "[WARN]", FAIL: "[FAIL]"}
    out = [f"{mark[lvl]} First Salary Club health - {now:%d %b %Y %H:%M} IST" + ("" if rep["live"] else " (DRY-RUN)"), ""]
    out.append("Platforms:")
    for x in rep["platforms"]:
        out.append(f" {mark[x['level']]} {PLATFORM_NAMES[x['p']]}: {x['detail']}; last post {_ago(x['last'], rep['now'])}")
    if rep["tokens"]:
        out.append("Tokens:")
        for t in rep["tokens"]:
            out.append(f" {mark[t['level']]} {t['name']}: {t['detail']}")
    if rep["failures"]:
        out.append(f"Failures (last {len(rep['failures'])}):")
        for f in rep["failures"][-6:]:
            where = f"{f.get('platform')}" + (f"/{f['post_id']}" if f.get("post_id") else "")
            out.append(f" - {f['at'][5:16].replace('T', ' ')}Z {where}: {f['error'][:160]}")
    if rep["stuck"]:
        out.append("Needs attention:")
        out += [f" - {x}" for x in rep["stuck"][:10]]
    if rep["other"]:
        out.append("Other:")
        out += [f" {mark[l]} {m}" for l, m in rep["other"]]
    if lvl != OK:
        out += ["", "See docs/RUNBOOK.md for what to do."]
    return "\n".join(out)
