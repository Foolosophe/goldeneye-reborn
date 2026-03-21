import { TICK_RATE, TICK_INTERVAL_MS, CAMERA_HEIGHT, BOT_SHOOT_RANGE, BOT_ACCURACY, BOT_FIRE_COOLDOWN, AIM_ASSIST_MAGNETISM_ANGLE, AIM_ASSIST_MAGNETISM_STRENGTH, AIM_ASSIST_RANGE } from '@shared/constants.js';
import { getWeapon } from '@shared/weapons.js';
import type { WorldStatePacket, HitConfirmPacket, HitMarkerPacket, KillPacket, DeathPacket, RespawnPacket, ShotFiredPacket, AmmoUpdatePacket, MatchStatePacket, MatchEndPacket, Vec3Tuple } from '@shared/types.js';
import type { PlayerManager } from './PlayerManager.js';
import type { PhysicsWorld } from './physics/PhysicsWorld.js';
import type { CombatSystem } from './CombatSystem.js';
import type { BotPlayer } from './BotPlayer.js';
import type { MatchManager } from './MatchManager.js';
import type { PickupSystem } from './PickupSystem.js';

/** Callback to send a message to a specific player. */
export type SendToPlayer = (playerId: string, message: string) => void;

/**
 * Server authoritative game loop running at 60 Hz.
 * Each tick: process inputs → step physics → combat → sync state → broadcast.
 */
export class GameLoop {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private tick = 0;
  private bots: BotPlayer[] = [];
  private sendToPlayer: SendToPlayer | null = null;
  private broadcastAll: ((message: string) => void) | null = null;
  private matchManager: MatchManager | null = null;
  private pickupSystem: PickupSystem | null = null;
  private lastMatchBroadcastTick = 0;
  private lastClientPositions = new Map<string, { x: number; y: number; z: number }>();

  constructor(
    private playerManager: PlayerManager,
    private physicsWorld: PhysicsWorld,
    private combatSystem: CombatSystem,
    private broadcastState: (state: WorldStatePacket) => void,
  ) {}

  /** Set the callback for sending messages to individual players. */
  setSendToPlayer(fn: SendToPlayer): void {
    this.sendToPlayer = fn;
  }

  /** Set the callback for broadcasting messages to all players. */
  setBroadcastAll(fn: (message: string) => void): void {
    this.broadcastAll = fn;
  }

  /** Set the bots managed by this game loop. */
  setBots(bots: BotPlayer[]): void {
    this.bots = bots;
  }

  /** Set the match manager. */
  setMatchManager(mm: MatchManager): void {
    this.matchManager = mm;
  }

