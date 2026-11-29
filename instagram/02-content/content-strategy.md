# Content Strategy: First Salary Club (@firstsalary.club)

## 1. Positioning in one line
The older batchmate who already got their first salary: explains CTC, tax and interviews in plain
English, and makes fun of office life with you, not at you.

**Audience:** Indian college students (final year) and freshers with 0–3 years of experience.
**Mix:** ~60% value / ~40% humor. Two posts a day: carousel at 13:00 IST, reel at 19:30 IST.
The first 14 days are 16 value / 12 humor (57/43).

## 2. Why each format

| Format | Job | Why it works for this audience |
|---|---|---|
| **Carousel (13:00)** | Saves + depth | Money and interview topics need 5–9 steps. Swipes increase time spent, and saves come from "I'll need this on salary day". The lunch slot catches office and college breaks. Instagram re-shows unswiped carousels with slide 2, so slide 2 must also work as a hook. |
| **Reel (19:30)** | Reach + sends | Reels are the main way to reach non-followers. Evening commute/hostel scroll time. Humor reels drive sends (DMs to batchmates), the strongest reach signal. Value reels use a counter/number hook for the 3-second hold. |
| **Humor (any format)** | Sends + follows | Relatable, specific jokes get tagged and DM'd. They bring new people in; value posts convert them to followers and savers. |
| **Value (any format)** | Saves + keyword comments | Each value post maps to a free resource (SALARY, RESUME, INTERVIEW, BUDGET). The comment keyword makes the algorithm see comments, and the bot DM builds a warm list. |
| **Stories (3/day)** | Retention | Polls and quizzes keep existing followers active, which helps the next post's initial distribution. See `stories.md`. |
| **Trial reels** | Safe experiments | Risky hooks (`trial_reel: true`) go to non-followers first, so a flop doesn't hurt follower reach. Promote to the main grid only if it beats the median. |

## 3. How to judge winners

Pull insights 48 hours after posting (reels again at 7 days). Compare against the **rolling median of
the last 10 posts of the same kind**, never against one viral outlier.

| Signal | Metric | Winner if |
|---|---|---|
| Reach engine | **Sends per reach** (shares ÷ reach) | ≥ 1.5× median |
| Value proof | **Saves per reach** | ≥ 1.5× median (carousels) |
| Hook quality | **3-second hold** (reel retention at 3s) | ≥ 60%, or ≥ median + 10 pts |
| Watch depth | Average watch % (reels) | ≥ 50% of length |
| Carousel depth | Swipe-through to last slide (if available) | ≥ median |
| Conversion | Keyword comments ÷ reach; follows from post | ≥ median |
| Non-follower reach | % reach from non-followers | > 50% for reels |

**Score per post** (store in the analytics sheet):
`score = 0.4·(sends/reach ÷ median) + 0.3·(saves/reach ÷ median) + 0.2·(3s hold ÷ median) + 0.1·(follows ÷ median)`

**Decisions**
- Score ≥ 1.5: winner. Make 2 follow-ups within 10 days (Part 2, same topic in the other format, same template with a new example).
- 0.8–1.5: keep the topic, rewrite the hook.
- < 0.8 twice for the same topic/format: retire it for 30 days.
- Trial reel beats the reel median on sends and 3s hold → share it to the main grid.
- Re-check the 60/40 mix weekly: if humor wins reach but follows lag, add a value CTA to humor posts (as on d09, d10, d14).

## 4. Rules for the agent that writes future posts

**Voice**
- Simple English, short sentences, light Indian-English flavour (batchmate, HR round, appraisal, notice period, PG, CTC, "beta", "na"). No Hinglish-heavy lines; a mostly non-Hindi audience must get every joke.
- Talk like a senior who's on your side. Never shame the reader for money mistakes.
- Emoji: 0–2 per line, never as a replacement for words.

