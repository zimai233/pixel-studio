import { describe, expect, it } from 'vitest';
import { computeSmartSnap } from './canvasSnap';

describe('computeSmartSnap', () => {
  const peer = { id: 'p1', x: 200, y: 100, width: 100, height: 80 };

  it('snaps left edges and creates a spanning vertical guide within threshold', () => {
    const res = computeSmartSnap(
      { id: 'd1', x: 204, y: 260, width: 120, height: 60 },
      [peer],
      6
    );
    expect(res.x).toBe(200);
    expect(res.y).toBe(260);
    expect(res.guides).toHaveLength(1);
    expect(res.guides[0]).toEqual({
      axis: 'x',
      pos: 200,
      start: 88,
      end: 332,
    });
  });

  it('snaps center-to-center horizontally and top-to-top vertically', () => {
    const res = computeSmartSnap(
      { id: 'd1', x: 187, y: 97, width: 120, height: 80 },
      [peer],
      6
    );
    // peer centerX = 250; dragging centerX = 187 + 60 = 247 (delta +3)
    expect(res.x).toBe(190);
    expect(res.y).toBe(100);
    expect(res.guides).toHaveLength(2);
    expect(res.guides.find((g) => g.axis === 'x')?.pos).toBe(250);
    expect(res.guides.find((g) => g.axis === 'y')?.pos).toBe(100);
  });

  it('does not snap when delta exceeds threshold', () => {
    const res = computeSmartSnap(
      { id: 'd1', x: 215, y: 250, width: 100, height: 80 },
      [peer],
      6
    );
    expect(res.x).toBe(215);
    expect(res.y).toBe(250);
    expect(res.guides).toHaveLength(0);
  });
});
