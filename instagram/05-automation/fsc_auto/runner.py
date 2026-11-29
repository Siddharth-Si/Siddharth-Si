"""Publishing orchestration with idempotent, per-platform state.

Status per (post, platform): pending -> publishing -> published | retry | failed | uncertain | missed
- published: never posted again.
- publishing found at start of a run means the previous run crashed mid-call. Instagram
  recovers safely via the container status; other platforms become `uncertain` and are
  NOT retried automatically (to avoid double posts) - the health report asks for a manual check.
- A network timeout during a non-IG publish also becomes `uncertain`."""
from __future__ import annotations

from datetime import timedelta

import requests

from .config import PLATFORM_CREDS, PLATFORM_NAMES, PLATFORMS
from .context import Ctx
from .http import ApiError, redact
from .publishers import PUBLISHERS
from .specs import Post, find_media, load_posts, validate_post


def parse_platforms(arg: str | None, settings) -> list[str]:
    if not arg:
        return list(settings.get("platforms.default", PLATFORMS))
    out = []
    for p in arg.split(","):
        p = p.strip().lower()
        p = {"instagram": "ig", "facebook": "fb", "bluesky": "bsky", "telegram": "tg"}.get(p, p)
        if p not in PLATFORMS:
            raise SystemExit(f"unknown platform {p!r}; choose from {','.join(PLATFORMS)}")
        out.append(p)
    return out


def publish_post(ctx: Ctx, post: Post, platforms: list[str], command: str = "publish") -> dict[str, str]:
    s, st = ctx.settings, ctx.state
    max_attempts = s.get("schedule.max_attempts_per_platform", 3)
    media = find_media(s.render_dir, post)
    results: dict[str, str] = {}
    for p in platforms:
        name = PLATFORM_NAMES[p]
        missing = s.missing_creds(p)
        if missing:
            results[p] = f"skipped (no credentials: {', '.join(missing)})"
            continue
        if st.is_done(post.id, p):
            results[p] = "already published"
            continue
        entry = st.post_entry(post.id, p)
        status = entry.get("status")
        if status == "uncertain":
            results[p] = "UNCERTAIN - check manually, then set status to published or pending in state.json"
            continue
        if status == "publishing" and p != "ig":
            st.mark(post.id, p, "uncertain", last_error="previous run stopped mid-publish")
            st.add_failure(p, "previous run stopped mid-publish; may or may not be live", post.id, command)
            results[p] = "UNCERTAIN (previous run interrupted)"
            continue
        if status == "failed" and entry.get("attempts", 0) >= max_attempts:
            results[p] = f"failed {entry['attempts']}x, not retrying (last: {entry.get('last_error', '')[:120]})"
            continue
        if PUBLISHERS[p].needs_public_urls and (ctx.host is None or not ctx.host.configured()):
            msg = "media host not configured (MEDIA_GITHUB_OWNER/REPO or MEDIA_BASE_URL)"
            results[p] = f"skipped ({msg})"
            if ctx.live:
                st.add_failure(p, msg, post.id, command)
            continue

        attempts = entry.get("attempts", 0) + 1
        st.mark(post.id, p, "publishing", attempts=attempts)

        def checkpoint(_p=p, **fields):
            st.post_entry(post.id, _p).update(fields)
            st.save()

        try:
            res = PUBLISHERS[p](ctx).publish(post, media, st.post_entry(post.id, p), checkpoint)
            res = {k: v for k, v in res.items() if v is not None}
            st.mark(post.id, p, "published", **res)
            if p == "ig" and res.get("media_id"):
                st.data["media_index"][res["media_id"]] = post.id
                st.save()
            results[p] = ("DRY-RUN ok" if not ctx.live else "published") + f" {_summary(res)}"
        except (requests.Timeout, requests.ConnectionError) as e:
            final = "retry" if p == "ig" else "uncertain"
            st.mark(post.id, p, final, last_error=redact(str(e))[:300])
            st.add_failure(p, f"network error ({final}): {redact(str(e))}", post.id, command)
            results[p] = f"{final.upper()}: network error"
        except (ApiError, RuntimeError, KeyError, OSError, ValueError) as e:
            final = "failed" if attempts >= max_attempts else "retry"
            msg = redact(str(e))
            if isinstance(e, ApiError) and e.is_auth:
                msg = f"AUTH/TOKEN problem: {msg}"
            st.mark(post.id, p, final, last_error=msg[:300])
            st.add_failure(p, msg, post.id, command)
            results[p] = f"{final.upper()} ({attempts}/{max_attempts}): {msg[:200]}"
    return results


def _summary(res: dict) -> str:
    for k in ("permalink", "media_id", "post_id", "thread_id", "uri", "message_ids"):
        if res.get(k):
            return f"{k}={res[k]}"
    return ""


def due_posts(ctx: Ctx) -> tuple[list[Post], list[Post], list[str]]:
    """Returns (due, missed, load_errors). Missed = due longer ago than max_lateness_hours."""
    posts, errors = load_posts(ctx.settings.posts_dir)
    now = ctx.now()
    late = timedelta(hours=ctx.settings.get("schedule.max_lateness_hours", 48))
    due, missed = [], []
    for post in posts:
        try:
            at = post.due_at
        except (ValueError, KeyError) as e:
            errors.append(f"{post.id}: bad date/time ({e})")
            continue
        if at <= now:
            (due if now - at <= late else missed).append(post)
    due.sort(key=lambda p: p.due_at)
    return due, missed, errors


def run_due(ctx: Ctx, platforms: list[str], known_keywords: set[str] | None = None) -> dict:
    due, missed, errors = due_posts(ctx)
    st = ctx.state
    report: dict = {"published": {}, "errors": list(errors), "missed": []}
    for e in errors:
        if ctx.live:
            st.add_failure("spec", e, None, "run-due")
    for post in missed:
        for p in platforms:
            if ctx.settings.enabled(p) and st.post_entry(post.id, p).get("status") in ("pending", "retry"):
                st.mark(post.id, p, "missed")
                st.add_failure(p, f"post {post.id} missed its window ({post.due_at:%Y-%m-%d %H:%M} IST); not auto-posted", post.id, "run-due")
                report["missed"].append(f"{post.id}/{p}")
    for post in due:
        if all(st.is_done(post.id, p) or ctx.settings.missing_creds(p) for p in platforms):
            continue
        errs, warns = validate_post(post, ctx.settings.render_dir, known_keywords=known_keywords)
        if errs:
            msg = f"{post.id} invalid, not published: {'; '.join(errs)}"
            report["errors"].append(msg)
            st.add_failure("spec", msg, post.id, "run-due")
            continue
        report["published"][post.id] = publish_post(ctx, post, platforms, "run-due")
    return report


__all__ = ["publish_post", "run_due", "due_posts", "parse_platforms", "PLATFORM_CREDS"]
