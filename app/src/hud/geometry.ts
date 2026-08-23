/**
 * The head, as coordinates.
 *
 * Separated from the component so the shape can be retuned without touching rendering, and
 * so every magic number sits in one place with a name. All coordinates are in the SVG's
 * 200×260 viewBox, not screen points — the whole face scales as one unit.
 */

export const VIEW = { width: 200, height: 260 } as const;

/** Skull dome — also the region the mesh is scattered across. */
export const SKULL = { cx: 100, cy: 84, rx: 46, ry: 60 } as const;

export const EYE = {
  y: 92,
  leftX: 81,
  rightX: 119,
  rx: 7.5,
  ry: 3.6,
} as const;

export const MOUTH = { cx: 100, y: 130, halfWidth: 15 } as const;

/**
 * Head silhouette: skull, cheeks, jaw, chin. Symmetric about x=100.
 *
 * Drawn as one closed path rather than an ellipse because a human head is not an ellipse —
 * the taper from cheekbone to chin is most of what makes a shape read as a face.
 */
export const HEAD_PATH = [
  "M100 24",
  "C74 24 54 44 54 78", // left skull
  "C54 100 57 114 64 126", // left cheek
  "C72 141 86 150 100 150", // left jaw to chin
  "C114 150 128 141 136 126", // right jaw
  "C143 114 146 100 146 78", // right cheek
  "C146 44 126 24 100 24", // right skull
  "Z",
].join(" ");

/** Neck and shoulders. Open path — it runs off the bottom of the frame like the reference. */
export const BODY_PATH = [
  "M86 148 L86 176",
  "M114 148 L114 176",
  "M18 222 C42 190 66 176 86 176 L114 176 C134 176 158 190 182 222",
].join(" ");

/** Ears. Small arcs on the silhouette edge. */
export const EAR_PATHS = [
  "M55 76 C46 74 44 92 54 98",
  "M145 76 C154 74 156 92 146 98",
] as const;

/** Brow ridges and cheekbone contours — the lines that suggest a face rather than a mask. */
export const CONTOUR_PATHS = [
  "M68 80 C76 74 88 74 94 79", // left brow
  "M132 80 C124 74 112 74 106 79", // right brow
  "M66 104 C74 116 82 122 92 126", // left cheekbone
  "M134 104 C126 116 118 122 108 126", // right cheekbone
] as const;

/** Nose: bridge down from between the brows, then nostrils. */
export const NOSE_PATH = "M100 84 L100 112 M92 116 C96 119 104 119 108 116";

/** Upper lip. The lower lip lives in the animated group so the mouth can open. */
export const UPPER_LIP_PATH = "M85 129 C92 124 108 124 115 129 C108 132 92 132 85 129";

/** Lower lip. Sits in a group that drops and stretches as the mouth opens. */
export const LOWER_LIP_PATH = "M85 130 C92 138 108 138 115 130 C108 133 92 133 85 130";

/** Concentric rings at the foot, like the platform in the reference. */
export const BASE_RINGS = [
  { rx: 76, ry: 15 },
  { rx: 58, ry: 11.5 },
  { rx: 40, ry: 8 },
  { rx: 22, ry: 4.5 },
] as const;

export const BASE = { cx: 100, cy: 232 } as const;

/**
 * Digital rain: x positions and lengths for the background streaks.
 *
 * Fixed rather than random so they don't reshuffle on every render — same reasoning as the
 * seeded mesh.
 */
export const RAIN = [
  { x: 14, length: 44, delay: 0 },
  { x: 32, length: 28, delay: 900 },
  { x: 48, length: 60, delay: 400 },
  { x: 166, length: 36, delay: 200 },
  { x: 184, length: 52, delay: 1100 },
  { x: 152, length: 24, delay: 700 },
] as const;