  /** Set the pickup system. */
  setPickupSystem(ps: PickupSystem): void {
    this.pickupSystem = ps;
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

  /** Update bot awareness: LOS check, health, and target info. */
  private updateBotAwareness(bot: BotPlayer, humanIds: string[]): void {
    const botPos = this.physicsWorld.getBodyPosition(bot.id);
    if (!botPos) {
      bot.clearVisibility();
      return;
    }

    const botEye = { x: botPos.x, y: botPos.y + CAMERA_HEIGHT, z: botPos.z };

    // Update bot's health
    bot.setHealth(this.combatSystem.getHealth(bot.id));

    const botRot = this.playerManager.getPlayerRotation(bot.id);
    let found = false;

    for (const humanId of humanIds) {
      if (!this.combatSystem.isAlive(humanId)) continue;

      const pos = this.playerManager.getPlayerPosition(humanId);
      if (!pos) continue;

      // FOV check: bot can only "see" within ~140 degree cone (wider than shoot cone)
      if (botRot) {
        const dx = pos.x - botPos.x;
        const dz = pos.z - botPos.z;
        const toTargetYaw = Math.atan2(dx, -dz);
        let yawDiff = toTargetYaw - botRot.yaw;
        while (yawDiff > Math.PI) yawDiff -= 2 * Math.PI;
        while (yawDiff < -Math.PI) yawDiff += 2 * Math.PI;
        if (Math.abs(yawDiff) > Math.PI * 0.28) { // ~50 degrees each side = 100 total
          bot.setVisibility(false, pos.x, pos.z);
          found = true;
          break;
        }
      }

      const humanEye = { x: pos.x, y: pos.y + CAMERA_HEIGHT * 0.5, z: pos.z };
      const hasLOS = this.physicsWorld.hasLineOfSight(botEye, humanEye);

      bot.setVisibility(hasLOS, pos.x, pos.z);
      found = true;
      break; // Only track nearest (single bot for now)
    }

    if (!found) {
      bot.clearVisibility();
    }
  }

  /** Process bot shooting at nearby players. */
  private processBotCombat(bot: BotPlayer, humanIds: string[]): void {
    // Only shoot when the bot's AI decides to
    if (!bot.wantsToShoot()) return;
    if (!this.combatSystem.canFire(bot.id)) return;

    const botPos = this.physicsWorld.getBodyPosition(bot.id);
    if (!botPos) return;

    const botRot = this.playerManager.getPlayerRotation(bot.id);
    if (!botRot) return;

    // Find nearest alive human in range with LOS + FOV check
    for (const humanId of humanIds) {
      if (!this.combatSystem.isAlive(humanId)) continue;

      const humanPos = this.playerManager.getPlayerPosition(humanId);
      if (!humanPos) continue;

      const dx = humanPos.x - botPos.x;
      const dz = humanPos.z - botPos.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > BOT_SHOOT_RANGE) continue;

      // FOV check: bot can only shoot at targets roughly in front of it (~120 degree cone)
      const toTargetYaw = Math.atan2(dx, -dz);
      let yawDiff = toTargetYaw - botRot.yaw;
      while (yawDiff > Math.PI) yawDiff -= 2 * Math.PI;
      while (yawDiff < -Math.PI) yawDiff += 2 * Math.PI;
      if (Math.abs(yawDiff) > Math.PI / 3) continue; // 60 degrees each side = 120 total

      // Final LOS check before actually shooting
      const botEye = { x: botPos.x, y: botPos.y + CAMERA_HEIGHT, z: botPos.z };
      const humanEye = { x: humanPos.x, y: humanPos.y + CAMERA_HEIGHT * 0.5, z: humanPos.z };
      if (!this.physicsWorld.hasLineOfSight(botEye, humanEye)) continue;

      // Shoot from bot's eye height toward the human
      const origin = { x: botPos.x, y: botPos.y + CAMERA_HEIGHT, z: botPos.z };
      const dirLen = Math.sqrt(dx * dx + dz * dz);
      const direction = {
        x: dx / dirLen,
        y: (humanPos.y + CAMERA_HEIGHT * 0.5 - origin.y) / dirLen,
        z: dz / dirLen,
      };

      // Accuracy check — still broadcast the tracer even on miss
      if (Math.random() > BOT_ACCURACY) {
        this.combatSystem.onFire(bot.id, BOT_FIRE_COOLDOWN);
        // Missed shot: scatter direction slightly (small deviation from target)
        const scatter = 0.1;
        const mx = direction.x + (Math.random() - 0.5) * scatter;
        const my = direction.y + (Math.random() - 0.5) * scatter * 0.5;
        const mz = direction.z + (Math.random() - 0.5) * scatter;
        const mLen = Math.sqrt(mx * mx + my * my + mz * mz);
        const missDir = { x: mx / mLen, y: my / mLen, z: mz / mLen };
        const missWall = this.physicsWorld.raycastStatic(origin, missDir, BOT_SHOOT_RANGE);
        this.broadcastShot(bot.id, origin, missDir, missWall, false);
        return; // Missed
      }

      // Check wall occlusion
      const botWallDist = this.physicsWorld.raycastStatic(origin, direction, BOT_SHOOT_RANGE);
      if (botWallDist != null && botWallDist < dist) {
        this.combatSystem.onFire(bot.id, BOT_FIRE_COOLDOWN);
        this.broadcastShot(bot.id, origin, direction, botWallDist, false);
        return; // Wall blocks the shot
      }

      const positions = this.getAllPlayerPositions();
      const crouching = this.playerManager.getCrouchingPlayerIds();
      const result = this.combatSystem.processShot(bot.id, origin, direction, positions, botWallDist, crouching);

      const hitDist = result.hit && result.victimId
        ? this.getDistToPlayer(origin, positions.get(result.victimId)!)
        : botWallDist;
      this.broadcastShot(bot.id, origin, direction, hitDist, result.hit);

      if (result.hit && result.victimId) {
        this.sendCombatMessages(bot.id, result.victimId, result.damage, result.killed);
      } else {
        this.combatSystem.onFire(bot.id, BOT_FIRE_COOLDOWN);
      }
      return;
    }
  }

