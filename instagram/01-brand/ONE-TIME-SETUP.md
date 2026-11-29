# One-Time Setup: Your Only Job

You do this **once**. After that, AI agents post, reply, mirror and report on a schedule, and you do nothing.

- **Total time:** about **3 hours 20 minutes** of your clicks, spread over **2–3 days** because some approvals (Topmate KYC, Cuelinks, Meta) take a day.
- **Total cost:** **₹0.** Everything below is free. Keep your ₹500 budget unused unless a step says "optional".
- **You need:** a smartphone, a laptop, your PAN card, a bank account in your name, and an authenticator app (Google Authenticator or Microsoft Authenticator, both free).

> **Golden rule:** NEVER paste a password, token, API key or app password into the chat. In Step 12 the session shows you a secure form. Only use that form.

**Handle used below:** `firstsalaryclub`. If it was taken, use the next free one from `brand-kit.md` section 1 and use it **everywhere**.

| # | Step | Time |
|---|---|---|
| 1 | Create the Instagram account | 20 min |
| 2 | Switch to Creator | 5 min |
| 3 | Facebook Page + link it | 15 min |
| 4 | Turn on 2FA | 10 min |
| 5 | Meta developer app + tokens | 40 min |
| 6 | Threads profile | 3 min |
| 7 | Bluesky + app password | 10 min |
| 8 | Telegram channel, bot, alert group | 20 min |
| 9 | Topmate + KYC + 4 offerings | 35 min |
| 10 | Cuelinks | 15 min (+1–3 days approval) |
| 11 | GitHub media repo | 10 min |
| 12 | Paste credentials securely | 15 min |
| 13 | Optional later: YouTube, Pinterest | 0 now |
| | **Total** | **about 3 h 20 min** |

---

## Step 1: Create the Instagram account (20 min)

1. Create a **fresh Gmail** just for this page (e.g. `firstsalaryclub.team@gmail.com`). Don't reuse your personal email. Save the password in your phone's password manager.
2. Install Instagram on your phone, and log out of any personal account (or use "Add account").
3. Tap **Create new account**, then **Sign up with email**, and enter the new Gmail.
4. Username: `firstsalaryclub` (fallbacks: `thefirstsalaryclub`, then `firstsalaryclubhq`).
5. Name: `First Salary Club | Fresher Jobs & Money`.
6. Profile photo: upload `instagram/01-brand/assets/profile-picture.png` (send it to your phone first).
7. Tap **Edit profile → Bio** and paste **Bio A** from `brand-kit.md`.
8. Skip "find friends" and skip contacts syncing.

**Warm-up tips (these matter for a new account):**
- Fill in **everything** on day 1: photo, name, bio, and a link (add the link after Step 9).
- For the first 3 days, use the app like a normal person for 5–10 minutes a day: watch reels about careers and salary, like a few, and follow **at most 10–15** related accounts per day.
- **Never mass-follow, mass-like or mass-comment**, never use "follow for follow", and never buy followers. New accounts get restricted for this.
- Log in from the same phone and the same network for the first week.
- The agents will NOT post anything until day 2–3 (see `launch-plan.md`).

## Step 2: Switch to a Professional Creator account (5 min)

1. Open your profile and tap the **☰ menu** (top right).
2. Tap **Settings and activity → For professionals** (on some phones: **Account type and tools**).
3. Tap **Switch to professional account → Next**.
4. Search the category **Education** (second choice: **Digital creator**) and select it.
5. Turn **Display on profile** ON, then tap **Done**.
6. Choose **Creator** (not Business) and tap **Next**.
7. Skip the "contact info" and "connect Facebook" screens for now (Step 3 handles that).

## Step 3: Create a Facebook Page and link it (15 min)

You need a personal Facebook profile to own a Page. Your real profile is fine: the Page shows only the brand name, never your name.

