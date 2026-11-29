# Setup guide (one time, about 1-2 hours)

This guide is written for someone who has never used a developer tool. Follow it top to bottom.
Every value you collect goes into the list in **Step 9**. Never paste a token into a chat, a
GitHub file, or a screenshot.

> Menu names on Meta's sites change often. If a button has a slightly different name, look for
> the closest match. Last checked: November 2026 (Graph API v26.0, Threads API v1.0).

What you will end up with:

| Value | Where it comes from |
|---|---|
| `IG_USER_ID`, `IG_ACCESS_TOKEN` | Meta developer app (Step 3-4) |
| `FB_PAGE_ID`, `FB_PAGE_ACCESS_TOKEN` | Same as above |
| `META_APP_ID`, `META_APP_SECRET` | Meta app settings (Step 3) |
| `THREADS_USER_ID`, `THREADS_ACCESS_TOKEN` | Threads use case (Step 5) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `TELEGRAM_ALERT_CHAT_ID` | Telegram (Step 6) |
| `BSKY_HANDLE`, `BSKY_APP_PASSWORD` | Bluesky (Step 7) |
| `MEDIA_GITHUB_OWNER`, `MEDIA_GITHUB_REPO` (or `MEDIA_BASE_URL`) | GitHub (Step 8) |

You can skip any platform. The system only posts where all of that platform's values are set
and prints "skipped (no credentials)" for the rest.

---

## Step 1 - Make the Instagram account a Creator account

1. Open the Instagram app and go to your profile.
2. Tap the **menu (three lines)** at the top right, then **Settings and activity**.
3. Scroll to **For professionals** and tap **Account type and tools**.
4. Tap **Switch to professional account**, choose a category (for example *Education* or
   *Personal finance*), then choose **Creator**. (Business also works.)
5. Keep the account **public**.

## Step 2 - Create a Facebook Page and link it to Instagram

The Instagram API used here ("Instagram API with Facebook Login") needs a Facebook Page linked to
the Instagram account.

1. On a computer, log in to facebook.com with your personal account (it stays private; the Page
   is what people see).
2. Go to **facebook.com/pages/create**. Page name: *First Salary Club*. Category: *Education*
   or *Financial service*. Click **Create Page**. Add the same profile picture as Instagram.
3. Link Instagram: open the Page, click **Settings** (left menu) > **Linked accounts**
   (sometimes under *Professional dashboard* > *Linked accounts*) > **Instagram** > **Connect
   account**, and log in to Instagram. Allow access to messages when asked (needed for keyword DMs).
4. In the Instagram app also check: **Settings and activity > Messages and story replies > Message
   controls > Connected tools > Allow access to messages** is **ON**. Without this, keyword DMs
   (private replies) fail.

## Step 3 - Create the Meta developer app

1. Go to **developers.facebook.com**, click **Get started** and register as a developer with
   the same Facebook account (verify your phone number if asked).
2. Click **My Apps** > **Create app**.
3. App name: `FSC Automation` (any name). Contact email: yours.
4. **Use cases** screen: choose
   - **Manage messaging & content on Instagram**, and on its setup screen choose
     **API setup with Facebook login** (NOT "Instagram login": audio, the Page link and some
     features need the Facebook Login variant);
   - **Manage everything on your Page** (for Facebook Page posts and Reels).
   If the screen only lets you pick one, pick the Instagram one and add the other later from
   **Use cases > Add use cases**.
5. Business portfolio: choose **I don't want to connect a business portfolio yet** (fine for
   your own accounts). Click **Create app**.
6. Open **Use cases** > **Customize** next to each use case and make sure these permissions are
   **Added** (the button says *Add*; click it if not added):
   - `instagram_basic`
   - `instagram_content_publish`
   - `instagram_manage_comments`
   - `instagram_manage_messages`
   - `pages_show_list`
   - `pages_read_engagement`
   - `pages_manage_posts`
   - `business_management` (only needed if your Page sits inside a Meta Business portfolio)
7. Go to **App settings > Basic**. Copy the **App ID** (`META_APP_ID`) and click **Show** next
   to **App secret** (`META_APP_SECRET`). Treat the secret like a password.

**Do I need App Review?** No. These permissions have **Standard Access**, which works for
accounts that have a role on the app (you are the app Admin). Your app can stay in
**Development mode** forever; it only needs App Review / Live mode if *other people's* accounts
would use it. Business verification is also not needed.

## Step 4 - Get the Instagram and Facebook tokens and IDs

1. Open **developers.facebook.com/tools/explorer** (Graph API Explorer).
2. Top right: **Meta App** = your app. **User or Page** = *User Token*.
3. Click **Add a permission** and tick all the permissions from Step 3.6.
4. Click **Generate Access Token**, log in, and on the pop-ups choose **your Page** and
   **your Instagram account** and allow everything.
5. Make the token long-lived: click the blue **i** next to the token > **Open in Access Token
   Tool** > at the bottom click **Extend Access Token** > copy the new long-lived token (valid
   about 60 days). Paste it back into the Explorer's token box.
6. In the Explorer, type `me/accounts` in the query box and click **Submit**. In the answer, find
   your Page and copy:
   - `id` -> **`FB_PAGE_ID`**
   - `access_token` -> **`FB_PAGE_ACCESS_TOKEN`**. A Page token made from a long-lived user token
     **does not expire**. Check it: paste it into **developers.facebook.com/tools/debug/accesstoken**
     - "Expires" should say **Never**.
7. Type `<FB_PAGE_ID>?fields=instagram_business_account` and click **Submit**. Copy the
   `instagram_business_account.id` -> **`IG_USER_ID`** (a long number starting with 1784...).
