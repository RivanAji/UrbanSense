export type ClusterResult = {
  /** Cluster index per input row, or -1 when the row had a missing feature. */
  labels: number[];
  /** Mean of each feature (original units) per cluster. */
  profiles: number[][];
  sizes: number[];
};

/** K-Means on z-scored features with k-means++ seeding and a seeded RNG, so a rerun gives the same map. */
export function kmeans(rows: Array<Array<number | null | undefined>>, k: number, seed = 1, iterations = 100): ClusterResult {
  const valid = rows.map((row) => row.every((value) => value != null && Number.isFinite(value)));
  const data = rows.filter((_, index) => valid[index]) as number[][];
  const dims = data[0]?.length ?? 0;
  if (data.length < k) throw new Error(`Need at least ${k} points with all indicators; found ${data.length}.`);

  const mean = Array.from({ length: dims }, (_, d) => data.reduce((sum, row) => sum + row[d], 0) / data.length);
  const std = Array.from({ length: dims }, (_, d) => Math.sqrt(data.reduce((sum, row) => sum + (row[d] - mean[d]) ** 2, 0) / data.length) || 1);
  const z = data.map((row) => row.map((value, d) => (value - mean[d]) / std[d]));

  let state = seed >>> 0 || 1;
  const random = () => ((state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const dist = (a: number[], b: number[]) => a.reduce((sum, value, d) => sum + (value - b[d]) ** 2, 0);

  const centers: number[][] = [z[Math.floor(random() * z.length)]];
  while (centers.length < k) {
    const weights = z.map((point) => Math.min(...centers.map((center) => dist(point, center))));
    let pick = random() * weights.reduce((sum, weight) => sum + weight, 0);
    const index = weights.findIndex((weight) => (pick -= weight) <= 0);
    centers.push(z[index < 0 ? z.length - 1 : index]);
  }

  let assign = new Array<number>(z.length).fill(-1);
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const next = z.map((point) => centers.reduce((best, center, c) => (dist(point, center) < dist(point, centers[best]) ? c : best), 0));
    const changed = next.some((label, index) => label !== assign[index]);
    assign = next;
    for (let c = 0; c < k; c += 1) {
      const members = z.filter((_, index) => assign[index] === c);
      if (members.length) centers[c] = centers[c].map((_, d) => members.reduce((sum, row) => sum + row[d], 0) / members.length);
    }
    if (!changed) break;
  }

  const sizes = Array.from({ length: k }, (_, c) => assign.filter((label) => label === c).length);
  const profiles = Array.from({ length: k }, (_, c) =>
    Array.from({ length: dims }, (_, d) => {
      const members = data.filter((_, index) => assign[index] === c);
      return members.length ? members.reduce((sum, row) => sum + row[d], 0) / members.length : 0;
    })
  );
  let cursor = 0;
  const labels = valid.map((ok) => (ok ? assign[cursor++] : -1));
  return { labels, profiles, sizes };
}

/** Name a cluster by its strongest above-average and below-average indicators (in z units). */
export function describeCluster(profile: number[], overall: number[], spread: number[], names: string[]): string {
  const scored = profile.map((value, d) => ({ name: names[d], z: (value - overall[d]) / (spread[d] || 1) })).sort((a, b) => b.z - a.z);
  const high = scored[0];
  const low = scored[scored.length - 1];
  const parts = [];
  if (high && high.z > 0.3) parts.push(`high ${high.name}`);
  if (low && low.z < -0.3) parts.push(`low ${low.name}`);
  return parts.length ? parts.join(", ") : "near average";
}

export const CLUSTER_COLORS = ["#3f7f5a", "#3f6fae", "#b0703a", "#8a4f9e", "#b3a23a", "#4a8f95", "#a8475a", "#6b6f78"];
