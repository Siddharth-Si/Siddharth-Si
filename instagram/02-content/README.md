# 02-content: First Salary Club content pack

Content for the faceless Instagram page **First Salary Club** (@firstsalary.club), 1–14 Dec 2026.
Written for Indian college students and freshers: salary, tax, PF, interviews, office skills, and
relatable office humor.

## Files

| Path | What it is | Used by |
|---|---|---|
| `posts/d01-carousel.json` … `posts/d14-reel.json` | 28 machine-readable posts (14 carousels at 13:00 IST, 14 reels at 19:30 IST) | Renderer (03-design), autoposter (05-autoposter) |
| `calendar.csv` | `id,date,post_time_ist,kind,theme,title,cta_keyword` | Autoposter schedule, analytics |
| `stories.md` | 3 stories/day plan with daily poll/quiz/slider text | Renderer + autoposter |
| `comment-replies.json` | 30 public reply templates grouped by situation, plus spam rules (ignore) | Comment bot |
| `dm-messages.json` | Private-reply text per keyword (SALARY, RESUME, INTERVIEW, BUDGET) with `{LINK}` and `{NAME}` placeholders | Comment/DM bot |
| `content-strategy.md` | Format reasoning, winner metrics, writing rules, verified tax/PF facts, prompt template for future post-writing agents, humor punchline alternatives | Future scheduled agents, humans |

`captions/` and `reels/` are empty placeholder folders; everything lives in `posts/`.

## Post schema (summary)

```
{ id, date, post_time_ist, kind: "reel"|"carousel", theme: "value"|"humor", title, caption (≤1500),
  hashtags[5–8], alt_text, cta_keyword: SALARY|RESUME|INTERVIEW|BUDGET|null, audio_mood, trial_reel,
  slides[5–9]   (carousel)  layouts: cover list tip vs bars pie table chat meme cta
  scenes[7–20s] (reel)      layouts: hook text counter lines bars pie vs chat pov cta }
```

- Carousels always start with `cover` and end with `cta`; reels start with `hook` and end with `cta`.
- **Optional `source` field:** any slide *or reel scene* that shows numbers carries `"source": "..."`.
  Render it as small footer text (it may be long; truncate or wrap at ~2 lines). Renderers that don't
  support it on scenes can ignore it, since the caption repeats the source.
- `cta.keyword` may be `null` (send/save CTAs); render the CTA without a keyword badge in that case.
- Text may contain emoji and ₹; use a font with emoji fallback.

## Mix and highlights

- 16 value / 12 humor posts (57/43).
- Strongest openers: d01 (6 LPA ≠ ₹50k/month carousel + "HR said vs HR meant" reel), d02 (onboarding types carousel + "₹12.75L salary, ₹0 tax" reel).
- Trial reels (risky hooks, shown to non-followers first): d06-reel, d09-reel, d13-reel.

## Facts

Tax and PF numbers were verified on 29 Nov 2026 for Tax Year 2026-27 (Income-tax Act 2025 in force
from 1 Apr 2026, slabs unchanged by Budget 2026; EPF wage ceiling raised to ₹25,000 from 17 Sep 2026).
The full list and the example assumptions are in `content-strategy.md` §4. Re-verify before reusing
posts after 31 Mar 2027.

## Validate

```bash
cd /home/user/Siddharth-Si/instagram/02-content
python3 -c "import json,glob; [json.load(open(f)) for f in glob.glob('posts/*.json')+['comment-replies.json','dm-messages.json']]; print('ok')"
```
