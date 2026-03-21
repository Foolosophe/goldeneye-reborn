import * as THREE from 'three';
import type { WeaponDef } from '@shared/weapons.js';
import { getWeapon, DEFAULT_WEAPON } from '@shared/weapons.js';

/** How long an impact marker stays visible (seconds). */
const IMPACT_LIFETIME = 2.0;

/** Impact marker visual. */
interface ImpactMarker {
  mesh: THREE.Mesh;
  age: number;
}

/**
 * Local shooting system.
 * Raycasts from the camera on click, creates impact decals on walls.
 * Respects per-weapon fire rate and automatic/semi-auto mode.
 */
export class ShootingSystem {
  private scene: THREE.Scene;
  private raycaster: THREE.Raycaster;
  private mouseDown = false;
  private triggerDown = false;
  private cooldown = 0;
  private impacts: ImpactMarker[] = [];
  private impactGeometry: THREE.CircleGeometry;
  private impactMaterial: THREE.MeshBasicMaterial;
  private flashOverlay: HTMLElement | null = null;
  private currentWeapon: WeaponDef = getWeapon(DEFAULT_WEAPON);
  private hasFiredThisPress = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = this.currentWeapon.range;

    this.impactGeometry = new THREE.CircleGeometry(0.05, 8);
    this.impactMaterial = new THREE.MeshBasicMaterial({
      color: 0xffcc00,
      side: THREE.DoubleSide,
    });

    this.setupListeners();
  }

  /** Update the current weapon (called when server confirms weapon switch). */
  setWeapon(weaponId: string): void {
    this.currentWeapon = getWeapon(weaponId);
    this.raycaster.far = this.currentWeapon.range;
    this.hasFiredThisPress = false;
  }

  /** Get the current weapon definition. */
  getWeapon(): WeaponDef {
    return this.currentWeapon;
  }

  /** Set whether the gamepad trigger is held (called from main loop). */
  setTriggerDown(shooting: boolean): void {
    if (!shooting) {
      this.hasFiredThisPress = false;
    }
    this.triggerDown = shooting;
  }

  /** Update shooting: process cooldown, fire if clicking/triggering, age impacts. Returns true if a shot was fired. */
  update(dt: number, camera: THREE.PerspectiveCamera): boolean {
    // Reduce cooldown
    this.cooldown = Math.max(0, this.cooldown - dt);

    let fired = false;
    const wantsToFire = this.mouseDown || this.triggerDown;

    // Semi-auto: only fire once per press. Automatic: fire while held.
    if (wantsToFire && this.cooldown <= 0) {
      if (this.currentWeapon.automatic || !this.hasFiredThisPress) {
        this.fire(camera);
        this.cooldown = this.currentWeapon.fireRate;
        this.hasFiredThisPress = true;
        fired = true;
      }
    }

    // Age and remove old impacts
    this.updateImpacts(dt);
    return fired;
  }

  // ── Private ──────────────────────────────────────────────────────

  private setupListeners(): void {
    document.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.button === 0) this.mouseDown = true;
    });

    document.addEventListener('mouseup', (e: MouseEvent) => {
      if (e.button === 0) {
        this.mouseDown = false;
        this.hasFiredThisPress = false;
      }
    });
  }

  private fire(camera: THREE.PerspectiveCamera): void {
    // Raycast from center of screen
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);

    const intersects = this.raycaster.intersectObjects(this.scene.children, false);
    if (intersects.length === 0) return;

    const hit = intersects[0]!;
    if (!hit.face) return;

    // Create impact marker at hit point
    const marker = new THREE.Mesh(this.impactGeometry, this.impactMaterial);
    marker.position.copy(hit.point);

    // Orient marker to face along the surface normal
    marker.lookAt(hit.point.clone().add(hit.face.normal));

    // Offset slightly from surface to prevent z-fighting
    marker.position.add(hit.face.normal.clone().multiplyScalar(0.005));

    this.scene.add(marker);
    this.impacts.push({ mesh: marker, age: 0 });

    // Muzzle flash effect (brief point light)
    this.createMuzzleFlash(camera);
  }

  private createMuzzleFlash(camera: THREE.PerspectiveCamera): void {
    // 3D point light for environment illumination
    const flash = new THREE.PointLight(0xffaa00, 4, 8);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    flash.position.copy(camera.position).add(dir.multiplyScalar(0.5));
    this.scene.add(flash);

    // 2D screen flash overlay (simulates muzzle flash on screen)
    this.showFlashOverlay();

    // Remove 3D light after 50ms
    setTimeout(() => {
      this.scene.remove(flash);
      flash.dispose();
    }, 50);
  }

  private showFlashOverlay(): void {
    if (!this.flashOverlay) {
      this.flashOverlay = document.createElement('div');
      this.flashOverlay.id = 'muzzle-flash-overlay';
      this.flashOverlay.style.cssText = `
        position: fixed; bottom: 10%; left: 50%; transform: translateX(-50%);
        width: 80px; height: 80px; border-radius: 50%;
        background: radial-gradient(circle, rgba(255,200,50,0.9) 0%, rgba(255,120,0,0.6) 40%, transparent 70%);
        pointer-events: none; z-index: 100; opacity: 0;
        transition: opacity 0.03s;
      `;
      document.body.appendChild(this.flashOverlay);
    }
    this.flashOverlay.style.opacity = '1';
    setTimeout(() => {
      if (this.flashOverlay) this.flashOverlay.style.opacity = '0';
    }, 40);
  }

  private updateImpacts(dt: number): void {
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const impact = this.impacts[i]!;
      impact.age += dt;

      if (impact.age >= IMPACT_LIFETIME) {
        // Fade out in the last 0.5 seconds
        this.scene.remove(impact.mesh);
        impact.mesh.geometry.dispose();
        this.impacts.splice(i, 1);
      } else if (impact.age > IMPACT_LIFETIME - 0.5) {
        // Fade opacity
        const fade = (IMPACT_LIFETIME - impact.age) / 0.5;
        (impact.mesh.material as THREE.MeshBasicMaterial).opacity = fade;
        (impact.mesh.material as THREE.MeshBasicMaterial).transparent = true;
      }
    }
  }
}
