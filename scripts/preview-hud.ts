/**
 * Shows the keyed face the way it will actually appear: floating over someone else's app.
 *
 * A transparent PNG looks fine on a checkerboard and can still be wrong in the only place
 * that matters. The overlay sits on top of whatever you were using, so that is what this
 * renders it against — a light screen and a dark one, quiet and speaking.
 *
 * This is also where the speaking glow gets tuned, before any of it is written in Kotlin.
 * The Kotlin cannot be run here, and a glow that lands on a cheekbone instead of a lip is
 * invisible to a compiler.
 *
 *   npx tsx scripts/preview-hud.ts <keyedFace.png> [outputDir]
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CHROME = "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";

/** Feature positions as fractions of the image, measured by scripts/key-face.ts. */
export const FEATURES = {
  leftEye: { x: 0.298, y: 0.409 },
  rightEye: { x: 0.692, y: 0.408 },
  mouth: { x: 0.497, y: 0.646 },
};

const PANEL = 300;

function hud(mouthOpen: number, faceUri: string): string {
  const eyeGlow = (f: { x: number; y: number }) => `
    <div style="
      position:absolute; left:${f.x * 100}%; top:${f.y * 100}%;
      width:${PANEL * 0.1}px; height:${PANEL * 0.1}px; transform:translate(-50%,-50%);
      border-radius:50%;
      background:radial-gradient(circle, rgba(190,245,255,0.85) 0%, rgba(38,217,255,0.45) 35%, rgba(38,217,255,0) 70%);
    "></div>`;

  // The mouth glow traces the lip line rather than filling the mouth. The first attempt was
  // twice this size and read as a glowing bar stuck to the chin — the reference already has
  // lips, and the job is to light them, not to draw a new mouth on top.
  const mouthGlow = mouthOpen <= 0 ? "" : `
    <div style="
      position:absolute; left:${FEATURES.mouth.x * 100}%; top:${FEATURES.mouth.y * 100}%;
      width:${PANEL * 0.29}px; height:${PANEL * (0.022 + mouthOpen * 0.026)}px;
      transform:translate(-50%,-50%);
      border-radius:50%;
      opacity:${0.4 + mouthOpen * 0.6};
      background:radial-gradient(ellipse, rgba(214,250,255,0.95) 0%, rgba(38,217,255,0.55) 38%, rgba(38,217,255,0) 70%);
    "></div>`;

  return `
  <div style="position:relative; width:${PANEL}px; height:${PANEL}px;">
    <!--
      A soft dark scrim behind the head. Without it the face is invisible over a white app —
      cyan particles on white is almost no contrast, and the overlay has no say in what is
      underneath it. Dark enough to give the hologram something to sit on, transparent
      enough that you can still read the screen through it.
    -->
    <div style="
      position:absolute; inset:-6%;
      background:radial-gradient(ellipse at 50% 46%,
        rgba(4,9,16,0.62) 0%, rgba(4,9,16,0.46) 42%, rgba(4,9,16,0.16) 66%, rgba(4,9,16,0) 78%);
    "></div>
    <img src="${faceUri}" style="position:relative; width:100%; height:100%; opacity:0.94"/>
    ${eyeGlow(FEATURES.leftEye)}
    ${eyeGlow(FEATURES.rightEye)}
    ${mouthGlow}
  </div>`;
}

/** A stand-in for the app underneath, so the overlay is judged in context. */
function appScreen(dark: boolean, children: string): string {
  const bg = dark ? "#12151b" : "#ffffff";
  const fg = dark ? "#e6e9ee" : "#1b1f26";
  const bubble = dark ? "#232a34" : "#eef1f5";
  const rows = [
    "Are we still on for tomorrow?",
    "Yes — 7pm works. I'll book it.",
    "Perfect. Send me the address when you have it.",
  ];

  return `
  <div style="position:relative; width:${PANEL}px; height:${PANEL + 120}px; background:${bg};
              font-family:system-ui,-apple-system,sans-serif; overflow:hidden; border-radius:14px;">
    <div style="padding:14px 14px 8px; color:${fg}; font-size:13px; font-weight:600;">Messages</div>
    ${rows
      .map(
        (r, i) => `<div style="margin:8px 12px; padding:9px 12px; border-radius:12px;
          background:${bubble}; color:${fg}; font-size:12px; max-width:78%;
          ${i === 1 ? "margin-left:auto;" : ""}">${r}</div>`,
      )
      .join("")}
    <div style="position:absolute; left:50%; top:52%; transform:translate(-50%,-50%);">
      ${children}
    </div>
  </div>`;
}

function main(): void {
  const facePath = process.argv[2];
  const outDir = process.argv[3] ?? "/tmp/hud-preview";
  if (!facePath) throw new Error("usage: preview-hud.ts <keyedFace.png> [outputDir]");

  mkdirSync(outDir, { recursive: true });
  const faceUri = `data:image/png;base64,${readFileSync(facePath).toString("base64")}`;

  const html = `<!doctype html><html><body style="margin:0;background:#05070a;display:flex;gap:16px;padding:16px">
    ${appScreen(false, hud(0, faceUri))}
    ${appScreen(false, hud(1, faceUri))}
    ${appScreen(true, hud(0, faceUri))}
    ${appScreen(true, hud(1, faceUri))}
  </body></html>`;

  const htmlPath = join(outDir, "hud.html");
  writeFileSync(htmlPath, html);

  execFileSync(
    CHROME,
    [
      "--headless",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      "--virtual-time-budget=4000",
      `--screenshot=${join(outDir, "hud.png")}`,
      "--window-size=1320,470",
      `file://${htmlPath}`,
    ],
    { stdio: "pipe" },
  );

  console.log(`wrote ${join(outDir, "hud.png")}`);
}

main();
