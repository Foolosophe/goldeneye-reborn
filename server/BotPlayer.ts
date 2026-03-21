import type { InputPacket } from '@shared/types.js';
import {
  BOT_MEMORY_DURATION,
  BOT_RETREAT_HP_THRESHOLD,
  BOT_STRAFE_INTERVAL,
  BOT_RETREAT_DISTANCE,
  BOT_IDEAL_DISTANCE,
  BOT_SEARCH_DURATION,
  BOT_REACTION_TIME,
  MAX_HEALTH,
} from '@shared/constants.js';

/** Waypoints the bot patrols through (x, z positions across the map). */
const PATROL_WAYPOINTS: [number, number][] = [
  [5, -16],     // Central Atrium
  [-5, -30],    // North Hall
  [-18, -40],   // Armory
  [-16, -16],   // West Passage
  [-18, 4],     // Storage Room
  [-4, 18],     // Main Hall
  [4, 28],      // Pillar Room
  [18, 34],     // East Wing
  [16, 6],      // Guard Post
  [20, -14],    // East Lab
];

/** Distance threshold to consider a waypoint reached. */
const WAYPOINT_THRESHOLD = 3.0;

/** How often the bot sends an input (seconds). */
const BOT_INPUT_INTERVAL = 1 / 60;

/** Ticks before considering the bot stuck. */
const STUCK_TICKS = 60;

/** Minimum movement to not be considered stuck. */
const STUCK_THRESHOLD = 0.3;

/** Bot behavior state. */
export type BotState = 'patrol' | 'alert' | 'combat' | 'search' | 'retreat';

/**
 * Server-side bot with a state machine AI.
 *
 * States:
 * - **patrol**: walks between waypoints, minding its own business
 * - **alert**: spotted the player, reaction delay before engaging
 * - **combat**: has line of sight, strafes and shoots
 * - **search**: lost line of sight, moves toward last known position
 * - **retreat**: low HP, backs away while shooting
 */
export class BotPlayer {
  readonly id: string;
  private currentWaypoint = 0;
  private seq = 0;
  private posX = 0;
  private posZ = 0;
  private yaw = 0;
  private health = MAX_HEALTH;

  // State machine
  private state: BotState = 'patrol';
  private reactionTimer = 0;
  private memoryTimer = 0;
  private searchTimer = 0;
  private strafeTimer = 0;
  private strafeDirection = 1;

  // Target tracking
  private lastKnownX = 0;
  private lastKnownZ = 0;
  private targetVisible = false;

  // Stuck detection
  private lastCheckX = 0;
  private lastCheckZ = 0;
  private stuckCounter = 0;
  private unstickDirection = 1;

  // Damage reaction
  private wasDamaged = false;

  constructor(id: string, spawnX: number, spawnZ: number) {
    this.id = id;
    this.posX = spawnX;
    this.posZ = spawnZ;
    this.lastCheckX = spawnX;
    this.lastCheckZ = spawnZ;
  }

  /** Get the current behavior state. */
  getState(): BotState {
    return this.state;
  }

  /** Update bot position tracking (called after physics sync). */
  updatePosition(x: number, z: number, yaw: number): void {
    this.posX = x;
    this.posZ = z;
    this.yaw = yaw;
  }

  /** Update the bot's health (called from GameLoop). */
  setHealth(health: number): void {
    if (health < this.health) {
      this.wasDamaged = true;
    }
    this.health = health;
  }

  /**
   * Inform the bot whether it has line of sight to a player.
   * Called by GameLoop each tick with LOS check result.
   */
  setVisibility(canSee: boolean, playerX: number, playerZ: number): void {
    this.targetVisible = canSee;

    if (canSee) {
      this.lastKnownX = playerX;
      this.lastKnownZ = playerZ;
      this.memoryTimer = BOT_MEMORY_DURATION;
    }
  }

  /** Notify the bot it was hit from a direction (for alert reaction). */
  onDamageFrom(sourceX: number, sourceZ: number): void {
    this.wasDamaged = true;

    // If patrolling, immediately become alert toward damage source
    if (this.state === 'patrol') {
      this.lastKnownX = sourceX;
      this.lastKnownZ = sourceZ;
      this.memoryTimer = BOT_MEMORY_DURATION;
      this.state = 'alert';
      this.reactionTimer = BOT_REACTION_TIME * 0.5; // Faster reaction when hit
    }
  }