**Humor**
- Original only. No known meme formats with named templates, no copyrighted characters, no real people, companies, colleges or brands as targets. Chats are clearly fictional (say so in the caption).
- Specific beats generic: "a sticky 'E' key" beats "old laptop"; "Mamaji replied 'Only?'" beats "relatives judge you".
- Write **2 alternative punchlines** for each humor post, pick the best, and log both in the appendix of the post's PR or in this file's appendix format.
- Punch up at situations (processes, meetings, appraisal systems), not at people's looks, gender, caste, religion, region or colleges.

**Facts and numbers**
- No invented statistics. Every number must be a rule (slab, rate, ceiling) or a worked example with stated assumptions.
- Any slide/scene showing numbers gets a `source` field. Examples are marked "≈" and list assumptions.
- Re-verify rules before each batch (they change). Verified on 29 Nov 2026:
  - Income-tax Act 2025 in force from 1 Apr 2026 ("Tax Year 2026-27"); Budget 2026 kept slabs unchanged.
  - New regime: 0–4L nil, 4–8L 5%, 8–12L 10%, 12–16L 15%, 16–20L 20%, 20–24L 25%, 24L+ 30%; +4% cess.
  - Standard deduction ₹75,000 (new) / ₹50,000 (old). Rebate (Sec 156, old 87A): ₹0 tax up to ₹12L taxable (new), ₹5L (old). Marginal relief just above ₹12L.
  - Old regime: 0–2.5L nil, 2.5–5L 5%, 5–10L 20%, 10L+ 30% (below 60).
  - EPF: 12% employee + 12% employer of wages; employer's 8.33% to EPS. Wage ceiling ₹25,000/month from 17 Sep 2026 (S.O. 5109(E)), was ₹15,000.
  - Labour Codes (notified 21 Nov 2025): "wages" ≥ 50% of remuneration, hence our example assumes basic = 50% of CTC.
  - Professional tax: state-wise, e.g. Karnataka/Maharashtra ₹200/month (₹300 in Feb), some states none; constitutional cap ₹2,500/yr.
- Never call anything "tax advice". Add "approximate, not tax advice" on tax posts.

**Structure**
- Reels: scene 1 is `hook` (≤ 8 words, 1.5–2.5 s), last scene is `cta`; total 7–20 s.
- Carousels: 5–9 slides; slide 1 `cover`, last slide `cta`; slide 2 must hook on its own.
- Every post ends with a send / save / keyword CTA. Keywords: SALARY (CTC calculator), RESUME (resume pack), INTERVIEW (question bank), BUDGET (budget sheet).
- Captions ≤ 1,500 chars: hook line → 3–8 lines of body → CTA lines → source line if numbers.
- 5–8 hashtags, always including `#firstsalaryclub`.
- Mark the most experimental hooks `trial_reel: true` (about 1 in 4 reels).
- Avoid repeating a topic within 7 days unless it's a planned Part 2.

## 5. Prompt template for scheduled post-writing agents

Copy, fill the `{…}` fields and run. The agent must output only JSON files.

