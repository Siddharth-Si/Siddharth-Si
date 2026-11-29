"""Post spec loading, media discovery, caption composition and validation."""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path

IST = timezone(timedelta(hours=5, minutes=30), "IST")  # India has no DST

CAPTION_MAX = 2200
HASHTAG_MAX = 30
CAROUSEL_MIN, CAROUSEL_MAX = 2, 10
REQUIRED = ["id", "date", "post_time_ist", "kind", "caption"]
HASHTAG_RE = re.compile(r"(?<![\w&])#([\wऀ-ॿ]+)", re.UNICODE)


@dataclass
class Post:
    spec: dict
    path: Path | None = None

    @property
    def id(self) -> str:
        return str(self.spec["id"])

    @property
    def kind(self) -> str:
        return self.spec.get("kind", "")

    @property
    def due_at(self) -> datetime:
        d = date.fromisoformat(self.spec["date"])
        hh, mm = self.spec["post_time_ist"].split(":")
        return datetime.combine(d, time(int(hh), int(mm)), tzinfo=IST)

    @property
    def hashtags(self) -> list[str]:
        out = []
        for h in self.spec.get("hashtags") or []:
            h = str(h).strip()
            if not h:
                continue
            out.append(h if h.startswith("#") else f"#{h}")
        return out

    def final_caption(self) -> str:
        cap = (self.spec.get("caption") or "").strip()
        present = {t.lower() for t in HASHTAG_RE.findall(cap)}
        missing = [h for h in self.hashtags if h[1:].lower() not in present]
        if missing:
            cap = f"{cap}\n\n{' '.join(missing)}"
        return cap

    def caption_without_hashtags(self) -> str:
        cap = (self.spec.get("caption") or "").strip()
        cap = HASHTAG_RE.sub("", cap)
        return re.sub(r"[ \t]+\n", "\n", re.sub(r"\n{3,}", "\n\n", cap)).strip()

    def hook(self) -> str:
        for line in (self.spec.get("caption") or "").splitlines():
            if line.strip():
                return line.strip()
        return self.spec.get("title", "")

    def key_points(self) -> list[str]:
        pts = []
        for item in self.spec.get("slides") or self.spec.get("scenes") or []:
            if isinstance(item, str):
                txt = item
            elif isinstance(item, dict):
                txt = next((item[k] for k in ("headline", "title", "heading", "text", "body", "onscreen_text", "voiceover")
                            if isinstance(item.get(k), str) and item.get(k).strip()), "")
            else:
                txt = ""
            txt = " ".join(txt.split())
            if txt and txt.lower() != self.hook().lower():
                pts.append(txt)
        return pts

    def alt_texts(self, n: int) -> list[str]:
        alt = self.spec.get("alt_text") or ""
        if isinstance(alt, list):
            vals = [str(a) for a in alt]
            return (vals + [vals[-1] if vals else ""] * n)[:n]
        return [str(alt)] * n


def truncate(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    cut = text[: limit - 1]
    sp = cut.rfind(" ")
    if sp > limit * 0.6:
        cut = cut[:sp]
    return cut.rstrip() + "…"


def threads_text(post: Post, limit: int = 500) -> str:
    """Hook + key points (+ CTA line) within Threads' 500 char limit."""
    hook = post.hook()
    cta = ""
    if post.spec.get("cta_keyword"):
        cta = f"Comment \"{post.spec['cta_keyword']}\" on Instagram for the free resource."
    lines = [hook]
    budget = limit - len(hook) - (len(cta) + 2 if cta else 0) - 2
    pts = []
    for p in post.key_points()[:8]:
        line = f"• {p}"
        if len(line) + 1 > budget:
            break
        pts.append(line)
        budget -= len(line) + 1
    if pts:
        lines.append("\n".join(pts))
    if cta:
        lines.append(cta)
    return truncate("\n\n".join(lines), limit)


def load_posts(posts_dir: Path) -> tuple[list[Post], list[str]]:
    posts, errors = [], []
    if not posts_dir.exists():
        return [], [f"posts directory not found: {posts_dir}"]
    for p in sorted(posts_dir.glob("*.json")):
        try:
            spec = json.loads(p.read_text())
            if not isinstance(spec, dict):
                raise ValueError("spec must be a JSON object")
            spec.setdefault("id", p.stem)
            posts.append(Post(spec, p))
        except (OSError, ValueError) as e:
            errors.append(f"{p.name}: cannot parse ({e})")
    return posts, errors


# ---------------- media ----------------
@dataclass
class Media:
    images: list[Path] = field(default_factory=list)   # carousel slides (jpg preferred)
    video: Path | None = None
    cover: Path | None = None


def find_media(render_dir: Path, post: Post) -> Media:
    d = render_dir / post.id
    m = Media()
    if post.kind == "carousel":
        by_stem: dict[str, Path] = {}
        for f in sorted(d.glob("slide-*")):
            if f.suffix.lower() not in (".png", ".jpg", ".jpeg"):
                continue
            # prefer JPEG (Instagram publishing only accepts JPEG images)
            if f.stem not in by_stem or f.suffix.lower() in (".jpg", ".jpeg"):
                by_stem[f.stem] = f
        m.images = [by_stem[k] for k in sorted(by_stem)]
    else:
        v = d / "reel.mp4"
        m.video = v if v.exists() else None
        for name in ("cover.jpg", "cover.jpeg", "cover.png"):
            if (d / name).exists():
                m.cover = d / name
                break
    return m


def ffprobe(path: Path) -> dict | None:
    if not shutil.which("ffprobe"):
        return None
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)],
                             capture_output=True, text=True, timeout=60)
        return json.loads(out.stdout) if out.returncode == 0 else {"error": out.stderr.strip()[:300]}
    except (OSError, ValueError, subprocess.TimeoutExpired) as e:
        return {"error": str(e)}


