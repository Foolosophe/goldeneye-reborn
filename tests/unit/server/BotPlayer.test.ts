import { describe, it, expect, beforeEach } from 'vitest';
import { BotPlayer, type BotPerception } from '../../../server/BotPlayer.js';

/** Helper: create a basic perception with the bot alive and no enemies. */
function basePerception(overrides?: Partial<BotPerception>): BotPerception {
  return {
    selfPos: { x: 5, y: 0, z: -16 },
    selfYaw: 0,
    selfPitch: 0,
    selfAlive: true,
    enemies: [],
    lastDamageFrom: null,
    ...overrides,
  };
}

describe('BotPlayer', () => {
  let bot: BotPlayer;

  beforeEach(() => {
    bot = new BotPlayer('bot-1');
  });

  describe('state transitions', () => {
    it('should start in roam state', () => {
      bot.generateInput(1 / 60, basePerception());
      expect(bot.getState()).toBe('roam');
    });

    it('should transition to alert (not engage) when enemy is first visible', () => {
      const perception = basePerception({
        enemies: [{ id: 'human', pos: { x: 10, y: 0, z: -16 }, alive: true, hasLOS: true }],
      });
      bot.generateInput(1 / 60, perception);
      expect(bot.getState()).toBe('alert');
      expect(bot.getTargetId()).toBe('human');
    });

    it('should transition from alert to engage after alert duration', () => {
      const perception = basePerception({
        enemies: [{ id: 'human', pos: { x: 10, y: 0, z: -16 }, alive: true, hasLOS: true }],
      });
      // Alert duration is ~0.6s (with randomness 0.8-1.2x)
      for (let i = 0; i < 60; i++) {
        bot.generateInput(1 / 60, perception);
      }
      expect(bot.getState()).toBe('engage');
    });

    it('should transition to dead when not alive', () => {
      const perception = basePerception({ selfAlive: false });
      bot.generateInput(1 / 60, perception);
      expect(bot.getState()).toBe('dead');
    });

    it('should return to roam after LOS grace expires', () => {
      const dt = 1 / 60;
      // Engage first
      bot.generateInput(dt, basePerception({
        enemies: [{ id: 'human', pos: { x: 10, y: 0, z: -16 }, alive: true, hasLOS: true }],
      }));

      // Move to engage state
      for (let i = 0; i < 60; i++) {
        bot.generateInput(dt, basePerception({
          enemies: [{ id: 'human', pos: { x: 10, y: 0, z: -16 }, alive: true, hasLOS: true }],
        }));
      }

      // Lose LOS — enemy far away (> 15m proximity range)
      const noLOS = basePerception({
        enemies: [{ id: 'human', pos: { x: 30, y: 0, z: 20 }, alive: true, hasLOS: false }],
      });

      // Should stay engaged during grace (2s)
      bot.generateInput(1.0, noLOS);
      expect(['alert', 'engage']).toContain(bot.getState());

      // Grace expires (> 2.0s total)
      bot.generateInput(1.5, noLOS);
      expect(bot.getState()).toBe('roam');
      expect(bot.getTargetId()).toBeNull();
    });

    it('should disengage if target dies', () => {
      const dt = 1 / 60;
      bot.generateInput(dt, basePerception({
        enemies: [{ id: 'human', pos: { x: 10, y: 0, z: -16 }, alive: true, hasLOS: true }],
      }));

      // Target dies
      bot.generateInput(dt, basePerception({
        enemies: [{ id: 'human', pos: { x: 10, y: 0, z: -16 }, alive: false, hasLOS: true }],
      }));
      expect(bot.getState()).toBe('roam');
    });
  });

  describe('input generation', () => {
    it('should produce empty input when dead', () => {
      const input = bot.generateInput(1 / 60, basePerception({ selfAlive: false }));
      expect(input.shoot).toBe(false);
      expect(input.moveX).toBe(0);
      expect(input.moveZ).toBe(0);
    });

    it('should produce movement input in roam', () => {
      const input = bot.generateInput(1 / 60, basePerception());
      expect(input.type).toBe('input');
      expect(typeof input.moveZ).toBe('number');
      expect(typeof input.lookDeltaX).toBe('number');
    });

    it('should not shoot during alert state', () => {
      const perception = basePerception({
        enemies: [{ id: 'human', pos: { x: 10, y: 0, z: -16 }, alive: true, hasLOS: true }],
      });
      const input = bot.generateInput(1 / 60, perception);
      expect(bot.getState()).toBe('alert');
      expect(input.shoot).toBe(false);
    });

    it('should strafe during engagement', () => {
      const perception = basePerception({
        enemies: [{ id: 'human', pos: { x: 10, y: 0, z: -16 }, alive: true, hasLOS: true }],
      });
      // Get past alert phase
      for (let i = 0; i < 60; i++) {
        bot.generateInput(1 / 60, perception);
      }
      expect(bot.getState()).toBe('engage');
      const input = bot.generateInput(1 / 60, perception);
      expect(input.moveX).not.toBe(0);
    });

    it('should increment seq on each call', () => {
      const i1 = bot.generateInput(1 / 60, basePerception());
      const i2 = bot.generateInput(1 / 60, basePerception());
      expect(i2.seq).toBe(i1.seq + 1);
    });
  });

  describe('stuck detection', () => {
    it('should jump after being stuck for long enough', () => {
      const perception = basePerception();
      bot.generateInput(1 / 60, perception);

      let jumped = false;
      for (let i = 0; i < 120; i++) {
        const input = bot.generateInput(1 / 60, perception);
        if (input.jump) {
          jumped = true;
          break;
        }
      }
      expect(jumped).toBe(true);
    });
  });

  describe('target selection', () => {
    it('should pick closest visible enemy', () => {
      const perception = basePerception({
        enemies: [
          { id: 'far', pos: { x: 30, y: 0, z: -16 }, alive: true, hasLOS: true },
          { id: 'close', pos: { x: 8, y: 0, z: -16 }, alive: true, hasLOS: true },
        ],
      });
      bot.generateInput(1 / 60, perception);
      expect(bot.getTargetId()).toBe('close');
    });

    it('should ignore dead enemies', () => {
      const perception = basePerception({
        enemies: [
          { id: 'dead-one', pos: { x: 6, y: 0, z: -16 }, alive: false, hasLOS: true },
          { id: 'alive-one', pos: { x: 20, y: 0, z: -16 }, alive: true, hasLOS: true },
        ],
      });
      bot.generateInput(1 / 60, perception);
      expect(bot.getTargetId()).toBe('alive-one');
    });

    it('should ignore distant enemies without LOS', () => {
      const perception = basePerception({
        enemies: [
          { id: 'hidden', pos: { x: 30, y: 0, z: 20 }, alive: true, hasLOS: false },
        ],
      });
      bot.generateInput(1 / 60, perception);
      expect(bot.getState()).toBe('roam');
    });

    it('should engage nearby enemy even without LOS (proximity)', () => {
      const perception = basePerception({
        selfPos: { x: 5, y: 0, z: -16 },
        enemies: [
          { id: 'nearby', pos: { x: 8, y: 0, z: -16 }, alive: true, hasLOS: false },
        ],
      });
      bot.generateInput(1 / 60, perception);
      expect(bot.getState()).toBe('alert');
      expect(bot.getTargetId()).toBe('nearby');
    });
  });

  describe('burst fire', () => {
    it('should pause between bursts during engagement', () => {
      const perception = basePerception({
        selfPos: { x: 0, y: 0, z: 0 },
        selfYaw: 0,
        enemies: [{ id: 'human', pos: { x: 0, y: 0, z: -12 }, alive: true, hasLOS: true }],
      });

      // Get past alert + reaction delay (run ~2s of ticks)
      for (let i = 0; i < 180; i++) {
        perception.selfYaw += bot.generateInput(1 / 60, perception).lookDeltaX;
      }

      // Count shots over several seconds — should see pauses between bursts
      let shotCount = 0;
      let noShotCount = 0;
      for (let i = 0; i < 300; i++) {
        const input = bot.generateInput(1 / 60, perception);
        perception.selfYaw += input.lookDeltaX;
        if (input.shoot) shotCount++;
        else noShotCount++;
      }

      // Should have both shots and pauses (not continuous fire)
      expect(shotCount).toBeGreaterThan(0);
      expect(noShotCount).toBeGreaterThan(0);
    });
  });

  describe('damage reaction', () => {
    it('should engage attacker immediately when shot while roaming', () => {
      const dt = 1 / 60;
      // Bot is roaming (no enemies visible)
      bot.generateInput(dt, basePerception());
      expect(bot.getState()).toBe('roam');

      // Bot gets shot by a player behind it (no LOS, but damage reported)
      const perception = basePerception({
        enemies: [{ id: 'shooter', pos: { x: 5, y: 0, z: 10 }, alive: true, hasLOS: false }],
        lastDamageFrom: 'shooter',
      });
      bot.generateInput(dt, perception);
      // Damage reaction skips alert — goes straight to engage
      expect(bot.getState()).toBe('engage');
      expect(bot.getTargetId()).toBe('shooter');
    });

    it('should engage immediately when shot (no alert delay)', () => {
      const dt = 1 / 60;
      // Get shot → immediate engage (skips alert)
      bot.generateInput(dt, basePerception({
        enemies: [{ id: 'shooter', pos: { x: 10, y: 0, z: -16 }, alive: true, hasLOS: true }],
        lastDamageFrom: 'shooter',
      }));
      expect(bot.getState()).toBe('engage');
      expect(bot.getTargetId()).toBe('shooter');
    });
  });

  describe('stuck escalation', () => {
    it('should pick farthest waypoint after multiple consecutive stucks', () => {
      const perception = basePerception();
      // Stay at the same position for many iterations to trigger consecutive stucks
      let jumpCount = 0;
      for (let i = 0; i < 300; i++) {
        const input = bot.generateInput(1 / 60, perception);
        if (input.jump) jumpCount++;
      }
      // Should have jumped multiple times (escalating stuck detection)
      expect(jumpCount).toBeGreaterThanOrEqual(3);
    });
  });

  describe('aim convergence', () => {
    it('should continue firing after extended engagement (aim stays locked)', () => {
      // Bot facing at enemy
      const perception = basePerception({
        selfPos: { x: 0, y: 0, z: 0 },
        selfYaw: 0,
        enemies: [{ id: 'human', pos: { x: 0, y: 0, z: -12 }, alive: true, hasLOS: true }],
      });

      // Get past alert + reaction to engage (with yaw tracking)
      for (let i = 0; i < 120; i++) {
        perception.selfYaw += bot.generateInput(1 / 60, perception).lookDeltaX;
      }
      expect(bot.getState()).toBe('engage');

      // Run 5 seconds of engagement (well past BOT_AIM_CONVERGE_TIME)
      for (let i = 0; i < 300; i++) {
        perception.selfYaw += bot.generateInput(1 / 60, perception).lookDeltaX;
      }

      // After full convergence, bot should still fire consistently
      let shotCount = 0;
      for (let i = 0; i < 120; i++) {
        const input = bot.generateInput(1 / 60, perception);
        perception.selfYaw += input.lookDeltaX;
        if (input.shoot) shotCount++;
      }

      // Should be firing regularly (burst of 3 with 0.5s pause ≈ 6+ shots in 2s)
      expect(shotCount).toBeGreaterThanOrEqual(4);
    });
  });

  describe('burst fire respects cooldown', () => {
    it('should space shots by at least weapon cooldown', () => {
      const perception = basePerception({
        selfPos: { x: 0, y: 0, z: 0 },
        selfYaw: 0,
        enemies: [{ id: 'human', pos: { x: 0, y: 0, z: -12 }, alive: true, hasLOS: true }],
      });

      // Get past alert + reaction delay
      for (let i = 0; i < 180; i++) {
        perception.selfYaw += bot.generateInput(1 / 60, perception).lookDeltaX;
      }

      // Collect shot timestamps
      const shotTicks: number[] = [];
      for (let i = 0; i < 300; i++) {
        const input = bot.generateInput(1 / 60, perception);
        perception.selfYaw += input.lookDeltaX;
        if (input.shoot) shotTicks.push(i);
      }

      // Verify spacing between consecutive shots is >= 9 ticks (0.15s at 60Hz)
      expect(shotTicks.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < shotTicks.length; i++) {
        const gap = shotTicks[i]! - shotTicks[i - 1]!;
        expect(gap).toBeGreaterThanOrEqual(8); // ~0.15s at 60Hz (allow 1 tick tolerance)
      }
    });
  });

  describe('aim alignment', () => {
    it('should NOT shoot when facing away from target', () => {
      // Bot at origin, facing +Z (yaw=PI), enemy at -Z direction
      const perception = basePerception({
        selfPos: { x: 0, y: 0, z: 0 },
        selfYaw: Math.PI, // facing completely away from enemy
        enemies: [{ id: 'human', pos: { x: 0, y: 0, z: -12 }, alive: true, hasLOS: true }],
      });

      // Get past alert phase
      for (let i = 0; i < 60; i++) {
        bot.generateInput(1 / 60, perception);
        // Do NOT update selfYaw — keep it locked facing away
      }
      expect(bot.getState()).toBe('engage');

      // Bot is in engage but facing 180° away — should NOT shoot
      const input = bot.generateInput(1 / 60, perception);
      expect(input.shoot).toBe(false);
    });

    it('should shoot when properly aligned with target', () => {
      // Bot facing directly at enemy (yaw=0, enemy on -Z axis)
      const perception = basePerception({
        selfPos: { x: 0, y: 0, z: 0 },
        selfYaw: 0,
        enemies: [{ id: 'human', pos: { x: 0, y: 0, z: -12 }, alive: true, hasLOS: true }],
      });

      // Get past alert + reaction delay with yaw tracking
      for (let i = 0; i < 180; i++) {
        perception.selfYaw += bot.generateInput(1 / 60, perception).lookDeltaX;
      }
      expect(bot.getState()).toBe('engage');

      // Now check a window of ticks — some should fire
      let shotCount = 0;
      for (let i = 0; i < 60; i++) {
        const input = bot.generateInput(1 / 60, perception);
        perception.selfYaw += input.lookDeltaX;
        if (input.shoot) shotCount++;
      }
      expect(shotCount).toBeGreaterThan(0);
    });
  });
});
