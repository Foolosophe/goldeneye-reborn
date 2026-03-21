import type { WorldStatePacket } from '@shared/types.js';
import { PhysicsWorld } from './physics/PhysicsWorld.js';
import { PlayerManager } from './PlayerManager.js';
import { CombatSystem } from './CombatSystem.js';
import { GameLoop, type SendToPlayer } from './GameLoop.js';
import { MatchManager } from './MatchManager.js';
import { PickupSystem } from './PickupSystem.js';
import { BotPlayer } from './BotPlayer.js';

/** A game room containing its own physics, players, and loop. */
export interface Room {
  id: string;
  playerManager: PlayerManager;
  physicsWorld: PhysicsWorld;
  combatSystem: CombatSystem;
  gameLoop: GameLoop;
  matchManager: MatchManager;
  pickupSystem: PickupSystem;
  bots: BotPlayer[];
}

/**
 * Manages game rooms. Phase 1: a single default room for all players.
 */
export class RoomManager {
  private rooms: Map<string, Room> = new Map();

  /** Create a room with its own physics world, player manager, and game loop. */
  createRoom(
    id: string,
    broadcastState: (state: WorldStatePacket) => void,
    sendToPlayer?: SendToPlayer,
    broadcastAll?: (message: string) => void,
  ): Room {
    const physicsWorld = new PhysicsWorld();
    const playerManager = new PlayerManager(physicsWorld);
    const combatSystem = new CombatSystem();

    playerManager.setCombatSystem(combatSystem);

    const matchManager = new MatchManager();
    const pickupSystem = new PickupSystem();
    const gameLoop = new GameLoop(playerManager, physicsWorld, combatSystem, broadcastState);
    gameLoop.setMatchManager(matchManager);
    gameLoop.setPickupSystem(pickupSystem);
    if (sendToPlayer) {
      gameLoop.setSendToPlayer(sendToPlayer);
    }
    if (broadcastAll) {
      gameLoop.setBroadcastAll(broadcastAll);
    }

    const bots: BotPlayer[] = [];
    const room: Room = { id, playerManager, physicsWorld, combatSystem, gameLoop, matchManager, pickupSystem, bots };
    this.rooms.set(id, room);

    // Add a bot player (spawns at first SPAWN_POSITIONS slot: (5, -16))
    const botId = 'bot-1';
    playerManager.addPlayer(botId);
    combatSystem.addPlayer(botId);
    matchManager.addPlayer(botId, true);
    const bot = new BotPlayer(botId, 5, -16);
    bots.push(bot);

    gameLoop.setBots(bots);
    gameLoop.start();
    return room;
  }

  /** Get a room by ID. */
  getRoom(id: string): Room | undefined {
    return this.rooms.get(id);
  }

  /** Destroy a room and stop its game loop. */
  destroyRoom(id: string): void {
    const room = this.rooms.get(id);
    if (room) {
      room.gameLoop.stop();
      this.rooms.delete(id);
    }
  }
}
