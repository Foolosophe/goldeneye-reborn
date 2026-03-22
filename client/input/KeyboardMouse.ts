import type { InputActions } from '@shared/types.js';

/**
 * Handles keyboard input. Tracks pressed keys and maps them
 * to unified input actions. Mouse look is handled by FPSCamera.
 */
export class KeyboardMouseHandler {
  private keys = new Set<string>();
  private crouching = false;
  private jumpConsumed = false;
  private reloadRequested = false;
  private weaponSlotRequested = -1;
  private leftMouseDown = false;
  private rightMouseDown = false;
  private currentWeaponSlot = 0;

  constructor() {
    document.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.button === 0) this.leftMouseDown = true;
      if (e.button === 2) this.rightMouseDown = true;
    });
    document.addEventListener('mouseup', (e: MouseEvent) => {
      if (e.button === 0) this.leftMouseDown = false;
      if (e.button === 2) this.rightMouseDown = false;
    });
    document.addEventListener('contextmenu', (e: Event) => {
      e.preventDefault();
    });

    // Mouse wheel weapon cycling
    document.addEventListener('wheel', (e: WheelEvent) => {
      if (e.deltaY > 0) {
        this.currentWeaponSlot = (this.currentWeaponSlot + 1) % 4;
      } else if (e.deltaY < 0) {
        this.currentWeaponSlot = (this.currentWeaponSlot + 3) % 4;
      }
      this.weaponSlotRequested = this.currentWeaponSlot;
    });

    document.addEventListener('keydown', (e: KeyboardEvent) => {
      this.keys.add(e.code);

      // Crouch toggle
      if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
        this.crouching = !this.crouching;
      }

      // Reload (R key)
      if (e.code === 'KeyR') {
        this.reloadRequested = true;
      }

      // Weapon switch (1-4 keys)
      if (e.code === 'Digit1') { this.currentWeaponSlot = 0; this.weaponSlotRequested = 0; }
      if (e.code === 'Digit2') { this.currentWeaponSlot = 1; this.weaponSlotRequested = 1; }
      if (e.code === 'Digit3') { this.currentWeaponSlot = 2; this.weaponSlotRequested = 2; }
      if (e.code === 'Digit4') { this.currentWeaponSlot = 3; this.weaponSlotRequested = 3; }
    });

    document.addEventListener('keyup', (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    });
  }

  /**
   * Poll current keyboard state and return input actions.
   * Look deltas are NOT included here — they come from FPSCamera.
   */
  poll(): Partial<InputActions> {
    // Movement axes
    let moveX = 0;
    let moveZ = 0;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

    // Sprint (cancels crouch)
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    if (sprint) this.crouching = false;

    // Jump (edge-triggered: true only on the frame Space is first pressed)
    const spaceDown = this.keys.has('Space');
    let jump = false;
    if (spaceDown && !this.jumpConsumed) {
      jump = true;
      this.jumpConsumed = true;
    }
    if (!spaceDown) {
      this.jumpConsumed = false;
    }

    // Reload (edge-triggered)
    const reload = this.reloadRequested;
    this.reloadRequested = false;

    // Weapon slot (edge-triggered)
    const weaponSlot = this.weaponSlotRequested;
    this.weaponSlotRequested = -1;

    return {
      moveX,
      moveZ,
      jump,
      sprint,
      crouch: false,
      shoot: this.leftMouseDown,
      reload,
      weaponSlot,
    };
  }

  /** Returns true once per crouch toggle, then resets. */
  isCrouching(): boolean {
    return this.crouching;
  }

  /** Reset crouch state (called on respawn). */
  resetCrouch(): void {
    this.crouching = false;
  }

  /** Whether right mouse button is held (ADS/zoom). */
  isAiming(): boolean {
    return this.rightMouseDown;
  }

  /** Check if any key is currently pressed (for device detection). */
  isActive(): boolean {
    return this.keys.size > 0;
  }
}