1. On a laptop, go to **facebook.com/pages/create**.
2. Page name: `First Salary Club`. Category: **Education** (or **Digital creator**). Bio: paste Bio B.
3. Click **Create Page**.
4. Add the profile picture (`profile-picture.png`) and the cover (`fb-cover.png`).
5. Go to Page **Settings → Username** (or Edit Page info) and set `firstsalaryclub`.
6. On your phone, in Instagram: **☰ → Accounts Center → Accounts → Add accounts → Facebook**, and log in to the Facebook account that owns the Page.
7. Then in Instagram: **☰ → Settings → For professionals → Business tools / Connect or create Page**, select **First Salary Club**, and tap **Done**.
8. Check: on the Facebook Page, open **Settings → Linked accounts → Instagram**. It should show `@firstsalaryclub`.

## Step 4: Turn on two-factor login with an authenticator app (10 min)

Do this on **both** Instagram and Facebook. It stops hackers, and Meta trusts accounts with 2FA more.

1. Install **Google Authenticator** (or Microsoft Authenticator).
2. In Instagram: **☰ → Accounts Center → Password and security → Two-factor authentication**.
3. Select the Instagram account, then **Authentication app → Next**.
4. The app opens (or scan the code), and a 6-digit code appears. Type it back into Instagram.
5. **Save the backup codes**: screenshot them and store them in Google Drive or on paper. They are your only way back in if you lose the phone.
6. Repeat for the Facebook account in the same Accounts Center screen.
7. Also turn on 2FA for the new Gmail: **myaccount.google.com → Security → 2-Step Verification**.

## Step 5: Meta developer app and tokens (40 min)

