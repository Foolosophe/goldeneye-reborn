import {
  TICK_INTERVAL_MS,
  CAMERA_HEIGHT,
} from '@shared/constants.js';
import { getWeapon } from '@shared/weapons.js';
import type { WorldStatePacket, HitConfirmPacket, HitMarkerPacket, KillPacket, DeathPacket, RespawnPacket, ShotFiredPacket, AmmoUpdatePacket, Vec3Tuple } from '@shared/types.js';
import type { PlayerManager } from './PlayerManager.js';
import type { PhysicsWorld } from './physics/PhysicsWorld.js';
import type { CombatSystem } from './CombatSystem.js';
import type { BotPlayer, BotPerception } from './BotPlayer.js';

/** Callback to send a message to a specific player. */
export type SendToPlayer = (playerId: string, message: string) => void;

/**
 * Server authoritative game loop running at 60 Hz.
 * Each tick: process inputs → step physics → combat → sync state → broadcast.
 */
export class GameLoop {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private tick = 0;
  private sendToPlayer: SendToPlayer | null = null;
  private broadcastAll: ((message: string) => void) | null = null;
  private bots: BotPlayer[] = [];
  private botIds: Set<string> = new Set();
  /** Tracks who last damaged each bot (cleared after perception is built). */
  private botDamageSources: Map<string, string> = new Map();

  constructor(
    private playerManager: PlayerManager,
    private physicsWorld: PhysicsWorld,
    private combatSystem: CombatSystem,
    private broadcastState: (state: WorldStatePacket) => void,
  ) {}

  /** Register bots to be ticked each frame. */
  setBots(bots: BotPlayer[]): void {
    this.bots = bots;
    this.botIds = new Set(bots.map(b => b.id));
  }

  /** Set the callback for sending messages to individual players. */
  setSendToPlayer(fn: SendToPlayer): void {
    this.sendToPlayer = fn;
  }

  /** Set the callback for broadcasting messages to all players. */
  setBroadcastAll(fn: (message: string) => void): void {
    this.broadcastAll = fn;
  }

  /** Start the game loop. */
  start(): void {
    if (this.intervalId !== null) return;

    this.intervalId = setInterval(() => {
      this.update();
    }, TICK_INTERVAL_MS);
  }

