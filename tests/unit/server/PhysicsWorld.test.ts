import { describe, it, expect, beforeEach } from 'vitest';
import { PhysicsWorld } from '../../../server/physics/PhysicsWorld.js';

describe('PhysicsWorld', () => {
  let physics: PhysicsWorld;

  beforeEach(() => {
    physics = new PhysicsWorld();
  });

  describe('createPlayerBody / removeBody', () => {
    it('should create a player body at the given spawn position', () => {
      physics.createPlayerBody('p1', 2, 3);
      const pos = physics.getBodyPosition('p1');

      expect(pos).not.toBeNull();
      expect(pos!.x).toBeCloseTo(2, 1);
      expect(pos!.z).toBeCloseTo(3, 1);
    });

    it('should remove a player body', () => {
      physics.createPlayerBody('p1');
      physics.removeBody('p1');

      expect(physics.getBodyPosition('p1')).toBeNull();
    });

    it('should handle removing a non-existent body gracefully', () => {
      expect(() => physics.removeBody('nonexistent')).not.toThrow();
    });
  });

  describe('step', () => {
    it('should advance the physics simulation', () => {
      physics.createPlayerBody('p1', 0, 0);

      // Give the body some velocity
      physics.setBodyVelocity('p1', 5, 0, 0);
      physics.step(1 / 60);

      const pos = physics.getBodyPosition('p1');
      expect(pos).not.toBeNull();
      // Should have moved in X
      expect(pos!.x).toBeGreaterThan(0);
    });
  });

  describe('isGrounded', () => {
    it('should detect when a player is on the ground', () => {
      physics.createPlayerBody('p1', 0, 0);

      // Let the body settle on the ground
      for (let i = 0; i < 60; i++) {
        physics.step(1 / 60);
      }

      expect(physics.isGrounded('p1')).toBe(true);
    });

    it('should detect when a player is in the air', () => {
      physics.createPlayerBody('p1', 0, 0);
      physics.setBodyVelocity('p1', 0, 10, 0);
      physics.step(1 / 60);

      // After launching upward, should not be grounded
      expect(physics.isGrounded('p1')).toBe(false);
    });

    it('should return false for non-existent body', () => {
      expect(physics.isGrounded('nonexistent')).toBe(false);
    });
  });

  describe('setBodyVelocity / getBodyPosition', () => {
    it('should set velocity and affect position on step', () => {
      physics.createPlayerBody('p1', 0, 0);

      // Let settle first
      for (let i = 0; i < 30; i++) {
        physics.step(1 / 60);
      }

      physics.setBodyVelocity('p1', 3, 0, 0);
      physics.step(1 / 60);

      const pos = physics.getBodyPosition('p1');
      expect(pos).not.toBeNull();
      expect(pos!.x).toBeGreaterThan(0);
    });

    it('should handle setting velocity on non-existent body', () => {
      expect(() => physics.setBodyVelocity('nonexistent', 1, 2, 3)).not.toThrow();
    });
  });

  describe('wall collisions', () => {
    it('should prevent player from passing through outer walls', () => {
      // Spawn near the left wall
      physics.createPlayerBody('p1', -5.5, 0);
      physics.setBodyVelocity('p1', -10, 0, 0);

      // Simulate several frames
      for (let i = 0; i < 60; i++) {
        physics.step(1 / 60);
      }

      const pos = physics.getBodyPosition('p1');
      expect(pos).not.toBeNull();
      // Should not pass through the wall at x=-6
      expect(pos!.x).toBeGreaterThan(-6.5);
    });
  });
});
