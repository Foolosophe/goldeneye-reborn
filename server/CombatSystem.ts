import {
  MAX_HEALTH,
  MAX_ARMOR,
  RESPAWN_DELAY,
  RESPAWN_INVULNERABILITY,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  CROUCH_HEIGHT,
} from '@shared/constants.js';
import { getWeapon, DEFAULT_WEAPON, WEAPON_LIST, type WeaponDef } from '@shared/weapons.js';
import type { WeaponState } from '@shared/types.js';

/** Result of processing a shot. */
export interface ShotResult {
  hit: boolean;
  victimId: string | null;
  damage: number;
  headshot: boolean;
  killed: boolean;
}

/** Internal player combat state. */
interface CombatState {
  health: number;
  armor: number;
  alive: boolean;
  respawnTimer: number;
  invulnerableTimer: number;
  kills: number;
  deaths: number;
  weapon: WeaponState;
}

/**
 * Server-side combat system.
 * Handles shooting, hit detection, damage, death, respawn, and weapon state.
 */
export class CombatSystem {
  private states: Map<string, CombatState> = new Map();

  /** Register a new player with full health and default weapon. */
  addPlayer(id: string): void {
    const def = getWeapon(DEFAULT_WEAPON);
    this.states.set(id, {
      health: MAX_HEALTH,
      armor: 0,
      alive: true,
      respawnTimer: 0,
      invulnerableTimer: 0,
      kills: 0,
      deaths: 0,
      weapon: {
        weaponId: DEFAULT_WEAPON,
        ammo: def.magazineSize,
        reloading: false,
        reloadTimer: 0,
        fireCooldown: 0,
      },
    });
  }

  /** Remove a player. */
  removePlayer(id: string): void {
    this.states.delete(id);
  }

  /** Get a player's health. */
  getHealth(id: string): number {
    return this.states.get(id)?.health ?? 0;
  }

  /** Get a player's armor. */
  getArmor(id: string): number {
    return this.states.get(id)?.armor ?? 0;
  }

  /** Check if a player is alive. */
  isAlive(id: string): boolean {
    return this.states.get(id)?.alive ?? false;
  }

  /** Check if a player is invulnerable (just respawned). */
  isInvulnerable(id: string): boolean {
    return (this.states.get(id)?.invulnerableTimer ?? 0) > 0;
  }

  /** Get a player's kill count. */
  getKills(id: string): number {
    return this.states.get(id)?.kills ?? 0;
  }

  /** Get a player's death count. */
  getDeaths(id: string): number {
    return this.states.get(id)?.deaths ?? 0;
  }

  /** Get a player's current weapon state. */
  getWeaponState(id: string): WeaponState | null {
    return this.states.get(id)?.weapon ?? null;
  }

  /** Get a player's current weapon id. */
  getWeaponId(id: string): string {
    return this.states.get(id)?.weapon.weaponId ?? DEFAULT_WEAPON;
  }

  /** Check if a player can fire (alive, not reloading, cooldown elapsed, has ammo). */
  canFire(id: string): boolean {
    const state = this.states.get(id);
    if (!state) return false;
    return state.alive
      && state.weapon.fireCooldown <= 0
      && !state.weapon.reloading
      && state.weapon.ammo > 0;
  }

  /** Mark that a player has fired (consume ammo, start cooldown). */
  onFire(id: string, cooldownOverride?: number): void {
    const state = this.states.get(id);
    if (!state) return;
    const def = getWeapon(state.weapon.weaponId);
    state.weapon.fireCooldown = cooldownOverride ?? def.fireRate;
    state.weapon.ammo = Math.max(0, state.weapon.ammo - 1);

    // Auto-reload when magazine is empty
    if (state.weapon.ammo <= 0 && !state.weapon.reloading) {
      state.weapon.reloading = true;
      state.weapon.reloadTimer = def.reloadTime;
    }
  }

