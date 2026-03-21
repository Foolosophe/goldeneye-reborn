import { describe, it, expect } from 'vitest';
import { simulateMovement, JUMP_VELOCITY } from '../../../shared/movement.js';
import {
  WALK_SPEED,
  SPRINT_SPEED,
  BACKPEDAL_MULTIPLIER,
  GRAVITY,
  JUMP_HEIGHT,
  MAX_PITCH,
} from '../../../shared/constants.js';
import type { Vec3, Rotation, InputActions } from '../../../shared/types.js';

/** Create a default input with all zeros/false. */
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

/** Create a zero Vec3. */
function zeroVec(): Vec3 {
  return { x: 0, y: 0, z: 0 };
}

/** Create a zero Rotation. */
function zeroRot(): Rotation {
  return { yaw: 0, pitch: 0 };
}

const DT = 1 / 60;

describe('simulateMovement', () => {
  describe('forward movement', () => {
    it('should move forward at walk speed', () => {
      const result = simulateMovement(
        zeroVec(),
        zeroVec(),
        zeroRot(),
        defaultInput({ moveZ: 1 }),
        true,
        DT,
      );
      // At yaw=0, forward (moveZ=1) should move in -Z direction (Three.js convention)
      expect(result.velocity.z).toBeLessThan(0);
      expect(result.position.z).toBeLessThan(0);
    });

    it('should reach walk speed after sufficient time', () => {
      let pos = zeroVec();
      let vel = zeroVec();
      const rot = zeroRot();
      const input = defaultInput({ moveZ: 1 });

      // Simulate for 1 second (should reach max speed)
      for (let i = 0; i < 60; i++) {
        const result = simulateMovement(pos, vel, rot, input, true, DT);
        pos = result.position;
        vel = result.velocity;
      }

      expect(vel.z).toBeCloseTo(-WALK_SPEED, 0);
    });
  });

  describe('strafe movement', () => {
    it('should strafe at full walk speed (no penalty)', () => {
      let pos = zeroVec();
      let vel = zeroVec();
      const rot = zeroRot();
      const input = defaultInput({ moveX: 1 });

      for (let i = 0; i < 60; i++) {
        const result = simulateMovement(pos, vel, rot, input, true, DT);
        pos = result.position;
        vel = result.velocity;
      }

      // Strafe should reach full walk speed
      expect(Math.abs(vel.x)).toBeCloseTo(WALK_SPEED, 0);
    });
  });

  describe('diagonal normalization', () => {
    it('should not exceed walk speed when moving diagonally', () => {
      let pos = zeroVec();
      let vel = zeroVec();
      const rot = zeroRot();
      const input = defaultInput({ moveX: 1, moveZ: 1 });

      for (let i = 0; i < 60; i++) {
        const result = simulateMovement(pos, vel, rot, input, true, DT);
        pos = result.position;
        vel = result.velocity;
      }

      const speed = Math.sqrt(vel.x * vel.x + vel.z * vel.z);
      expect(speed).toBeCloseTo(WALK_SPEED, 0);
    });
  });

  describe('backpedal', () => {
    it('should move backward at reduced speed', () => {
      let pos = zeroVec();
      let vel = zeroVec();
      const rot = zeroRot();
      const input = defaultInput({ moveZ: -1 });

      for (let i = 0; i < 60; i++) {
        const result = simulateMovement(pos, vel, rot, input, true, DT);
        pos = result.position;
        vel = result.velocity;
      }

      const backSpeed = Math.abs(vel.z);
      expect(backSpeed).toBeCloseTo(WALK_SPEED * BACKPEDAL_MULTIPLIER, 0);
    });
  });

  describe('sprint', () => {
    it('should reach sprint speed when sprinting', () => {
      let pos = zeroVec();
      let vel = zeroVec();
      const rot = zeroRot();
      const input = defaultInput({ moveZ: 1, sprint: true });

      for (let i = 0; i < 60; i++) {
        const result = simulateMovement(pos, vel, rot, input, true, DT);
        pos = result.position;
        vel = result.velocity;
      }

      expect(vel.z).toBeCloseTo(-SPRINT_SPEED, 0);
    });
  });

  describe('jump', () => {
    it('should apply correct vertical velocity on jump', () => {
      const result = simulateMovement(
        zeroVec(),
        zeroVec(),
        zeroRot(),
        defaultInput({ jump: true }),
        true,
        DT,
      );

      // Vertical velocity should be set to jump velocity (minus one frame of gravity)
      expect(result.velocity.y).toBeCloseTo(JUMP_VELOCITY - GRAVITY * DT, 2);
    });

    it('should not jump when not grounded', () => {
      const result = simulateMovement(
        { x: 0, y: 2, z: 0 },
        { x: 0, y: -1, z: 0 },
        zeroRot(),
        defaultInput({ jump: true }),
        false,
        DT,
      );

      // Should not gain upward velocity
      expect(result.velocity.y).toBeLessThan(0);
    });

    it('should reach approximately JUMP_HEIGHT peak', () => {
      let pos = zeroVec();
      let vel = zeroVec();
      const rot = zeroRot();
      let maxHeight = 0;

      // Jump
      const jumpResult = simulateMovement(pos, vel, rot, defaultInput({ jump: true }), true, DT);
      pos = jumpResult.position;
      vel = jumpResult.velocity;

      // Simulate until landing
      for (let i = 0; i < 120; i++) {
        const result = simulateMovement(pos, vel, rot, defaultInput(), false, DT);
        pos = result.position;
        vel = result.velocity;
        maxHeight = Math.max(maxHeight, pos.y);
        if (result.isGrounded) break;
      }

      // Discrete simulation has ~5% error vs continuous physics
      expect(maxHeight).toBeCloseTo(JUMP_HEIGHT, 0);
    });
  });

  describe('gravity', () => {
    it('should apply gravity each frame', () => {
      const result = simulateMovement(
        { x: 0, y: 5, z: 0 },
        zeroVec(),
        zeroRot(),
        defaultInput(),
        false,
        DT,
      );

      expect(result.velocity.y).toBeLessThan(0);
      expect(result.position.y).toBeLessThan(5);
    });

    it('should clamp to ground at y=0', () => {
      const result = simulateMovement(
        { x: 0, y: 0.001, z: 0 },
        { x: 0, y: -5, z: 0 },
        zeroRot(),
        defaultInput(),
        false,
        DT,
      );

      expect(result.position.y).toBe(0);
      expect(result.isGrounded).toBe(true);
    });
  });

  describe('look rotation', () => {
    it('should apply yaw delta', () => {
      const result = simulateMovement(
        zeroVec(),
        zeroVec(),
        zeroRot(),
        defaultInput({ lookDeltaX: 0.5 }),
        true,
        DT,
      );

      expect(result.rotation.yaw).toBe(0.5);
    });

    it('should apply pitch delta', () => {
      const result = simulateMovement(
        zeroVec(),
        zeroVec(),
        zeroRot(),
        defaultInput({ lookDeltaY: 0.3 }),
        true,
        DT,
      );

      expect(result.rotation.pitch).toBe(0.3);
    });

    it('should clamp pitch to MAX_PITCH', () => {
      const result = simulateMovement(
        zeroVec(),
        zeroVec(),
        { yaw: 0, pitch: MAX_PITCH - 0.01 },
        defaultInput({ lookDeltaY: 0.5 }),
        true,
        DT,
      );

      expect(result.rotation.pitch).toBeCloseTo(MAX_PITCH, 5);
    });

    it('should clamp pitch to -MAX_PITCH', () => {
      const result = simulateMovement(
        zeroVec(),
        zeroVec(),
        { yaw: 0, pitch: -MAX_PITCH + 0.01 },
        defaultInput({ lookDeltaY: -0.5 }),
        true,
        DT,
      );

      expect(result.rotation.pitch).toBeCloseTo(-MAX_PITCH, 5);
    });
  });

  describe('air control', () => {
    it('should have reduced acceleration in air', () => {
      // Ground: one frame of acceleration
      const groundResult = simulateMovement(
        zeroVec(),
        zeroVec(),
        zeroRot(),
        defaultInput({ moveX: 1 }),
        true,
        DT,
      );

      // Air: one frame of acceleration
      const airResult = simulateMovement(
        { x: 0, y: 5, z: 0 },
        zeroVec(),
        zeroRot(),
        defaultInput({ moveX: 1 }),
        false,
        DT,
      );

      // Air velocity gain should be less than ground
      expect(Math.abs(airResult.velocity.x)).toBeLessThan(Math.abs(groundResult.velocity.x));
    });
  });

  describe('deceleration', () => {
    it('should decelerate to zero when no input', () => {
      let pos = zeroVec();
      let vel: Vec3 = { x: WALK_SPEED, y: 0, z: 0 };
      const rot = zeroRot();

      for (let i = 0; i < 60; i++) {
        const result = simulateMovement(pos, vel, rot, defaultInput(), true, DT);
        pos = result.position;
        vel = result.velocity;
      }

      expect(vel.x).toBeCloseTo(0, 1);
    });
  });

  describe('yaw-relative movement', () => {
    it('should move in the direction of yaw', () => {
      const yaw = Math.PI / 2; // facing right
      let pos = zeroVec();
      let vel = zeroVec();
      const rot: Rotation = { yaw, pitch: 0 };

      for (let i = 0; i < 60; i++) {
        const result = simulateMovement(pos, vel, rot, defaultInput({ moveZ: 1 }), true, DT);
        pos = result.position;
        vel = result.velocity;
      }

      // Moving "forward" at yaw=PI/2 should move in +X direction
      expect(pos.x).toBeGreaterThan(1);
      expect(Math.abs(pos.z)).toBeLessThan(0.5);
    });
  });
});
