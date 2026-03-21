import { simulateMovement } from '@shared/movement.js';
import { PLAYER_WIDTH } from '@shared/constants.js';
import type { InputActions, Vec3, Rotation } from '@shared/types.js';

/** An axis-aligned box with height for jump-over detection. */
interface AABB {
  cx: number;
  cz: number;
  hw: number; // half-width (X)
  hd: number; // half-depth (Z)
  top: number; // top Y of the obstacle (Infinity = full-height wall)
}

const INF = Infinity;

/** All static collision boxes in the blockout map (x4 layout: 48m x 96m). */
const WALLS: AABB[] = [
  // ═══ OUTER WALLS (full height) ═══
  { cx: -24, cz: 0, hw: 0.15, hd: 48, top: INF },
  { cx: 24, cz: 0, hw: 0.15, hd: 48, top: INF },
  { cx: 0, cz: -48, hw: 24, hd: 0.15, top: INF },
  { cx: 0, cz: 48, hw: 24, hd: 0.15, top: INF },

  // ═══ NORTH ZONE (z = -48 to -22) ═══
  // W1: Armory south wall
  { cx: -18, cz: -34, hw: 6, hd: 0.1, top: INF },
  // W2: Armory east wall (split for door at z≈-37)
  { cx: -12, cz: -44, hw: 0.1, hd: 3, top: INF },
  { cx: -12, cz: -36, hw: 0.1, hd: 1.5, top: INF },
  // W3: Server room west wall (split for door at z≈-37)
  { cx: 10, cz: -44, hw: 0.1, hd: 3, top: INF },
  { cx: 10, cz: -36, hw: 0.1, hd: 1.5, top: INF },
  // W4: Server room south wall
  { cx: 17, cz: -34, hw: 7, hd: 0.1, top: INF },
  // W5: North hall west alcove wall
  { cx: -20, cz: -28, hw: 0.1, hd: 6, top: INF },

  // ═══ CENTRAL ATRIUM (z = -22 to -2) ═══
  // W6: Atrium north wall left segment
  { cx: -6, cz: -22, hw: 3, hd: 0.1, top: INF },
  // W7: Atrium north wall right segment
  { cx: 7, cz: -22, hw: 3, hd: 0.1, top: INF },
  // W8: Atrium west wall (split for passage at z≈-15)
  { cx: -10, cz: -19, hw: 0.1, hd: 3, top: INF },
  { cx: -10, cz: -7, hw: 0.1, hd: 5, top: INF },
  // W9: Atrium east wall
  { cx: 10, cz: -14, hw: 0.1, hd: 8, top: INF },
  // W10: Atrium south wall left segment
  { cx: -6, cz: -2, hw: 3, hd: 0.1, top: INF },
  // W11: Atrium south wall right segment
  { cx: 6, cz: -2, hw: 3, hd: 0.1, top: INF },

  // ═══ ELEVATED PLATFORM (x=10-14, z=-22 to -14) ═══
  { cx: 12, cz: -14, hw: 2, hd: 0.1, top: INF },
  { cx: 12, cz: -22, hw: 2, hd: 0.1, top: INF },
  // Platform body (jumpable, 1m high)
  { cx: 12, cz: -18, hw: 2, hd: 4, top: 1.0 },

  // ═══ EAST LAB (x=14-24, z=-22 to -6) ═══
  { cx: 22, cz: -14, hw: 0.1, hd: 8, top: INF },
  // East lab south wall (split for door)
  { cx: 17, cz: -6, hw: 3, hd: 0.1, top: INF },
  { cx: 23, cz: -6, hw: 1, hd: 0.1, top: INF },

  // ═══ MID ZONE (z = -2 to 10) ═══
  // W16: Storage room north wall
  { cx: -18, cz: 0, hw: 6, hd: 0.1, top: INF },
  // W17: Storage east wall (split for door)
  { cx: -12, cz: -1, hw: 0.1, hd: 1, top: INF },
  { cx: -12, cz: 5, hw: 0.1, hd: 3, top: INF },
  // W18: Guard post west wall (split for door)
  { cx: 10, cz: 3, hw: 0.1, hd: 3, top: INF },
  { cx: 10, cz: 9.5, hw: 0.1, hd: 0.5, top: INF },
  // W19: Guard post south wall
  { cx: 16, cz: 10, hw: 8, hd: 0.1, top: INF },

  // ═══ MAIN HALL ZONE (z = 10 to 34) ═══
  // W20: West alcove east wall
  { cx: -16, cz: 18, hw: 0.1, hd: 6, top: INF },
  // W21: Gallery south wall (split for passage)
  { cx: -16, cz: 34, hw: 4, hd: 0.1, top: INF },
  { cx: -4, cz: 34, hw: 2, hd: 0.1, top: INF },
  // W22: Center pillar room west wall (split for passage)
  { cx: 0, cz: 26, hw: 0.1, hd: 4, top: INF },
  { cx: 0, cz: 32, hw: 0.1, hd: 2, top: INF },
  // W23: Center pillar room south wall (split for door)
  { cx: 2, cz: 34, hw: 2, hd: 0.1, top: INF },
  { cx: 7, cz: 34, hw: 1, hd: 0.1, top: INF },
  // W24: East wing enclosure (split for entry)
  { cx: 14, cz: 27, hw: 0.1, hd: 3, top: INF },
  { cx: 14, cz: 37, hw: 0.1, hd: 5, top: INF },

  // ═══ SOUTH ZONE (z = 34 to 48) ═══
  // Chapel walls
  { cx: -22, cz: 40, hw: 0.1, hd: 6, top: INF },
  { cx: -20, cz: 46, hw: 2, hd: 0.1, top: INF },
  { cx: -14, cz: 46, hw: 2, hd: 0.1, top: INF },
  // Armory2 (SE room)
  { cx: 12, cz: 38, hw: 0.1, hd: 4, top: INF },
  { cx: 18, cz: 42, hw: 6, hd: 0.1, top: INF },

  // Sniper perch (jumpable, 1.5m high)
  { cx: 19, cz: 24, hw: 3, hd: 2, top: 1.5 },

  // ═══ PILLARS (full-height cover) ═══
  { cx: -4, cz: -38, hw: 0.3, hd: 0.3, top: INF },
  { cx: 5, cz: -36, hw: 0.3, hd: 0.3, top: INF },
  { cx: 0, cz: -12, hw: 0.3, hd: 0.3, top: INF },
  { cx: -6, cz: 4, hw: 0.3, hd: 0.3, top: INF },
  { cx: 6, cz: 4, hw: 0.3, hd: 0.3, top: INF },
  { cx: 2, cz: 26, hw: 0.3, hd: 0.3, top: INF },
  { cx: 4, cz: 30, hw: 0.3, hd: 0.3, top: INF },
  { cx: -6, cz: 42, hw: 0.3, hd: 0.3, top: INF },

  // ═══ CRATES (jumpable) ═══
  // Armory cluster
  { cx: -21, cz: -42, hw: 0.5, hd: 0.5, top: 1.0 },
  { cx: -20, cz: -43, hw: 0.4, hd: 0.4, top: 0.8 },
  { cx: -21.5, cz: -43, hw: 0.3, hd: 0.3, top: 0.6 },
  // North Hall
  { cx: -5, cz: -30, hw: 0.5, hd: 0.3, top: 0.5 },
  { cx: 4, cz: -28, hw: 0.4, hd: 0.4, top: 0.8 },
  // Server Room
  { cx: 16, cz: -42, hw: 0.5, hd: 0.5, top: 1.0 },
  { cx: 18, cz: -38, hw: 0.4, hd: 0.4, top: 0.8 },
  // Central Atrium
  { cx: -3, cz: -12, hw: 0.5, hd: 0.5, top: 1.0 },
  { cx: 3, cz: -14, hw: 0.4, hd: 0.4, top: 0.7 },
  // West Passage
  { cx: -16, cz: -16, hw: 0.4, hd: 0.3, top: 0.5 },
  // Storage Room
  { cx: -18, cz: 4, hw: 0.5, hd: 0.5, top: 1.0 },
  { cx: -20, cz: 5, hw: 0.4, hd: 0.4, top: 0.8 },
  { cx: -16, cz: 6, hw: 0.3, hd: 0.3, top: 1.2 },
  // Main Hall
  { cx: -4, cz: 18, hw: 0.5, hd: 0.5, top: 0.8 },
  { cx: 6, cz: 20, hw: 0.5, hd: 0.3, top: 0.5 },
  // Gallery
  { cx: -14, cz: 30, hw: 0.4, hd: 0.4, top: 0.8 },
  { cx: -10, cz: 28, hw: 0.5, hd: 0.5, top: 1.0 },
  // East Wing
  { cx: 18, cz: 32, hw: 0.5, hd: 0.5, top: 1.0 },
  { cx: 20, cz: 36, hw: 0.4, hd: 0.4, top: 0.8 },
  // South Hall
  { cx: 4, cz: 42, hw: 0.5, hd: 0.3, top: 0.5 },

  // ═══ BARRELS (jumpable, 1.0m) ═══
  { cx: -22, cz: -38, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: 20, cz: -44, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: 21, cz: -43.5, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: -8, cz: -12, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: 8, cz: -10, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: -22, cz: 6, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: 20, cz: 6, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: -20, cz: 14, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: 10, cz: 22, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: -8, cz: 38, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: -18, cz: 44, hw: 0.3, hd: 0.3, top: 1.0 },
  { cx: 16, cz: 40, hw: 0.3, hd: 0.3, top: 1.0 },
];

