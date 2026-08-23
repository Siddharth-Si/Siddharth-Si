/**
 * Renders the particle head to a PNG through headless Chromium, so the look can be judged
 * before any of it reaches a phone. The Kotlin port is a translation of whatever this
 * settles on.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { generateHeadCloud, type Region } from "./headCloud";

const CHROME = "/opt/pw-browsers/chromium-1194/chrome-linux/chrome";

/** Electric cyan. The muted blue used before read as pencil, not hologram. */
const CYAN = "#26D9FF";
const CORE = "#CFF4FF";
/** Lit, not white. Switching the mouth to near-white blew it out into a solid blob. */
const LIT = "#8CEEFF";

function buildSvg(speaking: boolean): string {
  const cloud = generateHeadCloud();

  /** Speaking lights the lips and the jaw — the parts that actually move when you talk. */
  const boost = (region: Region): number =>
    speaking && (region === "lip" || region === "jaw") ? 1 : 0;

  const edges = cloud.edges
    .map((e) => {
      const a = cloud.points[e.a]!;
      const b = cloud.points[e.b]!;
      const lit = Math.max(boost(a.region), boost(b.region));
      const alpha = Math.min(1, e.weight * 0.62 + 0.14 + lit * 0.36);
      const width = 0.17 + lit * 0.2;
      return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${lit ? LIT : CYAN}" stroke-width="${width}" opacity="${alpha.toFixed(2)}"/>`;
    })
    .join("");

  const dots = cloud.points
    .map((p) => {
      const lit = boost(p.region);
      const r = 0.28 + p.weight * 0.62;
      const alpha = Math.min(1, 0.34 + p.weight * 0.66);
      const core = `<circle cx="${p.x}" cy="${p.y}" r="${r.toFixed(2)}" fill="${lit ? LIT : CYAN}" opacity="${alpha.toFixed(2)}"/>`;
      if (!lit) return core;
      const halo = `<circle cx="${p.x}" cy="${p.y}" r="${(r * 3.4).toFixed(2)}" fill="${LIT}" opacity="0.13"/>`;
      return halo + core;
    })
    .join("");

  const eyes = [79, 121]
    .map(
      (x) => `
    <ellipse cx="${x}" cy="92" rx="9" ry="5.5" fill="${CYAN}" opacity="0.18"/>
    <ellipse cx="${x}" cy="92" rx="5" ry="3.2" fill="${CYAN}" opacity="0.5"/>
    <ellipse cx="${x}" cy="92" rx="2.6" ry="1.9" fill="${CORE}" opacity="0.98"/>`,
    )
    .join("");

  return `
<svg viewBox="0 0 200 215" width="380" height="409" xmlns="http://www.w3.org/2000/svg">
  <rect width="200" height="215" fill="#04060B"/>
  <g>${edges}</g>
  <g>${dots}</g>
  ${eyes}
</svg>`;
}

function main(): void {
  const outDir = process.argv[2] ?? "/tmp/cloud-preview";
  mkdirSync(outDir, { recursive: true });

  const html = `<!doctype html><html><body style="margin:0;background:#04060B;display:flex">
    ${buildSvg(false)}${buildSvg(true)}
  </body></html>`;

  const htmlPath = join(outDir, "cloud.html");
  writeFileSync(htmlPath, html);

  execFileSync(
    CHROME,
    [
      "--headless",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--screenshot=${join(outDir, "cloud.png")}`,
      "--window-size=780,420",
      `file://${htmlPath}`,
    ],
    { stdio: "pipe" },
  );

  console.log(`wrote ${join(outDir, "cloud.png")}`);
}

main();
