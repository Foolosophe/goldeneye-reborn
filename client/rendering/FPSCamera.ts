import * as THREE from 'three';
import {
  CAMERA_HEIGHT,
  CROUCH_CAMERA_HEIGHT,
  MOUSE_SENSITIVITY,
  RECOIL_KICK,
  RECOIL_RECOVERY_SPEED,
  SCREEN_SHAKE_INTENSITY,
  SCREEN_SHAKE_DURATION,
  DEFAULT_FOV,
  ZOOM_SPEED,
  ZOOM_SENSITIVITY_MULTIPLIER,
} from '@shared/constants.js';

/**
 * First-person camera with Pointer Lock support.
 * Accumulates mouse deltas between frames for the input system.
 */
export class FPSCamera {
  readonly camera: THREE.PerspectiveCamera;
  private locked = false;
  private accumulatedDeltaX = 0;
  private accumulatedDeltaY = 0;
  private yaw = 0;
  private pitch = 0;
  private recoilOffset = 0;
  private shakeTimer = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;
  private currentCameraHeight = CAMERA_HEIGHT;
  private targetCameraHeight = CAMERA_HEIGHT;
  private currentFov = DEFAULT_FOV;
  private targetFov = DEFAULT_FOV;
  private _isZoomed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.camera = new THREE.PerspectiveCamera(
      DEFAULT_FOV,
      window.innerWidth / window.innerHeight,
      0.1,
      100,
    );
    this.camera.position.set(0, CAMERA_HEIGHT, 0);

    this.setupPointerLock(canvas);
    this.setupMouseListener();
    this.setupResize();
  }

  /** Whether the pointer is currently locked. */
  isLocked(): boolean {
    return this.locked;
  }

  /**
   * Get accumulated mouse deltas since the last call, then reset them.
   * Returns values in radians suitable for direct use as look deltas.
   */
  getLookDeltas(): { x: number; y: number } {
    const deltas = {
      x: this.accumulatedDeltaX,
      y: this.accumulatedDeltaY,
    };
    this.accumulatedDeltaX = 0;
    this.accumulatedDeltaY = 0;
    return deltas;
  }

  /** Set camera position (from prediction). Y offset is added for current camera height. */
  setPosition(x: number, y: number, z: number): void {
    this.camera.position.set(x, y + this.currentCameraHeight, z);
  }

  /** Set whether the player is crouching (smoothly transitions camera height). */
  setCrouching(crouching: boolean): void {
    this.targetCameraHeight = crouching ? CROUCH_CAMERA_HEIGHT : CAMERA_HEIGHT;
  }

  /** Apply authoritative rotation from server/prediction. */
  applyRotation(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = pitch;
    this.updateCameraRotation();
  }

  /** Set zoom state. Pass the target FOV (from weapon def) or DEFAULT_FOV to unzoom. */
  setZoom(zoomed: boolean, zoomFov: number): void {
    this._isZoomed = zoomed;
    this.targetFov = zoomed ? zoomFov : DEFAULT_FOV;
  }

  /** Whether the camera is currently zoomed. */
  isZoomed(): boolean {
    return this._isZoomed;
  }

  /** Get the current sensitivity multiplier (reduced when zoomed). */
  getSensitivityMultiplier(): number {
    return this._isZoomed ? ZOOM_SENSITIVITY_MULTIPLIER : 1.0;
  }

  /** Apply recoil kick (called when firing). */
  addRecoil(): void {
    this.recoilOffset += RECOIL_KICK;
  }

  /** Trigger screen shake (called when receiving damage). */
  addShake(): void {
    this.shakeTimer = SCREEN_SHAKE_DURATION;
  }

  /** Update recoil recovery and screen shake. Call once per frame. */
  updateEffects(dt: number): void {
    // Smooth crouch camera transition (lerp at 12x/s for snappy feel)
    const lerpSpeed = 12 * dt;
    this.currentCameraHeight += (this.targetCameraHeight - this.currentCameraHeight) * Math.min(lerpSpeed, 1);

    // Smooth FOV transition for zoom
    if (Math.abs(this.currentFov - this.targetFov) > 0.1) {
      const fovStep = ZOOM_SPEED * dt;
      if (this.currentFov < this.targetFov) {
        this.currentFov = Math.min(this.currentFov + fovStep, this.targetFov);
      } else {
        this.currentFov = Math.max(this.currentFov - fovStep, this.targetFov);
      }
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    // Recover recoil smoothly
    if (this.recoilOffset > 0) {
      this.recoilOffset = Math.max(0, this.recoilOffset - RECOIL_RECOVERY_SPEED * dt);
    }

    // Screen shake
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      const t = this.shakeTimer / SCREEN_SHAKE_DURATION;
      this.shakeOffsetX = (Math.random() - 0.5) * 2 * SCREEN_SHAKE_INTENSITY * t;
      this.shakeOffsetY = (Math.random() - 0.5) * 2 * SCREEN_SHAKE_INTENSITY * t;
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }

    this.updateCameraRotation();
  }

  // ── Private ──────────────────────────────────────────────────────

  private setupPointerLock(canvas: HTMLCanvasElement): void {
    const requestLock = (): void => {
      if (!this.locked) {
        void canvas.requestPointerLock();
      }
    };

    // Click to start
    canvas.addEventListener('click', requestLock);

    // Keyboard: Space or Enter to start (for gamepad users who can't click)
    document.addEventListener('keydown', (e: KeyboardEvent) => {
      if ((e.code === 'Space' || e.code === 'Enter') && !this.locked) {
        e.preventDefault();
        requestLock();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas.parentElement?.querySelector('canvas')
        || document.pointerLockElement === canvas;

      const clickToPlay = document.getElementById('click-to-play');
      const crosshair = document.getElementById('crosshair');
      if (clickToPlay) clickToPlay.style.display = this.locked ? 'none' : 'block';
      if (crosshair) crosshair.style.display = this.locked ? 'block' : 'none';
    });
  }

  private setupMouseListener(): void {
    document.addEventListener('mousemove', (e: MouseEvent) => {
      if (!this.locked) return;

      const sens = MOUSE_SENSITIVITY * this.getSensitivityMultiplier();
      this.accumulatedDeltaX += e.movementX * sens;
      this.accumulatedDeltaY += -e.movementY * sens;
    });
  }

  private setupResize(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
    });
  }

  private updateCameraRotation(): void {
    // Reset rotation then apply yaw (Y) and pitch (X) with recoil + shake
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = -this.yaw + this.shakeOffsetX;
    this.camera.rotation.x = this.pitch + this.recoilOffset + this.shakeOffsetY;
  }
}