  /** Start reloading if not already reloading and not at full ammo. */
  startReload(id: string): boolean {
    const state = this.states.get(id);
    if (!state || !state.alive || state.weapon.reloading) return false;

    const def = getWeapon(state.weapon.weaponId);
    if (state.weapon.ammo >= def.magazineSize) return false;

    state.weapon.reloading = true;
    state.weapon.reloadTimer = def.reloadTime;
    return true;
  }

  /** Switch weapon for a player. Returns true if switched. */
  switchWeapon(id: string, slot: number): boolean {
    const state = this.states.get(id);
    if (!state || !state.alive) return false;

    if (slot < 0 || slot >= WEAPON_LIST.length) return false;
    const newWeapon = WEAPON_LIST[slot]!;

    if (state.weapon.weaponId === newWeapon.id) return false;

    // Cancel reload, reset cooldown, fill magazine for new weapon
    state.weapon = {
      weaponId: newWeapon.id,
      ammo: newWeapon.magazineSize,
      reloading: false,
      reloadTimer: 0,
      fireCooldown: 0.05, // Brief switch delay (50ms)
    };

    return true;
  }

  /**
   * Process a hit against a victim using the attacker's current weapon.
   */
  processHit(
    attackerId: string,
    victimId: string,
    hitY: number,
    victimFeetY: number,
    weaponDef?: WeaponDef,
  ): ShotResult {
    const victimState = this.states.get(victimId);
    if (!victimState || !victimState.alive) {
      return { hit: false, victimId: null, damage: 0, headshot: false, killed: false };
    }

    // Invulnerable players can't be hit
    if (victimState.invulnerableTimer > 0) {
      return { hit: false, victimId: null, damage: 0, headshot: false, killed: false };
    }

    // Use attacker's weapon or provided def
    const def = weaponDef ?? this.getAttackerWeaponDef(attackerId);

    // Determine headshot vs bodyshot based on hit height
    const isCrouching = this.isPlayerCrouching(victimId);
    const playerHeight = isCrouching ? CROUCH_HEIGHT : PLAYER_HEIGHT;
    const hitHeight = hitY - victimFeetY;
    const headThreshold = playerHeight * 0.85;
    const headshot = hitHeight >= headThreshold;
    const multiplier = headshot ? def.headshotMultiplier : 1.0;
    const damage = Math.round(def.damage * multiplier);

    // Apply damage: armor absorbs first, overflow goes to health
    if (victimState.armor > 0) {
      const armorAbsorbed = Math.min(damage, victimState.armor);
      const overflow = damage - armorAbsorbed;
      victimState.armor -= armorAbsorbed;
      victimState.health = Math.max(0, victimState.health - overflow);
    } else {
      victimState.health = Math.max(0, victimState.health - damage);
    }
    const killed = victimState.health <= 0;

    if (killed) {
      victimState.alive = false;
      victimState.respawnTimer = RESPAWN_DELAY;
      victimState.deaths++;

      const attackerState = this.states.get(attackerId);
      if (attackerState) {
        attackerState.kills++;
      }
    }

    return { hit: true, victimId, damage, headshot, killed };
  }

  /**
   * Perform a raycast shot from a player's camera position.
   * Handles single and multi-pellet weapons (shotgun).
   */
  processShot(
    attackerId: string,
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    playerPositions: Map<string, { x: number; y: number; z: number }>,
    wallDistance?: number | null,
    crouchingPlayers?: Set<string>,
  ): ShotResult {
    if (!this.canFire(attackerId)) {
      return { hit: false, victimId: null, damage: 0, headshot: false, killed: false };
    }

    this.onFire(attackerId);

    const def = this.getAttackerWeaponDef(attackerId);

    // For multi-pellet weapons (shotgun), fire each pellet
    if (def.pellets > 1) {
      return this.processMultiPelletShot(attackerId, origin, direction, playerPositions, wallDistance, crouchingPlayers, def);
    }

    // Single pellet — apply spread if any
    const finalDir = def.spread > 0 ? applySpread(direction, def.spread) : direction;

    return this.processSingleRay(attackerId, origin, finalDir, playerPositions, wallDistance, crouchingPlayers, def);
  }

