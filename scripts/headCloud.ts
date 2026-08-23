/**
 * A head made of particles, not lines.
 *
 * The reference is a point cloud: the silhouette emerges from a dense rim of dots rather
 * than any drawn outline, and the nose, lips and eye sockets are legible purely because
 * more points collect along them. So this generates points first and derives every edge
 * from proximity, instead of drawing shapes and scattering dots on top.
 *
 * Pure — no rendering, no platform types — so the same algorithm ports to Kotlin and both
 * versions can be checked against a rendered preview.
 */

/** Which part of the face a point belongs to. Lets the mouth brighten while speaking. */
export type Region = "rim" | "skull" | "brow" | "eye" | "nose" | "lip" | "jaw" | "ear" | "neck";

export interface CloudPoint {
  x: number;
  y: number;
  /** 0..1 brightness. Higher at the rim and along features. */
  weight: number;
  region: Region;
}

export interface CloudEdge {
  a: number;
  b: number;
  weight: number;
}

export interface HeadCloud {
  points: CloudPoint[];
  edges: CloudEdge[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cubic bezier, evaluated so the silhouette can be sampled as a polygon. */
function cubic(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number,
): [number, number] {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
  ];
}

/**
 * The head outline, as a closed polygon.
 *
 * Written as explicit bezier segments rather than an SVG string because this has to be
 * sampled, not just drawn, and both the preview and the Kotlin port need the same numbers.
 */
export function headOutline(steps = 26): [number, number][] {
  const segments: [[number, number], [number, number], [number, number], [number, number]][] = [
    [[100, 14], [68, 14], [47, 38], [47, 72]],
    [[47, 72], [47, 91], [50, 103], [57, 113]],
    [[57, 113], [66, 130], [83, 149], [100, 149]],
    [[100, 149], [117, 149], [134, 130], [143, 113]],
    [[143, 113], [150, 103], [153, 91], [153, 72]],
    [[153, 72], [153, 38], [132, 14], [100, 14]],
  ];

  const out: [number, number][] = [];
  for (const [p0, p1, p2, p3] of segments) {
    for (let i = 0; i < steps; i++) out.push(cubic(p0, p1, p2, p3, i / steps));
  }
  return out;
}

function pointInPolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Feature curves. Extra points collect along these so the nose, lips, brows and eye
 * sockets read as structure rather than being drawn as outlines.
 */
const FEATURES: { region: Region; points: [number, number][]; density: number }[] = [
  // Nose: bridge, then the wings and base.
  { region: "nose", density: 3, points: [[100, 84], [100, 96], [100, 106], [100, 114]] },
  { region: "nose", density: 3, points: [[92, 118], [96, 121], [100, 122], [104, 121], [108, 118]] },
  { region: "nose", density: 2, points: [[93, 112], [96, 116], [104, 116], [107, 112]] },
  // Lips: the line between them is what glows when speaking.
  { region: "lip", density: 4, points: [[86, 131], [92, 128], [100, 129], [108, 128], [114, 131]] },
  { region: "lip", density: 4, points: [[86, 131], [92, 136], [100, 137], [108, 136], [114, 131]] },
  { region: "lip", density: 3, points: [[88, 131], [94, 131], [100, 131], [106, 131], [112, 131]] },
  // Brows.
  { region: "brow", density: 3, points: [[66, 82], [74, 77], [84, 76], [93, 79]] },
  { region: "brow", density: 3, points: [[134, 82], [126, 77], [116, 76], [107, 79]] },
  // Eye sockets, as rings.
  { region: "eye", density: 3, points: eyeRing(79, 92) },
  { region: "eye", density: 3, points: eyeRing(121, 92) },
  // Jaw and chin.
  { region: "jaw", density: 2, points: [[70, 126], [80, 140], [90, 146], [100, 147], [110, 146], [120, 140], [130, 126]] },
  // Cheekbones.
  { region: "jaw", density: 2, points: [[62, 100], [70, 110], [80, 118]] },
  { region: "jaw", density: 2, points: [[138, 100], [130, 110], [120, 118]] },
];

function eyeRing(cx: number, cy: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    out.push([cx + Math.cos(a) * 11, cy + Math.sin(a) * 6.5]);
  }
  return out;
}