  /** Apply bullet magnetism: slightly bend shot direction toward the nearest enemy within a small cone. */
  private applyMagnetism(
    attackerId: string,
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
  ): { x: number; y: number; z: number } {
    let bestAngle = AIM_ASSIST_MAGNETISM_ANGLE;
    let bestTarget: { x: number; y: number; z: number } | null = null;

    for (const id of this.playerManager.getPlayerIds()) {
      if (id === attackerId) continue;
      if (!this.combatSystem.isAlive(id)) continue;

      const pos = this.playerManager.getPlayerPosition(id);
      if (!pos) continue;

      // Direction to enemy center mass
      const toX = pos.x - origin.x;
      const toY = (pos.y + CAMERA_HEIGHT * 0.5) - origin.y;
      const toZ = pos.z - origin.z;
      const dist = Math.sqrt(toX * toX + toY * toY + toZ * toZ);

      if (dist > AIM_ASSIST_RANGE || dist < 1) continue;

      // Angle between shot direction and direction to enemy
      const dot = (direction.x * toX + direction.y * toY + direction.z * toZ) / dist;
      const angle = Math.acos(Math.min(1, Math.max(-1, dot)));

      if (angle < bestAngle) {
        bestAngle = angle;
        bestTarget = { x: toX / dist, y: toY / dist, z: toZ / dist };
      }
    }

    if (!bestTarget) return direction;

    // Lerp direction toward target
    const s = AIM_ASSIST_MAGNETISM_STRENGTH;
    const nx = direction.x * (1 - s) + bestTarget.x * s;
    const ny = direction.y * (1 - s) + bestTarget.y * s;
    const nz = direction.z * (1 - s) + bestTarget.z * s;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    return { x: nx / len, y: ny / len, z: nz / len };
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
  processPlayerShot(attackerId: string, input: { aimOrigin?: [number, number, number]; aimDir?: [number, number, number]; useGamepad?: boolean }): void {
    if (!this.combatSystem.isAlive(attackerId)) return;

    let origin: { x: number; y: number; z: number };
    let direction: { x: number; y: number; z: number };

    if (input.aimOrigin && input.aimDir) {
      // Use client-reported aim data (more accurate)
      origin = { x: input.aimOrigin[0], y: input.aimOrigin[1], z: input.aimOrigin[2] };
      direction = { x: input.aimDir[0], y: input.aimDir[1], z: input.aimDir[2] };
    } else {
      // Fallback to server rotation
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

    // Apply aim assist magnetism for gamepad users
    if (input.useGamepad) {
      direction = this.applyMagnetism(attackerId, origin, direction);
    }

    const positions = this.getAllPlayerPositions();
    const crouching = this.playerManager.getCrouchingPlayerIds();
    const weaponDef = getWeapon(this.combatSystem.getWeaponId(attackerId));
    const wallDist = this.physicsWorld.raycastStatic(origin, direction, weaponDef.range);
    const result = this.combatSystem.processShot(attackerId, origin, direction, positions, wallDist, crouching);

    // Compute tracer end distance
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
    if (!this.sendToPlayer) return;

    const health = this.combatSystem.getHealth(victimId);

    // Notify bot if it was the victim (damage reaction)
    for (const bot of this.bots) {
      if (bot.id === victimId) {
        const attackerPos = this.playerManager.getPlayerPosition(attackerId);
        if (attackerPos) {
          bot.onDamageFrom(attackerPos.x, attackerPos.z);
        }
      }
    }

    // Tell victim they were hit
    const hitMsg: HitConfirmPacket = { type: 'hit_confirm', attackerId, damage, health };
    this.sendToPlayer(victimId, JSON.stringify(hitMsg));

    // Tell attacker they hit someone (hit marker + victim health)
    const hitMarker: HitMarkerPacket = {
      type: 'hit_marker',
      victimId,
      damage,
      victimHealth: health,
      headshot: damage > 25,
    };
    this.sendToPlayer(attackerId, JSON.stringify(hitMarker));

    if (killed) {
      // Tell victim they died
      const deathMsg: DeathPacket = { type: 'death', killerId: attackerId };
      this.sendToPlayer(victimId, JSON.stringify(deathMsg));

      // Tell killer they got a kill
      const killMsg: KillPacket = { type: 'kill', killerId: attackerId, victimId };
      this.sendToPlayer(attackerId, JSON.stringify(killMsg));

      // Set player state to dead
      this.playerManager.setPlayerState(victimId, 'dead');

      // Notify match manager
      if (this.matchManager) {
        const matchEnded = this.matchManager.onKill(attackerId, victimId);
        if (matchEnded) {
          this.broadcastMatchEnd();
        } else {
          this.broadcastMatchState();
        }
      }
    }
  }

  /** Handle weapon switch and reload inputs for a player. */
  private handleWeaponInput(id: string, input: { reload?: boolean; weaponSlot?: number }): void {
    if (!this.sendToPlayer) return;

    // Weapon switch (slot 0-3)
    if (input.weaponSlot != null && input.weaponSlot >= 0) {
      const switched = this.combatSystem.switchWeapon(id, input.weaponSlot);
      if (switched) {
        this.sendAmmoUpdate(id);
      }
    }

    // Reload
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

  /** Broadcast current match state to all players. */
  private broadcastMatchState(): void {
    if (!this.broadcastAll || !this.matchManager) return;
    const packet: MatchStatePacket = this.matchManager.buildStatePacket();
    this.broadcastAll(JSON.stringify(packet));
  }

  /** Broadcast match end with final scores to all players. */
  private broadcastMatchEnd(): void {
    if (!this.broadcastAll || !this.matchManager) return;
    const packet: MatchEndPacket = this.matchManager.buildEndPacket();
    this.broadcastAll(JSON.stringify(packet));
  }

  /** Single tick execution. */
  private update(): void {
    this.tick++;
    const dt = TICK_INTERVAL_MS / 1000;

    // 0. Update bot awareness (LOS, health) and generate inputs
    const botIds = new Set(this.bots.map((b) => b.id));
    const humanIds = this.playerManager.getPlayerIds().filter((id) => !botIds.has(id));
    const combatActive = !this.matchManager || this.matchManager.isCombatActive();

    for (const bot of this.bots) {
      // Only let bot track players when combat is active (not during countdown)
      if (combatActive) {
        this.updateBotAwareness(bot, humanIds);
      } else {
        bot.clearVisibility();
      }
      const input = bot.generateInput(dt);
      this.playerManager.queueInput(bot.id, input);
    }

    // 0b. Update match manager
    if (this.matchManager) {
      const stateChanged = this.matchManager.update(dt);
      if (stateChanged) {
        this.broadcastMatchState();
        this.lastMatchBroadcastTick = this.tick;
      } else {
        // Broadcast match state every ~1 second (60 ticks) for live timer
        const matchState = this.matchManager.getState();
        if ((matchState === 'playing' || matchState === 'countdown') &&
            this.tick - this.lastMatchBroadcastTick >= TICK_RATE) {
          this.broadcastMatchState();
          this.lastMatchBroadcastTick = this.tick;
        }
      }
    }

    // 1. Process one pending input per player (+ detect shooting + weapon actions)
    for (const id of this.playerManager.getPlayerIds()) {
      const input = this.playerManager.applyInputAndGetShoot(id, dt);
      if (!input) continue;

      if (!botIds.has(id)) {
        // Store client-reported position for pickup collection
        if (input.clientPos) {
          this.lastClientPositions.set(id, {
            x: input.clientPos[0],
            y: input.clientPos[1],
            z: input.clientPos[2],
          });
        }

        // Handle weapon switch/reload for human players
        this.handleWeaponInput(id, input);

        if (combatActive && input.shoot) {
          this.processPlayerShot(id, input);
          this.sendAmmoUpdate(id);
        }
      }
    }

    // 2. Bot combat (only when combat is active)
    if (combatActive) {
      for (const bot of this.bots) {
        if (this.combatSystem.isAlive(bot.id)) {
          this.processBotCombat(bot, humanIds);
        }
      }
    }

    // 3. Step physics
    this.physicsWorld.step(dt);

    // 4. Sync positions from physics bodies back to player state
    this.playerManager.syncFromPhysics();

    // 5. Update bot position tracking
    for (const bot of this.bots) {
      const pos = this.physicsWorld.getBodyPosition(bot.id);
      if (pos) {
        const playerState = this.playerManager.getPlayerRotation(bot.id);
        bot.updatePosition(pos.x, pos.z, playerState?.yaw ?? 0);
      }
    }

    // 6. Combat timers (cooldowns, respawn, reload)
    const prevAmmoStates = new Map<string, { ammo: number; reloading: boolean }>();
    for (const id of this.playerManager.getPlayerIds()) {
      const ws = this.combatSystem.getWeaponState(id);
      if (ws) {
        prevAmmoStates.set(id, { ammo: ws.ammo, reloading: ws.reloading });
      }
    }

    const readyToRespawn = this.combatSystem.update(dt);

    // Notify players whose reload just completed
    for (const id of this.playerManager.getPlayerIds()) {
      if (botIds.has(id)) continue;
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

    // 7. Update pickups (respawn timers + collection check)
    if (this.pickupSystem) {
      const respawnChanged = this.pickupSystem.update(dt);
      let anyCollected = false;

      // Check collection for alive players (use client-reported position for humans)
      for (const id of this.playerManager.getPlayerIds()) {
        if (!this.combatSystem.isAlive(id)) continue;

        // Use client-reported position if available (more accurate for pickup collection)
        const clientReportedPos = this.lastClientPositions.get(id);
        const serverPos = this.playerManager.getPlayerPosition(id);
        const pos = clientReportedPos ?? serverPos;
        if (!pos) continue;

        const currentArmor = this.combatSystem.getArmor(id);
        const collected = this.pickupSystem.tryCollect(id, pos, currentArmor);
        if (collected) {
          this.combatSystem.addArmor(id, collected.armorGain);
          anyCollected = true;
        }
      }

      // Broadcast pickup sync on change or every 5 seconds to keep clients in sync
      const periodicSync = this.tick % (TICK_RATE * 5) === 0;
      if ((anyCollected || respawnChanged || periodicSync) && this.broadcastAll) {
        this.broadcastAll(JSON.stringify(this.pickupSystem.buildSyncPacket()));
      }
    }

    // 8. Broadcast world state to all clients
    const state = this.playerManager.buildWorldState(this.tick, this.combatSystem);
    this.broadcastState(state);
  }
}
