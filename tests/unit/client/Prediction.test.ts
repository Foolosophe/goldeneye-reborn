import { describe, it, expect, beforeEach } from 'vitest';
import { Prediction } from '../../../client/network/Prediction.js';
import type { InputActions, PlayerState } from '../../../shared/types.js';

function defaultInput(overrides: Partial<InputActions> = {}): InputActions {
  return {
    moveX: 0,
    moveZ: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    jump: false,
    sprint: false,
    crouch: false,
    shoot: false,
    ...overrides,
  };
}

const DT = 1 / 60;

describe('Prediction', () => {
  let prediction: Prediction;

  beforeEach(() => {
    prediction = new Prediction();
    prediction.setInitialState({ x: 0, y: 0, z: 0 }, { yaw: 0, pitch: 0 });
  });

  describe('applyLocal', () => {
    it('should return a predicted position', () => {
      const result = prediction.applyLocal(
        defaultInput({ moveZ: 1 }),
        1,
        DT,
      );

      // Forward (moveZ=1) at yaw=0 goes in -Z direction (Three.js convention)
      expect(result.position.z).toBeLessThan(0);
    });

    it('should accumulate position over multiple frames', () => {
      for (let i = 1; i <= 10; i++) {
        prediction.applyLocal(defaultInput({ moveZ: 1 }), i, DT);
      }

      const pos = prediction.getPosition();
      expect(pos.z).toBeLessThan(0);
    });

    it('should apply look deltas', () => {
      prediction.applyLocal(defaultInput({ lookDeltaX: 0.5 }), 1, DT);

      const rot = prediction.getRotation();
      expect(rot.yaw).toBeCloseTo(0.5);
    });
  });

  describe('reconcile', () => {
    it('should accept matching server state without correction', () => {
      // Apply one input locally
      const predicted = prediction.applyLocal(defaultInput({ moveZ: 1 }), 1, DT);

      // Server agrees (close enough)
      const serverState: PlayerState = {
        id: 'p1',
        position: [predicted.position.x, predicted.position.y, predicted.position.z],
        rotation: [predicted.rotation.yaw, predicted.rotation.pitch],
        state: 'alive',
      };

      const result = prediction.reconcile(serverState, 1);
      expect(result.position.z).toBeCloseTo(predicted.position.z, 2);
    });

    it('should correct when server diverges significantly', () => {
      // Apply several inputs
      for (let i = 1; i <= 5; i++) {
        prediction.applyLocal(defaultInput({ moveZ: 1 }), i, DT);
      }

      // Server says player is at a very different position
      const serverState: PlayerState = {
        id: 'p1',
        position: [10, 0, 10],
        rotation: [0, 0],
        state: 'alive',
      };

      const result = prediction.reconcile(serverState, 5);

      // After reconciliation, position should be influenced by server state
      // (re-simulated from server pos with buffered inputs)
      expect(result.position.x).not.toBe(0);
    });

    it('should handle empty buffer', () => {
      const serverState: PlayerState = {
        id: 'p1',
        position: [5, 0, 5],
        rotation: [1, 0.5],
        state: 'alive',
      };

      const result = prediction.reconcile(serverState, 1);
      expect(result.position.x).toBe(5);
      expect(result.position.z).toBe(5);
    });
  });
});