8. **`IG_ACCESS_TOKEN`**: use the same never-expiring Page token from 6. (The long-lived user token
   also works but expires after 60 days.)

## Step 5 - Threads

1. In your Meta app: **Use cases > Add use cases > Access the Threads API**. If the dashboard
   says Threads cannot be combined with your other use cases, create a **second app** just for
   Threads (same steps as Step 3) and use it here.
2. **Customize** the Threads use case and add `threads_basic` and `threads_content_publish`.
3. **App roles > Roles > Add People > Threads Tester** and enter your Threads username.
4. In the Threads app on your phone: **Settings > Account > Website permissions > Invites**, and
   accept the invite.
5. Back in the Threads use case **Settings**, use the **User Token Generator**, click **Generate
   access token** for your account, and copy it -> **`THREADS_ACCESS_TOKEN`** (long-lived, ~60 days;
   the daily job refreshes it and warns you 10 days before expiry).
6. In a browser, open
   `https://graph.threads.net/v1.0/me?fields=id,username&access_token=PASTE_TOKEN` and copy `id`
   -> **`THREADS_USER_ID`**. Close the tab afterwards (the token is in the address bar).

## Step 6 - Telegram (channel + your private emergency chat)

1. In Telegram, open **@BotFather**, send `/newbot`, pick a name (`First Salary Club`) and a
   username ending in `bot`. Copy the token -> **`TELEGRAM_BOT_TOKEN`**.
2. Create the channel: **pencil icon > New Channel**, name it, make it **Public** with a link
   such as `t.me/firstsalaryclub`. Then `TELEGRAM_CHANNEL_ID` = `@firstsalaryclub`.
   (Private channel? Forward any channel post to **@userinfobot**; it shows an id like
   `-100123...`; use that.)
3. Channel **Settings > Administrators > Add Admin** > search your bot > allow **Post messages**.
4. Alert chat (where health reports and emergencies arrive): open your bot, press **Start**, send
   `hi`. Then open `https://api.telegram.org/bot<TOKEN>/getUpdates` in a browser and copy the
   number after `"chat":{"id":` -> **`TELEGRAM_ALERT_CHAT_ID`**. Only you should be in this chat.

## Step 7 - Bluesky

1. Create the account at **bsky.app** (handle like `firstsalaryclub.bsky.social`) ->
   **`BSKY_HANDLE`**.
2. **Settings > Privacy and security > App passwords > Add App Password**, name it `fsc-auto`, and
   copy it -> **`BSKY_APP_PASSWORD`**. (Never use your real password.)

## Step 8 - Public media hosting on GitHub

Instagram, Facebook and Threads do not accept file uploads from us; they **download** each image
or video from a **public URL**. So the rendered media must sit in a **public** place. Telegram
and Bluesky upload files directly and do not need this.

Option A (default) - a separate public repo, served via raw.githubusercontent.com:
1. On github.com click **+ > New repository**. Name: `fsc-media`. Choose **Public**. Tick
   **Add a README**. Click **Create repository**.
2. Set `MEDIA_GITHUB_OWNER` = your GitHub username, `MEDIA_GITHUB_REPO` = `fsc-media`,
   `MEDIA_GITHUB_BRANCH` = `main`, `MEDIA_PATH_PREFIX` = `media`.
3. The daily job copies `03-render/out/<post-id>/...` into `fsc-media/media/<post-id>/...` and
   pushes it. A file then lives at
   `https://raw.githubusercontent.com/<owner>/fsc-media/main/media/<post-id>/slide-01.jpg`.
4. Give the scheduled Claude session access to this repo (add it to the session's repositories).

Option B (recommended if Instagram rejects videos from raw.githubusercontent.com, error
"media could not be fetched" / 2207052 / 9004): in the same repo go to **Settings > Pages >
Branch: main / root > Save**. Then set `MEDIA_HOST_KIND=base_url` and
`MEDIA_BASE_URL=https://<owner>.github.io/fsc-media/media`. GitHub Pages sends proper video
content types.

Anything placed in this repo is public. Only put finished post media there - never the content
plan, state, or anything private. Keep your main project repo private if you prefer.

## Step 9 - Where the secrets go

**Cloud (the scheduled Claude session):** open the session's **environment settings** on
claude.ai and add each value as an environment variable/secret with the exact names from
`.env.example`. If your environment supports *network secrets* injected by a proxy, you can store
the Meta tokens that way for the hosts `graph.facebook.com` and `graph.threads.net` (header
`Authorization: Bearer`) and put any dummy value such as `proxy-injected` in `IG_ACCESS_TOKEN`
etc. Telegram (token is in the URL) and Bluesky (password in the login body) must be normal
environment secrets.

**Your own computer (optional):** copy `.env.example` to `.env` in `05-automation/` and fill it
in. `.env` is git-ignored. Never commit it.

**Links for keyword DMs:** edit `config/links.json` and replace every `REPLACE_ME` URL with your
real product links (Gumroad/Topmate/Notion etc.). Until you do, the bot replies publicly but
does not send DMs, and the health report reminds you.

## Step 10 - Test (safe)

```bash
cd instagram/05-automation
pip install -r requirements.txt
python -m fsc_auto validate        # specs + media OK?
python -m fsc_auto health          # dry-run: shows which platforms are enabled
python -m fsc_auto health --live   # real token check; you should get a Telegram message
python -m fsc_auto publish --id <post-id> --platforms tg --live   # first real post, Telegram only
```

Then try Instagram with one post: `publish --id <post-id> --platforms ig --live`.
