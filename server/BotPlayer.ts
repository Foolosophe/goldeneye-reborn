import {
  CAMERA_HEIGHT,
  BOT_TURN_SPEED,
  BOT_AIM_ERROR_INITIAL,
  BOT_AIM_ERROR_MIN,
  BOT_AIM_CONVERGE_TIME,
  BOT_FIRE_ANGLE,
  BOT_STRAFE_INTERVAL,
  BOT_LOS_GRACE,
  BOT_STUCK_TIMEOUT,
  BOT_BURST_COUNT,
  BOT_BURST_PAUSE,
  BOT_REACTION_DELAY_MIN,
  BOT_REACTION_DELAY_MAX,
  BOT_ALERT_DURATION,
  BOT_PROXIMITY_DETECT_RANGE,
  BOT_PREFERRED_COMBAT_RANGE,
  BOT_CROUCH_CHANCE,
  BOT_CROUCH_DURATION,
  WEAPON_COOLDOWN,
} from '@shared/constants.js';
import type { InputPacket } from '@shared/types.js';

/**
 * Navigation waypoints: rooms + corridor/doorway connectors.
 * Indices 0-7 are "room" waypoints used as patrol destinations.
 * Indices 8+ are corridor waypoints used only for pathfinding.
 */
const WAYPOINTS: [number, number][] = [
  // Room waypoints (patrol destinations)
  [5, -16],     // 0: Atrium East
  [-5, -16],    // 1: Atrium West
  [-18, -40],   // 2: Armory
  [16, -40],    // 3: Server Room
  [20, -14],    // 4: East Lab
  [-18, 4],     // 5: Storage
  [16, 6],      // 6: Guard Post
  [-4, 18],     // 7: Main Hall
  // Corridor/doorway waypoints (pathfinding only)
  [0, -23],     // 8: North Door
  [-11, -39],   // 9: Armory Door
  [11, -39],    // 10: Server Door
  [0, 0],       // 11: South Door
  [-11, -14],   // 12: West Corridor
  [11, -5],     // 13: East Wrap
  [-11, 1],     // 14: Storage Door
  [11, 7],      // 15: Guard Post Door
  [0, 12],      // 16: Mid South
  [0, -30],     // 17: North Corridor
  [-11, -30],   // 18: North Corridor West
  [11, -30],    // 19: North Corridor East
];

/** Number of "room" waypoints used as patrol destinations. */
const ROOM_WAYPOINT_COUNT = 8;

/**
 * Precomputed adjacency list — which waypoints can see each other (no wall between).
 * Built offline using the 2D segment-AABB LOS test against all map walls.
 */
const ADJ: number[][] = buildAdjacency();

