import {
  GAMEPAD_DEADZONE,
  GAMEPAD_SENSITIVITY_X,
  GAMEPAD_SENSITIVITY_Y,
} from '@shared/constants.js';
import type { InputActions } from '@shared/types.js';

/**
 * Handles gamepad input via the Gamepad API.
 * Reads stick axes and buttons, applies deadzone and sensitivity curves.
 */
export class GamepadHandler {
  private crouching = false;
  private crouchButtonWasPressed = false;
  private jumpButtonWasPressed = false;
  private jumpFramesLeft = 0;
  private sprinting = false;
  private sprintButtonWasPressed = false;
  private reloadButtonWasPressed = false;
  private dpadLeftWasPressed = false;
  private dpadRightWasPressed = false;
  private currentWeaponSlot = 0;

  /**
   * Poll the first connected gamepad and return input actions.
   * @param dt - Frame delta time in seconds (used to scale look sensitivity)
   */
  poll(dt: number): Partial<InputActions> | null {
    const gamepads = navigator.getGamepads();
    const gp = gamepads[0] ?? gamepads[1] ?? gamepads[2] ?? gamepads[3];
    if (!gp) return null;

    // ── Sticks ─────────────────────────────────────────────────────
    const leftX = applyDeadzone(gp.axes[0] ?? 0);
    const leftY = applyDeadzone(gp.axes[1] ?? 0);
    const rightY = applyDeadzone(gp.axes[3] ?? 0);

    // Movement: left stick = full movement (forward/back + strafe)
    const moveZ = -leftY;

    // C-buttons: Square (2) = strafe left, Circle (1) = strafe right
    const strafeLeft = gp.buttons[2]?.pressed ?? false;
    const strafeRight = gp.buttons[1]?.pressed ?? false;
    const cButtonActive = strafeLeft || strafeRight;

    // Strafe: stick X + C-buttons (C-buttons give sprint-speed strafe)
    const C_STRAFE_BOOST = 2.0;
    let moveX = leftX;
    if (strafeLeft) moveX -= C_STRAFE_BOOST;
    if (strafeRight) moveX += C_STRAFE_BOOST;
    moveX = Math.max(-C_STRAFE_BOOST, Math.min(C_STRAFE_BOOST, moveX));

    // When C-button held, stick X adds fast rotation (quick cornering + circle-strafe)
    const C_TURN_FACTOR = 1.5;
    const stickTurn = cButtonActive ? applyCurve(leftX) * GAMEPAD_SENSITIVITY_X * C_TURN_FACTOR * dt : 0;

    // Look: right stick + stick turn bonus
    const rightX = applyDeadzone(gp.axes[2] ?? 0);
    const lookDeltaX = applyCurve(rightX) * GAMEPAD_SENSITIVITY_X * dt + stickTurn;
    const lookDeltaY = -applyCurve(rightY) * GAMEPAD_SENSITIVITY_Y * dt;

    // ── Buttons ────────────────────────────────────────────────────
    // Cross (index 0) = jump (edge-triggered, held for a few frames to avoid missed input)
    const jumpButton = gp.buttons[0]?.pressed ?? false;
    if (jumpButton && !this.jumpButtonWasPressed) {
      this.jumpFramesLeft = 4; // Hold jump flag for 4 frames so it doesn't get lost
    }
    this.jumpButtonWasPressed = jumpButton;

    let jump = false;
    if (this.jumpFramesLeft > 0) {
      jump = true;
      this.jumpFramesLeft--;
    }

    // D-pad Down (index 13) = crouch (toggle, edge-triggered)
    const crouchButton = gp.buttons[13]?.pressed ?? false;
    if (crouchButton && !this.crouchButtonWasPressed) {
      this.crouching = !this.crouching;
    }
    this.crouchButtonWasPressed = crouchButton;

    // L3 (index 10) = sprint (toggle: tap to activate, stops when player stops moving)
    const sprintButton = gp.buttons[10]?.pressed ?? false;
    if (sprintButton && !this.sprintButtonWasPressed) {
      this.sprinting = !this.sprinting;
    }
    this.sprintButtonWasPressed = sprintButton;

    // Auto-disable sprint when not moving
    const isMoving = Math.abs(moveX) > 0.01 || Math.abs(moveZ) > 0.01;
    if (!isMoving) {
      this.sprinting = false;
    }
    const sprint = this.sprinting;

    // R2 (index 7) = shoot (held)
    const shoot = gp.buttons[7]?.pressed ?? false;

    // Triangle (index 3) = reload (edge-triggered)
    const reloadButton = gp.buttons[3]?.pressed ?? false;
    let reload = false;
    if (reloadButton && !this.reloadButtonWasPressed) {
      reload = true;
    }
    this.reloadButtonWasPressed = reloadButton;

    // D-pad Left (index 14) / Right (index 15) = weapon switch (edge-triggered)
    const dpadLeft = gp.buttons[14]?.pressed ?? false;
    const dpadRight = gp.buttons[15]?.pressed ?? false;
    let weaponSlot = -1;

    if (dpadLeft && !this.dpadLeftWasPressed) {
      this.currentWeaponSlot = (this.currentWeaponSlot + 3) % 4; // Wrap backwards
      weaponSlot = this.currentWeaponSlot;
    }
    if (dpadRight && !this.dpadRightWasPressed) {
      this.currentWeaponSlot = (this.currentWeaponSlot + 1) % 4; // Wrap forwards
      weaponSlot = this.currentWeaponSlot;
    }
    this.dpadLeftWasPressed = dpadLeft;
    this.dpadRightWasPressed = dpadRight;

    return {
      moveX,
      moveZ,
      lookDeltaX,
      lookDeltaY,
      jump,
      sprint,
      crouch: false,
      shoot,
      reload,
      weaponSlot,
    };
  }

