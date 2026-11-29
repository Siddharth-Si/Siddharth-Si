"""python -m fsc_auto <command> [--live]

Everything is DRY-RUN by default (no network, no state writes). Add --live for real calls."""
from __future__ import annotations

import argparse
import json
import sys
import traceback

from .comments import run_comments
from .config import PLATFORM_NAMES, PLATFORMS, load_dotenv_if_present, load_settings
from .context import Ctx, build_ctx
from .health import collect, format_health, overall
from .http import redact
from .keywords import load_dm_messages
from .publishers.telegram import send_alert
from .runner import due_posts, parse_platforms, publish_post, run_due
from .specs import IST, convert_pngs_to_jpeg, load_posts, validate_post
from .tokens import refresh_tokens


def _keywords(ctx: Ctx) -> set[str]:
    return set(load_dm_messages(ctx.settings.content_dir / "dm-messages.json").keys())


def cmd_validate(ctx: Ctx, args) -> int:
    posts, errors = load_posts(ctx.settings.posts_dir)
    kws = _keywords(ctx)
    bad = len(errors)
    for e in errors:
        print(f"ERROR {e}")
    ids = set()
    for post in posts:
        if args.id and post.id != args.id:
            continue
        errs, warns = validate_post(post, ctx.settings.render_dir, use_ffprobe=not args.no_ffprobe,
                                    known_keywords=kws or None, check_media=not args.no_media)
        if post.id in ids:
            errs.append("duplicate id")
        ids.add(post.id)
        status = "FAIL" if errs else "ok  "
        print(f"{status} {post.id} ({post.kind})")
        for e in errs:
            print(f"     ERROR: {e}")
        for w in warns:
            print(f"     warn:  {w}")
        bad += bool(errs)
    print(f"\n{len(posts)} spec(s), {bad} with errors. Platforms enabled: "
          + (", ".join(PLATFORM_NAMES[p] for p in PLATFORMS if ctx.settings.enabled(p)) or "none"))
    return 1 if bad else 0


def cmd_plan(ctx: Ctx, args) -> int:
    posts, errors = load_posts(ctx.settings.posts_dir)
    now = ctx.now()
    plats = parse_platforms(args.platforms, ctx.settings)
    print(f"Now: {now.astimezone(IST):%Y-%m-%d %H:%M} IST   enabled: "
          + ", ".join(f"{p}{'' if ctx.settings.enabled(p) else '(off)'}" for p in plats))
    rows = []
    for post in posts:
        try:
            at = post.due_at
        except (ValueError, KeyError):
            print(f"  {post.id}: bad date/time")
            continue
        st = {p: ctx.state.data["posts"].get(post.id, {}).get(p, {}).get("status", "pending") for p in plats}
        rows.append((at, post, st))
    for at, post, st in sorted(rows, key=lambda r: r[0]):
        flag = "DUE " if at <= now else "    "
        print(f"{flag}{at:%Y-%m-%d %H:%M} {post.kind:8} {post.id:28} " + " ".join(f"{p}:{v}" for p, v in st.items()))
    for e in errors:
        print(f"ERROR {e}")
    if not rows:
        print("(no posts found in " + str(ctx.settings.posts_dir) + ")")
    return 0


def cmd_publish(ctx: Ctx, args) -> int:
    posts, _ = load_posts(ctx.settings.posts_dir)
    post = next((p for p in posts if p.id == args.id), None)
    if not post:
        print(f"no post with id {args.id} in {ctx.settings.posts_dir}")
        return 1
    errs, warns = validate_post(post, ctx.settings.render_dir, known_keywords=_keywords(ctx) or None)
    for w in warns:
        print(f"warn: {w}")
    if errs:
        print("NOT publishing, validation failed:\n  " + "\n  ".join(errs))
        ctx.state.add_failure("spec", f"{post.id}: {'; '.join(errs)}", post.id, "publish")
        return 1
    res = publish_post(ctx, post, parse_platforms(args.platforms, ctx.settings))
    _print_results(post.id, res)
    return 1 if any(v.startswith(("FAILED", "RETRY", "UNCERTAIN")) for v in res.values()) else 0


def _print_results(pid, res):
    for p, v in res.items():
        print(f"  {pid} -> {PLATFORM_NAMES[p]}: {v}")


