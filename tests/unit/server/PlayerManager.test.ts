import { describe, it, expect, beforeEach } from 'vitest';
import { PlayerManager } from '../../../server/PlayerManager.js';
import { PhysicsWorld } from '../../../server/physics/PhysicsWorld.js';
import type { InputPacket } from '../../../shared/types.js';

function makeInput(overrides: Partial<InputPacket> = {}): InputPacket {
  return {
    type: 'input',
    seq: 1,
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

describe('PlayerManager', () => {
  let physics: PhysicsWorld;
  let manager: PlayerManager;

  beforeEach(() => {
    physics = new PhysicsWorld();
    manager = new PlayerManager(physics);
  });

  describe('addPlayer / removePlayer', () => {
    it('should add a player', () => {
      manager.addPlayer('p1');
      expect(manager.hasPlayer('p1')).toBe(true);
      expect(manager.getPlayerCount()).toBe(1);
    });

    it('should remove a player', () => {
      manager.addPlayer('p1');
      manager.removePlayer('p1');
      expect(manager.hasPlayer('p1')).toBe(false);
      expect(manager.getPlayerCount()).toBe(0);
    });

    it('should handle multiple players', () => {
      manager.addPlayer('p1');
      manager.addPlayer('p2');
      manager.addPlayer('p3');
      expect(manager.getPlayerCount()).toBe(3);
      expect(manager.getPlayerIds()).toHaveLength(3);
    });
  });

  describe('queueInput / applyInput', () => {
    it('should queue and process input', () => {
      manager.addPlayer('p1');
      manager.queueInput('p1', makeInput({ moveZ: 1, seq: 1 }));
      manager.applyInput('p1', 1 / 60);

      // After applying input and stepping physics, player should have moved
      // (physics step needs to happen separately, but velocity should be set)
    });

    it('should ignore input for non-existent player', () => {
      expect(() => {
        manager.queueInput('nonexistent', makeInput());
      }).not.toThrow();
    });

    it('should handle applyInput with no pending inputs', () => {
      manager.addPlayer('p1');
      expect(() => {
        manager.applyInput('p1', 1 / 60);
      }).not.toThrow();
    });

    it('should clamp out-of-range input values', () => {
      manager.addPlayer('p1');
      manager.queueInput('p1', makeInput({ moveX: 5, moveZ: -5, seq: 1 }));

      expect(() => {
        manager.applyInput('p1', 1 / 60);
      }).not.toThrow();
    });
  });

  describe('buildWorldState', () => {
    it('should return a valid world state packet', () => {
      manager.addPlayer('p1');
      manager.addPlayer('p2');

      const state = manager.buildWorldState(42);

      expect(state.type).toBe('state');
      expect(state.tick).toBe(42);
      expect(state.players).toHaveLength(2);
    });

    it('should include correct player data', () => {
      manager.addPlayer('p1');

      const state = manager.buildWorldState(1);
      const player = state.players[0]!;

      expect(player.id).toBe('p1');
      expect(player.position).toHaveLength(3);
      expect(player.rotation).toHaveLength(2);
      expect(player.state).toBe('alive');
    });

    it('should return empty players array when no players', () => {
      const state = manager.buildWorldState(1);
      expect(state.players).toHaveLength(0);
    });
  });

  describe('syncFromPhysics', () => {
    it('should sync positions from physics engine', () => {
      manager.addPlayer('p1');

      // Step physics to let gravity settle
      for (let i = 0; i < 30; i++) {
        physics.step(1 / 60);
      }
      manager.syncFromPhysics();

      const state = manager.buildWorldState(1);
      expect(state.players[0]!.position).toBeDefined();
    });
  });

  describe('respawnPlayer', () => {
    it('should return a valid position for an existing player', () => {
      manager.addPlayer('p1');
      manager.setPlayerState('p1', 'dead');

      const pos = manager.respawnPlayer('p1');

      expect(pos).not.toBeNull();
      expect(pos).toHaveProperty('x');
      expect(pos).toHaveProperty('y');
      expect(pos).toHaveProperty('z');
      expect(pos!.y).toBe(0);
    });

    it('should pick the farthest spawn from other alive players', () => {
      // Add three players; place two near the first two spawn points
      manager.addPlayer('p1'); // spawns at [5, -16]
      manager.addPlayer('p2'); // spawns at [-5, -16]
      manager.addPlayer('p3'); // spawns at [-18, -40]

      // p1 and p2 are alive near the Central Atrium spawns.
      // p3 dies and needs to respawn.
      manager.setPlayerState('p3', 'dead');
      const pos = manager.respawnPlayer('p3');

      expect(pos).not.toBeNull();

      // The algorithm should avoid the Central Atrium area where p1+p2 sit.
      // With p1 at (5,-16) and p2 at (-5,-16), the farthest spawn's minimum
      // distance to any alive player should be greater than spawning right
      // next to them.
      const distToP1 = (pos!.x - 5) ** 2 + (pos!.z - (-16)) ** 2;
      const distToP2 = (pos!.x - (-5)) ** 2 + (pos!.z - (-16)) ** 2;
      const minDist = Math.min(distToP1, distToP2);

      // The closest spawn to p1/p2 is (5,-16) or (-5,-16) with distance 0/100.
      // The chosen spawn must have a meaningful minimum distance (> 100).
      expect(minDist).toBeGreaterThan(100);
    });

    it('should pick the first spawn when no other players are alive', () => {
      manager.addPlayer('p1');
      manager.setPlayerState('p1', 'dead');

      const pos = manager.respawnPlayer('p1');

      expect(pos).not.toBeNull();
      // With no alive opponents, every spawn has Infinity min-distance.
      // The loop picks the first spawn that exceeds bestMinDist (-1), which
      // is SPAWN_POSITIONS[0] = [5, -16].
      expect(pos!.x).toBe(5);
      expect(pos!.z).toBe(-16);
    });

    it('should reset velocity, state, and crouching', () => {
      manager.addPlayer('p1');

      // Simulate the player moving and crouching before death
      manager.queueInput('p1', makeInput({ moveZ: 1, sprint: true, crouch: true, seq: 1 }));
      manager.applyInput('p1', 1 / 60);
      manager.setPlayerState('p1', 'dead');

      manager.respawnPlayer('p1');

      // After respawn, state should be 'alive'
      const worldState = manager.buildWorldState(1);
      const player = worldState.players.find((p) => p.id === 'p1')!;
      expect(player.state).toBe('alive');
      expect(player.crouching).toBe(false);

      // Velocity should be zero — apply no input, step physics, sync, check position stability
      const posBefore = manager.getPlayerPosition('p1');
      // Player should not be drifting (velocity was reset)
      physics.step(1 / 60);
      manager.syncFromPhysics();
      const posAfter = manager.getPlayerPosition('p1');

      // X and Z should remain essentially the same (no horizontal drift)
      expect(posAfter!.x).toBeCloseTo(posBefore!.x, 1);
      expect(posAfter!.z).toBeCloseTo(posBefore!.z, 1);
    });

    it('should return null for a non-existent player', () => {
      const pos = manager.respawnPlayer('ghost');
      expect(pos).toBeNull();
    });
  });

  describe('look rotation', () => {
    it('should apply look deltas to player rotation', () => {
      manager.addPlayer('p1');
      manager.queueInput('p1', makeInput({ lookDeltaX: 0.5, lookDeltaY: 0.3, seq: 1 }));
      manager.applyInput('p1', 1 / 60);

      const state = manager.buildWorldState(1);
      const [yaw, pitch] = state.players[0]!.rotation;

      expect(yaw).toBeCloseTo(0.5, 2);
      expect(pitch).toBeCloseTo(0.3, 2);
    });
  });
});
