/**
 * The head, as coordinates.
 *
 * Every number that decides what the face looks like lives here, named, so it can be
 * retuned without touching rendering — and so `scripts/preview-face.ts` can render exactly
 * what the app draws.
 *
 * Coordinates are in the 200×260 viewBox, not screen points; the whole face scales as one.
 */

export const VIEW = { width: 200, height: 260 } as const;

/**
 * The mesh dome: pole and extent.
 *
 * Sits high — centred on the forehead, not the middle of the face — because the wireframe
 * belongs on the skull. Running it across the eyes, nose and mouth was most of why the
 * first attempt looked like a cracked windscreen rather than a head.
 */
export const DOME = {
  cx: 100,
  cy: 74,
  rx: 45,
  ry: 58,
  // Dense and fine, not sparse and structural. A wireframe with big triangles reads as a
  // spiderweb thrown over the head; one with small ones reads as surface texture, which is
  // what the reference actually has.
  rings: 7,
  segments: 13,
  // Stops at the brow. Carried down over the eyes, nose and mouth the grid stops reading
  // as a skull and starts reading as a net thrown over a face.
  latitude: [-0.96, 0.0],
} as const;

export const EYE = {
  y: 92,
  leftX: 79,
  rightX: 121,
  rx: 4.2,
  ry: 2.6,
} as const;

export const MOUTH = { cx: 100, y: 133 } as const;

/**
 * Head silhouette: skull, temples, cheekbones, jaw, chin.
 *
 * Deliberately not an ellipse — the taper from cheekbone to chin is most of what makes a
 * shape read as a face rather than an egg.
 */
export const HEAD_PATH = [
  "M100 16",
  "C71 16 51 39 51 72", // left skull and temple
  "C51 90 54 101 60 111", // left cheekbone
  "C68 128 84 148 100 148", // a real jaw taper — without it the shape reads as an egg
  "C116 148 132 128 140 111", // right jaw
  "C146 101 149 90 149 72", // right cheekbone
  "C149 39 129 16 100 16", // right skull
  "Z",
].join(" ");

/**
 * Neck and shoulders.
 *
 * The shoulders are a shallow, short arc that runs off the sides of the frame. The first
 * version swept a tall dome across the whole width and read as a hill with a head on top.
 */
export const BODY_PATH = [
  // One continuous line each side: jaw → neck → trapezius → shoulder. The first version
  // drew a rectangle neck and a separate arc beneath it, which read as a lamp on a hill.
  "M84 141 C84 156 80 166 72 172 C56 179 42 190 32 204",
  "M116 141 C116 156 120 166 128 172 C144 179 158 190 168 204",
  // Collarbone, to stop the chest reading as an empty void.
  "M72 178 C84 184 116 184 128 178",
].join(" ");

/** Ears. Start and end on the silhouette so they read as attached, not floating. */
export const EAR_PATHS = [
  "M52 80 C43 79 42 97 53 102",
  "M148 80 C157 79 158 97 147 102",
] as const;

/**
 * Brow ridges only.
 *
 * There were cheekbone contours here too, sweeping down towards the mouth — rendered, they
 * read unmistakably as a moustache. The brows alone are enough to turn a mask into a face.
 */
export const CONTOUR_PATHS = [
  "M67 82 C75 75 87 75 93 80",
  "M133 82 C125 75 113 75 107 80",
] as const;

/** Nose: a short bridge and the base. A full-length bridge line reads as a scar. */
export const NOSE_PATH = "M100 96 L100 114 M92 118 C96 121 104 121 108 118";

/**
 * Upper lip, with a cupid's bow.
 *
 * The two lips previously met at both ends and enclosed a shape — rendered, that reads as a
 * gumshield rather than a mouth. They are now open-ended arcs that sit near each other.
 */
export const UPPER_LIP_PATH = "M88 130 C93 126 97 128 100 129 C103 128 107 126 112 130";

/** Lower lip. Lives in the group that drops and stretches as the mouth opens. */
export const LOWER_LIP_PATH = "M89 134 C94 139 106 139 111 134";

/** Concentric rings at the foot — the platform in the reference. */
export const BASE_RINGS = [
  { rx: 66, ry: 12 },
  { rx: 50, ry: 9 },
  { rx: 34, ry: 6 },
  { rx: 19, ry: 3.5 },
] as const;

export const BASE = { cx: 100, cy: 234 } as const;

/**
 * Digital rain: fixed positions so the streaks don't reshuffle on every render, same
 * reasoning as the seeded mesh.
 */
export const RAIN = [
  { x: 12, length: 40, delay: 0 },
  { x: 24, length: 26, delay: 900 },
  { x: 40, length: 54, delay: 400 },
  { x: 174, length: 34, delay: 200 },
  { x: 188, length: 48, delay: 1100 },
  { x: 160, length: 22, delay: 700 },
] as const;
