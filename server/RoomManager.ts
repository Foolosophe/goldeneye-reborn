import type { WorldStatePacket } from '@shared/types.js';
import { PhysicsWorld } from './physics/PhysicsWorld.js';
import { PlayerManager } from './PlayerManager.js';
import { CombatSystem } from './CombatSystem.js';
import { GameLoop, type SendToPlayer } from './GameLoop.js';
import { BotPlayer } from './BotPlayer.js';

/** A game room containing its own physics, players, and loop. */
export interface Room {
  id: string;
  playerManager: PlayerManager;
  physicsWorld: PhysicsWorld;
  combatSystem: CombatSystem;
  gameLoop: GameLoop;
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

    const gameLoop = new GameLoop(playerManager, physicsWorld, combatSystem, broadcastState);
    if (sendToPlayer) {
      gameLoop.setSendToPlayer(sendToPlayer);
    }
    if (broadcastAll) {
      gameLoop.setBroadcastAll(broadcastAll);
    }

    const room: Room = { id, playerManager, physicsWorld, combatSystem, gameLoop };
    this.rooms.set(id, room);

    // Add a bot player
    const botId = 'bot-1';
    playerManager.addPlayer(botId);
    combatSystem.addPlayer(botId);
    gameLoop.setBots([new BotPlayer(botId)]);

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
