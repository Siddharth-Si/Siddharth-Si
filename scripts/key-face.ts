/**
 * Turns the reference photograph into a HUD asset.
 *
 * The reference is a glowing head on a solid black field. Dropped into the overlay as-is it
 * would paint an opaque black rectangle across whatever app you were using — the one thing a
 * heads-up display must never do. So the black has to become transparent before it is any
 * use, and that is what "enhancing the image" actually means here.
 *
 * The image is additive light on black: every pixel's brightness *is* its opacity. So alpha
 * comes from the brightest channel rather than from luma, because luma weights red heavily
 * and the whole picture is cyan — luma would erase the faint particles that make the
 * silhouette read.
 *
 * There is no image library in this environment, so Chromium does the pixel work: canvas
 * reads the JPEG, rewrites the alpha, and a transparent screenshot writes the PNG back out.
 *
 *   npx tsx scripts/key-face.ts <input.jpg> <outputDir>
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CHROME = "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";

/** Below this the pixel is background, not a dim particle. Tuned by looking at the result. */
const FLOOR = 0.055;

/**
 * Lifts faint particles so the head keeps its outer haze instead of dissolving to a core.
 * Below 1 brightens; 1 would be a straight linear key.
 */
const GAMMA = 0.8;

/**
 * The source is premultiplied against black, so dim pixels carry dim colour. Dividing the
 * colour back out restores full-saturation cyan; the floor stops it amplifying noise in the
 * near-black background into coloured speckle.
 */
const UNPREMULTIPLY_FLOOR = 0.42;

function page(jpegDataUri: string, size: number): string {
  return `<!doctype html>
<html><body style="margin:0;background:transparent">
<canvas id="out" width="${size}" height="${size}" style="display:block"></canvas>
<pre id="report" style="display:none"></pre>
<script>
const img = new Image();
img.onload = () => {
  const size = ${size};
  const canvas = document.getElementById("out");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);

  const frame = ctx.getImageData(0, 0, size, size);
  const px = frame.data;

  // Feature hunt, done on the original pixels before they are rewritten. The eyes are the
  // brightest thing in the picture by a wide margin, so they can be found rather than
  // guessed at — and a guessed eye position puts the glow on a cheekbone.
  const bright = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const l = Math.max(px[i], px[i + 1], px[i + 2]) / 255;
      if (l > 0.93) bright.push([x, y, l]);
    }
  }

  const band = bright.filter((p) => p[1] > size * 0.30 && p[1] < size * 0.52);
  const centroid = (pts) => {
    if (!pts.length) return null;
    let sx = 0, sy = 0;
    for (const p of pts) { sx += p[0]; sy += p[1]; }
    return [sx / pts.length / size, sy / pts.length / size];
  };
  const left = centroid(band.filter((p) => p[0] < size * 0.5));
  const right = centroid(band.filter((p) => p[0] >= size * 0.5));

  // Silhouette bounds, so the Kotlin can crop to the head instead of to the canvas.
  let minX = size, maxX = 0, minY = size, maxY = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (Math.max(px[i], px[i + 1], px[i + 2]) / 255 > 0.16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // The alpha key itself.
  for (let i = 0; i < px.length; i += 4) {
    const l = Math.max(px[i], px[i + 1], px[i + 2]) / 255;
    let a = (l - ${FLOOR}) / (1 - ${FLOOR});
    a = a <= 0 ? 0 : Math.pow(Math.min(1, a), ${GAMMA});

    if (a <= 0) {
      px[i] = px[i + 1] = px[i + 2] = 0;
      px[i + 3] = 0;
      continue;
    }

    const divisor = Math.max(a, ${UNPREMULTIPLY_FLOOR});
    px[i] = Math.min(255, px[i] / divisor);
    px[i + 1] = Math.min(255, px[i + 1] / divisor);
    px[i + 2] = Math.min(255, px[i + 2] / divisor);
    px[i + 3] = Math.round(a * 255);
  }

  ctx.putImageData(frame, 0, 0);

  document.getElementById("report").textContent = JSON.stringify({
    leftEye: left,
    rightEye: right,
    bounds: [minX / size, minY / size, maxX / size, maxY / size],
    brightPixels: bright.length,
  });
  document.title = "keyed";
};
img.src = "${jpegDataUri}";
</script>
</body></html>`;
}

function main(): void {
  const input = process.argv[2];
  const outDir = process.argv[3] ?? "/tmp/face-keyed";
  if (!input) throw new Error("usage: key-face.ts <input.jpg> <outputDir>");

  mkdirSync(outDir, { recursive: true });

  const jpeg = readFileSync(input).toString("base64");
  const html = page(`data:image/jpeg;base64,${jpeg}`, 740);
  const htmlPath = join(outDir, "key.html");
  writeFileSync(htmlPath, html);

  const base = [
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--virtual-time-budget=4000",
  ];

  // Transparent background, or the screenshot would helpfully paint the black back in.
  execFileSync(
    CHROME,
    [
      ...base,
      "--default-background-color=00000000",
      `--screenshot=${join(outDir, "face_hologram.png")}`,
      "--window-size=740,740",
      `file://${htmlPath}`,
    ],
    { stdio: "pipe" },
  );

  const dom = execFileSync(CHROME, [...base, "--dump-dom", `file://${htmlPath}`], {
    stdio: "pipe",
  }).toString();

  const report = dom.match(/<pre id="report"[^>]*>(.*?)<\/pre>/s)?.[1] ?? "";
  console.log(`wrote ${join(outDir, "face_hologram.png")}`);
  console.log(`features ${report.trim() || "(not reported)"}`);
}

main();
