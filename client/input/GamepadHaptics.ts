import {
  VIBRATION_SHOOT,
  VIBRATION_DAMAGE,
  VIBRATION_KILL,
  VIBRATION_HEADSHOT,
  VIBRATION_DEATH,
} from '@shared/constants.js';

/**
 * Manages gamepad vibration/haptic feedback for combat events.
 * Falls back silently on browsers or gamepads that don't support vibration.
 */
export class GamepadHaptics {
  /** Trigger a dual-rumble vibration on the first connected gamepad. */
  private vibrate(duration: number, weak: number, strong: number): void {
    const gamepads = navigator.getGamepads();
    const gp = gamepads[0] ?? gamepads[1] ?? gamepads[2] ?? gamepads[3];
    if (!gp) return;

    // Modern Gamepad API: vibrationActuator
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const actuator = (gp as any).vibrationActuator;
    if (actuator?.playEffect) {
      void actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration,
        weakMagnitude: weak,
        strongMagnitude: strong,
      });
    }
  }

  /** Brief pulse when firing a weapon. */
  onShoot(): void {
    this.vibrate(40, VIBRATION_SHOOT * 0.6, VIBRATION_SHOOT);
  }

  /** Medium rumble when taking damage. */
  onDamage(): void {
    this.vibrate(100, VIBRATION_DAMAGE * 0.6, VIBRATION_DAMAGE);
  }

  /** Sharp double-tap for landing a headshot. */
  onHeadshot(): void {
    this.vibrate(50, VIBRATION_HEADSHOT * 0.5, VIBRATION_HEADSHOT);
    setTimeout(() => {
      this.vibrate(50, VIBRATION_HEADSHOT * 0.5, VIBRATION_HEADSHOT);
    }, 80);
  }

  /** Strong pulse for getting a kill. */
  onKill(): void {
    this.vibrate(150, VIBRATION_KILL * 0.5, VIBRATION_KILL);
  }

  /** Heavy rumble on death. */
  onDeath(): void {
    this.vibrate(200, VIBRATION_DEATH * 0.7, VIBRATION_DEATH);
  }
}
