import * as THREE from 'three';
import { MAP_WIDTH, MAP_LENGTH, WALL_HEIGHT, PLAYER_HEIGHT, CROUCH_HEIGHT } from '@shared/constants.js';

/** Player cube colors (cycled through for each remote player). */
const PLAYER_COLORS = [0xe74c3c, 0x3498db, 0x2ecc71, 0xf39c12, 0x9b59b6, 0x1abc9c, 0xe67e22, 0xecf0f1];

/**
 * Manages the Three.js scene: renderer, lighting, blockout geometry,
 * and player mesh management.
 */
export class SceneManager {
  readonly scene: THREE.Scene;
  readonly renderer: THREE.WebGLRenderer;
  private playerMeshes: Map<string, THREE.Mesh> = new Map();
  private pickupMeshes: Map<number, THREE.Group> = new Map();
  private pickupBasePositions: Map<number, { x: number; z: number }> = new Map();
  private colorIndex = 0;

  constructor() {
    // ── Renderer ────────────────────────────────────────────────────
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 2.0;
    document.body.appendChild(this.renderer.domElement);

    // ── Scene ───────────────────────────────────────────────────────
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a1a2e);
    this.scene.fog = new THREE.FogExp2(0x1a1a2e, 0.012);

    this.createLighting();
    this.createBlockout();