/** Build adjacency list using 2D LOS checks against map wall AABBs. */
function buildAdjacency(): number[][] {
  // Wall AABBs (same data as PhysicsWorld — outer + interior + pillars)
  const walls: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [
    // Outer walls
    { minX: -24.15, maxX: -23.85, minZ: -48, maxZ: 48 },
    { minX: 23.85, maxX: 24.15, minZ: -48, maxZ: 48 },
    { minX: -24, maxX: 24, minZ: -48.15, maxZ: -47.85 },
    { minX: -24, maxX: 24, minZ: 47.85, maxZ: 48.15 },
    // Interior walls
    { minX: -24, maxX: -12, minZ: -34.1, maxZ: -33.9 },
    { minX: -12.1, maxX: -11.9, minZ: -47, maxZ: -41 },
    { minX: -12.1, maxX: -11.9, minZ: -37.5, maxZ: -34.5 },
    { minX: 9.9, maxX: 10.1, minZ: -47, maxZ: -41 },
    { minX: 9.9, maxX: 10.1, minZ: -37.5, maxZ: -34.5 },
    { minX: 10, maxX: 24, minZ: -34.1, maxZ: -33.9 },
    { minX: -20.1, maxX: -19.9, minZ: -34, maxZ: -22 },
    { minX: -9, maxX: -3, minZ: -22.1, maxZ: -21.9 },
    { minX: 4, maxX: 10, minZ: -22.1, maxZ: -21.9 },
    { minX: -10.1, maxX: -9.9, minZ: -22, maxZ: -16 },
    { minX: -10.1, maxX: -9.9, minZ: -12, maxZ: -2 },
    { minX: 9.9, maxX: 10.1, minZ: -22, maxZ: -6 },
    { minX: -9, maxX: -3, minZ: -2.1, maxZ: -1.9 },
    { minX: 3, maxX: 9, minZ: -2.1, maxZ: -1.9 },
    { minX: 10, maxX: 14, minZ: -14.1, maxZ: -13.9 },
    { minX: 10, maxX: 14, minZ: -22.1, maxZ: -21.9 },
    { minX: 21.9, maxX: 22.1, minZ: -22, maxZ: -6 },
    { minX: 14, maxX: 20, minZ: -6.1, maxZ: -5.9 },
    { minX: 22, maxX: 24, minZ: -6.1, maxZ: -5.9 },
    { minX: -24, maxX: -12, minZ: -0.1, maxZ: 0.1 },
    { minX: -12.1, maxX: -11.9, minZ: -2, maxZ: 0 },
    { minX: -12.1, maxX: -11.9, minZ: 2, maxZ: 8 },
    { minX: 9.9, maxX: 10.1, minZ: 0, maxZ: 6 },
    { minX: 9.9, maxX: 10.1, minZ: 9, maxZ: 10 },
    { minX: 8, maxX: 24, minZ: 9.9, maxZ: 10.1 },
    { minX: -16.1, maxX: -15.9, minZ: 12, maxZ: 24 },
    { minX: -20, maxX: -12, minZ: 33.9, maxZ: 34.1 },
    { minX: -6, maxX: -2, minZ: 33.9, maxZ: 34.1 },
    { minX: -0.1, maxX: 0.1, minZ: 22, maxZ: 30 },
    { minX: -0.1, maxX: 0.1, minZ: 30, maxZ: 34 },
    { minX: 0, maxX: 4, minZ: 33.9, maxZ: 34.1 },
    { minX: 6, maxX: 8, minZ: 33.9, maxZ: 34.1 },
    { minX: 13.9, maxX: 14.1, minZ: 24, maxZ: 30 },
    { minX: 13.9, maxX: 14.1, minZ: 32, maxZ: 42 },
    { minX: -22.1, maxX: -21.9, minZ: 34, maxZ: 46 },
    { minX: -22, maxX: -18, minZ: 45.9, maxZ: 46.1 },
    { minX: -16, maxX: -12, minZ: 45.9, maxZ: 46.1 },
    { minX: 11.9, maxX: 12.1, minZ: 34, maxZ: 42 },
    { minX: 12, maxX: 24, minZ: 41.9, maxZ: 42.1 },
    // Pillars
    { minX: -4.3, maxX: -3.7, minZ: -38.3, maxZ: -37.7 },
    { minX: 4.7, maxX: 5.3, minZ: -36.3, maxZ: -35.7 },
    { minX: -0.3, maxX: 0.3, minZ: -12.3, maxZ: -11.7 },
    { minX: -6.3, maxX: -5.7, minZ: 3.7, maxZ: 4.3 },
    { minX: 5.7, maxX: 6.3, minZ: 3.7, maxZ: 4.3 },
    { minX: 1.7, maxX: 2.3, minZ: 25.7, maxZ: 26.3 },
    { minX: 3.7, maxX: 4.3, minZ: 29.7, maxZ: 30.3 },
    { minX: -6.3, maxX: -5.7, minZ: 41.7, maxZ: 42.3 },
  ];

  function segIntersects(x0: number, z0: number, x1: number, z1: number,
    b: { minX: number; maxX: number; minZ: number; maxZ: number }): boolean {
    const dx = x1 - x0, dz = z1 - z0;
    let mn = 0, mx = 1;
    if (Math.abs(dx) < 1e-8) { if (x0 < b.minX || x0 > b.maxX) return false; }
    else {
      const inv = 1 / dx;
      let t1 = (b.minX - x0) * inv, t2 = (b.maxX - x0) * inv;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      mn = Math.max(mn, t1); mx = Math.min(mx, t2);
      if (mn > mx) return false;
    }
    if (Math.abs(dz) < 1e-8) { if (z0 < b.minZ || z0 > b.maxZ) return false; }
    else {
      const inv = 1 / dz;
      let t1 = (b.minZ - z0) * inv, t2 = (b.maxZ - z0) * inv;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      mn = Math.max(mn, t1); mx = Math.min(mx, t2);
      if (mn > mx) return false;
    }
    return true;
  }

  const result: number[][] = [];
  for (let i = 0; i < WAYPOINTS.length; i++) {
    result[i] = [];
    for (let j = 0; j < WAYPOINTS.length; j++) {
      if (i === j) continue;
      let blocked = false;
      for (const w of walls) {
        if (segIntersects(WAYPOINTS[i]![0], WAYPOINTS[i]![1], WAYPOINTS[j]![0], WAYPOINTS[j]![1], w)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) result[i]!.push(j);
    }
  }
  return result;
}

/** BFS shortest path from waypoint `from` to waypoint `to`. Returns waypoint index array. */
function bfsPath(from: number, to: number): number[] {
  if (from === to) return [to];
  const prev = new Int16Array(WAYPOINTS.length).fill(-1);
  const visited = new Uint8Array(WAYPOINTS.length);
  visited[from] = 1;
  const queue = [from];
  while (queue.length > 0) {
    const n = queue.shift()!;
    for (const nb of ADJ[n]!) {
      if (visited[nb]) continue;
      visited[nb] = 1;
      prev[nb] = n;
      if (nb === to) {
        // Reconstruct path
        const path: number[] = [];
        let cur = to;
        while (cur !== from) { path.push(cur); cur = prev[cur]!; }
        return path.reverse();
      }
      queue.push(nb);
    }
  }
  return [to]; // Fallback: direct (shouldn't happen if graph is connected)
}

/** Find the waypoint index closest to a world position. */
function nearestWaypoint(x: number, z: number): number {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < WAYPOINTS.length; i++) {
    const dx = WAYPOINTS[i]![0] - x, dz = WAYPOINTS[i]![1] - z;
    const d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

const PROXIMITY_ENGAGE_DIST_SQ = BOT_PROXIMITY_DETECT_RANGE * BOT_PROXIMITY_DETECT_RANGE;
const PREFERRED_RANGE_SQ = BOT_PREFERRED_COMBAT_RANGE * BOT_PREFERRED_COMBAT_RANGE;

/**
 * Bot state machine states.
 *   roam   → patrolling waypoints or hunting known enemy position
 *   alert  → just spotted a target, turning toward them (not shooting yet)
 *   engage → actively fighting: aiming, shooting in bursts, strafing
 *   dead   → waiting for respawn
 */
export type BotState = 'roam' | 'alert' | 'engage' | 'dead';

/** Minimal perception data the bot needs each tick. */
export interface BotPerception {
  selfPos: { x: number; y: number; z: number };
  selfYaw: number;
  selfPitch: number;
  selfAlive: boolean;
  enemies: { id: string; pos: { x: number; y: number; z: number }; alive: boolean; hasLOS: boolean }[];
  /** ID of the player who last damaged us (cleared each tick after processing). */
  lastDamageFrom: string | null;
}

/**
 * Server-side bot AI — v2 (balanced).
 *
 * State machine: roam → alert → engage → dead
 * - Roam: patrol waypoints, detect enemies via LOS or proximity only (no wallhack)
 * - Alert: spotted target, turning toward them, not shooting yet
 * - Engage: fighting with burst fire, strafing, distance management
 * - Pursue (sub-state of engage without LOS): navigate via waypoints toward target
 * - Damage reaction: being shot immediately triggers engage regardless of state
 * - Target avoidance: after failing to reach a target (stuck 3x), ignore it temporarily
 */
export class BotPlayer {
  readonly id: string;

  private state: BotState = 'roam';
  private seq = 0;

  // Navigation
  private patrolIndex = 0;
  private navPath: number[] = [];
  private navPathStep = 0;
  private stuckTimer = 0;
  private stuckTurnDir = 1;
  private stuckConsecutive = 0;
  private lastPos: { x: number; z: number } = { x: 0, z: 0 };

  // Combat
  private targetId: string | null = null;
  private engageTime = 0;
  private reactionDelay = 0;
  private losGraceTimer = 0;
  private strafeTimer = 0;
  private strafeDir = 1;
  private lastTargetPos: { x: number; y: number; z: number } | null = null;

  // Alert phase
  private alertTimer = 0;

  // Burst fire
  private burstShotsFired = 0;
  private burstPauseTimer = 0;
  private fireCooldownTimer = 0;

  // Crouch behavior
  private isCrouching = false;
  private crouchTimer = 0;

  // Track if we currently have LOS to target (set each tick by updateState)
  private hasLOSToTarget = false;

  // Recently damaged timer — forces LOS assumption (attacker can see us → we can see them)
  private recentDamageTimer = 0;

  // Track last engaged target to skip alert on re-acquisition
  private lastEngagedTargetId: string | null = null;

  // Persistent aim offset (smooth convergence instead of random jitter per tick)
  private aimOffsetYaw = 0;
  private aimOffsetPitch = 0;

  // Target avoidance: after failing to pursue, ignore that target briefly
  private avoidTargetId: string | null = null;
  private avoidTargetTimer = 0;

  // Last known enemy position — bot navigates here in roam (fades after timeout)
  private lastKnownEnemyPos: { x: number; z: number } | null = null;
  private lastKnownEnemyTimer = 0;

  constructor(id: string) {
    this.id = id;
    this.patrolIndex = Math.floor(Math.random() * ROOM_WAYPOINT_COUNT);
  }

  /** Get current bot state (for testing). */
  getState(): BotState {
    return this.state;
  }

  /** Get current target ID (for testing). */
  getTargetId(): string | null {
    return this.targetId;
  }

  /**
   * Generate an InputPacket for this tick based on perception data.
   */
  generateInput(dt: number, perception: BotPerception): InputPacket {
    this.seq++;

    if (!perception.selfAlive) {
      this.state = 'dead';
      this.targetId = null;
      this.engageTime = 0;
      this.resetCombatState();
      return this.emptyInput();
    }

    this.updateState(dt, perception);

    switch (this.state) {
      case 'alert':
        return this.generateAlertInput(dt, perception);
      case 'engage':
        return this.generateEngageInput(dt, perception);
      case 'roam':
        return this.generateRoamInput(dt, perception);
      case 'dead':
        return this.emptyInput();
    }
  }

  // ── State machine ──────────────────────────────────────────────────

  private updateState(dt: number, perception: BotPerception): void {
    // Tick down target avoidance cooldown
    if (this.avoidTargetTimer > 0) {
      this.avoidTargetTimer -= dt;
      if (this.avoidTargetTimer <= 0) {
        this.avoidTargetId = null;
      }
    }

    // Tick down last known enemy position memory (expires after 15s)
    if (this.lastKnownEnemyTimer > 0) {
      this.lastKnownEnemyTimer -= dt;
      if (this.lastKnownEnemyTimer <= 0) {
        this.lastKnownEnemyPos = null;
      }
    }

    const aliveEnemies = perception.enemies.filter(
      e => e.alive && e.id !== this.avoidTargetId,
    );

    // ── Tick down recent damage timer ──
    if (this.recentDamageTimer > 0) {
      this.recentDamageTimer -= dt;
    }

    // ── Damage reaction: if we got shot, IMMEDIATELY engage the attacker ──
    // Works in ALL states except dead — getting shot is the strongest signal
    if (perception.lastDamageFrom && this.state !== 'dead') {
      // Being shot overrides avoidance — fight back!
      const attacker = perception.enemies.find(
        e => e.alive && e.id === perception.lastDamageFrom,
      );
      if (attacker) {
        this.targetId = attacker.id;
        this.lastEngagedTargetId = attacker.id;
        this.lastTargetPos = { ...attacker.pos };
        // Skip alert — go straight to engage (we're being shot at!)
        this.state = 'engage';
        this.engageTime = 0;
        this.reactionDelay = 0; // No delay — pure reflex
        this.burstShotsFired = 0;
        this.burstPauseTimer = 0;
        this.fireCooldownTimer = 0;
        this.strafeTimer = 0;
        this.strafeDir = Math.random() > 0.5 ? 1 : -1;
        this.aimOffsetYaw = (Math.random() - 0.5) * 2 * BOT_AIM_ERROR_INITIAL * 0.7;
        this.aimOffsetPitch = (Math.random() - 0.5) * BOT_AIM_ERROR_INITIAL * 0.7;
        this.losGraceTimer = BOT_LOS_GRACE * 1.5; // Extra long grace — we KNOW they're there
        this.recentDamageTimer = 2.0; // Force LOS for 2s — they can see us, we can see them
        this.stuckTimer = 0;
        this.stuckConsecutive = 0;
        this.avoidTargetId = null;
        this.avoidTargetTimer = 0;
      }
    }

    // Find best target with LOS first
    const visibleTarget = this.pickClosestEnemy(
      perception.selfPos,
      aliveEnemies.filter(e => e.hasLOS),
    );

    // Proximity-only target (no LOS)
    const proximityTarget = !visibleTarget
      ? this.pickClosestEnemy(
          perception.selfPos,
          aliveEnemies.filter(e => {
            const dx = e.pos.x - perception.selfPos.x;
            const dz = e.pos.z - perception.selfPos.z;
            return (dx * dx + dz * dz) < PROXIMITY_ENGAGE_DIST_SQ;
          }),
        )
      : null;

    const bestTarget = visibleTarget ?? proximityTarget;
    const hasActualLOS = visibleTarget !== null;
    // If we were recently damaged, force LOS — the attacker can clearly see us
    this.hasLOSToTarget = hasActualLOS || this.recentDamageTimer > 0;

    if (bestTarget) {
      this.targetId = bestTarget.id;
      this.lastTargetPos = { ...bestTarget.pos };

      // Remember where we last saw an enemy (for roam navigation after disengage)
      this.lastKnownEnemyPos = { x: bestTarget.pos.x, z: bestTarget.pos.z };
      this.lastKnownEnemyTimer = 15.0;

      // Only reset grace timer when we have ACTUAL line of sight
      // Proximity alone keeps the target but doesn't reset the grace clock
      if (hasActualLOS) {
        this.losGraceTimer = BOT_LOS_GRACE;
      }

      if (this.state === 'roam') {
        // Re-acquiring a target we were already fighting? Skip alert, go straight to engage
        if (bestTarget.id === this.lastEngagedTargetId) {
          this.state = 'engage';
          this.lastEngagedTargetId = bestTarget.id;
          this.engageTime = 0;
          this.reactionDelay = 0; // No delay — we already know this target
          this.burstShotsFired = 0;
          this.burstPauseTimer = 0;
          this.fireCooldownTimer = 0;
          this.strafeTimer = 0;
          this.strafeDir = Math.random() > 0.5 ? 1 : -1;
          this.aimOffsetYaw = (Math.random() - 0.5) * 2 * BOT_AIM_ERROR_INITIAL * 0.5;
          this.aimOffsetPitch = (Math.random() - 0.5) * BOT_AIM_ERROR_INITIAL * 0.5;
        } else {
          // New target → go to alert (surprise)
          this.state = 'alert';
          this.alertTimer = BOT_ALERT_DURATION * (0.8 + Math.random() * 0.4);
          this.engageTime = 0;
          this.reactionDelay = BOT_REACTION_DELAY_MIN
            + Math.random() * (BOT_REACTION_DELAY_MAX - BOT_REACTION_DELAY_MIN);
          this.burstShotsFired = 0;
          this.burstPauseTimer = 0;
          this.fireCooldownTimer = 0;
          this.strafeTimer = 0;
          this.strafeDir = Math.random() > 0.5 ? 1 : -1;
          // Initialize persistent aim offset (random direction, decays over time)
          this.aimOffsetYaw = (Math.random() - 0.5) * 2 * BOT_AIM_ERROR_INITIAL;
          this.aimOffsetPitch = (Math.random() - 0.5) * BOT_AIM_ERROR_INITIAL;
        }
        // Start grace timer on initial detection
        if (!hasActualLOS) {
          this.losGraceTimer = BOT_LOS_GRACE;
        }
      }

      if (this.state === 'alert') {
        this.alertTimer -= dt;
        if (this.alertTimer <= 0) {
          this.state = 'engage';
          this.lastEngagedTargetId = this.targetId;
        }
      }

      if (this.state === 'engage') {
        this.engageTime += dt;
        this.reactionDelay = Math.max(0, this.reactionDelay - dt);

        // If no LOS, tick down grace timer — bot will disengage and roam to find the target
        if (!hasActualLOS) {
          this.losGraceTimer -= dt;
          if (this.losGraceTimer <= 0) {
            this.state = 'roam';
            this.engageTime = 0;
            this.resetCombatState();
            // Keep targetId and lastTargetPos so roam pursues the target
          }
        }
      }
    } else if (this.targetId !== null) {
      // Completely lost target (not visible AND not in proximity)
      this.losGraceTimer -= dt;

      const knownTarget = perception.enemies.find(e => e.id === this.targetId);
      if (knownTarget?.alive) {
        this.lastTargetPos = { ...knownTarget.pos };
      }

      if (this.losGraceTimer <= 0 || !knownTarget?.alive) {
        this.state = 'roam';
        this.targetId = null;
        this.engageTime = 0;
        this.lastTargetPos = null;
        // Clear engaged target memory if the target died (truly new encounter next time)
        if (!knownTarget?.alive) {
          this.lastEngagedTargetId = null;
        }
        this.resetCombatState();
      }
    } else {
      this.state = 'roam';
    }

    // Update crouch timer
    this.updateCrouch(dt);
  }

  // ── Alert (spotted target, turning toward them) ────────────────────

  private generateAlertInput(dt: number, perception: BotPerception): InputPacket {
    if (!this.lastTargetPos) return this.generateRoamInput(dt, perception);

    // Turn toward target but don't shoot
    const { deltaYaw, deltaPitch } = this.calcAimDeltas(
      perception.selfPos, perception.selfYaw, perception.selfPitch,
      { x: this.lastTargetPos.x, y: this.lastTargetPos.y + CAMERA_HEIGHT * 0.8, z: this.lastTargetPos.z },
      dt,
    );

    // Slow down movement — bot is "surprised"
    return {
      type: 'input',
      seq: this.seq,
      moveX: 0,
      moveZ: 0.2,
      lookDeltaX: deltaYaw,
      lookDeltaY: deltaPitch,
      jump: false,
      sprint: false,
      crouch: false,
      shoot: false,
      reload: false,
      weaponSlot: -1,
    };
  }

  // ── Engage ─────────────────────────────────────────────────────────

  private generateEngageInput(dt: number, perception: BotPerception): InputPacket {
    if (!this.lastTargetPos) return this.generateRoamInput(dt, perception);

    // If no LOS, pursue the target instead of fighting a wall
    if (!this.hasLOSToTarget) {
      return this.generatePursueInput(dt, perception);
    }

    const targetPos = this.lastTargetPos;
    const dx = targetPos.x - perception.selfPos.x;
    const dz = targetPos.z - perception.selfPos.z;
    const distSq = dx * dx + dz * dz;

    // ── Persistent aim offset (smooth convergence) ──
    // The offset decays from initial random value toward 0 over BOT_AIM_CONVERGE_TIME
    const errorFactor = Math.max(0, 1 - this.engageTime / BOT_AIM_CONVERGE_TIME);
    const currentError = BOT_AIM_ERROR_MIN + (BOT_AIM_ERROR_INITIAL - BOT_AIM_ERROR_MIN) * errorFactor;

    // Smoothly decay the persistent offset toward 0 (lerp toward reduced magnitude)
    const targetMagnitude = currentError / BOT_AIM_ERROR_INITIAL;
    const decayRate = 2.0 * dt; // Smooth decay
    this.aimOffsetYaw *= Math.max(targetMagnitude, 1 - decayRate);
    this.aimOffsetPitch *= Math.max(targetMagnitude, 1 - decayRate);

    // Add small drift to the offset (not random per tick, but slow wander)
    const driftAmount = currentError * 0.5 * dt;
    this.aimOffsetYaw += (Math.random() - 0.5) * driftAmount;
    this.aimOffsetPitch += (Math.random() - 0.5) * driftAmount * 0.5;

    // Clamp offset magnitude to current error bounds
    this.aimOffsetYaw = Math.max(-currentError, Math.min(currentError, this.aimOffsetYaw));
    this.aimOffsetPitch = Math.max(-currentError * 0.5, Math.min(currentError * 0.5, this.aimOffsetPitch));

    // Aim toward target chest (pure aim — no offset in target position)
    const targetAimY = targetPos.y + CAMERA_HEIGHT * 0.8;
    const { deltaYaw, deltaPitch, rawAngle } = this.calcAimDeltas(
      perception.selfPos, perception.selfYaw, perception.selfPitch,
      { x: targetPos.x, y: targetAimY, z: targetPos.z },
      dt,
    );

    // Apply aim offset as angular correction on the computed deltas
    // This works at any distance (offset is in radians, not meters)
    const maxTurn = BOT_TURN_SPEED * dt;
    const offsetDeltaYaw = Math.max(-maxTurn, Math.min(maxTurn, this.aimOffsetYaw * 0.3));
    const offsetDeltaPitch = Math.max(-maxTurn, Math.min(maxTurn, this.aimOffsetPitch * 0.3));
    const finalDeltaYaw = deltaYaw + offsetDeltaYaw;
    const finalDeltaPitch = deltaPitch + offsetDeltaPitch;

    // ── Burst fire logic ──
    let shouldShoot = false;
    // rawAngle measures alignment to the REAL target (not the offset)
    const isAligned = rawAngle < BOT_FIRE_ANGLE + currentError;

    // Tick down fire cooldown and burst pause unconditionally (not gated by alignment)
    this.fireCooldownTimer = Math.max(0, this.fireCooldownTimer - dt);
    if (this.burstPauseTimer > 0) {
      this.burstPauseTimer -= dt;
    }

    if (this.reactionDelay <= 0 && isAligned && this.burstPauseTimer <= 0) {
      if (this.burstShotsFired < BOT_BURST_COUNT) {
        // Only fire when weapon cooldown has elapsed
        if (this.fireCooldownTimer <= 0) {
          shouldShoot = true;
          this.burstShotsFired++;
          this.fireCooldownTimer = WEAPON_COOLDOWN;
        }
      } else {
        // Burst complete — start pause
        this.burstPauseTimer = BOT_BURST_PAUSE * (0.8 + Math.random() * 0.4);
        this.burstShotsFired = 0;
      }
    }

    // ── Distance management ──
    let moveZ = 0;
    if (distSq > PREFERRED_RANGE_SQ * 1.5) {
      moveZ = 0.6; // Too far — close in
    } else if (distSq < PREFERRED_RANGE_SQ * 0.4) {
      moveZ = -0.5; // Too close — back up
    }

    // ── Combat strafe ──
    this.strafeTimer += dt;
    if (this.strafeTimer >= BOT_STRAFE_INTERVAL) {
      this.strafeTimer = 0;
      this.strafeDir *= -1;
    }
    const moveX = this.strafeDir * 0.7;

    // ── Combat crouch (random) ──
    if (!this.isCrouching && Math.random() < BOT_CROUCH_CHANCE * dt) {
      this.isCrouching = true;
      this.crouchTimer = BOT_CROUCH_DURATION * (0.7 + Math.random() * 0.6);
    }

    // Compute explicit aim data when shooting (same as human players)
    const aimYaw = perception.selfYaw + finalDeltaYaw;
    const aimPitch = perception.selfPitch + finalDeltaPitch;
    const sinY = Math.sin(aimYaw);
    const cosY = Math.cos(aimYaw);
    const sinP = Math.sin(aimPitch);
    const cosP = Math.cos(aimPitch);

    const packet: InputPacket = {
      type: 'input',
      seq: this.seq,
      moveX,
      moveZ,
      lookDeltaX: finalDeltaYaw,
      lookDeltaY: finalDeltaPitch,
      jump: false,
      sprint: false,
      crouch: this.isCrouching,
      shoot: shouldShoot,
      reload: false,
      weaponSlot: -1,
    };

    if (shouldShoot) {
      packet.aimOrigin = [
        perception.selfPos.x,
        perception.selfPos.y + CAMERA_HEIGHT,
        perception.selfPos.z,
      ];
      packet.aimDir = [sinY * cosP, sinP, -cosY * cosP];
    }

    return packet;
  }

  // ── Pursue (engage without LOS — move toward target) ────────────────

  private generatePursueInput(dt: number, perception: BotPerception): InputPacket {
    const targetPos = this.lastTargetPos!;

    // Use BFS to navigate toward the target via waypoints
    if (this.navPath.length === 0 || this.navPathStep >= this.navPath.length) {
      const startWp = nearestWaypoint(perception.selfPos.x, perception.selfPos.z);
      const destWp = nearestWaypoint(targetPos.x, targetPos.z);
      this.navPath = bfsPath(startWp, destWp);
      this.navPathStep = 0;
    }

    const wpIdx = this.navPath[this.navPathStep] ?? nearestWaypoint(targetPos.x, targetPos.z);
    const wp = WAYPOINTS[wpIdx]!;
    const navX = wp[0];
    const navZ = wp[1];
    const dx = navX - perception.selfPos.x;
    const dz = navZ - perception.selfPos.z;
    const distSq = dx * dx + dz * dz;

    // Advance path when we reach a waypoint
    if (distSq < 4) {
      this.navPathStep++;
    }

    const { deltaYaw } = this.calcAimDeltas(
      perception.selfPos, perception.selfYaw, perception.selfPitch,
      { x: navX, y: perception.selfPos.y + CAMERA_HEIGHT, z: navZ },
      dt,
    );

    // Stuck detection while pursuing
    const movedX = perception.selfPos.x - this.lastPos.x;
    const movedZ = perception.selfPos.z - this.lastPos.z;
    const movedDistSq = movedX * movedX + movedZ * movedZ;

    let jump = false;
    let stuckSideStep = 0;
    if (movedDistSq < 0.01) {
      this.stuckTimer += dt;
      if (this.stuckTimer > BOT_STUCK_TIMEOUT) {
        this.stuckConsecutive++;
        jump = true;
        stuckSideStep = this.stuckTurnDir * (this.stuckConsecutive >= 2 ? 1.5 : 1);
        this.stuckTurnDir *= -1;
        this.stuckTimer = 0;

        if (this.stuckConsecutive >= 3) {
          // Give up pursuing — avoidance cooldown + roam
          this.avoidTargetId = this.targetId;
          this.avoidTargetTimer = 5.0;
          this.state = 'roam';
          this.targetId = null;
          this.lastTargetPos = null;
          this.engageTime = 0;
          this.resetCombatState();
          this.stuckConsecutive = 0;
          this.navPath = [];
          this.navPathStep = 0;
        }
      }
    } else {
      this.stuckTimer = 0;
      if (movedDistSq > 0.1) {
        this.stuckConsecutive = 0;
      }
    }
    this.lastPos = { x: perception.selfPos.x, z: perception.selfPos.z };

    const targetYaw = Math.atan2(dx, -dz);
    const yawDiff = this.normalizeAngle(targetYaw - perception.selfYaw);
    const aligned = Math.abs(yawDiff) < Math.PI / 4;

    return {
      type: 'input',
      seq: this.seq,
      moveX: stuckSideStep !== 0 ? stuckSideStep : 0,
      moveZ: aligned ? 1 : 0.5,
      lookDeltaX: deltaYaw,
      lookDeltaY: 0,
      jump,
      sprint: stuckSideStep === 0 && aligned,
      crouch: false,
      shoot: false,
      reload: false,
      weaponSlot: -1,
    };
  }

  // ── Roam ───────────────────────────────────────────────────────────

  /** Compute or get the current BFS path to the patrol/hunt destination. */
  private ensureNavPath(selfX: number, selfZ: number): void {
    if (this.navPath.length > 0 && this.navPathStep < this.navPath.length) return;

    // Pick destination: hunt last known enemy pos, or next patrol room
    let destWp: number;
    if (this.lastKnownEnemyPos) {
      destWp = nearestWaypoint(this.lastKnownEnemyPos.x, this.lastKnownEnemyPos.z);
    } else {
      destWp = this.patrolIndex;
    }

    const startWp = nearestWaypoint(selfX, selfZ);
    this.navPath = bfsPath(startWp, destWp);
    this.navPathStep = 0;
  }

  private generateRoamInput(dt: number, perception: BotPerception): InputPacket {
    this.ensureNavPath(perception.selfPos.x, perception.selfPos.z);

    // Current navigation target = next waypoint in BFS path
    const targetIdx = this.navPath[this.navPathStep] ?? this.patrolIndex;
    const wp = WAYPOINTS[targetIdx]!;
    const navX = wp[0];
    const navZ = wp[1];

    const dx = navX - perception.selfPos.x;
    const dz = navZ - perception.selfPos.z;
    const distSq = dx * dx + dz * dz;

    if (distSq < 4) {
      // Reached this waypoint — advance path
      this.navPathStep++;
      if (this.navPathStep >= this.navPath.length) {
        // Reached final destination
        if (this.lastKnownEnemyPos) {
          // Arrived at last known enemy area — clear hunt memory
          this.lastKnownEnemyPos = null;
          this.lastKnownEnemyTimer = 0;
        }
        // Advance patrol to next room
        this.patrolIndex = (this.patrolIndex + 1) % ROOM_WAYPOINT_COUNT;
        this.navPath = [];
        this.navPathStep = 0;
      }
      return this.generateRoamInput(dt, perception);
    }

    // Stuck detection
    const movedX = perception.selfPos.x - this.lastPos.x;
    const movedZ = perception.selfPos.z - this.lastPos.z;
    const movedDistSq = movedX * movedX + movedZ * movedZ;

    let jump = false;
    let stuckSideStep = 0;

    if (movedDistSq < 0.01) {
      this.stuckTimer += dt;
      if (this.stuckTimer > BOT_STUCK_TIMEOUT) {
        this.stuckConsecutive++;
        this.stuckTimer = 0;
        jump = true;
        stuckSideStep = this.stuckTurnDir * (this.stuckConsecutive >= 2 ? 1.5 : 1);
        this.stuckTurnDir *= -1;

        if (this.stuckConsecutive >= 3) {
          // Give up on this path — skip to next patrol destination
          this.stuckConsecutive = 0;
          this.patrolIndex = (this.patrolIndex + 1) % ROOM_WAYPOINT_COUNT;
          this.navPath = [];
          this.navPathStep = 0;
        }
      }
    } else {
      this.stuckTimer = 0;
      if (movedDistSq > 0.1) {
        this.stuckConsecutive = 0;
      }
    }
    this.lastPos = { x: perception.selfPos.x, z: perception.selfPos.z };

    const { deltaYaw } = this.calcAimDeltas(
      perception.selfPos, perception.selfYaw, perception.selfPitch,
      { x: navX, y: perception.selfPos.y + CAMERA_HEIGHT, z: navZ },
      dt,
    );

    let moveX = stuckSideStep;
    let moveZ: number;

    if (stuckSideStep !== 0) {
      moveZ = this.stuckConsecutive >= 1 ? -0.8 : 0.5;
    } else {
      const targetYaw = Math.atan2(dx, -dz);
      const yawDiff = this.normalizeAngle(targetYaw - perception.selfYaw);
      const aligned = Math.abs(yawDiff) < Math.PI / 4;
      moveZ = aligned ? 1 : 0.3;
    }

    return {
      type: 'input',
      seq: this.seq,
      moveX,
      moveZ,
      lookDeltaX: deltaYaw,
      lookDeltaY: 0,
      jump,
      sprint: stuckSideStep === 0 && moveZ >= 1,
      crouch: false,
      shoot: false,
      reload: false,
      weaponSlot: -1,
    };
  }

  // ── Helpers ────────────────────────────────────────────────────────

  /** Update crouch timer. */
  private updateCrouch(dt: number): void {
    if (this.isCrouching) {
      this.crouchTimer -= dt;
      if (this.crouchTimer <= 0) {
        this.isCrouching = false;
      }
    }
  }

  /** Reset all combat-related state. */
  private resetCombatState(): void {
    this.burstShotsFired = 0;
    this.burstPauseTimer = 0;
    this.fireCooldownTimer = 0;
    this.isCrouching = false;
    this.crouchTimer = 0;
    this.alertTimer = 0;
    this.aimOffsetYaw = 0;
    this.aimOffsetPitch = 0;
    this.navPath = [];
    this.navPathStep = 0;
  }

  /**
   * Calculate clamped yaw/pitch deltas to look toward a target point.
   * Also returns the raw (unclamped) angle for alignment checks.
   */
  private calcAimDeltas(
    selfPos: { x: number; y: number; z: number },
    selfYaw: number,
    selfPitch: number,
    target: { x: number; y: number; z: number },
    dt: number,
  ): { deltaYaw: number; deltaPitch: number; rawAngle: number } {
    const dx = target.x - selfPos.x;
    const dy = target.y - (selfPos.y + CAMERA_HEIGHT);
    const dz = target.z - selfPos.z;
    const horizDist = Math.sqrt(dx * dx + dz * dz);

    const desiredYaw = Math.atan2(dx, -dz);
    const desiredPitch = Math.atan2(dy, horizDist);

    const rawYaw = this.normalizeAngle(desiredYaw - selfYaw);
    const rawPitch = desiredPitch - selfPitch;
    const rawAngle = Math.sqrt(rawYaw * rawYaw + rawPitch * rawPitch);

    const maxTurn = BOT_TURN_SPEED * dt;
    const deltaYaw = Math.max(-maxTurn, Math.min(maxTurn, rawYaw));
    const deltaPitch = Math.max(-maxTurn, Math.min(maxTurn, rawPitch));

    return { deltaYaw, deltaPitch, rawAngle };
  }

  /** Normalize an angle to [-PI, PI]. */
  private normalizeAngle(angle: number): number {
    while (angle > Math.PI) angle -= 2 * Math.PI;
    while (angle < -Math.PI) angle += 2 * Math.PI;
    return angle;
  }

  /** Pick the closest enemy from a list. */
  private pickClosestEnemy(
    selfPos: { x: number; y: number; z: number },
    enemies: { id: string; pos: { x: number; y: number; z: number } }[],
  ): { id: string; pos: { x: number; y: number; z: number } } | null {
    let closest: { id: string; pos: { x: number; y: number; z: number } } | null = null;
    let closestDist = Infinity;
    for (const e of enemies) {
      const dx = e.pos.x - selfPos.x;
      const dz = e.pos.z - selfPos.z;
      const dist = dx * dx + dz * dz;
      if (dist < closestDist) {
        closestDist = dist;
        closest = e;
      }
    }
    return closest;
  }

  /** Produce a no-op input packet. */
  private emptyInput(): InputPacket {
    return {
      type: 'input',
      seq: this.seq,
      moveX: 0,
      moveZ: 0,
      lookDeltaX: 0,
      lookDeltaY: 0,
      jump: false,
      sprint: false,
      crouch: false,
      shoot: false,
      reload: false,
      weaponSlot: -1,
    };
  }
}