  /** Clear visibility (no players found). */
  clearVisibility(): void {
    this.targetVisible = false;
  }

  /** Whether the bot wants to shoot this tick. */
  wantsToShoot(): boolean {
    return this.state === 'combat' || this.state === 'retreat';
  }

  /** Generate the next input packet based on current AI state. */
  generateInput(dt: number): InputPacket {
    // Update timers
    this.updateTimers(dt);

    // Stuck detection
    const isStuck = this.checkStuck();
    if (isStuck) {
      return this.generateUnstickInput();
    }

    // State transitions
    this.updateState();

    // Generate input based on current state
    switch (this.state) {
      case 'patrol':
        return this.generatePatrolInput();
      case 'alert':
        return this.generateAlertInput();
      case 'combat':
        return this.generateCombatInput();
      case 'search':
        return this.generateSearchInput();
      case 'retreat':
        return this.generateRetreatInput();
    }
  }

  // ── State Machine ────────────────────────────────────────────────

  /** Update AI state transitions. */
  private updateState(): void {
    const lowHP = this.health < MAX_HEALTH * BOT_RETREAT_HP_THRESHOLD;

    switch (this.state) {
      case 'patrol':
        if (this.targetVisible) {
          this.state = 'alert';
          this.reactionTimer = BOT_REACTION_TIME;
        } else if (this.wasDamaged) {
          this.state = 'alert';
          this.reactionTimer = BOT_REACTION_TIME * 0.5;
        }
        break;

      case 'alert':
        if (this.reactionTimer <= 0) {
          if (this.targetVisible) {
            this.state = lowHP ? 'retreat' : 'combat';
          } else {
            this.state = 'search';
            this.searchTimer = BOT_SEARCH_DURATION;
          }
        }
        break;

      case 'combat':
        if (!this.targetVisible) {
          if (this.memoryTimer > 0) {
            this.state = 'search';
            this.searchTimer = BOT_SEARCH_DURATION;
          } else {
            this.state = 'patrol';
          }
        } else if (lowHP) {
          this.state = 'retreat';
        }
        break;

      case 'search':
        if (this.targetVisible) {
          this.state = lowHP ? 'retreat' : 'combat';
        } else if (this.searchTimer <= 0 || this.memoryTimer <= 0) {
          this.state = 'patrol';
        }
        break;

      case 'retreat':
        if (!this.targetVisible && this.memoryTimer <= 0) {
          this.state = 'patrol';
        } else if (this.health >= MAX_HEALTH * 0.6) {
          // Recovered enough HP (from respawn), go back to combat
          this.state = this.targetVisible ? 'combat' : 'patrol';
        }
        break;
    }

    this.wasDamaged = false;
  }

  /** Update all timers. */
  private updateTimers(dt: number): void {
    if (this.reactionTimer > 0) this.reactionTimer -= dt;
    if (this.memoryTimer > 0) this.memoryTimer -= dt;
    if (this.searchTimer > 0) this.searchTimer -= dt;

    this.strafeTimer -= dt;
    if (this.strafeTimer <= 0) {
      this.strafeTimer = BOT_STRAFE_INTERVAL;
      this.strafeDirection *= -1;
    }
  }

  // ── Input Generation ─────────────────────────────────────────────

  /** Patrol between waypoints — relaxed pace, no shooting. */
  private generatePatrolInput(): InputPacket {
    const [targetX, targetZ] = PATROL_WAYPOINTS[this.currentWaypoint]!;

    const dx = targetX - this.posX;
    const dz = targetZ - this.posZ;
    const distance = Math.sqrt(dx * dx + dz * dz);

    if (distance < WAYPOINT_THRESHOLD) {
      this.currentWaypoint = (this.currentWaypoint + 1) % PATROL_WAYPOINTS.length;
      return this.generatePatrolInput();
    }

    const { lookDeltaX, yawDiff } = this.aimToward(targetX, targetZ);
    const moveZ = Math.abs(yawDiff) < Math.PI / 2 ? 1 : 0;

    return this.buildPacket(0, moveZ, lookDeltaX, false, false, false);
  }

  /** Alert — turn toward target, don't shoot yet (reaction time). */
  private generateAlertInput(): InputPacket {
    const { lookDeltaX } = this.aimToward(this.lastKnownX, this.lastKnownZ);
    // Stand still and turn toward threat
    return this.buildPacket(0, 0, lookDeltaX, false, false, false);
  }

