import itertools
import json

from conftest import FakeSession

from fsc_auto.runner import publish_post
from fsc_auto.specs import load_posts

IG = "17841400000000000"


def ig_session(status_seq=None):
    s = FakeSession()
    ids = itertools.count(1)
    s.media_posts = []

    def create(method, url, kw):
        d = kw["data"]
        s.media_posts.append(d)
        if d.get("media_type") == "CAROUSEL":
            return {"id": "parent-1"}
        if d.get("media_type") == "REELS":
            return {"id": "reel-c1"}
        return {"id": f"child-{next(ids)}"}

    seq = iter(status_seq or [])

    def status(method, url, kw):
        return {"status_code": next(seq, "FINISHED")}

    s.add("GET", r"/content_publishing_limit", {"data": [{"config": {"quota_total": 100}, "quota_usage": 2}]})
    s.add("POST", rf"/{IG}/media$", create)
    s.add("POST", rf"/{IG}/media_publish$", {"id": "ig-media-1"})
    s.add("GET", r"/v26\.0/(child-\d+|parent-1|reel-c1)$", status)
    s.add("GET", r"/v26\.0/ig-media-1$", {"permalink": "https://www.instagram.com/p/abc/"})
    s.add("HEAD", r"raw\.githubusercontent\.com", {})
    return s


def get_post(pid):
    from conftest import FIX
    posts, _ = load_posts(FIX / "content" / "posts")
    return next(p for p in posts if p.id == pid)


def seq(session):
    out = []
    for c in session.calls:
        u = c["url"].split("/v26.0/")[-1] if "/v26.0/" in c["url"] else c["url"]
        out.append(f"{c['method']} {u}")
    return out


def test_ig_carousel_call_sequence(mkctx):
    s = ig_session()
    ctx = mkctx(session=s)
    res = publish_post(ctx, get_post("fsc-001-carousel"), ["ig"])
    assert res["ig"].startswith("published"), res
    calls = [c for c in seq(s) if not c.startswith("HEAD")]
    assert calls == [
        f"GET {IG}/content_publishing_limit",
        f"POST {IG}/media", f"POST {IG}/media", f"POST {IG}/media",
        "GET child-1", "GET child-2", "GET child-3",
        f"POST {IG}/media",
        "GET parent-1",
        f"POST {IG}/media_publish",
        "GET ig-media-1",
    ]
    kids, parent = s.media_posts[:3], s.media_posts[3]
    assert all(k["is_carousel_item"] == "true" and k["image_url"].startswith(
        "https://raw.githubusercontent.com/fsc/fsc-media/main/media/fsc-001-carousel/slide-0") for k in kids)
    assert parent["media_type"] == "CAROUSEL" and parent["children"] == "child-1,child-2,child-3"
    assert parent["is_ai_generated"] == "true"
    assert "#budgeting" in parent["caption"] and parent["caption"].count("#firstsalary") == 1
    publish_call = [c for c in s.calls if c["url"].endswith("media_publish")][0]
    assert publish_call["data"] == {"creation_id": "parent-1"}
    assert publish_call["headers"]["Authorization"] == "Bearer ig-test-token"
    assert sum(c["method"] == "HEAD" for c in s.calls) == 3  # public URL check per slide
    e = ctx.state.data["posts"]["fsc-001-carousel"]["ig"]
    assert e["status"] == "published" and e["media_id"] == "ig-media-1"
    assert ctx.state.data["media_index"]["ig-media-1"] == "fsc-001-carousel"


def test_ig_reel_call_sequence_with_trial_and_polling(mkctx):
    s = ig_session(status_seq=["IN_PROGRESS", "IN_PROGRESS", "FINISHED"])
    ctx = mkctx(session=s)
    res = publish_post(ctx, get_post("fsc-002-reel"), ["ig"])
    assert res["ig"].startswith("published"), res
    calls = [c for c in seq(s) if not c.startswith("HEAD")]
    assert calls == [
        f"GET {IG}/content_publishing_limit",
        f"POST {IG}/media",
        "GET reel-c1", "GET reel-c1", "GET reel-c1",
        f"POST {IG}/media_publish",
        "GET ig-media-1",
    ]
    d = s.media_posts[0]
    assert d["media_type"] == "REELS" and d["share_to_feed"] == "true"
    assert d["video_url"].endswith("/fsc-002-reel/reel.mp4") and d["cover_url"].endswith("/fsc-002-reel/cover.jpg")
    assert json.loads(d["trial_params"]) == {"graduation_strategy": "SS_PERFORMANCE"}
    assert d["is_ai_generated"] == "true"
    assert "audio_configuration" not in d  # audio disabled by default -> no audio
    assert ctx.sleeps == [15, 15]


def test_ig_retry_does_not_repost_published_container(mkctx):
    s = ig_session()
    s.add("GET", r"/v26\.0/parent-9$", {"status_code": "PUBLISHED"})
    post = get_post("fsc-001-carousel")
    s.add("GET", rf"/{IG}/media$", {"data": [{"id": "ig-media-7", "caption": post.final_caption(), "permalink": "x"}]})
    ctx = mkctx(session=s)
    ctx.state.mark(post.id, "ig", "retry", creation_id="parent-9", attempts=1)
    res = publish_post(ctx, post, ["ig"])
    assert res["ig"].startswith("published")
    assert not any(c["url"].endswith("media_publish") for c in s.calls)
    assert not any(c["method"] == "POST" for c in s.calls)
    assert ctx.state.data["posts"][post.id]["ig"]["media_id"] == "ig-media-7"


def test_ig_quota_exhausted_fails_without_creating(mkctx):
    s = ig_session()
    s.add("GET", r"/content_publishing_limit", {"data": [{"config": {"quota_total": 100}, "quota_usage": 100}]})
    ctx = mkctx(session=s)
    res = publish_post(ctx, get_post("fsc-001-carousel"), ["ig"])
    assert res["ig"].startswith("RETRY") and "content_publishing_limit" in res["ig"]
    assert not s.posts()
    assert ctx.state.data["failures"][-1]["platform"] == "ig"
