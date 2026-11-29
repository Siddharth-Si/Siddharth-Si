# Brand Kit: First Salary Club

**One-line positioning:** the friendly senior batchmate who explains your first salary, your first interview and your first office, and makes you laugh about it.

- **Audience:** Indian college students (final year) and freshers (0–2 years), English-speaking, mostly 20–25.
- **Mix:** about 60% value (salary, CTC vs in-hand, tax regime, interviews, resumes, Excel/AI shortcuts) and about 40% original humor about fresher and office life.
- **Money paths:** Topmate products (free CTC calculator + budget sheet, Resume Pack ₹99, Interview Bank ₹149, Bundle ₹199) and Cuelinks affiliate links.

---

## 1. Handle options

**The rules we checked:**

| Platform | Allowed characters | Length | Notes |
|---|---|---|---|
| Instagram (and Threads) | letters, numbers, `.` and `_` | up to 30 | Cannot start or end with `.`, no `..` in a row. Threads uses the Instagram handle. |
| Facebook Page username | letters, numbers, `.` | 5–50 | No `_`. |
| Telegram channel or bot | letters, numbers, `_` | 5–32 | No `.`. Bot usernames must end in `bot`. |
| Bluesky | letters, numbers, `-` | segment up to 18 before `.bsky.social` | No `.` or `_` inside the name part. |

**This is why the top pick has no dots or underscores.** A plain-letters handle is the only kind that can be the same on all five platforms.

Availability can't be checked from here, so the list below is ranked. Try them in order on Instagram first (Step 1 of ONE-TIME-SETUP.md), then claim the same name everywhere else.

| Rank | Handle | Length | Same everywhere? | Why |
|---|---|---|---|---|
| **1** | **`firstsalaryclub`** | 15 | Yes, on all 5 | Exact brand name, easy to say out loud, no symbols. |
| **2** | **`thefirstsalaryclub`** | 18 | Yes (Bluesky: exactly 18, just fits) | Most natural fallback, still the exact brand. |
| **3** | **`firstsalaryclubhq`** | 17 | Yes | Short, reads as "official". |
| 4 | `joinfirstsalaryclub` | 19 | Yes except Bluesky (use `firstsalaryclubhq` or a custom domain there) | A call to action inside the name. |
| 5 | `firstsalary.club` | 16 | IG/FB only; Telegram `firstsalary_club`, Bluesky `firstsalary-club` | Looks like a website, clean. |
| 6 | `firstsalary_club` | 16 | IG/Telegram; FB `firstsalary.club` | Fine fallback, harder to say. |
| 7 | `first.salary.club` | 17 | IG/FB only | Readable, but dots get mistyped. |
| 8 | `firstsalaryclub.in` | 18 | IG/FB only | Signals India. |
| 9 | `firstsalaryclub.co` | 18 | IG/FB only | Startup feel. |
| 10 | `firstsalaryclubindia` | 20 | Yes except Bluesky | Keyword "India" helps search. |
| 11 | `fsc.freshers` | 12 | IG/FB only | Short, but "FSC" alone means nothing yet. |
| 12 | `firstsalary.india` | 17 | IG/FB only | Drops "club", a last resort. |

**Recommended top 3:** `firstsalaryclub`, then `thefirstsalaryclub`, then `firstsalaryclubhq`.
**If all 12 are taken:** add a word to the front of the plain name (`hello`, `team`, `my`), e.g. `myfirstsalaryclub`. Avoid random numbers, which look like spam to both people and Instagram.

---

## 2. Display name (the bold "Name" field, which is searchable)

Instagram searches the Name field as well as the handle, so put keywords in it.

- **Use:** `First Salary Club | Fresher Jobs & Money` (40 chars)
- Alternative: `First Salary Club | Salary, Jobs, Memes` (39 chars)

Instagram only lets you change the name twice in 14 days, so set it once and leave it.

---

## 3. Bios (each one is 150 characters or fewer)

**Bio A (recommended for launch), 117 chars:**
```
Salary, CTC, tax & interview hacks for Indian freshers 💼
Plus office memes you will relate to 😅
Free CTC calculator 👇
```

**Bio B (senior-batchmate voice), 112 chars:**
```
Your senior batchmate for the first job 🧑‍💻
CTC vs in-hand • Resume • Interviews • Excel/AI
Free tools + memes 👇
```

**Bio C (keyword hook; use once "comment CTC" automation is live), 118 chars:**
```
Got the offer? Now get the money right 💸
Daily tips for students & freshers 🇮🇳
Comment "CTC" for the free calculator 👇
```

**Link in bio:** the Topmate page (e.g. `topmate.io/firstsalaryclub`). Add the Telegram channel as a second link.

---

## 4. Category

- Account type: **Professional → Creator** (not Business: Creator gets the creator music library and creator tools, and the API still works).
- Category: **Education**. Second choice: **Digital creator**.
- Turn **"Display category on profile" ON**. It tells new visitors in one word what the page is.

---

## 5. Story Highlights (5)

Covers are in `assets/highlight-covers/`.

