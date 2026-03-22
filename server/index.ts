import { createServer } from 'http';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { SERVER_PORT } from '@shared/constants.js';
import type { InputPacket, WorldStatePacket, ClientMessage } from '@shared/types.js';
import { RoomManager } from './RoomManager.js';

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const roomManager = new RoomManager();

/** Map of WebSocket connections to their player IDs and room. */
const clients = new Map<WebSocket, { playerId: string; roomId: string }>();

/** Map of player IDs to their WebSocket for targeted messages. */
const playerSockets = new Map<string, WebSocket>();

/** Generate a unique player ID. */
let playerCounter = 0;
function generatePlayerId(): string {
  playerCounter++;
  return `p${playerCounter}`;
}

/** Broadcast world state to all clients in the default room. */
function broadcastState(state: WorldStatePacket): void {
  const message = JSON.stringify(state);
  for (const [ws, info] of clients) {
    if (info.roomId === 'default' && ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

/** Send a message to a specific player by ID. */
function sendToPlayer(playerId: string, message: string): void {
  const ws = playerSockets.get(playerId);
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(message);
  }
}

/** Broadcast a raw message to all clients in the default room. */
function broadcastAll(message: string): void {
  for (const [ws, info] of clients) {
    if (info.roomId === 'default' && ws.readyState === WebSocket.OPEN) {
      ws.send(message);
    }
  }
}

// Create the default room
const defaultRoom = roomManager.createRoom('default', broadcastState, sendToPlayer, broadcastAll);

wss.on('connection', (ws: WebSocket) => {
  const playerId = generatePlayerId();
  const roomId = 'default';
  const room = defaultRoom;

  // Register the player
  room.playerManager.addPlayer(playerId);
  room.combatSystem.addPlayer(playerId);
  console.log(`[SERVER] Player ${playerId} connected. Total players: ${room.playerManager.getPlayerCount()} IDs: [${room.playerManager.getPlayerIds().join(', ')}]`);
  clients.set(ws, { playerId, roomId });
  playerSockets.set(playerId, ws);

  // Send welcome message
  ws.send(
    JSON.stringify({
      type: 'welcome',
      playerId,
      tick: room.gameLoop.getCurrentTick(),
    }),
  );

  // Notify others
  for (const [otherWs, info] of clients) {
    if (info.roomId === roomId && otherWs !== ws && otherWs.readyState === WebSocket.OPEN) {
      otherWs.send(JSON.stringify({ type: 'player_joined', playerId }));
    }
  }

  ws.on('message', (data: Buffer) => {
    try {
      const msg = JSON.parse(data.toString()) as ClientMessage;
      if (msg.type === 'input' && isValidInputPacket(msg)) {
        room.playerManager.queueInput(playerId, msg);
      }
    } catch {
      // Malformed message — ignore silently
    }
  });

  ws.on('close', () => {
    console.log(`[SERVER] Player ${playerId} disconnected.`);
    room.playerManager.removePlayer(playerId);
    room.combatSystem.removePlayer(playerId);
    clients.delete(ws);
    playerSockets.delete(playerId);
    console.log(`[SERVER] Remaining players: ${room.playerManager.getPlayerCount()} IDs: [${room.playerManager.getPlayerIds().join(', ')}]`);

    // Notify others
    for (const [otherWs, info] of clients) {
      if (info.roomId === roomId && otherWs.readyState === WebSocket.OPEN) {
        otherWs.send(JSON.stringify({ type: 'player_left', playerId }));
      }
    }
  });
});

/** Validate an input packet has the required fields and reasonable values. */
function isValidInputPacket(msg: InputPacket): boolean {
  return (
    typeof msg.seq === 'number' &&
    typeof msg.moveX === 'number' &&
    typeof msg.moveZ === 'number' &&
    typeof msg.lookDeltaX === 'number' &&
    typeof msg.lookDeltaY === 'number' &&
    typeof msg.jump === 'boolean' &&
    typeof msg.sprint === 'boolean' &&
    typeof msg.crouch === 'boolean' &&
    Math.abs(msg.moveX) <= 2.0 &&
    Math.abs(msg.moveZ) <= 2.0
  );
}

server.listen(SERVER_PORT, () => {
  console.log(`[GoldenEye Reborn] Server listening on port ${SERVER_PORT}`);
});

/** Graceful shutdown on SIGINT/SIGTERM. */
function shutdown(): void {
  console.log('\n[GoldenEye Reborn] Shutting down...');
  wss.close();
  server.close(() => {
    process.exit(0);
  });
  // Force exit after 2s if graceful close hangs
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

export { server, wss, roomManager };