  /** Update timers (cooldowns, respawn, invulnerability, reload). Returns IDs of players ready to respawn. */
  update(dt: number): string[] {
    const readyToRespawn: string[] = [];

    for (const [id, state] of this.states) {
      // Fire cooldown
      if (state.weapon.fireCooldown > 0) {
        state.weapon.fireCooldown -= dt;
      }

      // Reload timer
      if (state.weapon.reloading && state.weapon.reloadTimer > 0) {
        state.weapon.reloadTimer -= dt;
        if (state.weapon.reloadTimer <= 0) {
          const def = getWeapon(state.weapon.weaponId);
          state.weapon.ammo = def.magazineSize;
          state.weapon.reloading = false;
        }
      }

      // Invulnerability timer
      if (state.invulnerableTimer > 0) {
        state.invulnerableTimer -= dt;
      }

      // Respawn timer
      if (!state.alive && state.respawnTimer > 0) {
        state.respawnTimer -= dt;
        if (state.respawnTimer <= 0) {
          readyToRespawn.push(id);
        }
      }
    }

    return readyToRespawn;
  }

  /** Respawn a player with full health, default weapon, and invulnerability. */
  respawn(id: string): void {
    const state = this.states.get(id);
    if (state) {
      state.health = MAX_HEALTH;
      state.armor = 0;
      state.alive = true;
      state.respawnTimer = 0;
      state.invulnerableTimer = RESPAWN_INVULNERABILITY;

      const def = getWeapon(DEFAULT_WEAPON);
      state.weapon = {
        weaponId: DEFAULT_WEAPON,
        ammo: def.magazineSize,
        reloading: false,
        reloadTimer: 0,
        fireCooldown: 0,
      };
    }
  }

  /** Add armor to a player. Returns the actual amount added. */
  addArmor(id: string, amount: number): number {
    const state = this.states.get(id);
    if (!state) return 0;
    const before = state.armor;
    state.armor = Math.min(MAX_ARMOR, state.armor + amount);
    return state.armor - before;
  }

  // ── Private ────────────────────────────────────────────────────────

  /** Get the weapon definition for an attacker. */
  private getAttackerWeaponDef(attackerId: string): WeaponDef {
    const state = this.states.get(attackerId);
    return getWeapon(state?.weapon.weaponId ?? DEFAULT_WEAPON);
  }

  /** Check if a player is crouching (via their combat state height — delegated to caller). */
  private isPlayerCrouching(_id: string): boolean {
    // This is handled by the crouchingPlayers set passed to processShot
    return false;
  }

  /** Process a single ray against all players. */
  private processSingleRay(
    attackerId: string,
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    playerPositions: Map<string, { x: number; y: number; z: number }>,
    wallDistance: number | null | undefined,
    crouchingPlayers: Set<string> | undefined,
    def: WeaponDef,
  ): ShotResult {
    let closestHit: { id: string; dist: number; hitY: number; feetY: number } | null = null;

    for (const [id, pos] of playerPositions) {
      if (id === attackerId) continue;
      if (!this.isAlive(id)) continue;

      const isCrouching = crouchingPlayers?.has(id) ?? false;
      const height = isCrouching ? CROUCH_HEIGHT : PLAYER_HEIGHT;
      const result = rayIntersectsPlayer(origin, direction, pos, height);
      if (result && result.dist < def.range) {
        if (!closestHit || result.dist < closestHit.dist) {
          closestHit = { id, dist: result.dist, hitY: result.hitY, feetY: pos.y };
        }
      }
    }

    if (!closestHit) {
      return { hit: false, victimId: null, damage: 0, headshot: false, killed: false };
    }

    if (wallDistance != null && wallDistance < closestHit.dist) {
      return { hit: false, victimId: null, damage: 0, headshot: false, killed: false };
    }

    return this.processHit(attackerId, closestHit.id, closestHit.hitY, closestHit.feetY, def);
  }