  /** Combat — strafe laterally while facing and shooting the player. */
  private generateCombatInput(): InputPacket {
    const { lookDeltaX } = this.aimToward(this.lastKnownX, this.lastKnownZ);

    const dx = this.lastKnownX - this.posX;
    const dz = this.lastKnownZ - this.posZ;
    const dist = Math.sqrt(dx * dx + dz * dz);

    // Manage distance: advance if too far, back up if too close
    let moveZ = 0;
    if (dist > BOT_IDEAL_DISTANCE + 3) {
      moveZ = 1; // Advance
    } else if (dist < BOT_RETREAT_DISTANCE) {
      moveZ = -1; // Back up
    }

    // Strafe while shooting — crouch when stationary (holding position)
    const moveX = this.strafeDirection;
    const crouch = moveZ === 0;

    return this.buildPacket(moveX, moveZ, lookDeltaX, false, false, true, crouch);
  }

  /** Search — move toward last known position, look around. */
  private generateSearchInput(): InputPacket {
    const dx = this.lastKnownX - this.posX;
    const dz = this.lastKnownZ - this.posZ;
    const dist = Math.sqrt(dx * dx + dz * dz);

    if (dist < 3.0) {
      // At last known position — look around (rotate slowly)
      return this.buildPacket(0, 0, 0.05, false, false, false);
    }

    const { lookDeltaX, yawDiff } = this.aimToward(this.lastKnownX, this.lastKnownZ);
    const moveZ = Math.abs(yawDiff) < Math.PI / 2 ? 1 : 0;

    return this.buildPacket(0, moveZ, lookDeltaX, true, false, false);
  }

  /** Retreat — back away from player while still shooting, crouched. */
  private generateRetreatInput(): InputPacket {
    const { lookDeltaX } = this.aimToward(this.lastKnownX, this.lastKnownZ);

    // Move backward and strafe, crouched (harder to hit)
    const moveX = this.strafeDirection;
    const moveZ = -1;

    return this.buildPacket(moveX, moveZ, lookDeltaX, false, false, this.targetVisible, true);
  }

  /** Try to unstick by strafing and jumping. */
  private generateUnstickInput(): InputPacket {
    return this.buildPacket(this.unstickDirection, 1, 0.5 * this.unstickDirection, true, true, false);
  }

  // ── Helpers ──────────────────────────────────────────────────────

  /** Check if bot is stuck and needs unstick behavior. */
  private checkStuck(): boolean {
    this.stuckCounter++;

    if (this.stuckCounter >= STUCK_TICKS) {
      const dx = this.posX - this.lastCheckX;
      const dz = this.posZ - this.lastCheckZ;
      const moved = Math.sqrt(dx * dx + dz * dz);
      const stuck = moved < STUCK_THRESHOLD;

      if (stuck) {
        this.unstickDirection = Math.random() > 0.5 ? 1 : -1;
      }

      this.lastCheckX = this.posX;
      this.lastCheckZ = this.posZ;
      this.stuckCounter = 0;
      return stuck;
    }

    return false;
  }

  /** Calculate look delta to aim toward a world position. */
  private aimToward(targetX: number, targetZ: number): { lookDeltaX: number; yawDiff: number } {
    const dx = targetX - this.posX;
    const dz = targetZ - this.posZ;
    const desiredYaw = Math.atan2(dx, -dz);

    let yawDiff = desiredYaw - this.yaw;
    while (yawDiff > Math.PI) yawDiff -= 2 * Math.PI;
    while (yawDiff < -Math.PI) yawDiff += 2 * Math.PI;

    const maxTurn = 10.0 * BOT_INPUT_INTERVAL;
    const lookDeltaX = Math.max(-maxTurn, Math.min(maxTurn, yawDiff));

    return { lookDeltaX, yawDiff };
  }

  /** Build a standardized InputPacket. */
  private buildPacket(
    moveX: number,
    moveZ: number,
    lookDeltaX: number,
    sprint: boolean,
    jump: boolean,
    shoot: boolean,
    crouch = false,
  ): InputPacket {
    this.seq++;
    return {
      type: 'input',
      seq: this.seq,
      moveX,
      moveZ,
      lookDeltaX,
      lookDeltaY: 0,
      jump,
      sprint,
      crouch,
      shoot,
      reload: false,
      weaponSlot: -1,
    };
  }
}
