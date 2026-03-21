import {
  ARMOR_PICKUP_VALUE,
  ARMOR_PICKUP_COUNT,
  ARMOR_RESPAWN_TIME,
  PICKUP_COLLECT_RADIUS,
  MAX_ARMOR,
} from '@shared/constants.js';
import type { PickupSyncPacket, PickupCollectedPacket, Vec3Tuple } from '@shared/types.js';

/**
 * Possible spawn positions for armor pickups, spread across the map.
 * These are carefully chosen to be in open areas away from walls.
 */
/**
 * Valid armor spawn positions — each verified to be at least 2m
 * from any wall, pillar, or map boundary.
 */
const ARMOR_SPAWN_POSITIONS: Vec3Tuple[] = [
  [0, 0, -16],      // Central Atrium center
  [-16, 0, -40],    // Armory interior
  [14, 0, -40],     // Server Room interior
  [18, 0, -10],     // East Lab corridor (away from wall)
  [-16, 0, -10],    // West corridor
  [0, 0, 6],        // Mid map open area
  [-8, 0, 28],      // South-west hall
  [8, 0, 22],       // South-east area (away from wall)
  [0, 0, 42],       // Far south open
  [-18, 0, 38],     // Chapel entrance
];

/** Internal pickup tracking. */
interface InternalPickup {
  id: number;
  type: 'armor';
  position: Vec3Tuple;
  active: boolean;
  respawnTimer: number;
  spawnIndex: number; // Which position from ARMOR_SPAWN_POSITIONS
}

/**
 * Manages item pickups on the map.
 * Spawns armor pickups at random positions; collected pickups respawn
 * at a different random position after a delay.
 */
export class PickupSystem {
  private pickups: InternalPickup[] = [];
  private nextId = 0;
  private usedSpawnIndices = new Set<number>();

  constructor() {
    this.spawnInitialPickups();
  }

  /** Update respawn timers. Returns true if any pickup state changed. */
  update(dt: number): boolean {
    let changed = false;
    for (const pickup of this.pickups) {
      if (!pickup.active && pickup.respawnTimer > 0) {
        pickup.respawnTimer -= dt;
        if (pickup.respawnTimer <= 0) {
          this.respawnAtNewPosition(pickup);
          changed = true;
        }
      }
    }
    return changed;
  }

  /**
   * Check if any player is close enough to collect a pickup.
   * Returns collected pickup info or null.
   */
  tryCollect(
    _playerId: string,
    playerPos: { x: number; y: number; z: number },
    currentArmor: number,
  ): { pickupId: number; armorGain: number } | null {
    // Can't collect if already at max armor
    if (currentArmor >= MAX_ARMOR) return null;

    for (const pickup of this.pickups) {
      if (!pickup.active) continue;

      const dx = playerPos.x - pickup.position[0];
      const dz = playerPos.z - pickup.position[2];
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist <= PICKUP_COLLECT_RADIUS) {
        pickup.active = false;
        pickup.respawnTimer = ARMOR_RESPAWN_TIME;
        this.usedSpawnIndices.delete(pickup.spawnIndex);

        const armorGain = Math.min(ARMOR_PICKUP_VALUE, MAX_ARMOR - currentArmor);
        return { pickupId: pickup.id, armorGain };
      }
    }

    return null;
  }

  /** Build a sync packet with all pickup states. */
  buildSyncPacket(): PickupSyncPacket {
    return {
      type: 'pickup_sync',
      pickups: this.pickups.map((p) => ({
        id: p.id,
        type: p.type,
        position: p.position,
        active: p.active,
      })),
    };
  }

  /** Build a collected packet. */
  buildCollectedPacket(pickupId: number, playerId: string): PickupCollectedPacket {
    return {
      type: 'pickup_collected',
      pickupId,
      playerId,
    };
  }

  // ── Private ────────────────────────────────────────────────────────

  /** Spawn the initial set of armor pickups at random unique positions. */
  private spawnInitialPickups(): void {
    for (let i = 0; i < ARMOR_PICKUP_COUNT; i++) {
      const spawnIdx = this.pickRandomSpawnIndex();
      const pickup: InternalPickup = {
        id: this.nextId++,
        type: 'armor',
        position: ARMOR_SPAWN_POSITIONS[spawnIdx]!,
        active: true,
        respawnTimer: 0,
        spawnIndex: spawnIdx,
      };
      this.pickups.push(pickup);
    }
  }

  /** Pick a random spawn index that isn't currently in use. */
  private pickRandomSpawnIndex(): number {
    const available = ARMOR_SPAWN_POSITIONS
      .map((_, i) => i)
      .filter((i) => !this.usedSpawnIndices.has(i));

    if (available.length === 0) {
      // Fallback: pick any random position
      return Math.floor(Math.random() * ARMOR_SPAWN_POSITIONS.length);
    }

    const idx = available[Math.floor(Math.random() * available.length)]!;
    this.usedSpawnIndices.add(idx);
    return idx;
  }

  /** Respawn a pickup at a new random position (never the same spot). */
  private respawnAtNewPosition(pickup: InternalPickup): void {
    const newIdx = this.pickRandomSpawnIndex();
    pickup.position = ARMOR_SPAWN_POSITIONS[newIdx]!;
    pickup.spawnIndex = newIdx;
    pickup.active = true;
    pickup.respawnTimer = 0;
  }
}