  /** Stop the game loop. */
  stop(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /** Get the current tick number. */
  getCurrentTick(): number {
    return this.tick;
  }

  /** Whether the loop is currently running. */
  isRunning(): boolean {
    return this.intervalId !== null;
  }

  /** Get distance from origin to a player position. */
  private getDistToPlayer(
    origin: { x: number; y: number; z: number },
    target: { x: number; y: number; z: number },
  ): number {
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dz = target.z - origin.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /** Get all player positions as a map (for raycast hit detection). */
  private getAllPlayerPositions(): Map<string, { x: number; y: number; z: number }> {
    const positions = new Map<string, { x: number; y: number; z: number }>();
    for (const id of this.playerManager.getPlayerIds()) {
      const pos = this.playerManager.getPlayerPosition(id);
      if (pos) {
        positions.set(id, pos);
      }
    }
    return positions;
  }

  /** Process a player's shot using client-reported aim data. */
  processPlayerShot(attackerId: string, input: { aimOrigin?: [number, number, number]; aimDir?: [number, number, number] }): void {
    if (!this.combatSystem.isAlive(attackerId)) return;

    let origin: { x: number; y: number; z: number };
    let direction: { x: number; y: number; z: number };

    if (input.aimOrigin && input.aimDir) {
      origin = { x: input.aimOrigin[0], y: input.aimOrigin[1], z: input.aimOrigin[2] };
      direction = { x: input.aimDir[0], y: input.aimDir[1], z: input.aimDir[2] };
    } else {
      const pos = this.playerManager.getPlayerPosition(attackerId);
      const rot = this.playerManager.getPlayerRotation(attackerId);
      if (!pos || !rot) return;

      origin = { x: pos.x, y: pos.y + CAMERA_HEIGHT, z: pos.z };
      const sinYaw = Math.sin(rot.yaw);
      const cosYaw = Math.cos(rot.yaw);
      const sinPitch = Math.sin(rot.pitch);
      const cosPitch = Math.cos(rot.pitch);
      direction = {
        x: sinYaw * cosPitch,
        y: sinPitch,
        z: -cosYaw * cosPitch,
      };
    }

    const positions = this.getAllPlayerPositions();
    const crouching = this.playerManager.getCrouchingPlayerIds();
    const weaponDef = getWeapon(this.combatSystem.getWeaponId(attackerId));
    const wallDist = this.physicsWorld.raycastStatic(origin, direction, weaponDef.range);
    const result = this.combatSystem.processShot(attackerId, origin, direction, positions, wallDist, crouching);

    const hitDist = result.hit && result.victimId
      ? this.getDistToPlayer(origin, positions.get(result.victimId)!)
      : wallDist;
    this.broadcastShot(attackerId, origin, direction, hitDist, result.hit);

    if (result.hit && result.victimId) {
      this.sendCombatMessages(attackerId, result.victimId, result.damage, result.killed);
    }
  }

  /** Broadcast a shot tracer to all clients. */
  private broadcastShot(
    shooterId: string,
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    hitDist: number | null,
    didHit: boolean,
  ): void {
    if (!this.broadcastAll) return;

    const dist = hitDist ?? 100;
    const end: Vec3Tuple = [
      origin.x + direction.x * dist,
      origin.y + direction.y * dist,
      origin.z + direction.z * dist,
    ];

    const msg: ShotFiredPacket = {
      type: 'shot_fired',
      shooterId,
      origin: [origin.x, origin.y, origin.z],
      end,
      hit: didHit,
    };
    this.broadcastAll(JSON.stringify(msg));
  }

  /** Send combat-related messages to affected players. */
  private sendCombatMessages(attackerId: string, victimId: string, damage: number, killed: boolean): void {
    // Track damage source for bots (so they can react to being shot)
    if (this.botIds.has(victimId)) {
      this.botDamageSources.set(victimId, attackerId);
    }

    if (!this.sendToPlayer) return;

    const health = this.combatSystem.getHealth(victimId);

    const hitMsg: HitConfirmPacket = { type: 'hit_confirm', attackerId, damage, health };
    this.sendToPlayer(victimId, JSON.stringify(hitMsg));

    const hitMarker: HitMarkerPacket = {
      type: 'hit_marker',
      victimId,
      damage,
      victimHealth: health,
      headshot: damage > 25,
    };
    this.sendToPlayer(attackerId, JSON.stringify(hitMarker));

    if (killed) {
      const deathMsg: DeathPacket = { type: 'death', killerId: attackerId };
      this.sendToPlayer(victimId, JSON.stringify(deathMsg));

      const killMsg: KillPacket = { type: 'kill', killerId: attackerId, victimId };
      this.sendToPlayer(attackerId, JSON.stringify(killMsg));

      this.playerManager.setPlayerState(victimId, 'dead');
    }
  }

  /** Handle weapon switch and reload inputs for a player. */
  private handleWeaponInput(id: string, input: { reload?: boolean; weaponSlot?: number }): void {
    if (!this.sendToPlayer) return;

    if (input.weaponSlot != null && input.weaponSlot >= 0) {
      const switched = this.combatSystem.switchWeapon(id, input.weaponSlot);
      if (switched) {
        this.sendAmmoUpdate(id);
      }
    }

    if (input.reload) {
      const started = this.combatSystem.startReload(id);
      if (started) {
        this.sendAmmoUpdate(id);
      }
    }
  }

  /** Send ammo update packet to a player. */
  private sendAmmoUpdate(id: string): void {
    if (!this.sendToPlayer) return;
    const ws = this.combatSystem.getWeaponState(id);
    if (!ws) return;

    const msg: AmmoUpdatePacket = {
      type: 'ammo_update',
      weaponId: ws.weaponId,
      ammo: ws.ammo,
      reloading: ws.reloading,
    };
    this.sendToPlayer(id, JSON.stringify(msg));
  }

  /** Single tick execution. */
  private update(): void {
    this.tick++;
    const dt = TICK_INTERVAL_MS / 1000;

    // 0. Generate bot inputs (bots produce InputPackets like human players)
    for (const bot of this.bots) {
      const perception = this.buildBotPerception(bot.id);
      const input = bot.generateInput(dt, perception);
      this.playerManager.queueInput(bot.id, input);
    }

    // 1. Process one pending input per player (+ detect shooting + weapon actions)
    for (const id of this.playerManager.getPlayerIds()) {
      const input = this.playerManager.applyInputAndGetShoot(id, dt);
      if (!input) continue;

      this.handleWeaponInput(id, input);

      if (input.shoot) {
        this.processPlayerShot(id, input);
        this.sendAmmoUpdate(id);
      }
    }

    // 2. Step physics
    this.physicsWorld.step(dt);

    // 3. Sync positions from physics bodies back to player state
    this.playerManager.syncFromPhysics();

    // 4. Combat timers (cooldowns, respawn, reload)
    const prevAmmoStates = new Map<string, { ammo: number; reloading: boolean }>();
    for (const id of this.playerManager.getPlayerIds()) {
      const ws = this.combatSystem.getWeaponState(id);
      if (ws) {
        prevAmmoStates.set(id, { ammo: ws.ammo, reloading: ws.reloading });
      }
    }

    const readyToRespawn = this.combatSystem.update(dt);

    for (const id of this.playerManager.getPlayerIds()) {
      const prev = prevAmmoStates.get(id);
      const ws = this.combatSystem.getWeaponState(id);
      if (prev && ws && prev.reloading && !ws.reloading) {
        this.sendAmmoUpdate(id);
      }
    }

    for (const id of readyToRespawn) {
      this.combatSystem.respawn(id);
      const newPos = this.playerManager.respawnPlayer(id);

      if (newPos && this.sendToPlayer) {
        const respawnMsg: RespawnPacket = {
          type: 'respawn',
          position: [newPos.x, newPos.y, newPos.z] as Vec3Tuple,
        };
        this.sendToPlayer(id, JSON.stringify(respawnMsg));
        this.sendAmmoUpdate(id);
      }
    }

    // 5. Broadcast world state to all clients
    const state = this.playerManager.buildWorldState(this.tick, this.combatSystem);
    this.broadcastState(state);
  }

  /** Build perception data for a bot from current game state (only human players). */
  private buildBotPerception(botId: string): BotPerception {
    const selfPos = this.playerManager.getPlayerPosition(botId) ?? { x: 0, y: 0, z: 0 };
    const selfRot = this.playerManager.getPlayerRotation(botId) ?? { yaw: 0, pitch: 0 };
    const selfAlive = this.combatSystem.isAlive(botId);

    const enemies: BotPerception['enemies'] = [];
    for (const id of this.playerManager.getPlayerIds()) {
      // Skip self AND other bots — only target human players
      if (id === botId || this.botIds.has(id)) continue;
      const pos = this.playerManager.getPlayerPosition(id);
      if (!pos) continue;
      // LOS check at eye level for future-proofing (current test is 2D XZ only)
      const eyePos = { x: selfPos.x, y: selfPos.y + CAMERA_HEIGHT, z: selfPos.z };
      const targetEyePos = { x: pos.x, y: pos.y + CAMERA_HEIGHT, z: pos.z };
      const hasLOS = this.physicsWorld.hasLineOfSight(eyePos, targetEyePos);
      enemies.push({
        id,
        pos,
        alive: this.combatSystem.isAlive(id),
        hasLOS,
      });
    }

    // Consume damage source (one-shot per tick)
    const lastDamageFrom = this.botDamageSources.get(botId) ?? null;
    this.botDamageSources.delete(botId);

    return {
      selfPos,
      selfYaw: selfRot.yaw,
      selfPitch: selfRot.pitch,
      selfAlive,
      enemies,
      lastDamageFrom,
    };
  }
}
