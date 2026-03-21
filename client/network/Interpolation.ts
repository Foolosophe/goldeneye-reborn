import { INTERPOLATION_BUFFER_SIZE } from '@shared/constants.js';
import type { PlayerState } from '@shared/types.js';

/** A timestamped snapshot of a remote player's state. */
interface Snapshot {
  tick: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Interpolated result for rendering. */
export interface InterpolatedState {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/**
 * Entity interpolation for remote players.
 * Buffers server snapshots and renders with a small delay
 * to produce smooth movement between updates.
 */
export class Interpolation {
  private buffers: Map<string, Snapshot[]> = new Map();
  private latestTick = 0;

  /** Push a new server state snapshot for a remote player. */
  pushState(playerState: PlayerState, tick: number): void {
    this.latestTick = Math.max(this.latestTick, tick);

    let buffer = this.buffers.get(playerState.id);
    if (!buffer) {
      buffer = [];
      this.buffers.set(playerState.id, buffer);
    }

    buffer.push({
      tick,
      x: playerState.position[0],
      y: playerState.position[1],
      z: playerState.position[2],
      yaw: playerState.rotation[0],
    });

    // Keep buffer bounded
    while (buffer.length > INTERPOLATION_BUFFER_SIZE) {
      buffer.shift();
    }
  }

  /**
   * Get the interpolated state for a remote player.
   * Renders ~3 ticks behind the latest server tick for smooth interpolation.
   */
  getInterpolated(playerId: string): InterpolatedState | null {
    const buffer = this.buffers.get(playerId);
    if (!buffer || buffer.length === 0) return null;

    // Render time: 3 ticks behind latest
    const renderTick = this.latestTick - 3;

    // Find the two snapshots that straddle renderTick
    let before: Snapshot | null = null;
    let after: Snapshot | null = null;

    for (let i = 0; i < buffer.length; i++) {
      if (buffer[i]!.tick <= renderTick) {
        before = buffer[i]!;
      }
      if (buffer[i]!.tick > renderTick && after === null) {
        after = buffer[i]!;
      }
    }

    // If no "before" snapshot, use the earliest available
    if (!before) {
      const first = buffer[0]!;
      return { x: first.x, y: first.y, z: first.z, yaw: first.yaw };
    }

    // If no "after" snapshot, use the latest
    if (!after) {
      return { x: before.x, y: before.y, z: before.z, yaw: before.yaw };
    }

    // Interpolate between before and after
    const tickRange = after.tick - before.tick;
    const t = tickRange > 0 ? (renderTick - before.tick) / tickRange : 0;

    return {
      x: lerp(before.x, after.x, t),
      y: lerp(before.y, after.y, t),
      z: lerp(before.z, after.z, t),
      yaw: lerpAngle(before.yaw, after.yaw, t),
    };
  }

  /** Remove a player's interpolation buffer. */
  removePlayer(playerId: string): void {
    this.buffers.delete(playerId);
  }

  /** Get all tracked player IDs. */
  getTrackedPlayerIds(): string[] {
    return Array.from(this.buffers.keys());
  }
}

/** Linear interpolation. */
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Lerp for angles (handles wrap-around). */
function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  // Normalize to [-PI, PI]
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return a + diff * t;
}