const PLAYER_HALF = PLAYER_WIDTH / 2;

/**
 * Local player for Milestone 0.
 * Uses the shared movement simulation + AABB collision resolution.
 */
export class LocalPlayer {
  private position: Vec3 = { x: 0, y: 0, z: 0 };
  private velocity: Vec3 = { x: 0, y: 0, z: 0 };
  private rotation: Rotation = { yaw: 0, pitch: 0 };
  private isGrounded = true;

  /** Update player state from input. */
  update(input: InputActions, dt: number): void {
    const result = simulateMovement(
      this.position,
      this.velocity,
      this.rotation,
      input,
      this.isGrounded,
      dt,
    );

    this.velocity = result.velocity;
    this.rotation = result.rotation;
    this.isGrounded = result.isGrounded;

    // Resolve collisions axis by axis (allows sliding along walls)
    const newPos = result.position;

    // Try X movement first
    const testX: Vec3 = { x: newPos.x, y: newPos.y, z: this.position.z };
    if (collidesWithAny(testX)) {
      newPos.x = this.position.x;
      this.velocity.x = 0;
    }

    // Then try Z movement
    const testZ: Vec3 = { x: newPos.x, y: newPos.y, z: newPos.z };
    if (collidesWithAny(testZ)) {
      newPos.z = this.position.z;
      this.velocity.z = 0;
    }

    this.position = newPos;
  }

