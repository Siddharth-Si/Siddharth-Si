"""Instagram comment bot.

For recent media: fetch comments, skip own/spam/abuse/handled, reply publicly with a
rotating template (a template is never reused on the same post), and if the comment
contains a CTA keyword send ONE private reply (recipient.comment_id) with the DM text and
link, only within 7 days of the comment. Every handled comment id is stored in state
BEFORE the next action, so nothing is ever double-sent; a DM interrupted mid-call is
parked as `dm_pending` and never retried automatically."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from .context import Ctx
from .http import ApiError, redact
from .keywords import (classify_comment, is_spam_or_abuse, link_for, load_dm_messages, load_links,
                       load_reply_templates, match_keyword)
from .specs import load_posts
from .state import utcnow_iso


def _parse_ts(ts: str | None) -> datetime | None:
    if not ts:
        return None
    try:
        return datetime.strptime(ts, "%Y-%m-%dT%H:%M:%S%z")
    except ValueError:
        try:
            return datetime.fromisoformat(ts.replace("Z", "+00:00"))
        except ValueError:
            return None


class CommentBot:
    def __init__(self, ctx: Ctx):
        self.ctx = ctx
        s = ctx.settings
        self.cfg = s.get("comments", {})
        self.ig_id = s.secret("IG_USER_ID")
        self.token = s.secret("IG_ACCESS_TOKEN")
        self.base = s.graph_base
        self.templates = load_reply_templates(s.content_dir / "comment-replies.json")
        self.dms = load_dm_messages(s.content_dir / "dm-messages.json")
        self.links = load_links(s.links_file)
        posts, _ = load_posts(s.posts_dir)
        self.cta_by_post = {p.id: (p.spec.get("cta_keyword") or "").upper() or None for p in posts}
        self.title_by_post = {p.id: p.spec.get("title", "") for p in posts}
        self.c = ctx.state.data["comments"]
        self.report = {"replied": 0, "dms": 0, "skipped": 0, "errors": [], "notes": []}

    def api(self, method, path, **kw):
        return self.ctx.http.request(method, f"{self.base}/{path}", platform="ig-comments",
                                     headers={"Authorization": f"Bearer {self.token}"}, **kw)

    # ---------- template rotation ----------
    def pick_template(self, media_id: str, group: str, fill: dict) -> str | None:
        """Rotate through the group's templates; a template is never reused on the same post."""
        templates = self.templates.get(group) or []
        if not templates:
            return None
        rot = self.c["rotation"] if isinstance(self.c["rotation"], dict) else {}
        self.c["rotation"] = rot
        used = set(self.c["used_per_media"].get(media_id, []))
        n = len(templates)
        for i in range(n):
            idx = (rot.get(group, 0) + i) % n
            key = f"{group}:{idx}"
            if key not in used:
                rot[group] = (idx + 1) % n
                self.c["used_per_media"].setdefault(media_id, []).append(key)
                text = templates[idx]
                for k, v in fill.items():
                    text = text.replace("{" + k + "}", v)
                return " ".join(text.split(" ")).strip()
        return None  # every template already used on this post -> stay silent rather than duplicate

    # ---------- main ----------
    def run(self) -> dict:
        st = self.ctx.state
        now = self.ctx.now()
        max_replies = self.cfg.get("max_replies_per_run", 20)
        max_dms = self.cfg.get("max_dms_per_run", 20)
        delay = self.cfg.get("delay_between_actions_s", 3)
        window = timedelta(days=self.cfg.get("private_reply_window_days", 7))
        max_age = timedelta(days=self.cfg.get("media_max_age_days", 30))
        if not self.templates:
            self.report["notes"].append("no comment-replies.json templates; public replies disabled")
        try:
            me = self.api("GET", self.ig_id, params={"fields": "username"})
            own = (me.get("username") or "").lower()
            media = self.api("GET", f"{self.ig_id}/media",
                             params={"fields": "id,timestamp,caption", "limit": self.cfg.get("media_lookback", 12)}).get("data") or []
        except ApiError as e:
            self.report["errors"].append(f"cannot list media: {redact(str(e))}")
            return self.report
        for m in media:
            mts = _parse_ts(m.get("timestamp"))
            if mts and now - mts > max_age:
                continue
            post_id = st.data["media_index"].get(m["id"])
            preferred = self.cta_by_post.get(post_id) if post_id else None
            try:
                comments = self.api("GET", f"{m['id']}/comments",
                                    params={"fields": "id,text,timestamp,username,from", "limit": 50}).get("data") or []
            except ApiError as e:
                self.report["errors"].append(f"comments for {m['id']}: {redact(str(e))}")
                if e.is_rate_limit:
                    break
                continue
            for c in comments:
                cid = c.get("id")
                if not cid or cid in self.c["skipped"]:
                    continue
                kw = match_keyword(c.get("text", ""), list(self.dms.keys()), preferred)
                need_dm = bool(kw) and not any(cid in self.c[k] for k in ("dm_sent", "dm_pending", "dm_skipped"))
                need_reply = cid not in self.c["replied"]
                if not need_dm and not need_reply:
                    continue
                user = (c.get("username") or (c.get("from") or {}).get("username") or "").lower()
                if own and user == own:
                    self.c["skipped"][cid] = "own"
                    continue
                reason = is_spam_or_abuse(c.get("text", ""), self.cfg.get("spam_words", []),
                                          self.cfg.get("abuse_words", []), self.cfg.get("max_mentions", 3))
                if reason:
                    self.c["skipped"][cid] = reason
                    self.report["skipped"] += 1
                    st.save()
                    continue
                if self.report["replied"] >= max_replies and self.report["dms"] >= max_dms:
                    self.report["notes"].append("per-run limits reached; remaining comments next run")
                    st.save()
                    return self.report
                try:
                    self.handle(c, m["id"], kw if need_dm else None, need_reply, user, now, window,
                                max_replies, max_dms, delay, kw, self.title_by_post.get(post_id, ""))
                except ApiError as e:
                    self.report["errors"].append(f"comment {cid}: {redact(str(e))}")
                    if e.is_rate_limit:
                        self.report["notes"].append("rate limited; stopping this run")
                        st.save()
                        return self.report
        st.save()
        return self.report

    def handle(self, c, media_id, kw, need_reply, user, now, window, max_replies, max_dms, delay,
               matched_kw=None, topic=""):
        st = self.ctx.state
        cid = c["id"]
        # 1) private reply (DM) - at most once per comment, within the window
        if kw and self.report["dms"] < max_dms:
            cts = _parse_ts(c.get("timestamp"))
            link = link_for(kw, self.links)
            if cts and now - cts > window:
                self.c["dm_skipped"][cid] = "older-than-window"
                self.report["notes"].append(f"{cid}: keyword {kw} but comment older than 7 days; no DM")
            elif not link:
                self.report["errors"].append(f"no real link configured for {kw} in config/links.json; DM not sent")
            else:
                text = (self.dms[kw].replace("{LINK}", link).replace("{link}", link)
                        .replace("{NAME}", user or "there").replace("{KEYWORD}", kw))
                self.c["dm_pending"][cid] = utcnow_iso()
                st.save()  # park first: a crash after the send can never cause a second DM
                self.api("POST", f"{self.ig_id}/messages",
                         json_body={"recipient": {"comment_id": cid}, "message": {"text": text[:1000]}})
                self.c["dm_pending"].pop(cid, None)
                self.c["dm_sent"][cid] = {"at": utcnow_iso(), "keyword": kw, "media_id": media_id}
                self.report["dms"] += 1
                st.save()
                self.ctx.sleep(delay)
        # 2) public reply
        if need_reply and self.report["replied"] < max_replies:
            group = classify_comment(c.get("text", ""), cid in self.c["dm_sent"], self.templates)
            fill = {"NAME": user or "friend", "username": f"@{user}" if user else "", "KEYWORD": matched_kw or "",
                    "TOPIC": topic or "this"}
            msg = self.pick_template(media_id, group, fill) if group else None
            if msg:
                self.c["replied"][cid] = utcnow_iso()
                st.save()
                self.api("POST", f"{cid}/replies", data={"message": msg})
                self.report["replied"] += 1
                self.ctx.sleep(delay)
            else:
                self.c["replied"][cid] = "none:no-unused-template"
            st.save()


def run_comments(ctx: Ctx) -> dict:
    if ctx.settings.missing_creds("ig"):
        return {"replied": 0, "dms": 0, "skipped": 0, "errors": [],
                "notes": [f"Instagram credentials missing ({', '.join(ctx.settings.missing_creds('ig'))}); comments skipped"]}
    return CommentBot(ctx).run()


def _now_utc() -> datetime:  # pragma: no cover
    return datetime.now(timezone.utc)
