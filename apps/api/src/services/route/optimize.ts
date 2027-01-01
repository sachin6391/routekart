/**
 * Visiting order for a rider's stops. Pure functions over a cost matrix (metres):
 * cost[i][j] is the travel from point i to point j, and point 0 is where the rider starts.
 * The route is open: it ends at the last stop (the rider does not have to come back).
 *
 * 1. Nearest neighbour: from where you are, always go to the closest stop not visited yet.
 * 2. 2-opt: take any stretch of the route and drive it backwards; keep the change if the
 *    whole route gets shorter. Repeat until no reversal helps. This removes crossings,
 *    the typical mistake of nearest neighbour.
 */

/** 2-opt tries every pair of positions; above this many stops it is only nearest neighbour. */
export const MAX_OPTIMIZED_STOPS = 15;

const EPSILON = 1e-9;

const at = (cost: number[][], from: number, to: number): number => cost[from]?.[to] ?? Infinity;

/** Total cost of starting at point 0 and visiting `order` (indices into the matrix). */
export function routeCost(cost: number[][], order: readonly number[]): number {
  let total = 0;
  let from = 0;
  for (const to of order) {
    total += at(cost, from, to);
    from = to;
  }
  return total;
}

export function nearestNeighbour(cost: number[][], stops: readonly number[]): number[] {
  const left = new Set(stops);
  const order: number[] = [];
  let from = 0;
  while (left.size > 0) {
    let best = -1;
    let bestCost = Infinity;
    for (const to of left) {
      const c = at(cost, from, to);
      // Ties go to the lower index, so results are stable.
      if (c < bestCost - EPSILON || (Math.abs(c - bestCost) <= EPSILON && to < best)) {
        best = to;
        bestCost = c;
      }
    }
    if (best === -1) best = [...left][0] ?? -1; // unreachable stops: keep their order
    left.delete(best);
    order.push(best);
    from = best;
  }
  return order;
}

/** Reverses order[i..k] (inclusive). */
function reversed(order: readonly number[], i: number, k: number): number[] {
  return [...order.slice(0, i), ...order.slice(i, k + 1).reverse(), ...order.slice(k + 1)];
}

/**
 * Improves `order` with 2-opt until no reversal makes it shorter. The full route cost is
 * recomputed for each try, which also handles one-way differences in road distances;
 * with at most 15 stops that is fast enough.
 */
export function twoOpt(cost: number[][], order: readonly number[]): number[] {
  let best = [...order];
  let bestCost = routeCost(cost, best);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < best.length - 1 && !improved; i++) {
      for (let k = i + 1; k < best.length && !improved; k++) {
        const candidate = reversed(best, i, k);
        const c = routeCost(cost, candidate);
        if (c < bestCost - EPSILON) {
          best = candidate;
          bestCost = c;
          improved = true;
        }
      }
    }
  }
  return best;
}

/** The visiting order of points 1..n-1 of the matrix, starting from point 0. */
export function planRoute(cost: number[][]): number[] {
  const stops = Array.from({ length: Math.max(0, cost.length - 1) }, (_, i) => i + 1);
  const first = nearestNeighbour(cost, stops);
  return stops.length <= MAX_OPTIMIZED_STOPS ? twoOpt(cost, first) : first;
}