  /** Get current feet position. */
  getPosition(): Vec3 {
    return { ...this.position };
  }

  /** Get current rotation. */
  getRotation(): Rotation {
    return { ...this.rotation };
  }

  /** Set position (from server reconciliation). */
  setPosition(pos: Vec3): void {
    this.position = { ...pos };
  }

  /** Set rotation (from server reconciliation). */
  setRotation(rot: Rotation): void {
    this.rotation = { ...rot };
  }
}

/** Check if the player at `pos` overlaps any wall AABB. */
function collidesWithAny(pos: Vec3): boolean {
  const feetY = pos.y;
  for (const wall of WALLS) {
    // Skip collision if the player's feet are above the obstacle
    if (feetY >= wall.top) continue;

    if (aabbOverlap(pos.x, pos.z, PLAYER_HALF, PLAYER_HALF, wall)) {
      return true;
    }
  }
  return false;
}

/** Test XZ overlap between a player AABB and a wall AABB. */
function aabbOverlap(
  px: number,
  pz: number,
  phw: number,
  phd: number,
  wall: AABB,
): boolean {
  return (
    px - phw < wall.cx + wall.hw &&
    px + phw > wall.cx - wall.hw &&
    pz - phd < wall.cz + wall.hd &&
    pz + phd > wall.cz - wall.hd
  );
}
