import type { InputActions } from '@shared/types.js';
import { KeyboardMouseHandler } from './KeyboardMouse.js';
import { GamepadHandler } from './GamepadHandler.js';
import type { FPSCamera } from '../rendering/FPSCamera.js';

/** Which input device is currently active. */
export type ActiveDevice = 'keyboard' | 'gamepad';

/**
 * Unified input manager that merges keyboard/mouse and gamepad inputs
 * into a single InputActions object. The rest of the game is device-agnostic.
 */
export class InputManager {
  private keyboard: KeyboardMouseHandler;
  private gamepad: GamepadHandler;
  private fpsCamera: FPSCamera;
  private activeDevice: ActiveDevice = 'keyboard';

  constructor(fpsCamera: FPSCamera) {
    this.keyboard = new KeyboardMouseHandler();
    this.gamepad = new GamepadHandler();
    this.fpsCamera = fpsCamera;
  }

  /**
   * Poll all input devices and return unified actions for this frame.
   * @param dt - Frame delta time in seconds
   */
  poll(dt: number): InputActions {
    const kbActions = this.keyboard.poll();
    const gpActions = this.gamepad.poll(dt);
    const mouseDeltas = this.fpsCamera.getLookDeltas();

    // Detect active device
    if (gpActions && this.gamepad.isActive()) {
      this.activeDevice = 'gamepad';
    } else if (this.keyboard.isActive()) {
      this.activeDevice = 'keyboard';
    }

    // ── Merge movement ───────────────────────────────────────────────
    // Always combine both sources: sticks/buttons from gamepad + keyboard/mouse
    // This prevents C-buttons from killing keyboard movement
    const kbMoveX = kbActions.moveX ?? 0;
    const kbMoveZ = kbActions.moveZ ?? 0;
    const gpMoveX = gpActions?.moveX ?? 0;
    const gpMoveZ = gpActions?.moveZ ?? 0;

    // Take the source with larger magnitude per axis, preserving sign
    let moveX = Math.abs(gpMoveX) >= Math.abs(kbMoveX) ? gpMoveX : kbMoveX;
    let moveZ = Math.abs(gpMoveZ) >= Math.abs(kbMoveZ) ? gpMoveZ : kbMoveZ;

    // Look: gamepad sticks if active, otherwise mouse
    // Mouse sensitivity is already applied in FPSCamera, but gamepad needs zoom multiplier here
    const zoomMult = this.fpsCamera.getSensitivityMultiplier();
    let lookDeltaX: number;
    let lookDeltaY: number;
    if (this.activeDevice === 'gamepad' && gpActions) {
      lookDeltaX = (gpActions.lookDeltaX ?? 0) * zoomMult;
      lookDeltaY = (gpActions.lookDeltaY ?? 0) * zoomMult;
    } else {
      lookDeltaX = mouseDeltas.x;
      lookDeltaY = mouseDeltas.y;
    }

    // ── Merge booleans (OR from both devices) ────────────────────────
    const jump = (kbActions.jump ?? false) || (gpActions?.jump ?? false);
    const sprint = (kbActions.sprint ?? false) || (gpActions?.sprint ?? false);

    // Crouch: either device's toggle state (sprint/jump cancels crouch)
    const crouch = (this.keyboard.isCrouching() || this.gamepad.isCrouching()) && !sprint && !jump;

    // Shoot: mouse left button OR gamepad R2 trigger
    const shoot = (kbActions.shoot ?? false) || (gpActions?.shoot ?? false);

    // Reload: either device
    const reload = (kbActions.reload ?? false) || (gpActions?.reload ?? false);

    // Weapon slot: prefer whichever device requested a switch (-1 = no switch)
    const kbSlot = kbActions.weaponSlot ?? -1;
    const gpSlot = gpActions?.weaponSlot ?? -1;
    const weaponSlot = gpSlot >= 0 ? gpSlot : kbSlot;

    return {
      moveX,
      moveZ,
      lookDeltaX,
      lookDeltaY,
      jump,
      sprint,
      crouch,
      shoot,
      reload,
      weaponSlot,
    };
  }

  /** Get the currently active input device. */
  getActiveDevice(): ActiveDevice {
    return this.activeDevice;
  }

  /** Whether the player is holding the aim/zoom button (right click or L2). */
  isAiming(): boolean {
    return this.keyboard.isAiming() || this.gamepad.isAiming();
  }

  /** Reset crouch state (called on respawn). */
  resetCrouch(): void {
    this.keyboard.resetCrouch();
    this.gamepad.resetCrouch();
  }

  /** Check if gamepad Cross (X) is pressed (for pointer lock request). */
  isGamepadCrossPressed(): boolean {
    return this.gamepad.isCrossPressed();
  }
}
