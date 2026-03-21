import { simulateMovement } from '@shared/movement.js';
import { CROUCH_HEIGHT, PLAYER_HEIGHT } from '@shared/constants.js';
import type {
  InputPacket,
  PlayerState,
  WorldStatePacket,
  Vec3,
  Rotation,
  PlayerLifeState,
} from '@shared/types.js';
import type { PhysicsWorld } from './physics/PhysicsWorld.js';
import type { CombatSystem } from './CombatSystem.js';

/** Internal representation of a connected player on the server. */
interface ServerPlayer {
  id: string;
  position: Vec3;
  velocity: Vec3;
  rotation: Rotation;
  isGrounded: boolean;
  isCrouching: boolean;
  state: PlayerLifeState;
  pendingInputs: InputPacket[];
  lastProcessedSeq: number;
}

/** Default spawn positions spread across the x4 map. */
const SPAWN_POSITIONS: [number, number][] = [
  [5, -16],     // Central Atrium
  [-5, -16],    // Central Atrium (nearby)
  [-18, -40],   // Armory
  [16, -40],    // Server Room
  [20, -14],    // East Lab
  [-18, 4],     // Storage Room
  [16, 6],      // Guard Post
  [-4, 18],     // Main Hall
];

/**
 * Manages all connected players: state, input queuing, movement simulation,
 * and world state snapshot generation.
 */
export class PlayerManager {
  private players: Map<string, ServerPlayer> = new Map();
  private spawnIndex = 0;

  private combat: CombatSystem | null = null;

  constructor(private physics: PhysicsWorld) {}

  /** Set the combat system reference. */
  setCombatSystem(combat: CombatSystem): void {
    this.combat = combat;
  }

  /** Add a new player and create their physics body. */
  addPlayer(id: string): void {
    const [spawnX, spawnZ] = SPAWN_POSITIONS[this.spawnIndex % SPAWN_POSITIONS.length]!;
    this.spawnIndex++;

    this.physics.createPlayerBody(id, spawnX, spawnZ);

    const player: ServerPlayer = {
      id,
      position: { x: spawnX, y: 0, z: spawnZ },
      velocity: { x: 0, y: 0, z: 0 },
      rotation: { yaw: 0, pitch: 0 },
      isGrounded: true,
      isCrouching: false,
      state: 'alive',
      pendingInputs: [],
      lastProcessedSeq: -1,
    };

    this.players.set(id, player);
  }

  /** Remove a player and destroy their physics body. */
  removePlayer(id: string): void {
    this.physics.removeBody(id);
    this.players.delete(id);
  }

  /** Queue an input packet for processing on the next tick. */
  queueInput(id: string, input: InputPacket): void {
    const player = this.players.get(id);
    if (player) {
      player.pendingInputs.push(input);
    }
  }

  /**
   * Process the oldest pending input for a player and update physics.
   * Called once per tick per player.
   */
  applyInput(id: string, dt: number): void {
    void this.applyInputAndGetShoot(id, dt);
  }

  /**
   * Process the oldest pending input and return it for weapon/shoot handling.
   * Returns the full input packet (or null if no input queued).
   * Called once per tick per player.
   */
  applyInputAndGetShoot(id: string, dt: number): InputPacket | null {
    const player = this.players.get(id);
    if (!player || player.pendingInputs.length === 0) return null;

    const input = player.pendingInputs.shift()!;
    player.lastProcessedSeq = input.seq;

    // Crouch state: client sends desired state, sprint/jump cancels crouch
    player.isCrouching = input.crouch && !input.sprint && !input.jump;

    // Use shared movement simulation
    const result = simulateMovement(
      player.position,
      player.velocity,
      player.rotation,
      {
        moveX: clampInput(input.moveX),
        moveZ: clampInput(input.moveZ),
        lookDeltaX: input.lookDeltaX,
        lookDeltaY: input.lookDeltaY,
        jump: input.jump,
        sprint: input.sprint,
        crouch: player.isCrouching,
        shoot: input.shoot,
        reload: input.reload ?? false,
        weaponSlot: input.weaponSlot ?? -1,
      },
      player.isGrounded,
      dt,
    );

    // Update player state from simulation
    player.rotation = result.rotation;
    player.velocity = result.velocity;

    // Resize physics body for crouch
    const targetHeight = player.isCrouching ? CROUCH_HEIGHT : PLAYER_HEIGHT;
    this.physics.setBodyHeight(id, targetHeight);

    // Set physics body velocity (let cannon-es handle collisions)
    this.physics.setBodyVelocity(id, result.velocity.x, result.velocity.y, result.velocity.z);

    return input;
  }

