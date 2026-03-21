import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { WebSocket } from 'ws';
import { createServer } from 'http';
import express from 'express';
import { WebSocketServer } from 'ws';
import { RoomManager } from '../../server/RoomManager.js';
import type { WorldStatePacket, ServerMessage } from '../../shared/types.js';

const TEST_PORT = 3098;

describe('WebSocket Protocol Integration', () => {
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
          const playerId = `proto_p${counter}`;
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
              // Malformed — ignored (this is what we test)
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

  function connectClient(): Promise<WebSocket> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${TEST_PORT}/ws`);
      ws.on('error', reject);
      // Wait for welcome message (sent immediately after connection)
      ws.on('message', function onFirstMsg() {
        ws.off('message', onFirstMsg);
        resolve(ws);
      });
    });
  }

  it('should handle malformed JSON without crashing', async () => {
    const ws = await connectClient();

    // Send garbage
    ws.send('not json at all!!!');
    ws.send('{broken json');
    ws.send('');

    // Server should still be alive — wait and check
    await new Promise((r) => setTimeout(r, 200));

    // Connecting another client should work
    const ws2 = await connectClient();
    expect(ws2.readyState).toBe(WebSocket.OPEN);

    ws.close();
    ws2.close();
  });

  it('should handle input with out-of-range values', async () => {
    const ws = await connectClient();

    // Send input with extreme values
    ws.send(
      JSON.stringify({
        type: 'input',
        seq: 1,
        moveX: 999,
        moveZ: -999,
        lookDeltaX: 100,
        lookDeltaY: 100,
        jump: true,
        sprint: true,
        crouch: false,
        shoot: false,
      }),
    );

    // Server should not crash — wait and check
    await new Promise((r) => setTimeout(r, 200));

    const ws2 = await connectClient();
    expect(ws2.readyState).toBe(WebSocket.OPEN);

    ws.close();
    ws2.close();
  });

  it('should handle rapid message flooding', async () => {
    const ws = await connectClient();

    // Send 100 messages rapidly
    for (let i = 0; i < 100; i++) {
      ws.send(
        JSON.stringify({
          type: 'input',
          seq: i,
          moveX: Math.random() * 2 - 1,
          moveZ: Math.random() * 2 - 1,
          lookDeltaX: 0,
          lookDeltaY: 0,
          jump: false,
          sprint: false,
          crouch: false,
          shoot: false,
        }),
      );
    }

    // Server should handle it
    await new Promise((r) => setTimeout(r, 500));

    const ws2 = await connectClient();
    expect(ws2.readyState).toBe(WebSocket.OPEN);

    ws.close();
    ws2.close();
  });
});
