import json
from datetime import datetime

import requests
from conftest import ALL_CREDS, FIX, NOW, FakeSession, make_env

from fsc_auto import cli
from fsc_auto.config import load_settings
from fsc_auto.health import collect, format_health, overall
from fsc_auto.runner import publish_post, run_due
from fsc_auto.specs import IST, Post, load_posts, threads_text, validate_post


def everything_session():
    """Fake every platform's happy path."""
    s = FakeSession()
    s.add("HEAD", r".", {})
    s.add("GET", r"content_publishing_limit", {"data": [{"config": {"quota_total": 100}, "quota_usage": 0}]})
    s.add("POST", r"graph\.facebook\.com/v26\.0/\d+/media$", {"id": "c1"})
    s.add("POST", r"media_publish$", {"id": "igm1"})
    s.add("GET", r"graph\.facebook\.com/v26\.0/[a-z0-9-]+$", {"status_code": "FINISHED", "permalink": "p"})
    s.add("POST", r"/photos$", {"id": "ph1"})
    s.add("POST", r"/feed$", {"id": "page_post_1"})
    s.add("POST", r"/video_reels$", lambda m, u, kw: {"video_id": "v1", "upload_url": "x"} if (kw.get("data") or {}).get("upload_phase") == "start" else {"success": True, "post_id": "fbreel1"})
    s.add("POST", r"rupload\.facebook\.com", {"success": True})
    s.add("GET", r"graph\.facebook\.com/v26\.0/v1$", {"status": {"video_status": "ready"}})
    s.add("POST", r"graph\.threads\.net/v1\.0/\d+/threads$", {"id": "tc1"})
    s.add("GET", r"graph\.threads\.net/v1\.0/tc1$", {"status": "FINISHED"})
    s.add("POST", r"threads_publish$", {"id": "th1"})
    s.add("POST", r"createSession$", {"accessJwt": "jwt", "did": "did:plc:x"})
    s.add("POST", r"uploadBlob$", {"blob": {"$type": "blob", "ref": {"$link": "b"}, "mimeType": "image/jpeg", "size": 9}})
    s.add("POST", r"createRecord$", {"uri": "at://x/app.bsky.feed.post/1", "cid": "c"})
    s.add("POST", r"sendMediaGroup$", {"ok": True, "result": [{"message_id": 1}, {"message_id": 2}]})
    s.add("POST", r"sendVideo$", {"ok": True, "result": {"message_id": 3}})
    s.add("POST", r"sendMessage$", {"ok": True, "result": {"message_id": 4}})
    return s


def test_run_due_publishes_all_platforms_and_dedupes(mkctx):
    s = everything_session()
    ctx = mkctx(session=s)
    rep = run_due(ctx, ["ig", "fb", "threads", "bsky", "tg"])
    assert set(rep["published"]) == {"fsc-001-carousel", "fsc-002-reel"}, rep
    for pid, res in rep["published"].items():
        assert all(v.startswith("published") for v in res.values()), (pid, res)
    n_posts = len(s.posts())
    # Telegram carousel = one sendMediaGroup with 3 attached files, caption on first only
    mg = [c for c in s.calls if c["url"].endswith("sendMediaGroup")][0]
    media = json.loads(mg["data"]["media"])
    assert len(media) == 3 and "caption" in media[0] and "caption" not in media[1]
    assert set(mg["files"]) == {"p0", "p1", "p2"}
    # FB carousel = 3 unpublished photos + one feed post with attached_media
    feed = [c for c in s.calls if c["url"].endswith("/feed")][0]["data"]
    assert json.loads(feed["attached_media[2]"]) == {"media_fbid": "ph1"}
    # Bluesky: hashtag facets + images embed
    rec = [c for c in s.calls if c["url"].endswith("createRecord")][0]["json"]["record"]
    assert rec["embed"]["$type"] == "app.bsky.embed.images" and len(rec["text"]) <= 300
    # second run: nothing new is posted
    rep2 = run_due(ctx, ["ig", "fb", "threads", "bsky", "tg"])
    assert rep2["published"] == {}
    assert len(s.posts()) == n_posts
    # state persisted to disk
    saved = json.loads(ctx.state.path.read_text())
    assert saved["posts"]["fsc-002-reel"]["tg"]["status"] == "published"


def test_not_due_yet_is_not_published(mkctx):
    s = everything_session()
    ctx = mkctx(session=s, now=datetime(2026, 12, 1, 18, 59, tzinfo=IST))
    rep = run_due(ctx, ["tg"])
    assert rep["published"] == {} and not s.calls


def test_interrupted_non_ig_publish_becomes_uncertain_not_reposted(mkctx):
    s = everything_session()
    ctx = mkctx(session=s)
    ctx.state.mark("fsc-001-carousel", "tg", "publishing", attempts=1)
    post = next(p for p in load_posts(FIX / "content" / "posts")[0] if p.id == "fsc-001-carousel")
    res = publish_post(ctx, post, ["tg"])
    assert res["tg"].startswith("UNCERTAIN") and not s.calls


def test_dry_run_makes_no_http(tmp_path, monkeypatch):
    def boom(*a, **k):
        raise AssertionError("network call in dry-run!")
    monkeypatch.setattr(requests.Session, "request", boom)
    monkeypatch.setattr(requests, "request", boom)
    settings = load_settings(environ=make_env(tmp_path))
    for argv in (["run-due"], ["publish", "--id", "fsc-002-reel"], ["comments"], ["health"], ["refresh-tokens"]):
        code = cli.main(argv, settings=settings, now=lambda: NOW)
        assert code == 0, argv
    assert not (tmp_path / "state.json").exists()  # dry-run never saves state


