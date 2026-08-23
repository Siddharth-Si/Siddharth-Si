/**
 * Renders the face to a PNG so it can actually be looked at.
 *
 * The first holographic head shipped without anyone seeing it, and it was bad — a random
 * mesh that read as a cracked windscreen, eyes like grey bars, a mouth floating below the
 * chin. All of that is obvious in one glance and invisible in a typecheck.
 *
 * Chromium is available in this environment, so an SVG can be rasterised locally and
 * inspected before it ever reaches a phone. This emits the same geometry the React Native
 * component draws, wraps it in an HTML page, and screenshots it.
 *
 *   npx tsx scripts/preview-face.ts [outputDir]
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { generateMesh } from "../agent/src/mesh";
import {
  BASE,
  BASE_RINGS,
  BODY_PATH,
  CONTOUR_PATHS,
  DOME,
  EAR_PATHS,
  EYE,
  HEAD_PATH,
  LOWER_LIP_PATH,
  MOUTH,
  NOSE_PATH,
  UPPER_LIP_PATH,
} from "../app/src/hud/geometry";

const CHROME = "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";
const CYAN = "#7FD6FF";

/**
 * Fakes a bloom by stacking the same stroke three times: wide and faint underneath, thin
 * and bright on top. SVG filters are unreliable on Android's renderer, and this costs
 * nothing.
 */
function glow(d: string, width = 1.1, opacity = 1): string {
  return [
    `<path d="${d}" stroke="${CYAN}" stroke-width="${width * 5}" fill="none" opacity="${0.06 * opacity}" stroke-linecap="round"/>`,
    `<path d="${d}" stroke="${CYAN}" stroke-width="${width * 2.4}" fill="none" opacity="${0.16 * opacity}" stroke-linecap="round"/>`,
    `<path d="${d}" stroke="${CYAN}" stroke-width="${width}" fill="none" opacity="${0.95 * opacity}" stroke-linecap="round"/>`,
  ].join("\n");
}

function buildSvg(mouthOpen: number): string {
  const mesh = generateMesh(DOME);

  const meshEdges = mesh.edges
    .map((edge) => {
      const a = mesh.points[edge.a];
      const b = mesh.points[edge.b];
      if (!a || !b) return "";
      const strength = ((a.weight + b.weight) / 2) * 0.34 + 0.06;
      return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${CYAN}" stroke-width="0.3" opacity="${strength.toFixed(2)}"/>`;
    })
    .join("\n");

  const meshDots = mesh.points
    .map(
      (p) =>
        `<circle cx="${p.x}" cy="${p.y}" r="${(0.35 + p.weight * 0.75).toFixed(2)}" fill="${CYAN}" opacity="${(0.25 + p.weight * 0.5).toFixed(2)}"/>`,
    )
    .join("\n");

  const rings = BASE_RINGS.map(
    (r, i) =>
      `<ellipse cx="${BASE.cx}" cy="${BASE.cy}" rx="${r.rx}" ry="${r.ry}" stroke="${CYAN}" stroke-width="${i === BASE_RINGS.length - 1 ? 1.6 : 1.0}" fill="none" opacity="${(0.35 + i * 0.16).toFixed(2)}"/>`,
  ).join("\n");

  const eyes = [EYE.leftX, EYE.rightX]
    .map(
      (x) => `
    <ellipse cx="${x}" cy="${EYE.y}" rx="${EYE.rx * 2.6}" ry="${EYE.ry * 2.6}" fill="${CYAN}" opacity="0.10"/>
    <ellipse cx="${x}" cy="${EYE.y}" rx="${EYE.rx * 1.5}" ry="${EYE.ry * 1.5}" fill="${CYAN}" opacity="0.22"/>
    <ellipse cx="${x}" cy="${EYE.y}" rx="${EYE.rx}" ry="${EYE.ry}" fill="#DFF4FF" opacity="0.95"/>`,
    )
    .join("\n");

  return `
<svg viewBox="0 0 200 260" width="400" height="520" xmlns="http://www.w3.org/2000/svg">
  <rect width="200" height="260" fill="#0B0E13"/>

  <!-- base rings -->
  ${rings}

  <!-- body -->
  ${glow(BODY_PATH, 0.9, 0.7)}

  <!-- head -->
  <path d="${HEAD_PATH}" fill="rgba(30,90,130,0.12)"/>
  ${glow(HEAD_PATH, 1.2)}

  <!-- mesh -->
  <g opacity="0.85">${meshEdges}</g>
  <g>${meshDots}</g>

  <!-- ears -->
  ${EAR_PATHS.map((d) => glow(d, 0.85, 0.75)).join("\n")}

  <!-- contours -->
  ${CONTOUR_PATHS.map((d) => glow(d, 0.8, 0.6)).join("\n")}
  ${glow(NOSE_PATH, 0.8, 0.65)}

  <!-- mouth interior: without this an open mouth is just a downturned lip, i.e. a frown -->
  <ellipse cx="${MOUTH.cx}" cy="${(MOUTH.y + mouthOpen * 3).toFixed(2)}" rx="${(11 - mouthOpen * 1.5).toFixed(2)}" ry="${(0.6 + mouthOpen * 5).toFixed(2)}" fill="#050A12" opacity="${(0.55 + mouthOpen * 0.4).toFixed(2)}"/>

  <!-- lips -->
  ${glow(UPPER_LIP_PATH, 0.9, 0.85)}
  <g transform="translate(0 ${(mouthOpen * 9).toFixed(2)}) ">
    ${glow(LOWER_LIP_PATH, 0.9, 0.85)}
  </g>

  <!-- eyes -->
  ${eyes}
</svg>`;
}

function main(): void {
  const outDir = process.argv[2] ?? "/tmp/face-preview";
  mkdirSync(outDir, { recursive: true });

  // Closed and open, side by side — the mouth is the part most likely to look wrong.
  const html = `<!doctype html><html><body style="margin:0;background:#0B0E13;display:flex">
    ${buildSvg(0)}${buildSvg(1)}
  </body></html>`;

  const htmlPath = join(outDir, "face.html");
  writeFileSync(htmlPath, html);

  execFileSync(
    CHROME,
    [
      "--headless",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--screenshot=${join(outDir, "face.png")}`,
      "--window-size=820,560",
      `file://${htmlPath}`,
    ],
    { stdio: "pipe" },
  );

  console.log(`wrote ${join(outDir, "face.png")}`);
}

main();
