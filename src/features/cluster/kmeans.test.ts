import { describe, expect, it } from "vitest";
import { kmeans } from "./kmeans";

describe("kmeans", () => {
  it("separates two obvious groups and skips rows with missing values", () => {
    const rows = [[0, 0], [0.1, 0], [0, 0.1], [10, 10], [10.1, 10], [10, 10.1], [null, 1]];
    const { labels, sizes, profiles } = kmeans(rows, 2);
    expect(labels[6]).toBe(-1);
    expect(new Set(labels.slice(0, 3)).size).toBe(1);
    expect(new Set(labels.slice(3, 6)).size).toBe(1);
    expect(labels[0]).not.toBe(labels[3]);
    expect(sizes.sort()).toEqual([3, 3]);
    expect(Math.max(...profiles.map((p) => p[0]))).toBeCloseTo(10.033, 2);
  });

  it("is deterministic for a seed", () => {
    const rows = Array.from({ length: 30 }, (_, i) => [Math.sin(i), Math.cos(i * 1.7)]);
    expect(kmeans(rows, 4, 7).labels).toEqual(kmeans(rows, 4, 7).labels);
  });
});
