import { describe, it, expect, beforeEach } from 'vitest';
import { MatchManager } from '../../../server/MatchManager.js';
import { MATCH_COUNTDOWN, MATCH_TIME_LIMIT, DEATHMATCH_KILL_LIMIT, MATCH_END_DISPLAY } from '../../../shared/constants.js';

describe('MatchManager', () => {
  let mm: MatchManager;

  beforeEach(() => {
    mm = new MatchManager();
  });

  describe('initial state', () => {
    it('starts in waiting state', () => {
      expect(mm.getState()).toBe('waiting');
    });

    it('combat is not active in waiting state', () => {
      expect(mm.isCombatActive()).toBe(false);
    });

    it('has not started', () => {
      expect(mm.hasStarted()).toBe(false);
    });
  });

  describe('state machine transitions', () => {
    it('transitions to countdown when a player is added', () => {
      mm.addPlayer('p1');
      const changed = mm.update(0.016);
      expect(changed).toBe(true);
      expect(mm.getState()).toBe('countdown');
    });

    it('stays in waiting with no players', () => {
      const changed = mm.update(0.016);
      expect(changed).toBe(false);
      expect(mm.getState()).toBe('waiting');
    });

    it('transitions from countdown to playing after MATCH_COUNTDOWN', () => {
      mm.addPlayer('p1');
      mm.update(0.016); // → countdown

      // Tick through the countdown
      mm.update(MATCH_COUNTDOWN + 0.1);
      expect(mm.getState()).toBe('playing');
      expect(mm.isCombatActive()).toBe(true);
      expect(mm.hasStarted()).toBe(true);
    });

    it('transitions from playing to ended when time runs out', () => {
      mm.addPlayer('p1');
      mm.update(0.016); // → countdown
      mm.update(MATCH_COUNTDOWN + 0.1); // → playing

      // Tick through the match time
      mm.update(MATCH_TIME_LIMIT + 0.1);
      expect(mm.getState()).toBe('ended');
      expect(mm.isCombatActive()).toBe(false);
    });

    it('transitions from ended back to waiting after MATCH_END_DISPLAY', () => {
      mm.addPlayer('p1');
      mm.update(0.016); // → countdown
      mm.update(MATCH_COUNTDOWN + 0.1); // → playing
      mm.update(MATCH_TIME_LIMIT + 0.1); // → ended

      mm.update(MATCH_END_DISPLAY + 0.1); // → waiting
      expect(mm.getState()).toBe('waiting');
    });
  });

  describe('scoring and win condition', () => {
    beforeEach(() => {
      mm.addPlayer('p1');
      mm.addPlayer('p2');
      mm.update(0.016); // → countdown
      mm.update(MATCH_COUNTDOWN + 0.1); // → playing
    });

    it('tracks kills and deaths', () => {
      mm.onKill('p1', 'p2');
      const board = mm.getScoreboard();
      expect(board[0].playerId).toBe('p1');
      expect(board[0].kills).toBe(1);
      expect(board[0].deaths).toBe(0);
      expect(board[1].playerId).toBe('p2');
      expect(board[1].kills).toBe(0);
      expect(board[1].deaths).toBe(1);
    });

    it('ends match when kill limit is reached', () => {
      for (let i = 0; i < DEATHMATCH_KILL_LIMIT; i++) {
        const ended = mm.onKill('p1', 'p2');
        if (i < DEATHMATCH_KILL_LIMIT - 1) {
          expect(ended).toBe(false);
        } else {
          expect(ended).toBe(true);
        }
      }
      expect(mm.getState()).toBe('ended');
    });

    it('resets scores on new round', () => {
      mm.onKill('p1', 'p2');
      expect(mm.getScoreboard()[0].kills).toBe(1);

      // End the match and cycle back
      for (let i = 1; i < DEATHMATCH_KILL_LIMIT; i++) {
        mm.onKill('p1', 'p2');
      }
      mm.update(MATCH_END_DISPLAY + 0.1); // → waiting
      mm.update(0.016); // → countdown
      mm.update(MATCH_COUNTDOWN + 0.1); // → playing

      // Scores should be reset
      expect(mm.getScoreboard()[0].kills).toBe(0);
    });
  });

  describe('player management', () => {
    it('adds and removes players', () => {
      mm.addPlayer('p1');
      mm.addPlayer('p2');
      expect(mm.getScoreboard()).toHaveLength(2);

      mm.removePlayer('p1');
      expect(mm.getScoreboard()).toHaveLength(1);
      expect(mm.getScoreboard()[0].playerId).toBe('p2');
    });

    it('does not duplicate players', () => {
      mm.addPlayer('p1');
      mm.addPlayer('p1');
      expect(mm.getScoreboard()).toHaveLength(1);
    });
  });

  describe('packets', () => {
    it('builds a valid state packet', () => {
      mm.addPlayer('p1');
      mm.update(0.016); // → countdown

      const packet = mm.buildStatePacket();
      expect(packet.type).toBe('match_state');
      expect(packet.state).toBe('countdown');
      expect(packet.killLimit).toBe(DEATHMATCH_KILL_LIMIT);
      expect(packet.scores).toHaveLength(1);
      expect(packet.timeRemaining).toBeGreaterThanOrEqual(0);
    });

    it('builds a valid end packet', () => {
      mm.addPlayer('p1');
      mm.addPlayer('p2');
      mm.update(0.016);
      mm.update(MATCH_COUNTDOWN + 0.1);

      // Trigger win
      for (let i = 0; i < DEATHMATCH_KILL_LIMIT; i++) {
        mm.onKill('p1', 'p2');
      }

      const packet = mm.buildEndPacket();
      expect(packet.type).toBe('match_end');
      expect(packet.winner).toBe('p1');
      expect(packet.scores).toHaveLength(2);
      expect(packet.scores[0].kills).toBe(DEATHMATCH_KILL_LIMIT);
    });
  });

  describe('custom config', () => {
    it('accepts custom kill limit', () => {
      const custom = new MatchManager({ killLimit: 5 });
      custom.addPlayer('p1');
      custom.addPlayer('p2');
      custom.update(0.016);
      custom.update(MATCH_COUNTDOWN + 0.1);

      for (let i = 0; i < 5; i++) {
        custom.onKill('p1', 'p2');
      }
      expect(custom.getState()).toBe('ended');
    });
  });
});
