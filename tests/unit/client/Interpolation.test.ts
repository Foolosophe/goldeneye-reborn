import { describe, it, expect, beforeEach } from 'vitest';
import { Interpolation } from '../../../client/network/Interpolation.js';
import type { PlayerState } from '../../../shared/types.js';

function makePlayerState(id: string, x: number, y: number, z: number, yaw = 0): PlayerState {
  return {
    id,
    position: [x, y, z],
    rotation: [yaw, 0],
    state: 'alive',
  };
}

describe('Interpolation', () => {
  let interpolation: Interpolation;

  beforeEach(() => {
    interpolation = new Interpolation();
  });

  describe('pushState / getInterpolated', () => {
    it('should return null for unknown player', () => {
      expect(interpolation.getInterpolated('unknown')).toBeNull();
    });

    it('should return a position after pushing a state', () => {
      interpolation.pushState(makePlayerState('p1', 5, 0, 10), 10);

      const result = interpolation.getInterpolated('p1');
      expect(result).not.toBeNull();
      expect(result!.x).toBeCloseTo(5);
      expect(result!.z).toBeCloseTo(10);
    });

    it('should interpolate between two snapshots', () => {
      // Push two snapshots at different ticks
      interpolation.pushState(makePlayerState('p1', 0, 0, 0), 10);
      interpolation.pushState(makePlayerState('p1', 10, 0, 10), 16);

      // Render tick = 16 - 3 = 13, which is between tick 10 and 16
      const result = interpolation.getInterpolated('p1');
      expect(result).not.toBeNull();
      // Should be between 0 and 10
      expect(result!.x).toBeGreaterThan(0);
      expect(result!.x).toBeLessThan(10);
    });

    it('should interpolate yaw angle', () => {
      interpolation.pushState(makePlayerState('p1', 0, 0, 0, 0), 10);
      interpolation.pushState(makePlayerState('p1', 0, 0, 0, Math.PI), 16);

      const result = interpolation.getInterpolated('p1');
      expect(result).not.toBeNull();
      expect(result!.yaw).toBeGreaterThan(0);
      expect(result!.yaw).toBeLessThan(Math.PI);
    });
  });

  describe('removePlayer', () => {
    it('should remove a player from tracking', () => {
      interpolation.pushState(makePlayerState('p1', 0, 0, 0), 1);
      interpolation.removePlayer('p1');

      expect(interpolation.getInterpolated('p1')).toBeNull();
    });
  });

  describe('getTrackedPlayerIds', () => {
    it('should return all tracked player IDs', () => {
      interpolation.pushState(makePlayerState('p1', 0, 0, 0), 1);
      interpolation.pushState(makePlayerState('p2', 0, 0, 0), 1);

      const ids = interpolation.getTrackedPlayerIds();
      expect(ids).toContain('p1');
      expect(ids).toContain('p2');
    });
  });
});
