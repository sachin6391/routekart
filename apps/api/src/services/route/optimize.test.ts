import { nearestNeighbour, planRoute, routeCost, twoOpt } from './optimize';

/** Euclidean distances between points on a plane; point 0 is the start. */
function matrixOf(points: [number, number][]): number[][] {
  return points.map(([ax, ay]) => points.map(([bx, by]) => Math.hypot(ax - bx, ay - by)));
}

describe('planRoute', () => {
  it('handles no stops and one stop', () => {
    expect(planRoute(matrixOf([[0, 0]]))).toEqual([]);
    expect(planRoute([])).toEqual([]);
    expect(
      planRoute(
        matrixOf([
          [0, 0],
          [5, 5],
        ]),
      ),
    ).toEqual([1]);
  });

  it('visits stops on a straight road in order, whatever order they were given in', () => {
    // start at 0; stops at x = 3, 1, 4, 2 (indices 1..4)
    const m = matrixOf([
      [0, 0],
      [3, 0],
      [1, 0],
      [4, 0],
      [2, 0],
    ]);
    expect(planRoute(m)).toEqual([2, 4, 1, 3]); // x = 1, 2, 3, 4
  });

  it('goes to the near cluster first, then the far one', () => {
    const m = matrixOf([
      [0, 0],
      [10, 0],
      [1, 0],
      [11, 0],
      [1, 1],
    ]);
    const order = planRoute(m);
    expect(order.slice(0, 2).sort()).toEqual([2, 4]);
    expect(order.slice(2).sort()).toEqual([1, 3]);
  });
});

describe('2-opt', () => {
  it('removes a crossing', () => {
    // Four corners of a square, start at the bottom-left corner (0,0).
    // Stops: 1=(0,10) 2=(10,0) 3=(10,10).  0 -> 1 -> 2 -> 3 crosses itself (the diagonal 1->2).
    const m = matrixOf([
      [0, 0],
      [0, 10],
      [10, 0],
      [10, 10],
    ]);
    const crossing = [1, 2, 3];
    const fixed = twoOpt(m, crossing);
    expect(routeCost(m, fixed)).toBeLessThan(routeCost(m, crossing));
    expect(fixed).toEqual([1, 3, 2]); // up, across, down: no crossing
    expect(routeCost(m, fixed)).toBeCloseTo(30);
  });

  it('improves on a nearest-neighbour route that is not optimal', () => {
    // Nearest neighbour is greedy: from 0 it takes the near stop at x=1, then has to go all
    // the way to x=-10 and back past the start to x=12.
    const m = matrixOf([
      [0, 0],
      [1, 0],
      [-10, 0],
      [12, 0],
    ]);
    const greedy = nearestNeighbour(m, [1, 2, 3]);
    expect(greedy).toEqual([1, 2, 3]);
    const best = twoOpt(m, greedy);
    expect(routeCost(m, best)).toBeLessThan(routeCost(m, greedy));
    expect(best).toEqual([2, 1, 3]);
  });

  it('never makes a route worse', () => {
    const points: [number, number][] = [[0, 0]];
    for (let i = 0; i < 15; i++)
      points.push([Math.round(Math.sin(i * 7) * 50), Math.round(Math.cos(i * 3) * 50)]);
    const m = matrixOf(points);
    const greedy = nearestNeighbour(
      m,
      points.slice(1).map((_, i) => i + 1),
    );
    const best = planRoute(m);
    expect(routeCost(m, best)).toBeLessThanOrEqual(routeCost(m, greedy) + 1e-9);
    expect([...best].sort((a, b) => a - b)).toEqual(points.slice(1).map((_, i) => i + 1));
  });
});
