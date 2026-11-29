from datetime import timedelta

import pytest
from conftest import NOW, FakeSession

from fsc_auto.comments import run_comments
from fsc_auto.keywords import is_spam_or_abuse, match_keyword

IG = "17841400000000000"


def ts(dt):
    return dt.astimezone().strftime("%Y-%m-%dT%H:%M:%S%z")


def comment_session(comments):
    s = FakeSession()
    s.add("GET", rf"/v26\.0/{IG}$", {"username": "firstsalaryclub"})
    s.add("GET", rf"/{IG}/media$", {"data": [{"id": "m1", "timestamp": ts(NOW - timedelta(days=1))}]})
    s.add("GET", r"/m1/comments$", {"data": comments})
    s.add("POST", rf"/{IG}/messages$", {"recipient_id": "u1", "message_id": "mid"})
    s.add("POST", r"/replies$", {"id": "reply-id"})
    return s


def test_private_reply_sent_only_once_per_comment(mkctx):
    comments = [{"id": "c1", "text": "Guide🔥🔥 please", "username": "riya", "timestamp": ts(NOW - timedelta(hours=3))}]
    s = comment_session(comments)
    ctx = mkctx(session=s)
    r1 = run_comments(ctx)
    assert r1["dms"] == 1 and r1["replied"] == 1, r1
    dm = [c for c in s.calls if c["url"].endswith("/messages")]
    assert len(dm) == 1
    body = dm[0]["json"]
    assert body["recipient"] == {"comment_id": "c1"}
    assert body["message"]["text"] == "Hey riya! Here's the free First Salary budget sheet: https://example.com/guide"
    pub = [c for c in s.calls if c["url"].endswith("/replies")][0]["data"]["message"]
    assert pub == "Sent to your DMs, riya! 📩"  # keyword_request group only because the DM went out
    # second run (same process) and third run (reloaded state from disk): nothing re-sent
    run_comments(ctx)
    from fsc_auto.state import State
    ctx.state = State(ctx.state.path, live=True)
    r3 = run_comments(ctx)
    assert r3["dms"] == 0 and r3["replied"] == 0
    assert len([c for c in s.calls if c["url"].endswith("/messages")]) == 1
    assert len([c for c in s.calls if c["url"].endswith("/replies")]) == 1


def test_no_dm_after_7_days_but_public_reply(mkctx):
    s = comment_session([{"id": "old", "text": "GUIDE", "username": "a", "timestamp": ts(NOW - timedelta(days=8))}])
    ctx = mkctx(session=s)
    r = run_comments(ctx)
    assert r["dms"] == 0 and r["replied"] == 1
    assert not any(c["url"].endswith("/messages") for c in s.calls)
    pub = [c for c in s.calls if c["url"].endswith("/replies")][0]["data"]["message"]
    assert "DM" not in pub  # never claim "sent to your DMs" when no DM was sent


def test_spam_and_own_comments_skipped_and_templates_not_duplicated(mkctx):
    comments = [
        {"id": "s1", "text": "Get free followers at bit.ly/x", "username": "bot"},
        {"id": "s2", "text": "you idiot", "username": "troll"},
        {"id": "own", "text": "thanks all", "username": "firstsalaryclub"},
    ] + [{"id": f"n{i}", "text": "so useful", "username": f"u{i}"} for i in range(6)]
    s = comment_session(comments)
    ctx = mkctx(session=s)
    r = run_comments(ctx)
    replies = [c["data"]["message"] for c in s.calls if c["url"].endswith("/replies")]
    assert r["skipped"] == 2
    assert len(replies) == 4  # 4 templates in fixture -> never reuse one on the same post
    assert len({r_.replace(r_.split("u")[0], "") for r_ in replies}) == 4
    assert replies[0] == "Thank you u0! Glad this helped 🙌"
    assert not any("/s1/" in c["url"] or "/own/" in c["url"] for c in s.calls)


def test_comment_limit_per_run(mkctx):
    comments = [{"id": f"n{i}", "text": "nice", "username": f"u{i}"} for i in range(3)]
    s = comment_session(comments)
    ctx = mkctx(session=s)
    ctx.settings.raw["comments"]["max_replies_per_run"] = 1
    ctx.settings.raw["comments"]["max_dms_per_run"] = 0
    r = run_comments(ctx)
    assert r["replied"] == 1


@pytest.mark.parametrize("text,expected", [
    ("GUIDE", "GUIDE"),
    ("guide please", "GUIDE"),
    ("Guide🔥🔥", "GUIDE"),
    ("🔥guide🙏", "GUIDE"),
    ('"GUIDE"!!', "GUIDE"),
    ("𝐆𝐔𝐈𝐃𝐄", "GUIDE"),
    ("ｇｕｉｄｅ", "GUIDE"),
    ("send me the sip info", "SIP"),
    ("guided meditation", None),
    ("misguide", None),
    ("", None),
    ("🔥🔥🔥", None),
])
def test_keyword_matching(text, expected):
    assert match_keyword(text, ["GUIDE", "SIP"]) == expected


def test_keyword_prefers_post_cta():
    assert match_keyword("guide and sip", ["GUIDE", "SIP"], preferred="SIP") == "SIP"


def test_spam_detection():
    assert is_spam_or_abuse("DM me for promo", ["dm me for promo"], []) == "spam"
    assert is_spam_or_abuse("visit www.x.in", [], []) == "link"
    assert is_spam_or_abuse("this is a scam", [], ["scam"]) == "abuse"
    assert is_spam_or_abuse("great post, scampi!", [], ["scam"]) is None
    assert is_spam_or_abuse("GUIDE 🔥", [], ["scam"]) is None


def test_question_group_and_real_content_files_load():
    from fsc_auto.keywords import classify_comment, load_dm_messages, load_reply_templates
    from conftest import ROOT
    groups = {"question": ["q"], "praise": ["p"], "keyword_request": ["k"]}
    assert classify_comment("how do I start?", False, groups) == "question"
    assert classify_comment("so true 🔥", False, groups) == "praise"
    assert classify_comment("SALARY", True, groups) == "keyword_request"
    real = ROOT.parent / "02-content"
    if (real / "comment-replies.json").exists():
        t = load_reply_templates(real / "comment-replies.json")
        assert t and "spam" not in t
    if (real / "dm-messages.json").exists():
        d = load_dm_messages(real / "dm-messages.json")
        assert d and all("{LINK}" in v for v in d.values())
