# 03-render: First Salary Club render engine

This tool turns post JSON files into Instagram-ready media:

| kind       | output                                                                 |
|------------|------------------------------------------------------------------------|
| `carousel` | `out/<id>/slide-01.png …` at 1080×1350 (4:5) PNG                        |
| `reel`     | `out/<id>/reel.mp4` at 1080×1920, H.264 High yuv420p, 30 fps, silent stereo AAC track, faststart, ≤ 59.5 s; plus `out/<id>/cover.jpg` |

Each run also merges a summary into `out/render-report.json` (id, kind, render seconds, notes).

## Usage

```bash
node render.js <post.json|dir> [more...] [--out out/] [--only <id>] [--keep-html] [--crf 20]

node render.js samples                         # the 6 test posts
node render.js ../02-content/posts             # everything from the content agent
node render.js ../02-content/posts --only d01-reel
```

- `--keep-html` writes `out/<id>/page.html` so you can open the page in a browser and debug it (call `__build()`, then `seek(t)` or `__show(i)`).
- Requirements: Node 18+, `playwright` (Chromium), and `ffmpeg` for reels. The tool looks for ffmpeg in `$FFMPEG_PATH`, then on `PATH`, then in the `ffmpeg-static` npm package, then in the `imageio-ffmpeg` pip package.
- Fonts: Poppins is loaded locally from `fonts/`. Emoji use the system `Noto Color Emoji` font (Debian/Ubuntu package `fonts-noto-color-emoji`). Without it, emoji fall back to monochrome glyphs or empty boxes.
- Speed: about 1.4 s of wall time per second of video on 4 CPU cores. A 15 s reel takes about 20 s; a carousel takes under 1 s.

## How it works

1. `render.js` normalises the JSON (see the tolerance notes below) and writes one HTML page per post. The page inlines `lib/styles.css` and `lib/runtime.js` and embeds the post data.
2. `runtime.js` builds every slide or scene in the DOM, then **auto-fits** them:
   - Each `.fit` text element that overflows horizontally (for example, a long word) is shrunk on its own.
   - The whole content box's base `font-size` is then binary-searched down until nothing overflows. All sizes are in `em`, so everything scales together. Overflow is never clipped. When text shrinks below 55%, a note is printed.
3. Carousels: `__show(i)` is followed by a PNG screenshot.
4. Reels: `window.seek(t)` sets every animated property as a pure function of `t`. There are no CSS animations, timers or random numbers, so output is deterministic. One page instance steps through 30 fps. Each frame is a CDP JPEG screenshot piped into ffmpeg (`image2pipe` with mjpeg, encoded to libx264, mixed with `anullsrc` for silent AAC).
5. `cover.jpg` is captured at `post.cover_t` seconds if given. Otherwise it is taken when the first scene has fully animated in.

Brand chrome:
- Carousels: an `@firstsalary.club` watermark at the top left, an `n/N` counter at the top right, a lime "swipe →" pill on slide 1, and an optional `Source:` footer.
- Reels: the watermark sits just above the bottom safe zone. All content stays inside y = 270…1490 and x = 80…970, which keeps it clear of Instagram's top ~250 px, bottom ~350 px and right-side buttons.

## Input schema

```jsonc
{
  "id": "d01-reel",                 // output folder name (falls back to the file name)
  "kind": "carousel" | "reel",      // inferred from slides/scenes if missing
  "theme": "value" | "humor",       // value = clean grid; humor = dotted bg, meme-stroke hooks
  "slides": [ ... ] | "scenes": [ ... ],
  "cover_t": 1.2                    // optional (reels): cover frame time
  // any other fields (caption, hashtags, …) are ignored
}
```

In any text field, `*word*` is drawn in lime and `\n` starts a new line. Any slide can carry `source` (a string or an array). Data layouts also accept `note`.