| Order | Name (≤15 chars) | Cover file | What goes in it |
|---|---|---|---|
| 1 | Start Here | `01-start-here.png` | Who we are, what to expect, and how to get the free calculator. |
| 2 | Salary 101 | `02-salary.png` | CTC vs in-hand, PF, tax regime, payslip explainers. |
| 3 | Interviews | `03-interviews.png` | HR questions, resume fixes, the Interview Bank preview. |
| 4 | Freebies | `04-freebies.png` | Free calculator, budget sheet, Topmate products, deals (with #ad). |
| 5 | Memes | `05-memes.png` | The best fresher and office humor. |

---

## 6. Visual identity

| Token | Hex | Use |
|---|---|---|
| Indigo | `#1B1F3B` | Background, main text on light surfaces |
| Lime | `#C6F432` | Accent, highlights, "the money number" |
| White | `#FFFFFF` | Body text on indigo |
| Coral | `#FF6B6B` | Warnings, "mistake" and "myth" tags, humor accents |
| Green | `#22C55E` | Correct, "do this", savings |

- **Font:** Poppins. ExtraBold/Black for headlines, Medium for body.
- **Mark:** "FSC" in lime on indigo with a coral ₹-and-arrow pill (`assets/profile-picture.png`). Keep the mark simple; do not add effects.
- The image source code is in `src/render.js`. Re-run it with `node instagram/01-brand/src/render.js`.

---

## 7. Voice rules

**Who's talking:** a friendly senior batchmate who got placed last year and is now two years into the job. Warm, specific, a little cheeky, never preachy.

**Do:**
1. Talk like a WhatsApp message to a junior: short lines, "you", simple English. A few Indian-English words are fine ("yaar", "bhai/behen" only in a neutral way, "placement season", "notice period").
2. Lead with the number or the pain: "₹6 LPA ≠ ₹50k/month. Here's why."
3. Show the maths. Every money claim gets a worked example.
4. Give one clear action per post (save, send to a friend, or comment a keyword).
5. Be honest about uncertainty: "depends on your company's salary structure".

**Don't:**
1. No fake urgency, fake scarcity, or "get rich" promises.
2. No shaming people for salary, college tier, English level, or job choice.
3. No jargon without a one-line explanation.
4. No investment or stock tips (see legal-and-safety.md).

**Humor rules:**
1. **Punch up, never down.** Joke about situations (Monday standups, "quick call", appraisal season, the reply-all), systems, and ourselves. Never joke about a person's identity.
2. **Never mean.** If the joke works only because someone is humiliated, drop it.
3. **Hard bans:** no caste, religion, gender, sexuality, regional or state, language, skin colour, body, or disability stereotypes. No jokes about "people from X". No politics, politicians, or parties.
4. No jokes that name or mock a real company, manager, or colleague. "My manager" is a generic character, not a real person.
5. Original formats only. Don't repost other creators' memes or copyrighted characters. Templates are drawn fresh, in brand colours.
6. If in doubt, leave it out. An agent that is unsure about a joke should skip it, not post it.

---

## 8. Content pillars

| Pillar | Share | Examples | Main goal |
|---|---|---|---|
| **Salary Decoded** | 25% | CTC vs in-hand, payslip line by line, PF/gratuity, old vs new tax regime, joining bonus clawbacks | Saves and sends |
| **Get Hired** | 20% | Resume fixes, HR round answers, "tell me about yourself", negotiation scripts, offer-letter red flags | Saves, and sales of the Resume Pack and Interview Bank |
| **Work Smarter** | 15% | Excel shortcuts, AI prompts for work, email templates, first-week checklist | Saves and follows |
| **Fresher Life (humor)** | 40% | Office memes, "expectation vs reality", the HR email, salary-credit day, notice-period drama | Sends, reach and follows |

Each value post ends with the soft call to action "comment CTC for the free calculator", or links Telegram for the full sheet. **About 1 post in 5** mentions a paid product, so the feed stays mostly value.

---

## 9. Same-handle plan across platforms

| Platform | Handle | Display name | Purpose | Avatar / cover |
|---|---|---|---|---|
| Instagram | `@firstsalaryclub` | First Salary Club \| Fresher Jobs & Money | Main growth engine | profile-picture.png |
| Threads | `@firstsalaryclub` (automatic from IG) | same as IG | Text versions of tips, conversation | same |
| Facebook Page | `facebook.com/firstsalaryclub` | First Salary Club | Mirror of IG posts; needed for the Meta API | profile-picture.png + fb-cover.png |
| Bluesky | `@firstsalaryclub.bsky.social` | First Salary Club | Text and image mirror | profile-picture.png + fb-cover.png as banner |
| Telegram channel | `t.me/firstsalaryclub` | First Salary Club | Owned audience: full sheets, product links, deals | profile-picture.png; telegram-channel-banner.png as the pinned welcome post |
| Telegram bot | `@firstsalaryclub_bot` (fallback `@fsc_alerts_bot`) | FSC Bot | Posts to the channel and sends alerts to the private alert group | profile-picture.png |
| Topmate | `topmate.io/firstsalaryclub` | First Salary Club | Store | profile-picture.png |

If the main handle is taken somewhere, use the same fallback **everywhere** (rank 2, then rank 3) rather than mixing names.
