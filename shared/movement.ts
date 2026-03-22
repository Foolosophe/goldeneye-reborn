import {
  WALK_SPEED,
  SPRINT_SPEED,
  CROUCH_SPEED,
  BACKPEDAL_MULTIPLIER,
  ACCELERATION,
  DECELERATION,
  GRAVITY,
  JUMP_HEIGHT,
  AIR_CONTROL,
  MAX_PITCH,
} from './constants.js';
import type { InputActions, Vec3, Rotation, MovementResult } from './types.js';

/**
 * Compute the initial vertical velocity required to reach a given jump height.
 * Derived from v² = 2 * g * h → v = sqrt(2 * g * h)
 */
export const JUMP_VELOCITY = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);

/**
 * Pure movement simulation shared between server and client.
 *
 * Given the current state and input actions, computes the next state
 * after `dt` seconds. Does NOT handle collisions — the caller is
 * responsible for resolving those (cannon-es on server, simplified on client).
 *
 * @param position - Current position
 * @param velocity - Current velocity
 * @param rotation - Current rotation (yaw/pitch)
 * @param input    - This frame's input actions
 * @param isGrounded - Whether the player is on the ground
 * @param dt       - Time step in seconds
 * @returns The new movement state
 */
export function simulateMovement(
  position: Vec3,
  velocity: Vec3,
  rotation: Rotation,
  input: InputActions,
  isGrounded: boolean,
  dt: number,
): MovementResult {
  // ── Apply look deltas ──────────────────────────────────────────────
  let newYaw = rotation.yaw + input.lookDeltaX;
  // Normalize yaw to [-PI, PI] to prevent unbounded accumulation
  newYaw = ((newYaw % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  const newPitch = clampPitch(rotation.pitch + input.lookDeltaY);

  // ── Compute desired movement direction in local space ──────────────
  let localX = input.moveX;
  let localZ = input.moveZ;

  // Normalize diagonal to prevent speed boost, but preserve values > 1 (C-button boost)
  const magnitude = Math.sqrt(localX * localX + localZ * localZ);
  const maxMagnitude = Math.max(1, Math.abs(localX), Math.abs(localZ));
  if (magnitude > maxMagnitude) {
    const scale = maxMagnitude / magnitude;
    localX *= scale;
    localZ *= scale;
  }

  // Apply backpedal multiplier when moving backward
  if (localZ < 0) {
    localZ *= BACKPEDAL_MULTIPLIER;
  }

  // ── Rotate local direction by yaw to get world direction ───────────
  // In Three.js the camera looks down -Z. Forward vector at yaw angle:
  //   forward = (sin(yaw), 0, -cos(yaw))
  //   right   = (cos(yaw), 0,  sin(yaw))
  // world = moveX * right + moveZ * forward
  const sinYaw = Math.sin(newYaw);
  const cosYaw = Math.cos(newYaw);
  const worldDirX = localX * cosYaw + localZ * sinYaw;
  const worldDirZ = localX * sinYaw - localZ * cosYaw;

  // ── Determine target speed ─────────────────────────────────────────
  // Crouch overrides sprint; sprint cancels crouch (handled by caller)
  const targetSpeed = input.crouch ? CROUCH_SPEED : input.sprint ? SPRINT_SPEED : WALK_SPEED;

  const targetVelX = worldDirX * targetSpeed;
  const targetVelZ = worldDirZ * targetSpeed;

  // ── Accelerate / decelerate toward target velocity ─────────────────
  const accelFactor = isGrounded ? 1.0 : AIR_CONTROL;
  const hasInput = Math.abs(localX) > 0.001 || Math.abs(localZ) > 0.001;
  const rate = hasInput ? ACCELERATION : DECELERATION;
  const adjustedRate = rate * accelFactor * dt;

  const newVelX = moveToward(velocity.x, targetVelX, adjustedRate);
  const newVelZ = moveToward(velocity.z, targetVelZ, adjustedRate);

  // ── Vertical movement (jump + gravity) ─────────────────────────────
  let newVelY = velocity.y;

  if (input.jump && isGrounded) {
    newVelY = JUMP_VELOCITY;
  }

  newVelY -= GRAVITY * dt;

  // ── Integrate position ─────────────────────────────────────────────
  const newPosX = position.x + newVelX * dt;
  const newPosY = position.y + newVelY * dt;
  const newPosZ = position.z + newVelZ * dt;

  // ── Simple ground clamp (server uses physics, client uses this) ────
  const grounded = newPosY <= 0;
  const clampedY = grounded ? 0 : newPosY;
  const clampedVelY = grounded && newVelY < 0 ? 0 : newVelY;

  return {
    position: { x: newPosX, y: clampedY, z: newPosZ },
    velocity: { x: newVelX, y: clampedVelY, z: newVelZ },
    rotation: { yaw: newYaw, pitch: newPitch },
    isGrounded: grounded,
  };
}

/**
 * Move a value toward a target by at most `maxDelta`.
 */
function moveToward(current: number, target: number, maxDelta: number): number {
  const diff = target - current;
  if (Math.abs(diff) <= maxDelta) {
    return target;
  }
  return current + Math.sign(diff) * maxDelta;
}

/**
 * Clamp pitch to prevent looking past straight up/down.
 */
function clampPitch(pitch: number): number {
  return Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));
}
