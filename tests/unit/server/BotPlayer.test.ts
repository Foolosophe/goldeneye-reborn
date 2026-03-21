import { describe, it, expect, beforeEach } from 'vitest';
import { BotPlayer } from '../../../server/BotPlayer.js';
import type { BotState } from '../../../server/BotPlayer.js';
import {
  BOT_REACTION_TIME,
  BOT_MEMORY_DURATION,
  BOT_RETREAT_HP_THRESHOLD,
  BOT_SEARCH_DURATION,
  MAX_HEALTH,
} from '../../../shared/constants.js';

const DT = 1 / 60;

/**
 * Helper: advance the bot by calling generateInput repeatedly.
 * Each call simulates one tick at 60 Hz.
 */
function tickBot(bot: BotPlayer, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    bot.generateInput(DT);
  }
}

/**
 * Helper: advance the bot by a given number of seconds worth of ticks.
 */
function advanceSeconds(bot: BotPlayer, seconds: number): void {
  tickBot(bot, Math.ceil(seconds * 60));
}

describe('BotPlayer', () => {
  let bot: BotPlayer;

  beforeEach(() => {
    bot = new BotPlayer('bot-1', 0, 0);
  });

  // ── 1. Initial state ────────────────────────────────────────────

  describe('initial state', () => {
    it('should start in patrol state', () => {
      expect(bot.getState()).toBe('patrol');
    });
  });

  // ── 2. setVisibility(true) → alert after generateInput ─────────

  describe('setVisibility(true) → alert', () => {
    it('should transition to alert when a player is visible', () => {
      bot.setVisibility(true, 10, 10);
      bot.generateInput(DT);
      expect(bot.getState()).toBe('alert');
    });

    it('should NOT be in combat immediately after seeing a player', () => {
      bot.setVisibility(true, 10, 10);
      bot.generateInput(DT);
      expect(bot.getState()).not.toBe('combat');
    });
  });

  // ── 3. Reaction time → combat ──────────────────────────────────

  describe('reaction time → combat', () => {
    it('should transition to combat once reaction time elapses (target still visible)', () => {
      bot.setVisibility(true, 10, 10);

      // Tick just enough to expire the reaction timer
      const ticksNeeded = Math.ceil(BOT_REACTION_TIME / DT) + 2;
      for (let i = 0; i < ticksNeeded; i++) {
        bot.setVisibility(true, 10, 10);
        bot.generateInput(DT);
      }

      expect(bot.getState()).toBe('combat');
    });

    it('should remain alert while reaction timer has not elapsed', () => {
      bot.setVisibility(true, 10, 10);

      // Tick only half the reaction time
      const halfTicks = Math.floor((BOT_REACTION_TIME / DT) * 0.4);
      for (let i = 0; i < halfTicks; i++) {
        bot.setVisibility(true, 10, 10);
        bot.generateInput(DT);
      }

      expect(bot.getState()).toBe('alert');
    });

    it('should transition to search if target disappears during alert', () => {
      bot.setVisibility(true, 10, 10);
      bot.generateInput(DT);
      expect(bot.getState()).toBe('alert');

      // Target disappears
      bot.clearVisibility();

      const ticksNeeded = Math.ceil(BOT_REACTION_TIME / DT) + 2;
      for (let i = 0; i < ticksNeeded; i++) {
        bot.generateInput(DT);
      }

      expect(bot.getState()).toBe('search');
    });
  });

  // ── 4. wantsToShoot ────────────────────────────────────────────

  describe('wantsToShoot', () => {
    it('should return false in patrol state', () => {
      expect(bot.getState()).toBe('patrol');
      expect(bot.wantsToShoot()).toBe(false);
    });

    it('should return false in alert state', () => {
      bot.setVisibility(true, 10, 10);
      bot.generateInput(DT);
      expect(bot.getState()).toBe('alert');
      expect(bot.wantsToShoot()).toBe(false);
    });

    it('should return true in combat state', () => {
      // Transition patrol → alert → combat
      bot.setVisibility(true, 10, 10);
      const ticksNeeded = Math.ceil(BOT_REACTION_TIME / DT) + 2;
      for (let i = 0; i < ticksNeeded; i++) {
        bot.setVisibility(true, 10, 10);
        bot.generateInput(DT);
      }

      expect(bot.getState()).toBe('combat');
      expect(bot.wantsToShoot()).toBe(true);
    });

    it('should return true in retreat state', () => {
      // Get bot into combat first
      bot.setVisibility(true, 10, 10);
      const ticksNeeded = Math.ceil(BOT_REACTION_TIME / DT) + 2;
      for (let i = 0; i < ticksNeeded; i++) {
        bot.setVisibility(true, 10, 10);
        bot.generateInput(DT);
      }
      expect(bot.getState()).toBe('combat');

      // Drop HP below retreat threshold to trigger retreat
      const retreatHP = MAX_HEALTH * BOT_RETREAT_HP_THRESHOLD - 1;
      bot.setHealth(retreatHP);
      bot.setVisibility(true, 10, 10);
      bot.generateInput(DT);

      expect(bot.getState()).toBe('retreat');
      expect(bot.wantsToShoot()).toBe(true);
    });

    it('should return false in search state', () => {
      // Go alert, then lose visibility so it transitions to search
      bot.setVisibility(true, 10, 10);
      bot.generateInput(DT);
      bot.clearVisibility();

      const ticksNeeded = Math.ceil(BOT_REACTION_TIME / DT) + 2;
      for (let i = 0; i < ticksNeeded; i++) {
        bot.generateInput(DT);
      }

      expect(bot.getState()).toBe('search');
      expect(bot.wantsToShoot()).toBe(false);
    });
  });

  // ── 5. clearVisibility → eventually patrol ─────────────────────

  describe('clearVisibility → patrol', () => {
    it('should return to patrol after memory and search timers expire', () => {
      // Get into combat
      bot.setVisibility(true, 10, 10);
      const ticksNeeded = Math.ceil(BOT_REACTION_TIME / DT) + 2;
      for (let i = 0; i < ticksNeeded; i++) {
        bot.setVisibility(true, 10, 10);
        bot.generateInput(DT);
      }
      expect(bot.getState()).toBe('combat');

      // Lose sight
      bot.clearVisibility();
      bot.generateInput(DT);

      // Should go to search (memory timer is still > 0)
      expect(bot.getState()).toBe('search');

      // Advance past both memory and search durations
      const totalSeconds = Math.max(BOT_MEMORY_DURATION, BOT_SEARCH_DURATION) + 1;
      advanceSeconds(bot, totalSeconds);

      expect(bot.getState()).toBe('patrol');
    });
  });

  // ── 6. setHealth triggers wasDamaged ───────────────────────────

  describe('setHealth / wasDamaged', () => {
    it('should trigger alert via wasDamaged when health decreases while patrolling', () => {
      expect(bot.getState()).toBe('patrol');
      bot.setHealth(MAX_HEALTH - 10);
      // wasDamaged is checked inside updateState which runs in generateInput
      bot.generateInput(DT);
      expect(bot.getState()).toBe('alert');
    });

    it('should NOT trigger wasDamaged when health increases', () => {
      bot.setHealth(MAX_HEALTH - 20);
      bot.generateInput(DT); // goes alert from damage
      // Now set health higher — should not re-trigger
      // Reset to patrol state by expiring timers
      advanceSeconds(bot, BOT_MEMORY_DURATION + BOT_SEARCH_DURATION + 2);
      expect(bot.getState()).toBe('patrol');

      // Increasing health should not cause state change
      bot.setHealth(MAX_HEALTH);
      bot.generateInput(DT);
      expect(bot.getState()).toBe('patrol');
    });
  });

  // ── 7. onDamageFrom while patrolling → alert ──────────────────

  describe('onDamageFrom', () => {
    it('should transition to alert when damaged from a source while patrolling', () => {
      expect(bot.getState()).toBe('patrol');
      bot.onDamageFrom(15, 15);
      // onDamageFrom sets state directly to alert
      expect(bot.getState()).toBe('alert');
    });

    it('should use halved reaction time when hit while patrolling', () => {
      bot.onDamageFrom(15, 15);
      expect(bot.getState()).toBe('alert');

      // Advance by half reaction time + small buffer — should have transitioned
      // (because onDamageFrom uses 0.5 * BOT_REACTION_TIME)
      const halfReactionTicks = Math.ceil((BOT_REACTION_TIME * 0.5) / DT) + 2;
      for (let i = 0; i < halfReactionTicks; i++) {
        bot.generateInput(DT);
      }

      // Without visibility it goes to search, not combat
      expect(bot.getState()).toBe('search');
    });

    it('should go to combat after damage reaction if target becomes visible', () => {
      bot.onDamageFrom(15, 15);
      expect(bot.getState()).toBe('alert');

      const halfReactionTicks = Math.ceil((BOT_REACTION_TIME * 0.5) / DT) + 2;
      for (let i = 0; i < halfReactionTicks; i++) {
        bot.setVisibility(true, 15, 15);
        bot.generateInput(DT);
      }

      expect(bot.getState()).toBe('combat');
    });
  });

  // ── 8. generateInput returns valid InputPacket ─────────────────

  describe('generateInput → valid InputPacket', () => {
    it('should return an InputPacket with all required fields', () => {
      const packet = bot.generateInput(DT);

      expect(packet).toBeDefined();
      expect(packet.type).toBe('input');
      expect(typeof packet.seq).toBe('number');
      expect(packet.seq).toBeGreaterThan(0);
      expect(typeof packet.moveX).toBe('number');
      expect(typeof packet.moveZ).toBe('number');
      expect(typeof packet.lookDeltaX).toBe('number');
      expect(typeof packet.lookDeltaY).toBe('number');
      expect(typeof packet.jump).toBe('boolean');
      expect(typeof packet.sprint).toBe('boolean');
      expect(typeof packet.crouch).toBe('boolean');
      expect(typeof packet.shoot).toBe('boolean');
      expect(typeof packet.reload).toBe('boolean');
      expect(typeof packet.weaponSlot).toBe('number');
    });

    it('should increment seq on each call', () => {
      const p1 = bot.generateInput(DT);
      const p2 = bot.generateInput(DT);
      const p3 = bot.generateInput(DT);

      expect(p2.seq).toBe(p1.seq + 1);
      expect(p3.seq).toBe(p2.seq + 1);
    });

    it('should always set lookDeltaY to 0', () => {
      const packet = bot.generateInput(DT);
      expect(packet.lookDeltaY).toBe(0);
    });

    it('should always set reload to false', () => {
      const packet = bot.generateInput(DT);
      expect(packet.reload).toBe(false);
    });

    it('should always set weaponSlot to -1', () => {
      const packet = bot.generateInput(DT);
      expect(packet.weaponSlot).toBe(-1);
    });
  });

  // ── 9. Patrol generates forward movement ───────────────────────

  describe('patrol input', () => {
    it('should generate forward movement (moveZ >= 0) while patrolling', () => {
      expect(bot.getState()).toBe('patrol');
      const packet = bot.generateInput(DT);

      // Patrol should move forward (toward waypoint) or stand still while turning
      expect(packet.moveZ).toBeGreaterThanOrEqual(0);
    });

    it('should not shoot while patrolling', () => {
      expect(bot.getState()).toBe('patrol');
      const packet = bot.generateInput(DT);
      expect(packet.shoot).toBe(false);
    });

    it('should not sprint while patrolling', () => {
      const packet = bot.generateInput(DT);
      expect(packet.sprint).toBe(false);
    });

    it('should not crouch while patrolling', () => {
      const packet = bot.generateInput(DT);
      expect(packet.crouch).toBe(false);
    });
  });

  // ── 10. Combat generates strafing + shooting ──────────────────

  describe('combat input', () => {
    /** Helper to push bot into combat state. */
    function enterCombat(b: BotPlayer): void {
      b.setVisibility(true, 10, 10);
      const ticksNeeded = Math.ceil(BOT_REACTION_TIME / DT) + 2;
      for (let i = 0; i < ticksNeeded; i++) {
        b.setVisibility(true, 10, 10);
        b.generateInput(DT);
      }
    }

    it('should generate shoot=true while in combat', () => {
      enterCombat(bot);
      expect(bot.getState()).toBe('combat');

      bot.setVisibility(true, 10, 10);
      const packet = bot.generateInput(DT);
      expect(packet.shoot).toBe(true);
    });

    it('should generate lateral strafing (moveX !== 0) in combat', () => {
      enterCombat(bot);
      expect(bot.getState()).toBe('combat');

      bot.setVisibility(true, 10, 10);
      const packet = bot.generateInput(DT);
      expect(packet.moveX).not.toBe(0);
    });

    it('should generate a lookDeltaX to track the target', () => {
      enterCombat(bot);
      bot.setVisibility(true, 10, 10);
      const packet = bot.generateInput(DT);
      expect(typeof packet.lookDeltaX).toBe('number');
    });
  });

  // ── Retreat state ──────────────────────────────────────────────

  describe('retreat state', () => {
    /** Push bot into retreat: combat + low HP. */
    function enterRetreat(b: BotPlayer): void {
      b.setVisibility(true, 10, 10);
      const ticksNeeded = Math.ceil(BOT_REACTION_TIME / DT) + 2;
      for (let i = 0; i < ticksNeeded; i++) {
        b.setVisibility(true, 10, 10);
        b.generateInput(DT);
      }
      const retreatHP = MAX_HEALTH * BOT_RETREAT_HP_THRESHOLD - 1;
      b.setHealth(retreatHP);
      b.setVisibility(true, 10, 10);
      b.generateInput(DT);
    }

    it('should move backward (moveZ === -1) when retreating', () => {
      enterRetreat(bot);
      expect(bot.getState()).toBe('retreat');

      bot.setVisibility(true, 10, 10);
      const packet = bot.generateInput(DT);
      expect(packet.moveZ).toBe(-1);
    });

    it('should crouch while retreating', () => {
      enterRetreat(bot);
      bot.setVisibility(true, 10, 10);
      const packet = bot.generateInput(DT);
      expect(packet.crouch).toBe(true);
    });

    it('should return to patrol when memory expires and target not visible', () => {
      enterRetreat(bot);
      expect(bot.getState()).toBe('retreat');

      bot.clearVisibility();
      advanceSeconds(bot, BOT_MEMORY_DURATION + 1);
      expect(bot.getState()).toBe('patrol');
    });

    it('should return to combat when HP recovers above threshold', () => {
      enterRetreat(bot);
      expect(bot.getState()).toBe('retreat');

      bot.setHealth(MAX_HEALTH * 0.7);
      bot.setVisibility(true, 10, 10);
      bot.generateInput(DT);
      expect(bot.getState()).toBe('combat');
    });
  });

  // ── updatePosition ─────────────────────────────────────────────

  describe('updatePosition', () => {
    it('should update internal position used for navigation', () => {
      // Place the bot right on top of the first waypoint so it advances
      bot.updatePosition(5, -16, 0);
      const packet = bot.generateInput(DT);

      // After reaching waypoint 0, bot targets waypoint 1 — should still produce valid input
      expect(packet.type).toBe('input');
    });
  });
});