### Carousel slide layouts (`layout`)
| layout | fields |
|---|---|
| `cover` | `heading`, `sub`, optional `kicker` |
| `list` | `heading`, `bullets[]` (`numbered:false` shows ✓ instead of numbers) |
| `tip` | `number` (digits are drawn as a big outlined numeral; anything else, such as "💡", as an emoji), `heading`, `body`, optional `label` |
| `vs` | `heading`, `left:{label,text}`, `right:{label,text}` (left has a coral accent, right has a green one; each side may also be a plain string) |
| `bars` | `heading`, `labels[]`, `values[]`, `unit` (`₹`, `₹/month`, `LPA`, `%` …), `highlight_index` (defaults to the max), or `prefix`/`suffix` instead of `unit` |
| `pie` | `heading`, `labels[]`, `values[]` (drawn as a donut; percentages are computed) |
| `table` | `heading`, `rows[[...]]` (row 0 is the header unless `header[]` is given) |
| `chat` | `title`, `messages:[{from:"me"\|"them", name, text, time?}]`, optional `status`, `day` |
| `meme` | `top`, `bottom`, `emoji` |
| `cta` | `heading`, `body`, `keyword` |

### Reel scene layouts (`layout`, each with `duration_s`, default 3)
| layout | fields | animation |
|---|---|---|
| `hook` | `text`, optional `sub` | words pop in one by one |
| `text` | `text`, `sub` | rise in |
| `counter` | `label`, `from`, `to`, `prefix`, `suffix`, optional `sub`, `note`, `tag` / `illustrative:true` | Indian-format number counts up with an ease-out |
| `lines` | `heading`, `items[]` | items slide in one by one |
| `bars` | `heading`, `labels[]`, `values[]`, `unit`, `highlight_index` | bars grow and values count up |
| `pie` | `heading`, `labels[]`, `values[]` | slices sweep in |
| `vs` | `left`, `right` (string or `{label,text}`), optional `heading` | left slides in, then VS, then right |
| `chat` | `title`, `messages[]` | typing indicator, then bubbles pop in; the header shows "typing…" |
| `pov` | `text`, `emoji`, optional `label` | label pop, then text, then a wobbling emoji |
| `cta` | `text`, `keyword` (may be null), optional `sub` | keyword pill pulses |

If a reel scene's duration sum goes over 59.5 s, all scenes are scaled down to fit.

### Tolerance / schema drift handled
- The layout key can be `layout`, `type`, `kind` or `template`. Aliases are accepted (`title→cover`, `bullets→list`, `compare→vs`, `chart→bars`, `donut→pie`, `outro→cta`, `stat→counter` …).
- When the layout key is missing, the layout is guessed from the fields (`messages→chat`, `labels+values→bars`, `rows→table`, `left+right→vs`, `from/to→counter` …).
- Cross-kind layouts work as well:
  - a reel scene of `list`/`tip`/`table`/`meme`/`cover` renders statically with a staggered rise;
  - a carousel slide of `hook`/`counter`/`pov`/`text` renders in its final state.
- Missing optional fields are skipped, non-numeric values are parsed (for example "₹50,000" becomes 50000), more than 20 carousel slides are truncated, and a scene without `duration_s` gets 3 s. Unknown layouts fall back to cover/text with a note.

## Adding a layout

1. In `lib/runtime.js`, add a builder:
   - Carousel: `CL.mylayout = (slide, inner, frame, content) => { add(inner, el('div','h2 fit', rich(slide.heading))); … }`.
   - Reel: `RL.mylayout = (scene, inner, content, frame) => { …build…; return { settle: 1.0, anim(lt, dur) { rise(myEl, pr(lt, 0, 0.5)); } } }`.
   - `anim` must depend only on `lt` (local time) and `dur`.
   - `settle` is the number of seconds after which the scene looks "complete"; it is used to pick the cover frame.
   - Helpers: `rise`, `slideX`, `pop`, `pr(lt,start,len)`, `eo` (ease-out) and `eback` (overshoot).
2. Add styles to `lib/styles.css`. Use `em` sizes so auto-fit works, and add class `fit` to headline-like blocks that must never overflow horizontally.
3. Optionally add an alias to `ALIAS` and a field-based guess to `layoutOf()`.
4. Add a sample to `samples/`, render it, and check the PNG or extracted frames (`ffmpeg -ss 3 -i out/<id>/reel.mp4 -frames:v 1 f.png`).

## Files
- `render.js`: CLI, normalisation, Playwright and ffmpeg pipeline
- `lib/runtime.js`: layouts, auto-fit, `seek(t)`
- `lib/styles.css`: brand styles (indigo #1B1F3B, lime #C6F432, coral #FF6B6B, green #22C55E, grey #A0A3BD)
- `fonts/`: local Poppins (copied from `03-design/fonts`)
- `samples/`: 6 test posts (a–f) covering every layout
- `out/`: rendered media (committed so it can be served publicly for the Instagram API)
