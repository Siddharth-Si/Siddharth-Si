import { describe, expect, it } from "vitest";

import { bandPoints, generateMesh } from "./mesh";

const head = { cx: 100, cy: 90, rx: 52, ry: 66 };

describe("generateMesh", () => {
  it("is deterministic, so the head looks the same every launch", () => {
    // The reason this has its own PRNG instead of Math.random(). A mesh that reshuffles
    // on every app open reads as a rendering glitch, not as design.
    const a = generateMesh(head);
    const b = generateMesh(head);
    expect(a.points).toEqual(b.points);
    expect(a.edges).toEqual(b.edges);
  });

  it("gives a different mesh for a different seed", () => {
    const a = generateMesh({ ...head, seed: 1 });
    const b = generateMesh({ ...head, seed: 2 });
    expect(a.points).not.toEqual(b.points);
  });

  it("keeps every point inside the head", () => {
    // A stray point outside the silhouette looks like a dead pixel.
    const { points } = generateMesh(head);
    expect(points.length).toBeGreaterThan(30);

    for (const point of points) {
      const u = (point.x - head.cx) / head.rx;
      const v = (point.y - head.cy) / head.ry;
      expect(u * u + v * v).toBeLessThanOrEqual(1.0001);
    }
  });

  it("produces no NaN anywhere", () => {
    // A NaN in an SVG coordinate silently drops the element — the mesh would just be
    // missing, with no error to explain why.
    const { points, edges } = generateMesh(head);
    for (const p of points) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
      expect(Number.isFinite(p.weight)).toBe(true);
    }
    for (const e of edges) {
      expect(Number.isInteger(e.a)).toBe(true);
      expect(Number.isInteger(e.b)).toBe(true);
    }
  });

  it("weights points brighter towards the centre", () => {
    const { points } = generateMesh(head);
    const centre = points.filter((p) => Math.abs(p.x - head.cx) < 12);
    const edge = points.filter((p) => Math.abs(p.x - head.cx) > head.rx * 0.8);

    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
    expect(mean(centre.map((p) => p.weight))).toBeGreaterThan(
      mean(edge.map((p) => p.weight)),
    );
  });

  it("keeps weights within 0..1", () => {
    for (const point of generateMesh(head).points) {
      expect(point.weight).toBeGreaterThanOrEqual(0);
      expect(point.weight).toBeLessThanOrEqual(1);
    }
  });

  it("only ever indexes edges at real points", () => {
    const { points, edges } = generateMesh(head);
    for (const edge of edges) {
      expect(points[edge.a]).toBeDefined();
      expect(points[edge.b]).toBeDefined();
      expect(edge.a).not.toBe(edge.b);
    }
  });

  it("connects only near neighbours", () => {
    const linkDistance = 20;
    const { points, edges } = generateMesh({ ...head, linkDistance });

    for (const edge of edges) {
      const a = points[edge.a];
      const b = points[edge.b];
      if (!a || !b) continue;
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThanOrEqual(linkDistance + 0.01);
    }
  });

  it("does not explode into a hairball at default settings", () => {
    // Performance guard. Every edge is an SVG line; a few hundred is fine, a few thousand
    // would tank the frame rate on the very phone this is meant to run on.
    const { edges } = generateMesh(head);
    expect(edges.length).toBeLessThan(600);
    expect(edges.length).toBeGreaterThan(20);
  });

  it("survives a degenerate head without crashing", () => {
    const flat = generateMesh({ cx: 0, cy: 0, rx: 0, ry: 0 });
    expect(flat.points.every((p) => p.x === 0 && p.y === 0)).toBe(true);
  });
});

describe("bandPoints", () => {
  it("splits points into bands without losing or duplicating any", () => {
    const { points } = generateMesh(head);
    const bands = bandPoints(points, 3);

    expect(bands).toHaveLength(3);
    expect(bands.flat()).toHaveLength(points.length);
  });

  it("keeps bands roughly even, so the shimmer is uniform", () => {
    const { points } = generateMesh(head);
    const sizes = bandPoints(points, 3).map((b) => b.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });

  it("handles an empty input", () => {
    expect(bandPoints([], 3)).toEqual([[], [], []]);
  });
});