  /** Whether L2 is held (ADS/zoom). */
  isAiming(): boolean {
    const gamepads = navigator.getGamepads();
    const gp = gamepads[0] ?? gamepads[1] ?? gamepads[2] ?? gamepads[3];
    if (!gp) return false;
    return gp.buttons[6]?.pressed ?? false;
  }

  /** Whether the gamepad crouch toggle is active. */
  isCrouching(): boolean {
    return this.crouching;
  }

  /** Reset crouch state (called on respawn). */
  resetCrouch(): void {
    this.crouching = false;
  }

  /** Check if Cross (X) button is currently pressed (for pointer lock trigger). */
  isCrossPressed(): boolean {
    const gamepads = navigator.getGamepads();
    const gp = gamepads[0] ?? gamepads[1] ?? gamepads[2] ?? gamepads[3];
    if (!gp) return false;
    return gp.buttons[0]?.pressed ?? false;
  }

  /** Check if any gamepad input is non-zero (for device detection). */
  isActive(): boolean {
    const gamepads = navigator.getGamepads();
    const gp = gamepads[0] ?? gamepads[1] ?? gamepads[2] ?? gamepads[3];
    if (!gp) return false;

    for (const axis of gp.axes) {
      if (Math.abs(axis) > GAMEPAD_DEADZONE) return true;
    }
    for (const button of gp.buttons) {
      if (button.pressed) return true;
    }
    return false;
  }
}

/** Apply deadzone: values below threshold become 0, remainder remapped to 0-1. */
function applyDeadzone(value: number): number {
  if (Math.abs(value) < GAMEPAD_DEADZONE) return 0;
  const sign = Math.sign(value);
  const remapped = (Math.abs(value) - GAMEPAD_DEADZONE) / (1 - GAMEPAD_DEADZONE);
  return sign * remapped;
}

/** Exponential sensitivity curve: slow for micro-adjustments, fast for large moves. */
function applyCurve(value: number): number {
  return Math.sign(value) * Math.pow(Math.abs(value), 2.0);
}
