/**
 * The polygonal mesh that makes the head look like a hologram rather than a line drawing.
 *
 * Generated rather than hand-drawn: a few hundred hand-placed points would be tedious,
 * unmaintainable, and impossible to retune. Generated means the density, the head shape and
 * the connection distance are all parameters.
 *
 * **Seeded.** The head must look identical on every launch — a mesh that reshuffles each
 * time the app opens reads as a glitch, not a design. So this uses its own tiny PRNG rather
 * than `Math.random()`, which also makes it testable.
 *
 * Lives in the core because it is pure geometry with no React Native in sight, which means
 * it can be verified here rather than squinted at on a phone.
 */

/** A point on the head, in the SVG's own coordinate space. */
export interface MeshPoint {
  x: number;
  y: number;
  /** 0..1. Drives dot size and brightness, so the mesh has depth instead of being flat. */
  weight: number;
}

/** A line between two points, by index into the points array. */
export interface MeshEdge {
  a: number;
  b: number;
}

export interface Mesh {
  points: MeshPoint[];
  edges: MeshEdge[];
}

export interface MeshOptions {
  /** Centre of the head ellipse. */
  cx: number;
  cy: number;
  /** Horizontal and vertical radii. */
  rx: number;
  ry: number;
  /** Roughly how many points to scatter. Actual count is lower — some fall outside. */
  count?: number;
  /** Points closer than this get an edge. Tune against `count` or you get a hairball. */
  linkDistance?: number;
  seed?: number;
}

/**
 * Mulberry32 — small, fast, and good enough for scattering dots.
 *
 * Hand-rolled rather than pulled from a package: it's eight lines, and a dependency for
 * this would be silly.
 */
function makeRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateMesh(options: MeshOptions): Mesh {
  const {
    cx,
    cy,
    rx,
    ry,
    count = 90,
    linkDistance = 26,
    seed = 20260823,
  } = options;

  const random = makeRandom(seed);
  const points: MeshPoint[] = [];

  for (let i = 0; i < count; i++) {
    // Rejection sampling inside the ellipse. Uniform sampling in polar coordinates
    // clusters everything at the centre, which looks like a bullseye rather than a mesh.
    const u = random() * 2 - 1;
    const v = random() * 2 - 1;
    if (u * u + v * v > 1) continue;

    const x = cx + u * rx;
    const y = cy + v * ry;

    // Brighter towards the middle of the face, fading at the edges — reads as curvature,
    // and stops the silhouette edge from looking like a hard cut-out.
    const distance = Math.sqrt(u * u + v * v);
    const weight = clamp01(1 - distance * 0.85);

    points.push({ x: round(x), y: round(y), weight: round(weight) });
  }

  const edges: MeshEdge[] = [];
  const maxSquared = linkDistance * linkDistance;

  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i];
      const b = points[j];
      if (!a || !b) continue;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      if (dx * dx + dy * dy <= maxSquared) edges.push({ a: i, b: j });
    }
  }

  return { points, edges };
}

/**
 * Split points into bands for the shimmer.
 *
 * The mesh twinkles by fading whole bands in and out on offset phases. Doing it per point
 * would mean hundreds of animated values and a repaint storm; three groups gives the same
 * impression for three animations.
 */
export function bandPoints(points: MeshPoint[], bands = 3): MeshPoint[][] {
  const out: MeshPoint[][] = Array.from({ length: bands }, () => []);
  points.forEach((point, index) => {
    out[index % bands]?.push(point);
  });
  return out;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Two decimals is plenty for SVG coordinates and keeps the serialised path short. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}