  /** Process a multi-pellet shot (shotgun). Each pellet is a separate ray. */
  private processMultiPelletShot(
    attackerId: string,
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    playerPositions: Map<string, { x: number; y: number; z: number }>,
    wallDistance: number | null | undefined,
    crouchingPlayers: Set<string> | undefined,
    def: WeaponDef,
  ): ShotResult {
    let totalDamage = 0;
    let anyHit = false;
    let anyHeadshot = false;
    let anyKilled = false;
    let hitVictimId: string | null = null;

    for (let i = 0; i < def.pellets; i++) {
      const pelletDir = applySpread(direction, def.spread);
      const result = this.processSingleRay(
        attackerId, origin, pelletDir, playerPositions, wallDistance, crouchingPlayers,
        { ...def, damage: def.damage }, // Each pellet does full pellet damage
      );

      if (result.hit) {
        anyHit = true;
        totalDamage += result.damage;
        if (result.headshot) anyHeadshot = true;
        if (result.killed) anyKilled = true;
        if (result.victimId) hitVictimId = result.victimId;
      }
    }

    return {
      hit: anyHit,
      victimId: hitVictimId,
      damage: totalDamage,
      headshot: anyHeadshot,
      killed: anyKilled,
    };
  }
}

/** Half-width of the player hitbox for ray intersection (slightly larger than mesh for forgiveness). */
const PLAYER_HALF_WIDTH = PLAYER_WIDTH / 2 + 0.1;

/**
 * Check if a ray intersects a player's AABB hitbox.
 * Returns distance and hit Y position, or null if no hit.
 */
function rayIntersectsPlayer(
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  playerPos: { x: number; y: number; z: number },
  height: number = PLAYER_HEIGHT,
): { dist: number; hitY: number } | null {
  const minX = playerPos.x - PLAYER_HALF_WIDTH;
  const maxX = playerPos.x + PLAYER_HALF_WIDTH;
  const minY = playerPos.y;
  const maxY = playerPos.y + height;
  const minZ = playerPos.z - PLAYER_HALF_WIDTH;
  const maxZ = playerPos.z + PLAYER_HALF_WIDTH;

  let tmin = -Infinity;
  let tmax = Infinity;

  // X slab
  if (Math.abs(dir.x) > 1e-8) {
    const t1 = (minX - origin.x) / dir.x;
    const t2 = (maxX - origin.x) / dir.x;
    tmin = Math.max(tmin, Math.min(t1, t2));
    tmax = Math.min(tmax, Math.max(t1, t2));
  } else if (origin.x < minX || origin.x > maxX) {
    return null;
  }

  // Y slab
  if (Math.abs(dir.y) > 1e-8) {
    const t1 = (minY - origin.y) / dir.y;
    const t2 = (maxY - origin.y) / dir.y;
    tmin = Math.max(tmin, Math.min(t1, t2));
    tmax = Math.min(tmax, Math.max(t1, t2));
  } else if (origin.y < minY || origin.y > maxY) {
    return null;
  }

  // Z slab
  if (Math.abs(dir.z) > 1e-8) {
    const t1 = (minZ - origin.z) / dir.z;
    const t2 = (maxZ - origin.z) / dir.z;
    tmin = Math.max(tmin, Math.min(t1, t2));
    tmax = Math.min(tmax, Math.max(t1, t2));
  } else if (origin.z < minZ || origin.z > maxZ) {
    return null;
  }

  if (tmax < 0 || tmin > tmax) return null;

  const dist = tmin > 0 ? tmin : tmax;
  if (dist < 0) return null;

  const hitY = origin.y + dir.y * dist;
  return { dist, hitY };
}

/** Apply random spread to a direction vector. */
function applySpread(
  dir: { x: number; y: number; z: number },
  spread: number,
): { x: number; y: number; z: number } {
  const sx = dir.x + (Math.random() - 0.5) * spread * 2;
  const sy = dir.y + (Math.random() - 0.5) * spread;
  const sz = dir.z + (Math.random() - 0.5) * spread * 2;
  const len = Math.sqrt(sx * sx + sy * sy + sz * sz);
  return { x: sx / len, y: sy / len, z: sz / len };
}

export { rayIntersectsPlayer };