```
You are the content writer for the Instagram page "First Salary Club" (@firstsalary.club).
Audience: Indian college students and freshers (0–3 yrs). English with light Indian-English flavour.
Read /home/user/Siddharth-Si/instagram/02-content/content-strategy.md (rules, verified facts) and 2 example
posts from posts/ (one carousel, one reel) before writing.

Write {N} days of posts starting {START_DATE}, ids d{NN}-carousel (13:00 IST) and d{NN}-reel (19:30 IST),
continuing numbering from {LAST_ID}. Mix ≈60% value / 40% humor; vary theme within each day.
Topics already used (don't repeat within 7 days): {RECENT_TITLES}.
Last period's winners to follow up on: {WINNERS}. Losers to avoid: {LOSERS}.

Schema (strict): {"id","date","post_time_ist","kind":"reel|carousel","theme":"value|humor","title",
"caption" (≤1500 chars, hook + body + CTA),"hashtags" (5–8),"alt_text","cta_keyword":"SALARY|RESUME|INTERVIEW|BUDGET|null",
"audio_mood":"upbeat|dramatic|funny|chill|suspense","trial_reel":bool, "slides":[…] for carousels (5–9) or
"scenes":[…] for reels (total 7–20 s)}.
Slide layouts: cover{heading,sub} list{heading,bullets≤5} tip{number,heading,body}
vs{heading,left{label,text},right{label,text}} bars{heading,labels,values,unit,highlight_index}
pie{heading,labels,values} table{heading,rows≤6, first row header} chat{title,messages≤6 {from:me|them,name,text}}
meme{top,bottom,emoji} cta{heading,body,keyword}; optional "source" on any slide.
Scene layouts (each with duration_s): hook{text ≤8 words, 1.5–2.5s} text{text,sub} counter{label,from,to,prefix,suffix}
lines{heading,items} bars{heading,labels,values,unit} pie{heading,labels,values} vs{left,right}
chat{title,messages} pov{text,emoji} cta{text,keyword}; optional "source" on number scenes.

Hard rules: original humor only (no known memes, characters, real people/brands); write 2 punchlines per
humor post and keep the better one (list both in your final report); no invented statistics; re-verify any
tax/PF/salary rule with a web search and put a "source" on every slide/scene with numbers; examples use "≈"
with assumptions. Every post ends with a send/save/keyword CTA.
Save each post as posts/<id>.json, append rows to calendar.csv, then validate:
python3 -c "import json,glob;[json.load(open(f)) for f in glob.glob('posts/*.json')]"
Report: files written, value/humor split, trial reels, and your best hook.
```

## 6. Appendix: humor punchline alternatives (Dec 1–14 batch)

The chosen punchline is marked ✅.

| Post | Option A | Option B |
|---|---|---|
| d01-reel HR said vs meant | "Joining date: ASAP. Salary credit date: 'ideally first week'." | ✅ "'We'll get back to you in 2 days' = see you in 3–4 business months" |
| d02-carousel Onboarding types | "Everyone on day 1: 'Where's the washroom?' (asked 4 people, got 4 answers)" | ✅ "Everyone after 5 days of induction: 'So… what exactly does our team do?'" |
| d03-reel Family chat | "That's the point." (mom wants the amount shown) | ✅ "Too late. Papa already posted. Mamaji replied: 'Only?' 🙂" |
| d05-carousel Expectation vs reality | "Me now: setting a reminder to say 'Happy weekend!' on Friday at 6:59 PM" | ✅ "Me now: typing 'Noted, thanks!' at 9:01 AM" |
| d06-reel Standup | "12 people, 12 frozen faces when the manager asks 'anything else?'" | ✅ "You, unmuting just to say 'nothing from my side' like it's a TED talk" |
| d07-reel Notice period | "In 30 days. The other 60 you're on the new project 🙂" | ✅ "Btw we were JUST about to discuss your hike 🙂" |
| d08-reel Hostel vs PG | "Hostel: 'Bhai Maggi hai?' PG: 'Bhai food coupon hai?'" | ✅ "Salary over by the 20th. Different source, same date." |
| d09-carousel Placement chat | "Topper: 'Test was easy na?' Topper: not shortlisted." (stated flat) | ✅ Kunal (6.98 CGPA, solved 1/3) gets shortlisted → "Bro 6.98 is the new 9 pointer" |
| d10-reel Appraisal | ✅ "Rating: Exceeds expectations. Hike: Meets expectations. Barely." (kept as text scene) | ✅ "Updating your resume in the tab next to the self-appraisal form" (kept as closing POV) |
| d12-carousel Corporate dictionary | "Me in month 6: using 'per my last email' on my own mom" | ✅ "Me in month 6: 'Will revert by EOD, thanks!'" |
| d13-reel Reply All | "You replied 'ok noted 👍' to the CEO's all-company email" | ✅ "'Sir pls approve my leave for 3 days' to 2,000 people → CEO: 'Approved. Enjoy.'" |
| d14-reel Salary vs 25th | "You, opening the bank app with one eye closed" | ✅ "You, explaining to yourself that cashback counts as income" |