This lets the agents post to Instagram, Facebook and Threads for you. The full click-by-click guide, with screenshots and exactly which permissions to tick, is in **`instagram/05-automation/docs/SETUP.md`** (the automation agent's folder). In short:

1. Go to **developers.facebook.com**, log in with the same Facebook account, and click **Get started** to register as a developer (free).
2. **My Apps → Create app.** Use case: **Manage everything on your Page / Instagram** (and add the **Threads API** use case). Name it `FSC Autoposter`.
3. Add the products **Instagram** (API setup with Instagram login or Facebook login, as SETUP.md says) and **Threads**.
4. Tick the permissions SETUP.md lists (for publishing, comments and insights).
5. Generate a token, then swap it for a **long-lived token** (60 days). The agents refresh it automatically before it expires.
6. Write down **what** you collected (App ID, App Secret, Instagram user ID, Page ID, tokens), but do **not** paste them anywhere yet. Step 12 collects them securely.

Because the app is only used on **your own** accounts, you do **not** need Meta App Review. Keep the app in its default mode, as SETUP.md explains.

## Step 6: Threads profile (3 min)

1. Install the **Threads** app and tap **Log in with Instagram** (choose `@firstsalaryclub`).
2. Import the bio and photo from Instagram, tap **Public profile**, then **Join Threads**.
That's it. The handle is the same automatically.

## Step 7: Bluesky account and app password (10 min)

1. Go to **bsky.app → Sign up**. Use the same Gmail.
2. Handle: `firstsalaryclub` (it becomes `@firstsalaryclub.bsky.social`).
3. Upload `profile-picture.png` as the avatar and `fb-cover.png` as the banner. Paste Bio B.
4. Go to **Settings → Privacy and security → App passwords → Add App Password**.
5. Name it `fsc-autoposter`, click **Next**, and you see a code like `abcd-efgh-ijkl-mnop`.
6. **Keep that page open** (or note it privately). It is shown only once. You'll enter it in Step 12. If you lose it, just delete it and make a new one.

## Step 8: Telegram channel, bot and private alert group (20 min)

**8a. The public channel (your owned audience)**
1. In Telegram, tap **✏️ (new) → New Channel**.
2. Name: `First Salary Club`. Description: Bio B. Photo: `profile-picture.png`.
3. Choose **Public channel**, set the link to `t.me/firstsalaryclub`, and tap **Save**.
4. Post `telegram-channel-banner.png` with the text "Welcome! Free CTC calculator + daily job/money tips. 📌" and **pin** it.

**8b. The bot (the agents' hands)**
1. Search **@BotFather** (blue tick) and tap **Start**.
2. Send `/newbot`.
3. Name: `FSC Bot`. Username: `firstsalaryclub_bot` (must end in `bot`; fallback `fsc_alerts_bot`).
4. BotFather replies with a **token** like `123456:ABC-...`. **This is a secret.** Don't paste it in chat; it goes in Step 12.
5. Optional: send `/setuserpic` and upload the profile picture.

**8c. Make the bot an admin of the channel**
1. Open your channel, tap the **name → Administrators → Add Admin**.
2. Search `firstsalaryclub_bot`, select it, and leave **Post messages** ON (turn the others off).
3. Tap **Save** or **Done**.

**8d. The private alert group (your emergency line, replacing WhatsApp)**
1. Tap **✏️ → New Group**, add `firstsalaryclub_bot`, and name the group `FSC Alerts`.
2. Keep it **private** (don't add anyone else).
3. In the group, send the message: `/start@firstsalaryclub_bot`.
4. Make sure Telegram notifications for this group are **ON**. This is where the agents ping you if something needs you.

**8e. Find the chat IDs (easy way):** you don't have to. After Step 12 saves the bot token, the session reads the bot's updates and finds the group's ID itself (it's a negative number like `-1001234567890`). The channel can simply be addressed as `@firstsalaryclub`.
**Manual way, only if asked:** on your laptop, open `https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates` in your own browser, with your token in place of `<YOUR_TOKEN>`. Find `"chat":{"id":-100...,"title":"FSC Alerts"`. That number is the alert chat ID. It is not a secret, but the token in the address bar is, so close the tab afterwards.

## Step 9: Topmate signup, KYC and 4 offerings (35 min)

**Fees (checked on topmate.io/fees, November 2026; confirm before launch):**
- No signup fee and no monthly fee.
- Topmate commission is **10%** on sales through your own link (our bio link), or **20%** if a new buyer finds you through Topmate's marketplace or search. On top of that there is a **~2% transaction charge**. So on your own link you keep about **88%**.
- Buyers pay a small separate platform fee in India: **₹0** up to ₹100, **₹5** for ₹101–199, and **₹10** for ₹200 and above.
- What you keep: Resume Pack ₹99 → about **₹87**; Interview Bank ₹149 → about **₹131** (buyer pays ₹154); Bundle ₹199 → about **₹175** (buyer pays ₹204). Free items cost nothing.
- Income tax on these earnings is your responsibility; Topmate may also deduct TDS. Ask a CA if your yearly earnings get large.

**Clicks:**
1. Go to **topmate.io**, click **Sign up**, and use the same Gmail.
2. Username: `firstsalaryclub`. Display name: `First Salary Club`. Upload the profile picture.
3. Open **Payments / Payouts → Complete KYC**. Enter your **PAN**, **bank account number + IFSC** (or UPI), and verify. KYC can take up to 1–2 working days, and you can create offerings meanwhile.
4. Go to **Services → + Add new → Digital product** (Topmate may label it "Digital Product / Download"). Create these four:

| # | Title | Price | File to upload (from `instagram/04-products/`) |
|---|---|---|---|
| 1 | Free CTC → In-Hand Calculator + Budget Sheet | ₹0 (free) | the calculator / budget sheet file(s) |
| 2 | Fresher Resume Pack | ₹99 | the resume pack file(s) |
| 3 | Interview Question Bank | ₹149 | the interview bank file(s) |
| 4 | Fresher Bundle (Resume + Interview + Calculator) | ₹199 | the bundle file(s) |

5. For each one, paste the title, description and cover image that the products agent prepared in `instagram/04-products/` (look for a listings or README file there), upload the file, set the price, and click **Save / Publish**.
6. Copy the 4 product links. These are not secret; you'll give them in Step 12.
7. Go back to Instagram, open **Edit profile → Links → Add external link**, and paste `topmate.io/firstsalaryclub`.

## Step 10: Cuelinks signup and approval (15 min + 1–3 days wait)

Cuelinks turns normal shopping links (Amazon, Flipkart, Myntra, courses and more) into affiliate links that pay you a commission.

1. Go to **cuelinks.com → Join as Publisher / Sign up**. Use the same Gmail.
2. When it asks for your channel or website, add **Instagram** `instagram.com/firstsalaryclub` and **Telegram** `t.me/firstsalaryclub`. Describe it as: "Career and personal-finance tips for Indian students and freshers."
3. Fill in payment details (PAN and bank) when asked.
4. Wait for the approval email (usually 1–3 days). Approval is more likely once the IG page has a few posts, so do this step on day 3–5 if you are rejected the first time.
5. After approval, log in and find:
   - **API key:** in your account menu, look for **API** / **API Access** / **Tools → API** (menu names change; search "API" on the dashboard). Copy the key **only into the Step 12 form**.
   - **Your Cuelinks publisher / channel ID:** shown on the profile or channel page.
   - Optional: the **Link Converter** under Tools, which the agents can also do through the API.

## Step 11: Public GitHub repo for media hosting (10 min)

Instagram's API can only post images and videos that sit at a public web address. A free public GitHub repo is that address.

1. Sign in to **github.com** (or create a free account with the same Gmail).
2. Click **+ → New repository**. Name: `fsc-media`. Choose **Public**, tick **Add a README**, and click **Create repository**.
3. Make a token that can only touch this repo: **your photo → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
   - Name `fsc-media-upload`; expiration 1 year.
   - Repository access: **Only select repositories → `fsc-media`**.
   - Permissions: **Contents → Read and write**. Nothing else.
   - Click **Generate**, and keep the page open for Step 12.
4. Never put anything private in this repo. Everything in it is public.

## Step 12: Hand over the credentials securely (15 min)

1. Tell the session: **"I'm ready to add the credentials."**
2. For each secret, the session pops up a **secure form**. Paste the value **only into that form**, never into the chat box.
3. You'll be asked for these, one form each:
   - Meta: App ID, App Secret, long-lived token(s), Instagram user ID, Facebook Page ID
   - Threads token (if separate)
   - Bluesky handle + **app password** (not your login password)
   - Telegram **bot token**
   - Cuelinks **API key**
   - GitHub **fine-grained token**
4. **Not secret** (fine to type in chat): your handles, the Telegram channel name, the 4 Topmate links, the GitHub repo name.
5. The session runs a test (a private "hello" in the FSC Alerts group and a check of each account) and tells you it's done.
6. If you ever pasted a secret in chat by accident: tell the session, then **revoke it** (BotFather `/revoke`, delete the Bluesky app password, regenerate the GitHub token or Meta secret) and send a new one through the form.

## Step 13: Optional later (skip for now)

- **YouTube Shorts:** reposting reels through the YouTube API needs Google's API audit before uploads can be public. Apply only after day 30 if reels do well. It's free, but it takes weeks.
- **Pinterest:** the Pinterest API needs a business account and app approval. Worth it later for evergreen salary and resume pins.
- Neither is needed to launch.

---

## What you will NEVER need to do

- Write captions, design posts, edit reels, or choose hashtags.
- Post anything on any platform, or remember a posting time.
- Reply to comments or DMs ("comment CTC" replies are automated).
- Update Topmate links in bios or posts, or make affiliate links.
- Check analytics. You get a short weekly summary in the FSC Alerts group.
- Renew tokens. The agents refresh them before they expire.
- Pay for any tool. The whole system is built on free tiers.

## When you MIGHT be contacted (rare)

All alerts arrive in your private **FSC Alerts** Telegram group, from your bot. Keep its notifications on. You'd only hear from it for:

| Alert | Why it happens | What you do (usually under 5 min) |
|---|---|---|
| **Meta security checkpoint** | Instagram sees a login from a server and asks "Was this you?" | Open the Instagram app, tap **"This was me"**, and enter the 2FA code if asked. |
| **Token expired or revoked** | You changed your Facebook password, or Meta reset access | Redo the token part of Step 5 (about 10 min), then use the secure form again. |
| **Account restricted / action blocked** | Instagram limits a new account | Do nothing for 24–48 h; the agents pause posting automatically. If it persists, appeal with the in-app button. |
| **Topmate KYC or payout issue** | A document needs re-upload | Log in to Topmate and re-upload. |
| **Cuelinks rejected** | Page too new | Re-apply after 2 weeks of posting (the alert tells you when). |
| **Bluesky / Telegram / GitHub key stopped working** | Revoked or expired | Make a new one (Steps 7, 8 or 11) and submit it through the secure form. |

If you get no alerts, everything is running. Silence is good news.
