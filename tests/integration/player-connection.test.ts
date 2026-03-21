import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { WebSocket } from 'ws';
import { createServer } from 'http';
import express from 'express';
import { WebSocketServer } from 'ws';
import { SERVER_PORT } from '../../shared/constants.js';
import { RoomManager } from '../../server/RoomManager.js';
import type { ServerMessage, WorldStatePacket, WelcomePacket } from '../../shared/types.js';

const TEST_PORT = 3099;

describe('Player Connection Integration', () => {
  let httpServer: ReturnType<typeof createServer>;
  let wss: WebSocketServer;
  let roomManager: RoomManager;
  const clients = new Map<WebSocket, { playerId: string; roomId: string }>();

  beforeAll(
    () =>
      new Promise<void>((resolve) => {
        const app = express();
        httpServer = createServer(app);
        wss = new WebSocketServer({ server: httpServer, path: '/ws' });
        roomManager = new RoomManager();

        let counter = 0;

        function broadcastState(state: WorldStatePacket): void {
          const message = JSON.stringify(state);
          for (const [ws, info] of clients) {
            if (info.roomId === 'default' && ws.readyState === WebSocket.OPEN) {
              ws.send(message);
            }
          }
        }

        const room = roomManager.createRoom('default', broadcastState);

        wss.on('connection', (ws) => {
          counter++;
          const playerId = `test_p${counter}`;
          room.playerManager.addPlayer(playerId);
          clients.set(ws, { playerId, roomId: 'default' });

          ws.send(JSON.stringify({ type: 'welcome', playerId, tick: 0 }));

          ws.on('message', (data) => {
            try {
              const msg = JSON.parse(data.toString());
              if (msg.type === 'input') {
                room.playerManager.queueInput(playerId, msg);
              }
            } catch {
              // ignore
            }
          });

          ws.on('close', () => {
            room.playerManager.removePlayer(playerId);
            clients.delete(ws);
          });
        });

        httpServer.listen(TEST_PORT, resolve);
      }),
  );

  afterAll(
    () =>
      new Promise<void>((resolve) => {
        roomManager.destroyRoom('default');
        for (const [ws] of clients) {
          ws.close();
        }
        wss.close();
        httpServer.close(() => resolve());
      }),
  );

  function connectClient(): Promise<{ ws: WebSocket; playerId: string }> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}/ws`);
      ws.on('error', reject);
      ws.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as ServerMessage;
        if (msg.type === 'welcome') {
          resolve({ ws, playerId: msg.playerId });
        }
      });
    });
  }

  function waitForMessage(ws: WebSocket, type: string, timeout = 2000): Promise<ServerMessage> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${type}`)), timeout);
      const handler = (data: Buffer) => {
        const msg = JSON.parse(data.toString()) as ServerMessage;
        if (msg.type === type) {
          clearTimeout(timer);
          ws.off('message', handler);
          resolve(msg);
        }
      };
      ws.on('message', handler);
    });
  }

  it('should assign unique player IDs to each client', async () => {
    const client1 = await connectClient();
    const client2 = await connectClient();

    expect(client1.playerId).not.toBe(client2.playerId);

    client1.ws.close();
    client2.ws.close();
  });

  it('should send WelcomePacket on connection', async () => {
    const client = await connectClient();

    expect(client.playerId).toBeDefined();
    expect(client.playerId.length).toBeGreaterThan(0);

    client.ws.close();
  });

  it('should include both players in world state', async () => {
    const client1 = await connectClient();
    const client2 = await connectClient();

    // Wait for a state update that includes both
    const state = (await waitForMessage(client1.ws, 'state')) as WorldStatePacket;

    expect(state.players.length).toBeGreaterThanOrEqual(2);

    client1.ws.close();
    client2.ws.close();
  });

  it('should handle client disconnection', async () => {
    const client1 = await connectClient();
    const client2 = await connectClient();

    // Close client2
    client2.ws.close();

    // Wait a moment then check state
    await new Promise((r) => setTimeout(r, 100));
    const state = (await waitForMessage(client1.ws, 'state')) as WorldStatePacket;

    // Client2 should no longer be in the state
    const hasClient2 = state.players.some((p) => p.id === client2.playerId);
    expect(hasClient2).toBe(false);

    client1.ws.close();
  });
});
