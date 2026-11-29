# First Salary Club - automation (05-automation)

Publishes the rendered posts to **Instagram, Facebook Page, Threads, Bluesky and Telegram**,
runs the Instagram **comment + keyword-DM bot**, manages **tokens**, and sends a **health report**
to a private Telegram chat. Official APIs only. **Dry-run by default**: nothing goes out and no
state is written unless you add `--live`.

## Quick start

```bash
cd instagram/05-automation
pip install -r requirements.txt          # requests, python-dotenv, pytest (Python 3.13)
cp .env.example .env                     # fill in (see docs/SETUP.md); never commit .env
python -m fsc_auto validate              # specs, media, caption <=2200, <=30 hashtags, 2-10 slides, ffprobe
python -m fsc_auto plan                  # what's due, per-platform status
python -m fsc_auto run-due               # rehearse (dry-run)
python -m fsc_auto run-due --live        # publish everything due (IST) and not yet posted
python -m fsc_auto comments --live       # public replies + one private reply per keyword comment
python -m fsc_auto refresh-tokens --live # record/refresh token expiry
python -m fsc_auto health --live         # report -> TELEGRAM_ALERT_CHAT_ID
python -m pytest                         # offline tests (mocked HTTP)
```

Other commands: `publish --id X [--platforms ig,fb,threads,bsky,tg]`, `prepare-media [--id X]`
(PNG to JPEG via ffmpeg; Instagram only takes JPEG).

## Inputs

- Specs: `../02-content/posts/<id>.json`; replies: `../02-content/comment-replies.json`;
  DMs: `../02-content/dm-messages.json` (`{LINK}`, `{NAME}`); links: `config/links.json`.
- Media: `../03-render/out/<id>/slide-NN.jpg|png` or `reel.mp4` + `cover.jpg`.
- Settings and pinned API versions: `config/settings.json`. Secrets: environment only.
- State: `state/state.json` (no secrets; commit it so cloud runs remember what was posted).

## API versions (pinned in config/settings.json)

| Platform | API |
|---|---|
| Instagram (Facebook Login) + Facebook Page | `graph.facebook.com/v26.0` (released 2026-07-29), Reels upload via `rupload.facebook.com/video-upload/v26.0` |
| Threads | `graph.threads.net/v1.0` |
| Bluesky | AT Protocol XRPC on `bsky.social` (app password) |
| Telegram | Bot API (`sendMediaGroup`, `sendVideo`, `sendMessage`) |

Instagram features used: carousel (children, parent, poll, `media_publish`), Reels
(`video_url`, `cover_url`, `share_to_feed`), Trial Reels (`trial_params.graduation_strategy=SS_PERFORMANCE`),
`is_ai_generated` AI-disclosure label, `alt_text`, `content_publishing_limit`, comment replies,
private replies (`recipient.comment_id`). The Instagram Audio API (June 2026) is wired but
**disabled** until its exact field names are confirmed (`instagram.audio` in settings); posts go
out without added audio meanwhile.

## Safety

- Platforms without complete credentials are skipped with a note.
- Each (post, platform) is posted once. Interrupted Instagram posts are recovered via the
  container status. Other platforms go to `uncertain` and wait for a human instead of risking a
  double post.
- Comment ids are recorded before each action, so no DM or reply is sent twice. No DM is sent
  while a link is still a `REPLACE_ME` placeholder.
- Every failure is written to state and shows up in `health`. Crashes in `--live` alert Telegram.
- The media repo must be **public** (IG/FB/Threads download from public URLs).

Docs: [docs/SETUP.md](docs/SETUP.md) (click-by-click account setup), [docs/RUNBOOK.md](docs/RUNBOOK.md)
(daily routine and the fix for each failure).