export interface CloudOptions {
  /** Points sprinkled along the silhouette. This rim is most of the reference's look. */
  rimPoints?: number;
  /** Interior fill density, as a grid spacing. */
  interiorSpacing?: number;
  /** Neighbours each point links to. Above ~4 the mesh turns into a hairball. */
  neighbours?: number;
  /** Edges longer than this are dropped — they cut across the face and look wrong. */
  maxEdge?: number;
  seed?: number;
}

export function generateHeadCloud(options: CloudOptions = {}): HeadCloud {
  const {
    rimPoints = 340,
    interiorSpacing = 4.2,
    neighbours = 3,
    maxEdge = 8.5,
    seed = 20260823,
  } = options;

  const random = mulberry32(seed);
  const outline = headOutline();
  const points: CloudPoint[] = [];

  const push = (x: number, y: number, weight: number, region: Region) => {
    points.push({ x: round(x), y: round(y), weight: clamp01(weight), region });
  };

  // 1. The rim. Dense, bright, and slightly scattered inward and outward — this is what
  //    makes the silhouette appear without an outline being drawn.
  for (let i = 0; i < rimPoints; i++) {
    const t = (i / rimPoints) * outline.length;
    const p = outline[Math.floor(t) % outline.length]!;
    const jitterX = (random() - 0.5) * 5;
    const jitterY = (random() - 0.5) * 5;
    push(p[0] + jitterX, p[1] + jitterY, 0.75 + random() * 0.25, "rim");
  }

  // 2. A sparse halo just outside the head, so it dissolves into the dark rather than
  //    stopping at a hard boundary.
  for (let i = 0; i < rimPoints * 0.4; i++) {
    const p = outline[Math.floor(random() * outline.length)]!;
    const dx = p[0] - 100;
    const dy = p[1] - 82;
    const len = Math.hypot(dx, dy) || 1;
    const out = 3 + random() * 11;
    push(p[0] + (dx / len) * out, p[1] + (dy / len) * out, 0.25 + random() * 0.4, "rim");
  }

  // 3. Interior fill on a jittered grid. A regular grid reads as graph paper; jitter makes
  //    the triangulation irregular, which is what the reference looks like.
  for (let y = 20; y < 150; y += interiorSpacing) {
    for (let x = 44; x < 156; x += interiorSpacing) {
      const jx = x + (random() - 0.5) * interiorSpacing * 0.9;
      const jy = y + (random() - 0.5) * interiorSpacing * 0.9;
      if (!pointInPolygon(jx, jy, outline)) continue;
      push(jx, jy, 0.22 + random() * 0.34, "skull");
    }
  }

  // 4. Features. Extra points along the nose, lips, brows and eye sockets so they emerge
  //    from density instead of being drawn.
  for (const feature of FEATURES) {
    for (let i = 0; i < feature.points.length - 1; i++) {
      const [x1, y1] = feature.points[i]!;
      const [x2, y2] = feature.points[i + 1]!;
      for (let d = 0; d < feature.density; d++) {
        const t = d / feature.density;
        const jx = x1 + (x2 - x1) * t + (random() - 0.5) * 2.2;
        const jy = y1 + (y2 - y1) * t + (random() - 0.5) * 2.2;
        push(jx, jy, 0.7 + random() * 0.3, feature.region);
      }
    }
  }

  // 5. Neck, fading out at the bottom of the frame.
  for (let i = 0; i < 34; i++) {
    const t = random();
    const y = 148 + t * 34;
    const halfWidth = 15 + t * 26;
    const x = 100 + (random() - 0.5) * 2 * halfWidth;
    push(x, y, (0.5 - t * 0.42) * (0.6 + random() * 0.4), "neck");
  }

  // Edges from proximity. Long links are dropped: they cut straight across the face and
  // are the single thing that makes a point cloud look like a scribble.
  const edges: CloudEdge[] = [];
  const seen = new Set<number>();
  const maxEdgeSq = maxEdge * maxEdge;

  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const near: { index: number; distSq: number }[] = [];

    for (let j = 0; j < points.length; j++) {
      if (i === j) continue;
      const b = points[j]!;
      const distSq = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
      if (distSq > maxEdgeSq) continue;
      near.push({ index: j, distSq });
    }

    near.sort((p, q) => p.distSq - q.distSq);

    for (const { index } of near.slice(0, neighbours)) {
      const key = i < index ? i * 100000 + index : index * 100000 + i;
      if (seen.has(key)) continue;
      seen.add(key);
      const b = points[index]!;
      edges.push({ a: i, b: index, weight: (a.weight + b.weight) / 2 });
    }
  }

  return { points, edges };
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}
