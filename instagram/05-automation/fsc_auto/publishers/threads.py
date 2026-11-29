"""Threads API (graph.threads.net/v1.0): text (hook + key points, <=500 chars)
with a carousel of slides (2-20 items supported), a single image, or the reel video."""
from __future__ import annotations

from ..specs import threads_text
from .base import Publisher


class ThreadsPublisher(Publisher):
    key = "threads"
    needs_public_urls = True

    def __init__(self, ctx):
        super().__init__(ctx)
        self.uid = self.s.secret("THREADS_USER_ID")
        self.token = self.s.secret("THREADS_ACCESS_TOKEN")
        self.base = self.s.threads_base
        self.cfg = self.s.get("threads", {})

    def api(self, method, path, **kw):
        return self.http.request(method, f"{self.base}/{path}", platform="threads",
                                 headers={"Authorization": f"Bearer {self.token}"}, **kw)

    def wait_ready(self, cid: str) -> None:
        for _ in range(self.cfg.get("poll_max_tries", 24)):
            r = self.api("GET", cid, params={"fields": "status,error_message"})
            st = str(r.get("status") or "").upper()
            if st in ("FINISHED", "PUBLISHED"):
                return
            if st in ("ERROR", "EXPIRED"):
                raise RuntimeError(f"Threads container {cid} {st}: {r.get('error_message')}")
            self.ctx.sleep(self.cfg.get("poll_interval_s", 5))
        raise RuntimeError(f"Threads container {cid} not ready in time")

    def publish(self, post, media, entry, checkpoint) -> dict:
        text = threads_text(post, self.cfg.get("max_chars", 500))
        path = f"{self.uid}/threads"
        if post.kind == "reel":
            cid = self.api("POST", path, data={"media_type": "VIDEO", "video_url": self.public_url(media.video),
                                               "text": text})["id"]
        elif self.cfg.get("use_carousel", True) and len(media.images) >= 2:
            alts = post.alt_texts(len(media.images))
            kids = []
            for img, alt in zip(media.images[:20], alts):
                d = {"media_type": "IMAGE", "image_url": self.public_url(img), "is_carousel_item": "true"}
                if alt:
                    d["alt_text"] = alt[:1000]
                kids.append(self.api("POST", path, data=d)["id"])
            for k in kids:
                self.wait_ready(k)
            cid = self.api("POST", path, data={"media_type": "CAROUSEL", "children": ",".join(kids), "text": text})["id"]
        else:
            cid = self.api("POST", path, data={"media_type": "IMAGE", "image_url": self.public_url(media.images[0]),
                                               "text": text})["id"]
        checkpoint(creation_id=cid)
        self.wait_ready(cid)
        tid = self.api("POST", f"{self.uid}/threads_publish", data={"creation_id": cid})["id"]
        return {"creation_id": cid, "thread_id": tid}
