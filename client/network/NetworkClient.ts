import type { InputActions, ServerMessage, InputPacket, Vec3Tuple } from '@shared/types.js';

/** Maximum number of reconnection attempts. */
const MAX_RECONNECT_ATTEMPTS = 5;

/** Delay between reconnection attempts in ms. */
const RECONNECT_DELAY_MS = 2000;

/**
 * Client-side WebSocket wrapper.
 * Handles connection, input sending, message queuing, and reconnection.
 */
export class NetworkClient {
  private ws: WebSocket | null = null;
  private seq = 0;
  private messageQueue: ServerMessage[] = [];
  private _playerId: string | null = null;
  private reconnectAttempts = 0;
  private url: string;

  constructor(url: string) {
    this.url = url;
  }

  /** Connect to the WebSocket server. */
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        resolve();
      };

      this.ws.onerror = () => {
        reject(new Error('WebSocket connection failed'));
      };

      this.ws.onmessage = (event: MessageEvent) => {
        try {
          const msg = JSON.parse(event.data as string) as ServerMessage;
          if (msg.type === 'welcome') {
            this._playerId = msg.playerId;
          }
          this.messageQueue.push(msg);
        } catch {
          // Malformed message — ignore
        }
      };

      this.ws.onclose = () => {
        this.attemptReconnect();
      };
    });
  }

  /** Send an input packet to the server. */
  sendInput(actions: InputActions, aimOrigin?: Vec3Tuple, aimDir?: Vec3Tuple, useGamepad?: boolean, clientPos?: Vec3Tuple): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.seq++;
    const packet: InputPacket = {
      type: 'input',
      seq: this.seq,
      moveX: actions.moveX,
      moveZ: actions.moveZ,
      lookDeltaX: actions.lookDeltaX,
      lookDeltaY: actions.lookDeltaY,
      jump: actions.jump,
      sprint: actions.sprint,
      crouch: actions.crouch,
      shoot: actions.shoot,
      reload: actions.reload,
      weaponSlot: actions.weaponSlot,
    };

    // Attach aim data when shooting
    if (actions.shoot && aimOrigin && aimDir) {
      packet.aimOrigin = aimOrigin;
      packet.aimDir = aimDir;
    }

    // Attach gamepad flag for aim assist
    if (useGamepad) {
      packet.useGamepad = true;
    }

    // Always send client position for pickup collection
    if (clientPos) {
      packet.clientPos = clientPos;
    }

    this.ws.send(JSON.stringify(packet));
  }

  /** Drain the message queue and process each message via callback. */
  processMessages(callback: (msg: ServerMessage) => void): void {
    while (this.messageQueue.length > 0) {
      const msg = this.messageQueue.shift()!;
      callback(msg);
    }
  }

  /** Get the current sequence number. */
  getSeq(): number {
    return this.seq;
  }

  /** Get this client's player ID (set after receiving WelcomePacket). */
  get playerId(): string | null {
    return this._playerId;
  }

  /** Whether the WebSocket is currently connected. */
  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  /** Disconnect from the server. */
  disconnect(): void {
    this.reconnectAttempts = MAX_RECONNECT_ATTEMPTS; // prevent reconnection
    this.ws?.close();
    this.ws = null;
  }

  // ── Private ──────────────────────────────────────────────────────

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) return;

    this.reconnectAttempts++;
    setTimeout(() => {
      void this.connect().catch(() => {
        // Will retry via onclose handler
      });
    }, RECONNECT_DELAY_MS);
  }
}