def cmd_run_due(ctx: Ctx, args) -> int:
    rep = run_due(ctx, parse_platforms(args.platforms, ctx.settings), _keywords(ctx) or None)
    if not rep["published"] and not rep["errors"]:
        print("nothing due")
    for pid, res in rep["published"].items():
        _print_results(pid, res)
    for e in rep["errors"]:
        print(f"ERROR {e}")
    for m in rep["missed"]:
        print(f"MISSED {m}")
    failed = any(v.startswith(("FAILED", "RETRY", "UNCERTAIN")) for r in rep["published"].values() for v in r.values())
    return 1 if failed or rep["errors"] else 0


def cmd_comments(ctx: Ctx, args) -> int:
    rep = run_comments(ctx)
    print(json.dumps(rep, indent=2, ensure_ascii=False))
    for e in rep["errors"]:
        ctx.state.add_failure("ig-comments", e, None, "comments")
    return 1 if rep["errors"] else 0


def cmd_refresh(ctx: Ctx, args) -> int:
    for line in refresh_tokens(ctx):
        print(line)
    return 0


def cmd_health(ctx: Ctx, args) -> int:
    rep = collect(ctx)
    text = format_health(rep)
    print(text)
    if ctx.live and not args.no_send:
        send_alert(ctx, text)
    ctx.state.save()
    return 2 if overall(rep) == "FAIL" else 0


def cmd_prepare(ctx: Ctx, args) -> int:
    posts, _ = load_posts(ctx.settings.posts_dir)
    sel = [p for p in posts if not args.id or p.id == args.id]
    for p in sel:
        made = convert_pngs_to_jpeg(ctx.settings.render_dir, p)
        print(f"{p.id}: {len(made)} JPEG(s) created")
    return 0


COMMANDS = {
    "validate": cmd_validate, "plan": cmd_plan, "publish": cmd_publish, "run-due": cmd_run_due,
    "comments": cmd_comments, "refresh-tokens": cmd_refresh, "health": cmd_health, "prepare-media": cmd_prepare,
}


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="python -m fsc_auto", description=__doc__)
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--live", action="store_true", help="make REAL API calls and save state (default: dry-run)")
    common.add_argument("--settings", help="path to settings.json")
    sub = ap.add_subparsers(dest="cmd", required=True)
    v = sub.add_parser("validate", parents=[common], help="check specs and media")
    v.add_argument("--id")
    v.add_argument("--no-ffprobe", action="store_true")
    v.add_argument("--no-media", action="store_true", help="check specs only")
    pl = sub.add_parser("plan", parents=[common], help="show schedule and per-platform status")
    pl.add_argument("--platforms")
    pu = sub.add_parser("publish", parents=[common], help="publish one post now")
    pu.add_argument("--id", required=True)
    pu.add_argument("--platforms", help="comma list: ig,fb,threads,bsky,tg")
    rd = sub.add_parser("run-due", parents=[common], help="publish everything due (IST) and not yet posted")
    rd.add_argument("--platforms")
    sub.add_parser("comments", parents=[common], help="reply to IG comments and send keyword DMs")
    sub.add_parser("refresh-tokens", parents=[common], help="inspect/refresh long-lived tokens, record expiry")
    h = sub.add_parser("health", parents=[common], help="health report (sent to Telegram alert chat with --live)")
    h.add_argument("--no-send", action="store_true")
    pm = sub.add_parser("prepare-media", parents=[common], help="convert PNG slides to JPEG (Instagram needs JPEG)")
    pm.add_argument("--id")
    return ap


def main(argv: list[str] | None = None, *, session=None, sleep=None, now=None, settings=None) -> int:
    load_dotenv_if_present()
    args = build_parser().parse_args(argv)
    settings = settings or load_settings(args.settings)
    ctx = build_ctx(settings, live=args.live, session=session, sleep=sleep, now=now)
    print(f"== fsc_auto {args.cmd} ({'LIVE' if args.live else 'DRY-RUN: no network calls, no state saved'}) ==")
    try:
        code = COMMANDS[args.cmd](ctx, args)
        ctx.state.add_run(args.cmd, code == 0)
        if not args.live:
            print(f"\n[dry-run] {len(ctx.http.calls)} API call(s) simulated. Re-run with --live to do it for real.")
        return code
    except SystemExit:
        raise
    except Exception as e:  # fail loudly: record + alert
        msg = f"fsc_auto {args.cmd} CRASHED: {type(e).__name__}: {redact(str(e))}"
        print(msg, file=sys.stderr)
        traceback.print_exc()
        try:
            ctx.state.add_failure("system", msg, None, args.cmd)
            ctx.state.add_run(args.cmd, False, msg)
            if args.live:
                send_alert(ctx, "[FAIL] " + msg + "\nSee docs/RUNBOOK.md")
        except Exception:
            pass
        return 3


__all__ = ["main", "due_posts"]
