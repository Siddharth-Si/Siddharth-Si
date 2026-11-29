"""Bluesky via AT Protocol XRPC with an app password: createSession -> uploadBlob
(<= 4 images, each < ~976KB) -> createRecord(app.bsky.feed.post). Reels post the
cover image + text (native video upload needs a separate service; not used)."""
from __future__ import annotations

import mimetypes
from datetime import datetime, timezone

from ..specs import HASHTAG_RE, truncate
from .base import Publisher


def _facets_for_tags(text: str) -> list[dict]:
    facets = []
    for m in HASHTAG_RE.finditer(text):
        start = len(text[: m.start()].encode("utf-8"))
        end = len(text[: m.end()].encode("utf-8"))
        facets.append({"index": {"byteStart": start, "byteEnd": end},
                       "features": [{"$type": "app.bsky.richtext.facet#tag", "tag": m.group(1)}]})
    return facets


def bluesky_text(post, limit: int = 300) -> str:
    base = post.hook()
    pts = post.key_points()[:3]
    body = base + ("\n\n" + "\n".join(f"• {p}" for p in pts) if pts else "")
    tags = " ".join(post.hashtags[:3])
    if tags and len(body) + len(tags) + 2 <= limit:
        return f"{body}\n\n{tags}"
    if len(body) <= limit:
        return body
    return truncate(base if len(base) <= limit else body, limit)


class BlueskyPublisher(Publisher):
    key = "bsky"

    def __init__(self, ctx):
        super().__init__(ctx)
        self.pds = self.s.get("endpoints.bluesky_pds").rstrip("/")
        self.cfg = self.s.get("bluesky", {})

    def xrpc(self, method, nsid, **kw):
        return self.http.request(method, f"{self.pds}/xrpc/{nsid}", platform="bsky", **kw)

    def publish(self, post, media, entry, checkpoint) -> dict:
        sess = self.xrpc("POST", "com.atproto.server.createSession", json_body={
            "identifier": self.s.secret("BSKY_HANDLE"), "password": self.s.secret("BSKY_APP_PASSWORD")})
        jwt, did = sess["accessJwt"], sess["did"]
        auth = {"Authorization": f"Bearer {jwt}"}
        files = media.images[: self.cfg.get("max_images", 4)] if post.kind == "carousel" else [media.cover]
        alts = post.alt_texts(len(files))
        images = []
        for f, alt in zip(files, alts):
            if f is None:
                continue
            data = f.read_bytes()
            if len(data) > self.cfg.get("max_image_bytes", 976560):
                self.ctx.note(f"[bsky] {f.name} is {len(data)//1024}KB (> ~976KB limit), skipped")
                continue
            mime = mimetypes.guess_type(f.name)[0] or "image/jpeg"
            r = self.xrpc("POST", "com.atproto.repo.uploadBlob", data=data, headers={**auth, "Content-Type": mime})
            images.append({"image": r["blob"], "alt": alt[:1000]})
        text = bluesky_text(post, self.cfg.get("max_graphemes", 300))
        record = {"$type": "app.bsky.feed.post", "text": text, "langs": ["en"],
                  "createdAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")}
        facets = _facets_for_tags(text)
        if facets:
            record["facets"] = facets
        if images:
            record["embed"] = {"$type": "app.bsky.embed.images", "images": images}
        r = self.xrpc("POST", "com.atproto.repo.createRecord", headers=auth,
                      json_body={"repo": did, "collection": "app.bsky.feed.post", "record": record})
        return {"uri": r.get("uri"), "cid": r.get("cid")}
