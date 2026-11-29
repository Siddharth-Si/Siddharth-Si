# Runbook

## What the daily scheduled agent does

A scheduled Claude cloud session runs once or twice a day (recommended: about 11:30 and
18:30 IST, shortly before the 13:00 / 19:30 post slots) plus an hourly comments run if your plan
allows. All commands run from `instagram/05-automation/`.

1. **Generate the next posts.** Read `02-content/content-strategy.md` and `calendar.csv`. If fewer
   than 7 days of specs exist in `02-content/posts/`, write the next specs (same JSON shape).
2. **Render.** Run the renderer in `03-render` so every due post has
   `03-render/out/<id>/slide-NN.png|jpg` (carousel) or `reel.mp4` + `cover.jpg` (reel).
3. **Prepare + validate.**
   `python -m fsc_auto prepare-media` (PNG to JPEG; Instagram only accepts JPEG images), then
   `python -m fsc_auto validate`. Fix or drop any post that reports `ERROR`; never publish it.
4. **Commit media to the public media repo.** Copy `03-render/out/<id>/` for the next 2 days into
   `<media repo>/media/<id>/`, commit, push. Wait about a minute (raw.githubusercontent.com
   caching). `run-due` checks every URL is public before posting.
5. **Publish.** `python -m fsc_auto run-due --live`. This posts everything whose date and IST
   time have passed (and is less than 48h late) to every enabled platform that has not
   already got it. Re-running is safe: published items are never re-posted.
6. **Comments.** `python -m fsc_auto comments --live` (hourly if possible). It replies publicly
   with a rotating template, and sends one private reply DM per keyword comment (within 7 days).
7. **Tokens (weekly is enough).** `python -m fsc_auto refresh-tokens --live`.
8. **Health.** `python -m fsc_auto health --live` sends the summary to your private Telegram
   chat. The exit code is 2 when something is FAIL.
9. **Save state.** Commit `05-automation/state/state.json` (no secrets in it) so the next
   session knows what was posted and which comments were handled. Never commit `.env` or
   `state/secrets.local.json`.

Any crash is recorded in state and, in `--live`, sent to the Telegram alert chat immediately.

## Reading the health message

`[OK]` all good. `[WARN]` look today. `[FAIL]` something is broken: act now.

## What to do for each failure

| Message | Meaning | Fix |
|---|---|---|
| `TOKEN INVALID/EXPIRED` / `AUTH/TOKEN problem` / error code 190 | Token expired, password changed, or permission removed | Redo SETUP Step 4 (Meta) or Step 5 (Threads) and update the secret. Use the never-expiring Page token for IG/FB. |
| `expires ... (Nd left) - run refresh-tokens` | Token expires within 10 days | `refresh-tokens --live`. If it says a NEW VALUE was written to `state/secrets.local.json`, copy it into the environment secret (cloud machines are temporary). |
| `skipped (no credentials: ...)` | That platform's secrets are missing | Add them (SETUP Step 9) or ignore if you don't use that platform. |
| `media URL is not publicly reachable` | Media not pushed, repo private, or wrong owner/repo/branch | Check the media repo is public and the file opens in a private browser window. Next run retries automatically. |
| `media host not configured` | `MEDIA_GITHUB_OWNER`/`REPO` or `MEDIA_BASE_URL` missing | Set them. |
| IG `container ... ERROR` / 2207052 / 9004 "could not fetch media" | Instagram could not download or process the file | Check that images are JPEG and the reel is MP4 H.264 + AAC, 9:16, 3s-15min (`validate` checks this). If raw.githubusercontent.com is the problem, switch to GitHub Pages (SETUP Step 8, Option B). |
| `content_publishing_limit reached` | Over 100 posts in 24h (should never happen) | Wait 24h. Check that nothing is looping. |
| `RETRY (n/3)` | Temporary error; retried on the next run | Nothing, unless it reaches `FAILED`. |
| `FAILED 3x, not retrying` | Gave up after 3 attempts | Read `last_error`, fix the cause, then in `state/state.json` set that platform's `status` to `pending` and `attempts` to `0`, commit, and re-run `run-due --live`. |
| `UNCERTAIN` | A run stopped mid-publish (or timed out) on a non-Instagram platform; the post may or may not be live | Open that platform. If the post is there, set `status` to `published`; if not, to `pending`. Never re-run blindly. |
| `missed its window` | The post was more than 48h late, so it was not auto-posted (to avoid floods) | Post it manually with `publish --id X --platforms ig --live` or let it go. |
| `invalid, not published` | Spec or media failed validation | Fix the spec or re-render; run `validate`. |
| `no real link configured for KEYWORD` / `REPLACE_ME placeholders` | `config/links.json` still has placeholders | Put the real link in. |
| `DM to comment ... interrupted` | A DM call was cut off; it is never retried, to avoid double DMs | Check the Instagram inbox and reply by hand if needed. |
| Comments error `(#10) ... instagram_manage_messages` / `551` | Messaging permission missing or "Allow access to messages" is off | SETUP Step 2.4 and Step 3.6. |
| `rate limited; stopping this run` | Meta throttled us | Nothing: the next run continues. Lower `comments.max_replies_per_run` if it repeats. |
| `no upcoming posts queued` | Content pipeline stalled | Run the content/render agents. |
| `CRASHED: ...` | Bug or unexpected data | Read the traceback in the session log; fix it; re-run. State is saved after every step, so re-running is safe. |

## Emergency stop

Remove (or blank) the platform's token secret: the platform is skipped on the next run. To stop
everything, disable the scheduled task. Nothing posts without `--live`.

## Manual commands

```bash
python -m fsc_auto plan                                      # schedule + per-platform status
python -m fsc_auto publish --id d03-reel --platforms ig,fb   # dry-run preview
python -m fsc_auto publish --id d03-reel --platforms ig,fb --live
```
