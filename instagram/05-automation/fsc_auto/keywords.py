"""Case-insensitive, emoji/punctuation-tolerant CTA keyword matching, plus loaders
for the comment-reply templates and DM texts (tolerant of a few JSON shapes)."""
from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path


def normalize(text: str) -> list[str]:
    """NFKC + casefold, then split on anything that is not a letter/number.
    Emoji, punctuation, quotes and fancy unicode letters all become separators,
    so 'guide🔥', '"GUIDE"', 'G U I D E'? (no) and '𝐆𝐔𝐈𝐃𝐄' -> ['guide']."""
    t = unicodedata.normalize("NFKC", text or "").casefold()
    chars = []
    for ch in t:
        cat = unicodedata.category(ch)
        chars.append(ch if cat[0] in ("L", "N") or cat == "Mn" or cat == "Mc" else " ")
    return "".join(chars).split()


def match_keyword(text: str, keywords: list[str], preferred: str | None = None) -> str | None:
    """Return the first keyword (uppercase) found as a whole word/phrase in text.
    `preferred` (the post's own cta_keyword) is checked first."""
    tokens = normalize(text)
    if not tokens:
        return None
    joined = " " + " ".join(tokens) + " "
    order = ([preferred] if preferred else []) + [k for k in keywords if k != preferred]
    for kw in order:
        kt = normalize(kw)
        if kt and f" {' '.join(kt)} " in joined:
            return kw.upper()
    return None


def load_reply_templates(path: Path) -> list[str]:
    if not path.exists():
        return []
    data = json.loads(path.read_text())
    if isinstance(data, list):
        items = data
    elif isinstance(data, dict):
        items = []
        for key in ("replies", "templates", "generic", "general", "default", "positive"):
            v = data.get(key)
            if isinstance(v, list):
                items += v
        if not items:
            for v in data.values():
                if isinstance(v, list):
                    items += v
    else:
        items = []
    out = []
    for it in items:
        if isinstance(it, str):
            out.append(it)
        elif isinstance(it, dict) and isinstance(it.get("text"), str):
            out.append(it["text"])
    return [t for t in out if t.strip()]


def load_dm_messages(path: Path) -> dict[str, str]:
    """-> {KEYWORD: text with {LINK}}"""
    if not path.exists():
        return {}
    data = json.loads(path.read_text())
    if isinstance(data, dict) and isinstance(data.get("keywords"), (dict, list)):
        data = data["keywords"]
    if isinstance(data, dict) and isinstance(data.get("messages"), (dict, list)):
        data = data["messages"]
    out: dict[str, str] = {}
    if isinstance(data, dict):
        for k, v in data.items():
            if k.startswith("_"):
                continue
            if isinstance(v, str):
                out[k.upper()] = v
            elif isinstance(v, dict):
                txt = v.get("text") or v.get("message") or v.get("dm")
                if isinstance(txt, str):
                    out[k.upper()] = txt
    elif isinstance(data, list):
        for v in data:
            if isinstance(v, dict) and v.get("keyword"):
                txt = v.get("text") or v.get("message") or v.get("dm")
                if isinstance(txt, str):
                    out[str(v["keyword"]).upper()] = txt
    return out


def load_links(path: Path) -> dict[str, str]:
    if not path.exists():
        return {}
    data = json.loads(path.read_text())
    return {k.upper() if k != "default" else "default": v for k, v in data.items()
            if not k.startswith("_") and isinstance(v, str)}


def link_for(keyword: str, links: dict[str, str]) -> str | None:
    url = links.get(keyword.upper()) or links.get("default")
    if not url or "REPLACE_ME" in url.upper() or not url.startswith("http"):
        return None
    return url


_URL = re.compile(r"(https?://|www\.|\.com\b|\.in\b|bit\.ly|t\.me/|wa\.me/)", re.I)


def is_spam_or_abuse(text: str, spam_words: list[str], abuse_words: list[str], max_mentions: int = 3) -> str | None:
    t = (text or "").casefold()
    if not t.strip():
        return "empty"
    if _URL.search(t):
        return "link"
    if t.count("@") > max_mentions:
        return "mentions"
    for w in spam_words:
        if w.casefold() in t:
            return "spam"
    tokens = set(normalize(text))
    for w in abuse_words:
        wt = normalize(w)
        if (len(wt) == 1 and wt[0] in tokens) or (len(wt) > 1 and w.casefold() in t):
            return "abuse"
    return None
