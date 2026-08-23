import { describe, expect, it } from "vitest";

import { bandPoints, generateMesh } from "./mesh";

const dome = { cx: 100, cy: 70, rx: 44, ry: 52 };

describe("generateMesh", () => {
  it("is deterministic, so the head looks the same every launch", () => {
    const a = generateMesh(dome);
    const b = generateMesh(dome);
    expect(a.points).toEqual(b.points);
    expect(a.edges).toEqual(b.edges);
  });

  it("lays out a latitude × longitude grid", () => {
    const { points } = generateMesh({ ...dome, rings: 4, segments: 10 });
    expect(points).toHaveLength(40);
  });

  it("builds a structured mesh, not a hairball", () => {
    // The whole reason this was rewritten. Random scatter with distance-based links gave
    // ~5.6 edges per vertex at arbitrary angles and read as a cracked windscreen. A
    // structured mesh has a predictable, bounded degree.
    const { points, edges } = generateMesh({ ...dome, rings: 4, segments: 10 });
    const degree = new Map<number, number>();
    for (const edge of edges) {
      degree.set(edge.a, (degree.get(edge.a) ?? 0) + 1);
      degree.set(edge.b, (degree.get(edge.b) ?? 0) + 1);
    }

    // Every rim vertex still has its two ring neighbours; nothing is orphaned.
    for (let i = 1; i < points.length; i++) {
      expect(degree.get(i) ?? 0).toBeGreaterThanOrEqual(2);
    }
    // And nothing is a hub with a dozen spokes radiating at random angles.
    for (let i = 1; i < points.length; i++) {
      expect(degree.get(i) ?? 0).toBeLessThanOrEqual(8);
    }
  });

  it("wires latitude lines across and longitude lines down", () => {
    const rings = 4;
    const segments = 10;
    const { edges } = generateMesh({ ...dome, rings, segments });

    // Latitudes do not wrap: this is a hemisphere seen face-on, not a closed band, so a
    // row of N vertices has N-1 edges rather than N.
    const across = rings * (segments - 1);
    const down = (rings - 1) * segments;
    expect(edges).toHaveLength(across + down);
  });

  it("keeps every vertex within the dome, allowing for jitter", () => {
    const { points } = generateMesh(dome);
    for (const point of points) {
      const u = (point.x - dome.cx) / dome.rx;
      const v = (point.y - dome.cy) / dome.ry;
      // Jitter can push a rim vertex slightly out; anything well beyond is a bug.
      expect(Math.hypot(u, v)).toBeLessThanOrEqual(1.2);
    }
  });

  it("fades weight towards the rim, which is what makes a flat grid read as curved", () => {
    const { points } = generateMesh({ ...dome, rings: 5, segments: 9, jitter: 0 });

    // Nearest the centre faces the viewer head-on and is brightest; the silhouette edge
    // is turned fully away and correctly reaches zero.
    const distanceFromCentre = (p: { x: number; y: number }) =>
      Math.hypot(p.x - dome.cx, p.y - dome.cy);
    const sorted = [...points].sort((a, b) => distanceFromCentre(a) - distanceFromCentre(b));

    const nearest = sorted[0]?.weight ?? 0;
    const furthest = sorted[sorted.length - 1]?.weight ?? 1;
    expect(nearest).toBeGreaterThan(furthest);
    expect(nearest).toBeGreaterThan(0.5);
  });

  it("produces no NaN anywhere", () => {
    // A NaN coordinate silently drops the element — the mesh just vanishes with no error.
    const { points, edges } = generateMesh(dome);
    for (const p of points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(Number.isFinite(p.weight)).toBe(true);
    }
    for (const e of edges) {
      expect(points[e.a]).toBeDefined();
      expect(points[e.b]).toBeDefined();
      expect(e.a).not.toBe(e.b);
    }
  });

  it("stays cheap enough to animate on a phone", () => {
    const { edges } = generateMesh(dome);
    expect(edges.length).toBeLessThan(200);
  });

  it("can be made a rigid lattice with no jitter", () => {
    const rigid = generateMesh({ ...dome, jitter: 0, rings: 3, segments: 8 });
    const loose = generateMesh({ ...dome, jitter: 0.2, rings: 3, segments: 8 });
    expect(rigid.points).not.toEqual(loose.points);
  });

  it("survives a degenerate dome without crashing", () => {
    const flat = generateMesh({ cx: 0, cy: 0, rx: 0, ry: 0 });
    expect(flat.points.every((p) => p.x === 0 && p.y === 0)).toBe(true);
  });
});

describe("bandPoints", () => {
  it("splits points into bands without losing or duplicating any", () => {
    const { points } = generateMesh(dome);
    const bands = bandPoints(points, 3);
    expect(bands).toHaveLength(3);
    expect(bands.flat()).toHaveLength(points.length);
  });

  it("keeps bands roughly even, so the shimmer is uniform", () => {
    const { points } = generateMesh(dome);
    const sizes = bandPoints(points, 3).map((b) => b.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });

  it("handles an empty input", () => {
    expect(bandPoints([], 3)).toEqual([[], [], []]);
  });
});
