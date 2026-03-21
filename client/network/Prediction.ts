import { simulateMovement } from '@shared/movement.js';
import { RECONCILIATION_THRESHOLD, MAX_PREDICTION_BUFFER } from '@shared/constants.js';
import type { InputActions, Vec3, Rotation, PlayerState } from '@shared/types.js';

/** A buffered input with its predicted result. */
interface PredictionEntry {
  seq: number;
  input: InputActions;
  dt: number;
  position: Vec3;
  rotation: Rotation;
}

/**
 * Client-side prediction and server reconciliation.
 * Applies inputs locally for instant feedback, then corrects
 * when the server's authoritative state arrives.
 */
export class Prediction {
  private buffer: PredictionEntry[] = [];
  private position: Vec3 = { x: 0, y: 0, z: 0 };
  private velocity: Vec3 = { x: 0, y: 0, z: 0 };
  private rotation: Rotation = { yaw: 0, pitch: 0 };
  private isGrounded = true;

  /** Set the initial position (from server welcome or first state). */
  setInitialState(position: Vec3, rotation: Rotation): void {
    this.position = { ...position };
    this.rotation = { ...rotation };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.isGrounded = true;
    this.buffer = [];
  }

  /**
   * Apply input locally and store it in the prediction buffer.
   * @returns The predicted position and rotation.
   */
  applyLocal(
    input: InputActions,
    seq: number,
    dt: number,
  ): { position: Vec3; rotation: Rotation } {
    const result = simulateMovement(
      this.position,
      this.velocity,
      this.rotation,
      input,
      this.isGrounded,
      dt,
    );

    this.position = result.position;
    this.velocity = result.velocity;
    this.rotation = result.rotation;
    this.isGrounded = result.isGrounded;

    // Buffer this input for potential re-simulation
    this.buffer.push({
      seq,
      input,
      dt,
      position: { ...result.position },
      rotation: { ...result.rotation },
    });

    // Prevent buffer overflow
    if (this.buffer.length > MAX_PREDICTION_BUFFER) {
      this.buffer.shift();
    }

    return {
      position: { ...this.position },
      rotation: { ...this.rotation },
    };
  }

  /**
   * Reconcile with an authoritative server state.
   * Discards acknowledged inputs, checks for divergence,
   * and re-simulates unacknowledged inputs if needed.
   */
  reconcile(serverState: PlayerState, _serverTick: number): { position: Vec3; rotation: Rotation } {
    const serverPos: Vec3 = {
      x: serverState.position[0],
      y: serverState.position[1],
      z: serverState.position[2],
    };
    const serverRot: Rotation = {
      yaw: serverState.rotation[0],
      pitch: serverState.rotation[1],
    };

    // No buffer entries = just accept server state
    if (this.buffer.length === 0) {
      this.position = serverPos;
      this.rotation = serverRot;
      return { position: { ...this.position }, rotation: { ...this.rotation } };
    }

    // Check if the server position diverges enough to warrant correction
    const dx = serverPos.x - this.position.x;
    const dy = serverPos.y - this.position.y;
    const dz = serverPos.z - this.position.z;
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

    if (distance > RECONCILIATION_THRESHOLD) {
      // Re-simulate from server state with all buffered inputs
      this.position = serverPos;
      this.rotation = serverRot;
      this.velocity = { x: 0, y: 0, z: 0 };
      this.isGrounded = serverPos.y <= 0.01;

      for (const entry of this.buffer) {
        const result = simulateMovement(
          this.position,
          this.velocity,
          this.rotation,
          entry.input,
          this.isGrounded,
          entry.dt,
        );
        this.position = result.position;
        this.velocity = result.velocity;
        this.rotation = result.rotation;
        this.isGrounded = result.isGrounded;
      }
    }

    return {
      position: { ...this.position },
      rotation: { ...this.rotation },
    };
  }

  /** Get current predicted position. */
  getPosition(): Vec3 {
    return { ...this.position };
  }

  /** Get current predicted rotation. */
  getRotation(): Rotation {
    return { ...this.rotation };
  }
}