  /** Sync player positions from the physics engine after stepping. */
  syncFromPhysics(): void {
    for (const player of this.players.values()) {
      const pos = this.physics.getBodyPosition(player.id);
      if (pos) {
        player.position = pos;
      }
      player.isGrounded = this.physics.isGrounded(player.id);
    }
  }

  /** Build a world state snapshot for broadcasting. */
  buildWorldState(tick: number, combatSystem?: CombatSystem): WorldStatePacket {
    const combat = combatSystem ?? this.combat;
    const players: PlayerState[] = [];

    for (const player of this.players.values()) {
      players.push({
        id: player.id,
        position: [player.position.x, player.position.y, player.position.z],
        rotation: [player.rotation.yaw, player.rotation.pitch],
        state: player.state,
        health: combat?.getHealth(player.id) ?? 100,
        armor: combat?.getArmor(player.id) ?? 0,
        crouching: player.isCrouching,
        weaponId: combat?.getWeaponId(player.id) ?? 'pp7',
      });
    }

    return { type: 'state', tick, players };
  }

  /** Get all player IDs. */
  getPlayerIds(): string[] {
    return Array.from(this.players.keys());
  }

  /** Get the number of connected players. */
  getPlayerCount(): number {
    return this.players.size;
  }

  /** Check if a player exists. */
  hasPlayer(id: string): boolean {
    return this.players.has(id);
  }

  /** Respawn a player at the spawn point farthest from all other alive players. */
  respawnPlayer(id: string): Vec3 | null {
    const player = this.players.get(id);
    if (!player) return null;

    // Collect positions of all other alive players
    const otherPositions: { x: number; z: number }[] = [];
    for (const other of this.players.values()) {
      if (other.id !== id && other.state === 'alive') {
        otherPositions.push({ x: other.position.x, z: other.position.z });
      }
    }

    // Pick the spawn point farthest from the nearest alive player
    let bestSpawn = SPAWN_POSITIONS[0]!;
    let bestMinDist = -1;

    for (const spawn of SPAWN_POSITIONS) {
      let minDist = Infinity;
      for (const other of otherPositions) {
        const dx = spawn[0] - other.x;
        const dz = spawn[1] - other.z;
        const dist = dx * dx + dz * dz;
        if (dist < minDist) minDist = dist;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        bestSpawn = spawn;
      }
    }

    const [spawnX, spawnZ] = bestSpawn;

    player.position = { x: spawnX, y: 0, z: spawnZ };
    player.velocity = { x: 0, y: 0, z: 0 };
    player.state = 'alive';
    player.isCrouching = false;
    player.pendingInputs = [];

    this.physics.setBodyPosition(id, spawnX, spawnZ);
    this.physics.setBodyVelocity(id, 0, 0, 0);

    return { ...player.position };
  }

  /** Set a player's life state. */
  setPlayerState(id: string, state: PlayerLifeState): void {
    const player = this.players.get(id);
    if (player) {
      player.state = state;
    }
  }

  /** Get a player's current position. */
  getPlayerPosition(id: string): Vec3 | null {
    const player = this.players.get(id);
    if (!player) return null;
    return { ...player.position };
  }

  /** Get IDs of all currently crouching players. */
  getCrouchingPlayerIds(): Set<string> {
    const result = new Set<string>();
    for (const player of this.players.values()) {
      if (player.isCrouching) {
        result.add(player.id);
      }
    }
    return result;
  }

  /** Check if a specific player is crouching. */
  isPlayerCrouching(id: string): boolean {
    return this.players.get(id)?.isCrouching ?? false;
  }

  /** Get a player's current rotation (for bot tracking). */
  getPlayerRotation(id: string): { yaw: number; pitch: number } | null {
    const player = this.players.get(id);
    if (!player) return null;
    return { yaw: player.rotation.yaw, pitch: player.rotation.pitch };
  }
}

/** Clamp an input axis value to [-1.5, 1.5] (allows C-button boost). */
function clampInput(value: number): number {
  return Math.max(-2.0, Math.min(2.0, value));
}