def test_skip_platform_without_creds(mkctx):
    creds = {k: v for k, v in ALL_CREDS.items() if k.startswith(("TELEGRAM", "MEDIA"))}
    s = everything_session()
    ctx = mkctx(session=s, creds=creds)
    post = next(p for p in load_posts(FIX / "content" / "posts")[0] if p.id == "fsc-001-carousel")
    res = publish_post(ctx, post, ["ig", "fb", "threads", "bsky", "tg"])
    assert res["ig"].startswith("skipped (no credentials: IG_USER_ID, IG_ACCESS_TOKEN")
    assert res["bsky"].startswith("skipped") and res["tg"].startswith("published")
    assert all("telegram" in c["url"] for c in s.calls)


def test_placeholder_values_count_as_missing(settings_for):
    s = settings_for({**ALL_CREDS, "IG_ACCESS_TOKEN": "YOUR_TOKEN_HERE", "FB_PAGE_ID": ""})
    assert not s.enabled("ig") and not s.enabled("fb") and s.enabled("tg")


def _spec(**kw):
    base = {"id": "x", "date": "2026-12-01", "post_time_ist": "10:00", "kind": "carousel", "caption": "hi",
            "hashtags": ["#a"], "alt_text": "alt"}
    base.update(kw)
    return Post(base)


def test_caption_validation():
    out = FIX / "out"
    errs, _ = validate_post(_spec(caption="x" * 2201), out, check_media=False)
    assert any("2200" in e for e in errs)
    errs, _ = validate_post(_spec(caption="x" * 2190, hashtags=["#abcdef", "#ghijkl"]), out, check_media=False)
    assert any("2200" in e for e in errs), "hashtags appended must count toward the limit"
    errs, _ = validate_post(_spec(hashtags=[f"#t{i}" for i in range(31)]), out, check_media=False)
    assert any("hashtags" in e for e in errs)
    errs, _ = validate_post(_spec(caption="ok #a #b", hashtags=["a", "#c"]), out, check_media=False)
    assert errs == []
    errs, _ = validate_post(_spec(kind="story"), out, check_media=False)
    assert any("kind" in e for e in errs)
    errs, _ = validate_post(_spec(post_time_ist="25:99"), out, check_media=False)
    assert any("post_time" in e for e in errs)
    errs, _ = validate_post(_spec(id="missing-media"), out)
    assert any("need 2-10" in e for e in errs)


def test_fixture_specs_validate_with_ffprobe():
    posts, errors = load_posts(FIX / "content" / "posts")
    assert not errors and len(posts) == 2
    for p in posts:
        errs, warns = validate_post(p, FIX / "out", known_keywords={"GUIDE", "SIP"})
        assert errs == [], (p.id, errs)


def test_threads_text_limit():
    p = _spec(caption="Hook line here\nmore", cta_keyword="GUIDE",
              slides=[{"headline": "point " * 30} for _ in range(10)])
    t = threads_text(p, 500)
    assert len(t) <= 500 and t.startswith("Hook line here") and "GUIDE" in t


def test_health_message_formatting(mkctx):
    ctx = mkctx(live=False)
    ctx.state.data["last_success"]["ig"] = "2026-12-02T05:00:00+00:00"
    ctx.state.data["tokens"]["THREADS_ACCESS_TOKEN"] = {"valid": True, "expires_at": "2026-12-08T00:00:00+00:00"}
    ctx.state.data["tokens"]["IG_ACCESS_TOKEN"] = {"valid": True, "expires_at": "never"}
    ctx.state.data["failures"].append({"at": "2026-12-02T06:00:00+00:00", "platform": "fb", "post_id": "fsc-002-reel",
                                       "command": "run-due", "error": "HTTP 500 boom"})
    ctx.state.data["posts"]["fsc-002-reel"] = {"fb": {"status": "uncertain", "last_error": "interrupted"}}
    rep = collect(ctx, remote=False)
    text = format_health(rep)
    assert text.startswith("[WARN] First Salary Club health - 02 Dec 2026 13:00 IST (DRY-RUN)")
    assert "Instagram: credentials present" in text and "last post 2h ago" in text
    assert "THREADS_ACCESS_TOKEN: expires 2026-12-08 (5d left) - run refresh-tokens --live" in text
    assert "IG_ACCESS_TOKEN: never expires" in text
    assert "fb/fsc-002-reel: HTTP 500 boom" in text
    assert "fsc-002-reel/fb: uncertain" in text
    assert "docs/RUNBOOK.md" in text
    assert overall(rep) == "WARN"


def test_health_live_sends_telegram_alert_and_flags_bad_token(mkctx, tmp_path):
    s = everything_session()
    s.add("GET", r"graph\.facebook\.com/v26\.0/17841400000000000$",
          lambda m, u, kw: __import__("conftest").FakeResp(400, {"error": {"code": 190, "message": "Session has expired"}}))
    s.add("GET", r"debug_token", {"data": {"is_valid": True, "type": "PAGE", "expires_at": 0}})
    s.add("GET", r"/v26\.0/100000000000001$", {"name": "First Salary Club"})
    s.add("GET", r"/me$", {"username": "fsc"})
    s.add("GET", r"/getMe$", {"ok": True, "result": {"username": "fsc_bot"}})
    settings = load_settings(environ=make_env(tmp_path))
    code = cli.main(["health", "--live"], settings=settings, session=s, now=lambda: NOW, sleep=lambda x: None)
    assert code == 2
    msg = [c for c in s.calls if c["url"].endswith("sendMessage")]
    assert len(msg) == 1 and msg[0]["data"]["chat_id"] == "999"
    assert "TOKEN INVALID/EXPIRED" in msg[0]["data"]["text"]
    assert "ig-test-token" not in msg[0]["data"]["text"]