def check_video(info: dict) -> tuple[list[str], list[str]]:
    """Reels spec: MP4/MOV, H.264/HEVC, AAC audio, 3s-15min, <=300MB, 23-60fps, 9:16 recommended."""
    errs, warns = [], []
    if "error" in info:
        return [f"ffprobe failed: {info['error']}"], []
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
    a = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)
    fmt = info.get("format", {})
    if not v:
        return ["no video stream"], []
    if v.get("codec_name") not in ("h264", "hevc"):
        errs.append(f"video codec {v.get('codec_name')} (need h264/hevc)")
    if a and a.get("codec_name") != "aac":
        errs.append(f"audio codec {a.get('codec_name')} (need aac)")
    dur = float(fmt.get("duration") or v.get("duration") or 0)
    if not 3 <= dur <= 900:
        errs.append(f"duration {dur:.1f}s (need 3-900s)")
    size = int(fmt.get("size") or 0)
    if size > 300 * 1024 * 1024:
        errs.append(f"file {size/1e6:.0f}MB > 300MB")
    w, h = int(v.get("width") or 0), int(v.get("height") or 0)
    if w and h and abs(w / h - 9 / 16) > 0.02:
        warns.append(f"aspect {w}x{h} is not 9:16")
    try:
        num, den = (v.get("avg_frame_rate") or "0/1").split("/")
        fps = float(num) / float(den) if float(den) else 0
        if fps and not 23 <= fps <= 60:
            errs.append(f"fps {fps:.1f} (need 23-60)")
    except ValueError:
        pass
    return errs, warns


def validate_post(post: Post, render_dir: Path, *, use_ffprobe: bool = True, known_keywords: set[str] | None = None,
                  check_media: bool = True) -> tuple[list[str], list[str]]:
    errs: list[str] = []
    warns: list[str] = []
    s = post.spec
    for k in REQUIRED:
        if not s.get(k):
            errs.append(f"missing field '{k}'")
    if errs:
        return errs, warns
    if post.kind not in ("carousel", "reel"):
        errs.append(f"kind must be carousel|reel, got {post.kind!r}")
    try:
        post.due_at
    except (ValueError, KeyError) as e:
        errs.append(f"bad date/post_time_ist: {e}")
    cap = post.final_caption()
    if len(cap) > CAPTION_MAX:
        errs.append(f"caption {len(cap)} chars > {CAPTION_MAX} (incl. hashtags)")
    tags = {t.lower() for t in HASHTAG_RE.findall(cap)}
    if len(tags) > HASHTAG_MAX:
        errs.append(f"{len(tags)} hashtags > {HASHTAG_MAX}")
    if not s.get("alt_text"):
        warns.append("no alt_text")
    kw = s.get("cta_keyword")
    if kw and known_keywords is not None and str(kw).upper() not in known_keywords:
        warns.append(f"cta_keyword {kw!r} has no DM text in dm-messages.json")
    if not check_media:
        return errs, warns
    m = find_media(render_dir, post)
    if post.kind == "carousel":
        n = len(m.images)
        if not CAROUSEL_MIN <= n <= CAROUSEL_MAX:
            errs.append(f"carousel has {n} slides in {render_dir / post.id} (need {CAROUSEL_MIN}-{CAROUSEL_MAX})")
        pngs = [i.name for i in m.images if i.suffix.lower() == ".png"]
        if pngs:
            warns.append(f"{len(pngs)} slide(s) are PNG; Instagram needs JPEG - run `prepare-media --id {post.id}`")
    elif post.kind == "reel":
        if not m.video:
            errs.append(f"missing {render_dir / post.id / 'reel.mp4'}")
        if not m.cover:
            errs.append(f"missing {render_dir / post.id / 'cover.jpg'}")
        if m.video and use_ffprobe:
            info = ffprobe(m.video)
            if info is None:
                warns.append("ffprobe not installed; video specs not checked")
            else:
                e2, w2 = check_video(info)
                errs += e2
                warns += w2
    return errs, warns


def convert_pngs_to_jpeg(render_dir: Path, post: Post) -> list[Path]:
    """Create slide-XX.jpg next to slide-XX.png using ffmpeg (Instagram requires JPEG)."""
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg not installed; cannot convert PNG to JPEG")
    made = []
    d = render_dir / post.id
    for png in sorted(d.glob("slide-*.png")) + sorted(d.glob("cover.png")):
        jpg = png.with_suffix(".jpg")
        if jpg.exists():
            continue
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(png), "-q:v", "2", str(jpg)],
                           capture_output=True, text=True, timeout=120)
        if r.returncode != 0:
            raise RuntimeError(f"ffmpeg failed on {png.name}: {r.stderr[:200]}")
        made.append(jpg)
    return made
