import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GameLoop } from '../../../server/GameLoop.js';
import { PlayerManager } from '../../../server/PlayerManager.js';
import { PhysicsWorld } from '../../../server/physics/PhysicsWorld.js';
import { CombatSystem } from '../../../server/CombatSystem.js';
import { BotPlayer } from '../../../server/BotPlayer.js';
import type { WorldStatePacket } from '../../../shared/types.js';

describe('GameLoop', () => {
  let physics: PhysicsWorld;
  let playerManager: PlayerManager;
  let combatSystem: CombatSystem;
  let broadcastSpy: ReturnType<typeof vi.fn>;
  let gameLoop: GameLoop;

  beforeEach(() => {
    vi.useFakeTimers();
    physics = new PhysicsWorld();
    playerManager = new PlayerManager(physics);
    combatSystem = new CombatSystem();
    playerManager.setCombatSystem(combatSystem);
    broadcastSpy = vi.fn<(state: WorldStatePacket) => void>();
    gameLoop = new GameLoop(playerManager, physics, combatSystem, broadcastSpy);
  });

  afterEach(() => {
    gameLoop.stop();
    vi.useRealTimers();
  });

  describe('start / stop', () => {
    it('should start ticking', () => {
      gameLoop.start();
      expect(gameLoop.isRunning()).toBe(true);
    });

    it('should stop ticking', () => {
      gameLoop.start();
      gameLoop.stop();
      expect(gameLoop.isRunning()).toBe(false);
    });

    it('should not start twice', () => {
      gameLoop.start();
      gameLoop.start();
      expect(gameLoop.isRunning()).toBe(true);
    });
  });

  describe('update cycle', () => {
    it('should broadcast state on each tick', () => {
      playerManager.addPlayer('p1');
      combatSystem.addPlayer('p1');
      gameLoop.start();

      vi.advanceTimersByTime(17); // ~1 tick at 60Hz

      expect(broadcastSpy).toHaveBeenCalled();
      const state = broadcastSpy.mock.calls[0]![0] as WorldStatePacket;
      expect(state.type).toBe('state');
      expect(state.tick).toBe(1);
      expect(state.players).toHaveLength(1);
    });

    it('should increment tick counter', () => {
      gameLoop.start();

      vi.advanceTimersByTime(17 * 3); // 3 ticks

      expect(gameLoop.getCurrentTick()).toBeGreaterThanOrEqual(3);
    });

    it('should process player inputs', () => {
      playerManager.addPlayer('p1');
      combatSystem.addPlayer('p1');
      playerManager.queueInput('p1', {
        type: 'input',
        seq: 1,
        moveX: 0,
        moveZ: 1,
        lookDeltaX: 0,
        lookDeltaY: 0,
        jump: false,
        sprint: false,
        crouch: false,
        shoot: false,
      });

      gameLoop.start();
      vi.advanceTimersByTime(17);

      // The broadcast should contain player data
      expect(broadcastSpy).toHaveBeenCalled();
    });
  });

  describe('bot integration', () => {
    it('should queue bot inputs and include bot in world state', () => {
      // Add human and bot
      playerManager.addPlayer('human');
      combatSystem.addPlayer('human');
      playerManager.addPlayer('bot-1');
      combatSystem.addPlayer('bot-1');

      const bot = new BotPlayer('bot-1');
      gameLoop.setBots([bot]);

      gameLoop.start();
      vi.advanceTimersByTime(17);

      expect(broadcastSpy).toHaveBeenCalled();
      const state = broadcastSpy.mock.calls[0]![0] as WorldStatePacket;
      expect(state.players).toHaveLength(2);
    });

    it('should let bot shoot via normal input pipeline', () => {
      playerManager.addPlayer('human');
      combatSystem.addPlayer('human');
      playerManager.addPlayer('bot-1');
      combatSystem.addPlayer('bot-1');

      const bot = new BotPlayer('bot-1');
      gameLoop.setBots([bot]);
      gameLoop.setSendToPlayer(vi.fn());
      gameLoop.setBroadcastAll(vi.fn());

      // Run several ticks — the bot queues inputs and they get processed
      gameLoop.start();
      vi.advanceTimersByTime(17 * 10);

      // Bot should still be alive and part of the game
      expect(combatSystem.isAlive('bot-1')).toBe(true);
      expect(broadcastSpy).toHaveBeenCalled();
    });
  });

});
