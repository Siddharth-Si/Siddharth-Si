"""Facebook Page publishing (Graph API).

Carousel equivalent: upload each slide as an unpublished photo, then one /feed post
with attached_media[] (a multi-photo post).
Reel: /video_reels upload_phase=start -> rupload.facebook.com hosted-file upload (file_url)
-> upload_phase=finish with video_state=PUBLISHED."""
from __future__ import annotations

import json

from ..http import ApiError
from .base import Publisher


class FacebookPublisher(Publisher):
    key = "fb"
    needs_public_urls = True

    def __init__(self, ctx):
        super().__init__(ctx)
        self.page_id = self.s.secret("FB_PAGE_ID")
        self.token = self.s.secret("FB_PAGE_ACCESS_TOKEN")
        self.base = self.s.graph_base

    def api(self, method, path, **kw):
        return self.http.request(method, f"{self.base}/{path}", platform="fb",
                                 headers={"Authorization": f"Bearer {self.token}"}, **kw)

    def publish(self, post, media, entry, checkpoint) -> dict:
        if post.kind == "carousel":
            photo_ids = []
            for img in media.images:
                r = self.api("POST", f"{self.page_id}/photos", data={"url": self.public_url(img), "published": "false"})
                photo_ids.append(r["id"])
            data = {"message": post.final_caption()}
            for i, pid in enumerate(photo_ids):
                data[f"attached_media[{i}]"] = json.dumps({"media_fbid": pid})
            r = self.api("POST", f"{self.page_id}/feed", data=data)
            return {"post_id": r.get("id"), "photo_ids": photo_ids}

        # ---- Page Reel ----
        video_url = self.public_url(media.video)
        start = self.api("POST", f"{self.page_id}/video_reels", data={"upload_phase": "start"})
        video_id = start["video_id"]
        checkpoint(video_id=video_id)
        ver = self.s.get("api_versions.graph")
        self.http.request("POST", f"{self.s.get('endpoints.rupload')}/{ver}/{video_id}", platform="fb",
                          headers={"Authorization": f"OAuth {self.token}", "file_url": video_url})
        fin = self.api("POST", f"{self.page_id}/video_reels", params={
            "upload_phase": "finish", "video_id": video_id, "video_state": "PUBLISHED",
            "description": post.final_caption(),
        })
        if fin.get("success") is False:
            raise RuntimeError(f"FB reel finish failed: {fin}")
        # Processing is async; peek at status but don't fail the post on a slow encode.
        for _ in range(3):
            try:
                st = self.api("GET", video_id, params={"fields": "status"}).get("status") or {}
            except ApiError:
                break
            if isinstance(st, dict) and st.get("video_status") == "error":
                raise RuntimeError(f"FB reel processing error: {st}")
            if not isinstance(st, dict) or st.get("video_status") in ("ready", "published", None):
                break
            self.ctx.sleep(10)
        return {"video_id": video_id, "post_id": fin.get("post_id") or video_id}
