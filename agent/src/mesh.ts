/**
 * The wireframe mesh over the head.
 *
 * **This was random scatter and it looked like a cracked windscreen.** Points dropped
 * anywhere inside the head, then an edge between any pair closer than some threshold. With
 * ~5 edges per point at arbitrary angles the result reads as a chaotic web — the eye finds
 * no surface in it, just noise.
 *
 * A wireframe reads as a *curved surface* only when its edges follow the curvature. So the
 * mesh is now structured: concentric rings around a pole, with radial spokes between them —
 * a sphere seen front-on, which is exactly what a holographic head is. Same technique as a
 * globe's graticule, and it works for the same reason.
 *
 * Still seeded, because the small irregularity that keeps it from looking machine-made has
 * to be identical on every launch — a mesh that reshuffles when you reopen the app reads as
 * a rendering glitch.
 */

/** A vertex, in the SVG's own coordinate space. */
export interface MeshPoint {
  x: number;
  y: number;
  /** 0..1. Brighter near the pole, fading at the rim, so the dome reads as curved. */
  weight: number;
}

/** A line between two vertices, by index into `points`. */
export interface MeshEdge {
  a: number;
  b: number;
}

export interface Mesh {
  points: MeshPoint[];
  edges: MeshEdge[];
}

export interface MeshOptions {
  /** Centre of the sphere, in SVG coordinates. */
  cx: number;
  cy: number;
  /** Projected radii. */
  rx: number;
  ry: number;
  /** Latitude lines — horizontal bands down the skull. */
  rings?: number;
  /** Longitude lines — vertical bands across it. */
  segments?: number;
  /**
   * How far each vertex may wander from its exact lattice position. A perfect grid looks
   * like graph paper; a little jitter looks hand-made without losing the structure.
   */
  jitter?: number;
  seed?: number;
  /**
   * Latitude range covered, in units of π/2. `[-0.95, 0.35]` runs from just below the crown
   * down to about the brow, which is where a wireframe belongs — carried across the eyes,
   * nose and mouth it stops reading as a head and starts reading as a net thrown over one.
   */
  latitude?: readonly [number, number];
}

/** Mulberry32. Eight lines, and a dependency for this would be absurd. */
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
    rings = 6,
    segments = 11,
    jitter = 0.1,
    seed = 20260823,
    latitude = [-0.95, 0.35],
  } = options;

  const random = makeRandom(seed);
  const points: MeshPoint[] = [];
  const edges: MeshEdge[] = [];

  const [latFrom, latTo] = latitude;
  const HALF_PI = Math.PI / 2;

  // Orthographic projection of a sphere: a latitude/longitude grid, exactly what a
  // wireframe head is. Concentric rings around a pole were tried first and produced a
  // bullseye clump in the middle of the forehead — unavoidable, because that is where
  // every ring converges. A lat/long grid has no such centre.
  for (let i = 0; i < rings; i++) {
    const latT = rings === 1 ? 0.5 : i / (rings - 1);
    const phi = (latFrom + (latTo - latFrom) * latT) * HALF_PI;

    for (let j = 0; j < segments; j++) {
      const lonT = segments === 1 ? 0.5 : j / (segments - 1);
      const theta = (-1 + 2 * lonT) * HALF_PI;

      const wobble = (random() - 0.5) * 2 * jitter;
      const wobble2 = (random() - 0.5) * 2 * jitter;

      const phiJ = phi + (wobble * (Math.PI / rings)) / 3;
      const thetaJ = theta + (wobble2 * (Math.PI / segments)) / 3;

      points.push({
        x: round(cx + Math.sin(thetaJ) * Math.cos(phiJ) * rx),
        y: round(cy + Math.sin(phiJ) * ry),
        // Brightest where the surface faces the viewer, falling off towards the rim.
        // This is what makes a flat grid read as a curved surface.
        weight: round(clamp01(Math.cos(thetaJ) * Math.cos(phiJ))),
      });
    }
  }

  const at = (row: number, col: number) => row * segments + col;

  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segments; j++) {
      // Latitude lines run across.
      if (j < segments - 1) edges.push({ a: at(i, j), b: at(i, j + 1) });
      // Longitude lines run down.
      if (i < rings - 1) edges.push({ a: at(i, j), b: at(i + 1, j) });
    }
  }

  return { points, edges };
}

/**
 * Split points into bands for the shimmer.
 *
 * Whole-band opacity rather than per-vertex: three animations instead of fifty, and the
 * impression is identical.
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

/** Two decimals is plenty for SVG and keeps the serialised output short. */
function round(value: number): number {
  return Math.round(value * 100) / 100;
}