    // ── Resize handler ──────────────────────────────────────────────
    window.addEventListener('resize', () => this.onResize());
  }

  /** Get the renderer's DOM element for pointer lock. */
  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /** Add a colored cube mesh for a remote player. */
  addPlayerMesh(id: string): THREE.Mesh {
    const color = PLAYER_COLORS[this.colorIndex % PLAYER_COLORS.length]!;
    this.colorIndex++;

    const geometry = new THREE.BoxGeometry(0.5, PLAYER_HEIGHT, 0.5);
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.6,
      metalness: 0.2,
    });
    const mesh = new THREE.Mesh(geometry, material);


    this.scene.add(mesh);
    this.playerMeshes.set(id, mesh);
    return mesh;
  }

  /** Check if a player mesh exists. */
  hasPlayerMesh(id: string): boolean {
    return this.playerMeshes.has(id);
  }

  /** Update a remote player's mesh position, rotation, and crouch state. */
  updatePlayerMesh(id: string, x: number, y: number, z: number, yaw: number, crouching = false): void {
    const mesh = this.playerMeshes.get(id);
    if (mesh) {
      const height = crouching ? CROUCH_HEIGHT : PLAYER_HEIGHT;
      mesh.position.set(x, y + height / 2, z);
      mesh.scale.y = height / PLAYER_HEIGHT;
      mesh.rotation.y = -yaw;
    }
  }

  /** Show or hide a player mesh (for death/respawn). */
  setPlayerMeshVisible(id: string, visible: boolean): void {
    const mesh = this.playerMeshes.get(id);
    if (mesh) {
      mesh.visible = visible;
    }
  }

  /** Remove a player's mesh from the scene. */
  removePlayerMesh(id: string): void {
    const mesh = this.playerMeshes.get(id);
    if (mesh) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.MeshStandardMaterial).dispose();
      this.playerMeshes.delete(id);
    }
  }

  /** Add or update a pickup mesh on the map. */
  setPickup(id: number, x: number, _y: number, z: number, active: boolean): void {
    let group = this.pickupMeshes.get(id);
    if (!group) {
      group = this.createPickupMesh();
      this.scene.add(group);
      this.pickupMeshes.set(id, group);
    }
    this.pickupBasePositions.set(id, { x, z });
    group.position.set(x, 0.6, z);
    group.visible = active;
  }

  /** Remove a pickup mesh. */
  removePickup(id: number): void {
    const group = this.pickupMeshes.get(id);
    if (group) {
      this.scene.remove(group);
      this.pickupMeshes.delete(id);
    }
  }

  /** Animate pickup meshes (floating + rotation). */
  updatePickups(dt: number): void {
    const time = performance.now() * 0.001;
    for (const [id, group] of this.pickupMeshes.entries()) {
      if (!group.visible) continue;
      group.rotation.y += dt * 1.5;
      const base = this.pickupBasePositions.get(id);
      if (base) {
        group.position.x = base.x;
        group.position.z = base.z;
      }
      group.position.y = 0.6 + Math.sin(time * 2) * 0.15;
    }
  }

  /** Create a floating armor pickup mesh (bright glowing shield). */
  private createPickupMesh(): THREE.Group {
    const group = new THREE.Group();

    // Shield body — bright cyan, large enough to spot easily
    const shieldGeo = new THREE.BoxGeometry(0.8, 0.8, 0.2);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x00ffff,
      roughness: 0.2,
      metalness: 0.8,
      emissive: 0x00ffff,
      emissiveIntensity: 0.8,
    });
    const shield = new THREE.Mesh(shieldGeo, shieldMat);
    group.add(shield);

    // Outer ring to make it more distinctive
    const ringGeo = new THREE.TorusGeometry(0.6, 0.05, 8, 24);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x00ffff,
      emissive: 0x00ffff,
      emissiveIntensity: 1.0,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    // Strong glow light visible from far away
    const glow = new THREE.PointLight(0x00ffff, 3, 10);
    glow.position.set(0, 0.5, 0);
    group.add(glow);

    return group;
  }

  /** Render the scene with the given camera. */
  render(camera: THREE.PerspectiveCamera): void {
    this.renderer.render(this.scene, camera);
  }

  // ── Private ──────────────────────────────────────────────────────

  private createLighting(): void {
    // Hemisphere light for overall base visibility
    const hemi = new THREE.HemisphereLight(0xccccdd, 0x666655, 1.0);
    this.scene.add(hemi);

    // Strong ambient so nothing is ever pitch black
    const ambient = new THREE.AmbientLight(0x888899, 1.2);
    this.scene.add(ambient);

    // Ceiling lights — distributed across the x4 map
    const lightPositions: [number, number][] = [
      // North zone
      [-18, -40], [0, -40], [16, -40],
      [-10, -30], [4, -30],
      // Central zone
      [-16, -16], [0, -12], [8, -12], [18, -14],
      // Mid corridor
      [-18, 4], [-6, 4], [6, 4], [16, 6],
      // Main hall
      [-20, 18], [-4, 18], [8, 18], [19, 24],
      // South zone
      [-14, 30], [4, 28], [18, 34],
      [-16, 42], [0, 42], [16, 42],
    ];
    for (const [x, z] of lightPositions) {
      const light = new THREE.PointLight(0xffeedd, 3, 25);
      light.position.set(x, WALL_HEIGHT - 0.3, z);
      this.scene.add(light);
    }

    // Red accent lights
    const redLight1 = new THREE.PointLight(0xff2200, 1.5, 15);
    redLight1.position.set(0, 1.5, -12);
    this.scene.add(redLight1);

    const redLight2 = new THREE.PointLight(0xff2200, 1.5, 15);
    redLight2.position.set(-18, 1.5, 44);
    this.scene.add(redLight2);
  }

  private createBlockout(): void {
    const H = WALL_HEIGHT;
    const HH = H / 2;
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.9, metalness: 0.1 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.8, metalness: 0.2 });
    const wallMat2 = new THREE.MeshStandardMaterial({ color: 0x555566, roughness: 0.7, metalness: 0.3 });
    const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.95, metalness: 0.05 });
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x6b5b3a, roughness: 0.7, metalness: 0.1 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x5a5a6a, roughness: 0.6, metalness: 0.4 });
    const platformMat = new THREE.MeshStandardMaterial({ color: 0x4a4a5a, roughness: 0.8, metalness: 0.3 });

    // Floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(MAP_WIDTH, MAP_LENGTH), floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // Ceiling
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(MAP_WIDTH, MAP_LENGTH), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = H;
    this.scene.add(ceiling);

    // ═══ OUTER WALLS ═══
    this.addWall(0.3, H, MAP_LENGTH, -24, HH, 0, wallMat);
    this.addWall(0.3, H, MAP_LENGTH, 24, HH, 0, wallMat);
    this.addWall(MAP_WIDTH, H, 0.3, 0, HH, -48, wallMat);
    this.addWall(MAP_WIDTH, H, 0.3, 0, HH, 48, wallMat);

    // ═══ NORTH ZONE ═══
    this.addWall(12, H, 0.2, -18, HH, -34, wallMat2);        // W1: Armory south
    this.addWall(0.2, H, 6, -12, HH, -44, wallMat2);         // W2a: Armory east (top)
    this.addWall(0.2, H, 3, -12, HH, -36, wallMat2);         // W2b: Armory east (bottom)
    this.addWall(0.2, H, 6, 10, HH, -44, wallMat2);          // W3a: Server west (top)
    this.addWall(0.2, H, 3, 10, HH, -36, wallMat2);          // W3b: Server west (bottom)
    this.addWall(14, H, 0.2, 17, HH, -34, wallMat2);         // W4: Server south
    this.addWall(0.2, H, 12, -20, HH, -28, wallMat2);        // W5: North hall alcove

    // ═══ CENTRAL ATRIUM ═══
    this.addWall(6, H, 0.2, -6, HH, -22, wallMat2);          // W6: North wall left
    this.addWall(6, H, 0.2, 7, HH, -22, wallMat2);           // W7: North wall right
    this.addWall(0.2, H, 6, -10, HH, -19, wallMat2);         // W8a: West wall (top)
    this.addWall(0.2, H, 10, -10, HH, -7, wallMat2);         // W8b: West wall (bottom)
    this.addWall(0.2, H, 16, 10, HH, -14, wallMat2);         // W9: East wall
    this.addWall(6, H, 0.2, -6, HH, -2, wallMat2);           // W10: South wall left
    this.addWall(6, H, 0.2, 6, HH, -2, wallMat2);            // W11: South wall right

    // ═══ ELEVATED PLATFORM ═══
    this.addWall(4, H, 0.2, 12, HH, -14, wallMat2);          // Platform south wall
    this.addWall(4, H, 0.2, 12, HH, -22, wallMat2);          // Platform north wall
    this.addWall(4, 1.0, 8, 12, 0.5, -18, platformMat);      // Platform body

    // ═══ EAST LAB ═══
    this.addWall(0.2, H, 16, 22, HH, -14, wallMat2);         // W14: East partition
    this.addWall(6, H, 0.2, 17, HH, -6, wallMat2);           // W15a: South wall left
    this.addWall(2, H, 0.2, 23, HH, -6, wallMat2);           // W15b: South wall right

    // ═══ MID ZONE ═══
    this.addWall(12, H, 0.2, -18, HH, 0, wallMat2);          // W16: Storage north
    this.addWall(0.2, H, 2, -12, HH, -1, wallMat2);          // W17a: Storage east (top)
    this.addWall(0.2, H, 6, -12, HH, 5, wallMat2);           // W17b: Storage east (bottom)
    this.addWall(0.2, H, 6, 10, HH, 3, wallMat2);            // W18a: Guard west (top)
    this.addWall(0.2, H, 1, 10, HH, 9.5, wallMat2);          // W18b: Guard west (bottom)
    this.addWall(16, H, 0.2, 16, HH, 10, wallMat2);          // W19: Guard south

    // ═══ MAIN HALL ═══
    this.addWall(0.2, H, 12, -16, HH, 18, wallMat2);         // W20: West alcove
    this.addWall(8, H, 0.2, -16, HH, 34, wallMat2);          // W21a: Gallery south (left)
    this.addWall(4, H, 0.2, -4, HH, 34, wallMat2);           // W21b: Gallery south (right)
    this.addWall(0.2, H, 8, 0, HH, 26, wallMat2);            // W22a: Pillar room west (top)
    this.addWall(0.2, H, 4, 0, HH, 32, wallMat2);            // W22b: Pillar room west (bottom)
    this.addWall(4, H, 0.2, 2, HH, 34, wallMat2);            // W23a: Pillar room south (left)
    this.addWall(2, H, 0.2, 7, HH, 34, wallMat2);            // W23b: Pillar room south (right)
    this.addWall(0.2, H, 6, 14, HH, 27, wallMat2);           // W24a: East wing (north)
    this.addWall(0.2, H, 10, 14, HH, 37, wallMat2);          // W24b: East wing (south)

    // ═══ SOUTH ZONE ═══
    this.addWall(0.2, H, 12, -22, HH, 40, wallMat2);         // Chapel west
    this.addWall(4, H, 0.2, -20, HH, 46, wallMat2);          // Chapel south (left)
    this.addWall(4, H, 0.2, -14, HH, 46, wallMat2);          // Chapel south (right)
    this.addWall(0.2, H, 8, 12, HH, 38, wallMat2);           // Armory2 west
    this.addWall(12, H, 0.2, 18, HH, 42, wallMat2);          // Armory2 south

    // Sniper perch
    this.addWall(6, 1.5, 4, 19, 0.75, 24, platformMat);

    // ═══ PILLARS ═══
    this.addWall(0.6, H, 0.6, -4, HH, -38, pillarMat);
    this.addWall(0.6, H, 0.6, 5, HH, -36, pillarMat);
    this.addWall(0.6, H, 0.6, 0, HH, -12, pillarMat);
    this.addWall(0.6, H, 0.6, -6, HH, 4, pillarMat);
    this.addWall(0.6, H, 0.6, 6, HH, 4, pillarMat);
    this.addWall(0.6, H, 0.6, 2, HH, 26, pillarMat);
    this.addWall(0.6, H, 0.6, 4, HH, 30, pillarMat);
    this.addWall(0.6, H, 0.6, -6, HH, 42, pillarMat);

    // ═══ CRATES ═══
    // Armory cluster
    this.addCrate(-21, -42, 1.0, 1.0, 1.0, crateMat);
    this.addCrate(-20, -43, 0.8, 0.8, 0.8, crateMat);
    this.addCrate(-21.5, -43, 0.6, 0.6, 0.6, crateMat);
    // North Hall
    this.addCrate(-5, -30, 1.0, 0.5, 0.6, crateMat);
    this.addCrate(4, -28, 0.8, 0.8, 0.8, crateMat);
    // Server Room
    this.addCrate(16, -42, 1.0, 1.0, 1.0, crateMat);
    this.addCrate(18, -38, 0.8, 0.8, 0.8, crateMat);
    // Central Atrium
    this.addCrate(-3, -12, 1.0, 1.0, 1.0, crateMat);
    this.addCrate(3, -14, 0.8, 0.7, 0.8, crateMat);
    // West Passage
    this.addCrate(-16, -16, 0.8, 0.5, 0.6, crateMat);
    // Storage Room
    this.addCrate(-18, 4, 1.0, 1.0, 1.0, crateMat);
    this.addCrate(-20, 5, 0.8, 0.8, 0.8, crateMat);
    this.addCrate(-16, 6, 0.6, 1.2, 0.6, crateMat);
    // Main Hall
    this.addCrate(-4, 18, 1.0, 0.8, 1.0, crateMat);
    this.addCrate(6, 20, 1.0, 0.5, 0.6, crateMat);
    // Gallery
    this.addCrate(-14, 30, 0.8, 0.8, 0.8, crateMat);
    this.addCrate(-10, 28, 1.0, 1.0, 1.0, crateMat);
    // East Wing
    this.addCrate(18, 32, 1.0, 1.0, 1.0, crateMat);
    this.addCrate(20, 36, 0.8, 0.8, 0.8, crateMat);
    // South Hall
    this.addCrate(4, 42, 1.0, 0.5, 0.6, crateMat);

    // ═══ BARRELS ═══
    this.addBarrel(-22, -38);
    this.addBarrel(20, -44);
    this.addBarrel(21, -43.5);
    this.addBarrel(-8, -12);
    this.addBarrel(8, -10);
    this.addBarrel(-22, 6, 0x993333);
    this.addBarrel(20, 6);
    this.addBarrel(-20, 14);
    this.addBarrel(10, 22);
    this.addBarrel(-8, 38);
    this.addBarrel(-18, 44, 0x993333);
    this.addBarrel(16, 40);
  }

  private addWall(
    w: number, h: number, d: number,
    x: number, y: number, z: number,
    mat: THREE.Material,
  ): void {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);


    this.scene.add(mesh);
  }

  private addCrate(
    x: number, z: number,
    sx: number, sy: number, sz: number,
    mat: THREE.Material,
  ): void {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(x, sy / 2, z);


    this.scene.add(mesh);
  }

  private addBarrel(x: number, z: number, color = 0x445544): void {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.6 });
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1, 12), mat);
    mesh.position.set(x, 0.5, z);

    this.scene.add(mesh);
  }

  private onResize(): void {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
}
