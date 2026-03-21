import {
  DEATHMATCH_KILL_LIMIT,
  MATCH_TIME_LIMIT,
  MATCH_COUNTDOWN,
  MATCH_END_DISPLAY,
} from '@shared/constants.js';
import type { MatchLifecycleState, ScoreEntry, MatchStatePacket, MatchEndPacket } from '@shared/types.js';

/** Configuration for a deathmatch round. */
interface MatchConfig {
  killLimit: number;
  timeLimit: number;
}

/**
 * Manages the lifecycle of a deathmatch round.
 * State machine: waiting → countdown → playing → ended → waiting
 */
export class MatchManager {
  private state: MatchLifecycleState = 'waiting';
  private timer = 0;
  private scores: Map<string, { kills: number; deaths: number }> = new Map();
  private config: MatchConfig;
  private winner: string | null = null;
  private hasStartedOnce = false;
  private botIds = new Set<string>();

  constructor(config?: Partial<MatchConfig>) {
    this.config = {
      killLimit: config?.killLimit ?? DEATHMATCH_KILL_LIMIT,
      timeLimit: config?.timeLimit ?? MATCH_TIME_LIMIT,
    };
  }

  /** Get current match state. */
  getState(): MatchLifecycleState {
    return this.state;
  }

  /** Whether combat should be active (only during 'playing'). */
  isCombatActive(): boolean {
    return this.state === 'playing';
  }

  /** Register a player for scoring. */
  addPlayer(id: string, isBot = false): void {
    if (!this.scores.has(id)) {
      this.scores.set(id, { kills: 0, deaths: 0 });
    }
    if (isBot) {
      this.botIds.add(id);
    }
  }

  /** Remove a player from scoring. */
  removePlayer(id: string): void {
    this.scores.delete(id);
    this.botIds.delete(id);
  }

  /** Count human (non-bot) players. */
  private getHumanCount(): number {
    let count = 0;
    for (const id of this.scores.keys()) {
      if (!this.botIds.has(id)) count++;
    }
    return count;
  }

  /** Called when a kill happens. Returns true if the match just ended. */
  onKill(killerId: string, victimId: string): boolean {
    const killerScore = this.scores.get(killerId);
    if (killerScore) {
      killerScore.kills++;
    }

    const victimScore = this.scores.get(victimId);
    if (victimScore) {
      victimScore.deaths++;
    }

    // Check win condition
    if (killerScore && killerScore.kills >= this.config.killLimit) {
      this.endMatch(killerId);
      return true;
    }
    return false;
  }

  /**
   * Update the match timer. Call once per tick.
   * Returns true if the match state changed.
   */
  update(dt: number): boolean {
    const prevState = this.state;

    switch (this.state) {
      case 'waiting':
        // Auto-start when at least one human player is present
        if (this.getHumanCount() > 0) {
          this.state = 'countdown';
          this.timer = MATCH_COUNTDOWN;
        }
        break;

      case 'countdown':
        this.timer -= dt;
        if (this.timer <= 0) {
          this.startPlaying();
        }
        break;

      case 'playing':
        this.timer -= dt;
        if (this.timer <= 0) {
          // Time's up — player with most kills wins
          const top = this.getScoreboard()[0];
          this.endMatch(top?.playerId ?? null);
        }
        break;

      case 'ended':
        this.timer -= dt;
        if (this.timer <= 0) {
          this.state = 'waiting';
        }
        break;
    }

    return this.state !== prevState;
  }

  /** Get the sorted scoreboard. */
  getScoreboard(): ScoreEntry[] {
    return Array.from(this.scores.entries())
      .map(([playerId, s]) => ({ playerId, kills: s.kills, deaths: s.deaths }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }

  /** Build a match state packet for broadcasting. */
  buildStatePacket(): MatchStatePacket {
    return {
      type: 'match_state',
      state: this.state,
      timeRemaining: Math.max(0, Math.ceil(this.timer)),
      killLimit: this.config.killLimit,
      scores: this.getScoreboard(),
    };
  }

  /** Build a match end packet. */
  buildEndPacket(): MatchEndPacket {
    return {
      type: 'match_end',
      winner: this.winner,
      scores: this.getScoreboard(),
    };
  }

  /** Get the time remaining in the current phase. */
  getTimeRemaining(): number {
    return Math.max(0, this.timer);
  }

  /** Whether the match has started at least once (skip waiting for first start). */
  hasStarted(): boolean {
    return this.hasStartedOnce;
  }

  // ── Private ────────────────────────────────────────────────────────

  private startPlaying(): void {
    this.state = 'playing';
    this.timer = this.config.timeLimit;
    this.hasStartedOnce = true;

    // Reset scores for new round
    for (const score of this.scores.values()) {
      score.kills = 0;
      score.deaths = 0;
    }
  }

  private endMatch(winnerId: string | null): void {
    this.state = 'ended';
    this.timer = MATCH_END_DISPLAY;
    this.winner = winnerId;
  }
}
