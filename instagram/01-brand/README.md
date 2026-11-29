# 01-brand: First Salary Club brand and launch

| File | What it is | Who uses it |
|---|---|---|
| [ONE-TIME-SETUP.md](ONE-TIME-SETUP.md) | **Start here.** The user's only checklist: 13 steps, about 3 h 20 min, ₹0 | The user, once |
| [brand-kit.md](brand-kit.md) | Handles (12 ranked; top 3), display name, 3 bios, category, highlights, colours, voice and humor rules, content pillars, same-handle plan | All agents |
| [launch-plan.md](launch-plan.md) | Day 0–14 milestones, daily cadence (1 PM carousel, 7:30 PM reel, plus mirrors), KPIs, day-14/30 decision rules, honest expectations | Scheduler and analytics agents |
| [legal-and-safety.md](legal-and-safety.md) | ASCI #ad rules, AI labels, not-tax-advice, privacy, humor guardrails, Instagram anti-spam rules | All content agents (must follow) |
| `assets/profile-picture.png` | 1080×1080 "FSC" mark (works on IG, FB, Bluesky, Telegram, Topmate) | Setup |
| `assets/highlight-covers/01–05*.png` | 5 highlight covers, 1080×1920: Start Here, Salary 101, Interviews, Freebies, Memes | Setup |
| `assets/fb-cover.png` | 1640×624 Facebook Page cover (also the Bluesky banner) | Setup |
| `assets/telegram-channel-banner.png` | 1280×720 pinned welcome image for the Telegram channel | Setup |
| `src/render.js` | Re-renders all images with Playwright + local Poppins: `node instagram/01-brand/src/render.js` | Design agent |

**Top handle picks:** `firstsalaryclub` → `thefirstsalaryclub` → `firstsalaryclubhq` (no dots or underscores, so the handle is the same on IG, Threads, FB, Telegram and Bluesky).

**Cross-folder references:** detailed Meta API steps live in `instagram/05-automation/docs/SETUP.md`; product files live in `instagram/04-products/`. Both are owned by other agents.
