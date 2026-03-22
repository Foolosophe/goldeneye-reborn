import * as CANNON from 'cannon-es';
import {
  GRAVITY,
  PLAYER_HEIGHT,
  PLAYER_WIDTH,
  MAP_WIDTH,
  MAP_LENGTH,
  WALL_HEIGHT,
} from '@shared/constants.js';

/** Static wall definition: [width, height, depth, x, y, z] */
const OUTER_WALLS: [number, number, number, number, number, number][] = [
  [0.3, WALL_HEIGHT, MAP_LENGTH, -MAP_WIDTH / 2, WALL_HEIGHT / 2, 0],
  [0.3, WALL_HEIGHT, MAP_LENGTH, MAP_WIDTH / 2, WALL_HEIGHT / 2, 0],
  [MAP_WIDTH, WALL_HEIGHT, 0.3, 0, WALL_HEIGHT / 2, -MAP_LENGTH / 2],
  [MAP_WIDTH, WALL_HEIGHT, 0.3, 0, WALL_HEIGHT / 2, MAP_LENGTH / 2],
];

/** Interior walls matching the x4 blockout layout (w, h, d, x, y, z) */
const H = WALL_HEIGHT;
const HH = H / 2;
const INTERIOR_WALLS: [number, number, number, number, number, number][] = [
  // ═══ NORTH ZONE ═══
  [12, H, 0.2, -18, HH, -34],        // W1: Armory south
  [0.2, H, 6, -12, HH, -44],         // W2a: Armory east (top)
  [0.2, H, 3, -12, HH, -36],         // W2b: Armory east (bottom)
  [0.2, H, 6, 10, HH, -44],          // W3a: Server west (top)
  [0.2, H, 3, 10, HH, -36],          // W3b: Server west (bottom)
  [14, H, 0.2, 17, HH, -34],         // W4: Server south
  [0.2, H, 12, -20, HH, -28],        // W5: North hall alcove
  // ═══ CENTRAL ATRIUM ═══
  [6, H, 0.2, -6, HH, -22],          // W6: North left
  [6, H, 0.2, 7, HH, -22],           // W7: North right
  [0.2, H, 6, -10, HH, -19],         // W8a: West (top)
  [0.2, H, 10, -10, HH, -7],         // W8b: West (bottom)
  [0.2, H, 16, 10, HH, -14],         // W9: East
  [6, H, 0.2, -6, HH, -2],           // W10: South left
  [6, H, 0.2, 6, HH, -2],            // W11: South right
  // ═══ ELEVATED PLATFORM ═══
  [4, H, 0.2, 12, HH, -14],
  [4, H, 0.2, 12, HH, -22],
  // ═══ EAST LAB ═══
  [0.2, H, 16, 22, HH, -14],
  [6, H, 0.2, 17, HH, -6],
  [2, H, 0.2, 23, HH, -6],
  // ═══ MID ZONE ═══
  [12, H, 0.2, -18, HH, 0],          // W16: Storage north
  [0.2, H, 2, -12, HH, -1],          // W17a
  [0.2, H, 6, -12, HH, 5],           // W17b
  [0.2, H, 6, 10, HH, 3],            // W18a
  [0.2, H, 1, 10, HH, 9.5],          // W18b
  [16, H, 0.2, 16, HH, 10],          // W19
  // ═══ MAIN HALL ═══
  [0.2, H, 12, -16, HH, 18],         // W20
  [8, H, 0.2, -16, HH, 34],          // W21a
  [4, H, 0.2, -4, HH, 34],           // W21b
  [0.2, H, 8, 0, HH, 26],            // W22a
  [0.2, H, 4, 0, HH, 32],            // W22b
  [4, H, 0.2, 2, HH, 34],            // W23a
  [2, H, 0.2, 7, HH, 34],            // W23b
  [0.2, H, 6, 14, HH, 27],           // W24a
  [0.2, H, 10, 14, HH, 37],          // W24b
  // ═══ SOUTH ZONE ═══
  [0.2, H, 12, -22, HH, 40],         // Chapel west
  [4, H, 0.2, -20, HH, 46],          // Chapel south left
  [4, H, 0.2, -14, HH, 46],          // Chapel south right
  [0.2, H, 8, 12, HH, 38],           // Armory2 west
  [12, H, 0.2, 18, HH, 42],          // Armory2 south
  // ═══ PILLARS ═══
  [0.6, H, 0.6, -4, HH, -38],
  [0.6, H, 0.6, 5, HH, -36],
  [0.6, H, 0.6, 0, HH, -12],
  [0.6, H, 0.6, -6, HH, 4],
  [0.6, H, 0.6, 6, HH, 4],
  [0.6, H, 0.6, 2, HH, 26],
  [0.6, H, 0.6, 4, HH, 30],
  [0.6, H, 0.6, -6, HH, 42],
];

/**
 * Server-side physics world powered by cannon-es.
 * Manages the physics simulation, player bodies, and collision geometry.
 */
export class PhysicsWorld {
  private world: CANNON.World;
  private bodies: Map<string, CANNON.Body> = new Map();

  constructor() {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -GRAVITY, 0),
    });

    this.world.broadphase = new CANNON.SAPBroadphase(this.world);

    this.createStaticGeometry();
  }

  /**
   * Create a physics body for a player at a default spawn position.
   * Uses a box shape with rotation locked on X and Z axes.
   */
  createPlayerBody(id: string, spawnX = 0, spawnZ = 0): void {
    const halfWidth = PLAYER_WIDTH / 2;
    const halfHeight = PLAYER_HEIGHT / 2;

    const body = new CANNON.Body({
      mass: 80,
      position: new CANNON.Vec3(spawnX, PLAYER_HEIGHT / 2, spawnZ),
      shape: new CANNON.Box(new CANNON.Vec3(halfWidth, halfHeight, halfWidth)),
      fixedRotation: true,
      linearDamping: 0,
    });

    this.world.addBody(body);
    this.bodies.set(id, body);
  }

  /** Remove a player's physics body from the world. */
  removeBody(id: string): void {
    const body = this.bodies.get(id);
    if (body) {
      this.world.removeBody(body);
      this.bodies.delete(id);
    }
  }

  /** Advance the physics simulation by `dt` seconds. */
  step(dt: number): void {
    this.world.step(dt);
  }

  /** Get the current position of a player body (feet position = bottom of box). */
  getBodyPosition(id: string): { x: number; y: number; z: number } | null {
    const body = this.bodies.get(id);
    if (!body) return null;

    return {
      x: body.position.x,
      y: body.position.y - PLAYER_HEIGHT / 2,
      z: body.position.z,
    };
  }

  /** Set the position of a player body (for respawn). */
  setBodyPosition(id: string, x: number, z: number): void {
    const body = this.bodies.get(id);
    if (body) {
      body.position.set(x, PLAYER_HEIGHT / 2, z);
      body.velocity.set(0, 0, 0);
    }
  }

  /** Resize a player body height (for crouching). */
  setBodyHeight(id: string, height: number): void {
    const body = this.bodies.get(id);
    if (!body) return;

    const currentShape = body.shapes[0] as CANNON.Box;
    const currentHeight = currentShape.halfExtents.y * 2;

    // Skip if already at the target height
    if (Math.abs(currentHeight - height) < 0.01) return;

    const halfWidth = PLAYER_WIDTH / 2;
    const halfHeight = height / 2;

    // Replace shape
    body.removeShape(currentShape);
    body.addShape(new CANNON.Box(new CANNON.Vec3(halfWidth, halfHeight, halfWidth)));

    // Adjust position so feet stay on ground
    body.position.y = halfHeight;
  }

  /** Set the velocity of a player body. */
  setBodyVelocity(id: string, vx: number, vy: number, vz: number): void {
    const body = this.bodies.get(id);
    if (body) {
      body.velocity.set(vx, vy, vz);
    }
  }

  /** Check if a player body is on the ground. */
  isGrounded(id: string): boolean {
    const body = this.bodies.get(id);
    if (!body) return false;

    // The body center is at y = PLAYER_HEIGHT/2 when resting on the floor (y=0).
    // Check if the bottom of the body is very close to the ground plane.
    const feetY = body.position.y - PLAYER_HEIGHT / 2;
    const nearGround = feetY < 0.05;
    const notRising = body.velocity.y <= 0.1;

    return nearGround && notRising;
  }

  /** Raycast against static world geometry. Returns distance to nearest wall hit, or null. */
  raycastStatic(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    maxDistance: number,
  ): number | null {
    const from = new CANNON.Vec3(origin.x, origin.y, origin.z);
    const to = new CANNON.Vec3(
      origin.x + direction.x * maxDistance,
      origin.y + direction.y * maxDistance,
      origin.z + direction.z * maxDistance,
    );

    const result = new CANNON.RaycastResult();
    const ray = new CANNON.Ray(from, to);
    ray.intersectWorld(this.world, {
      mode: CANNON.Ray.CLOSEST,
      result,
      skipBackfaces: true,
      collisionFilterMask: -1,
    });

    // Only count hits on static bodies (walls/floor), not player bodies
    if (result.hasHit && result.body && result.body.type === CANNON.Body.STATIC) {
      return result.distance;
    }

    return null;
  }

  /**
   * Check line of sight between two points using 2D AABB segment intersection.
   * More reliable than cannon-es raycast on thin walls.
   */
  hasLineOfSight(
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number },
  ): boolean {
    // Test XZ segment against all wall AABBs
    for (let i = 0; i < ALL_WALL_AABBS.length; i++) {
      const wall = ALL_WALL_AABBS[i]!;
      if (segmentIntersectsAABB2D(from.x, from.z, to.x, to.z, wall)) {
        return false;
      }
    }
    return true;
  }

  /** Get the raw cannon-es body (for testing). */
  getBody(id: string): CANNON.Body | undefined {
    return this.bodies.get(id);
  }

  // ── Private ────────────────────────────────────────────────────────

  private createStaticGeometry(): void {
    // Ground plane
    const groundBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Plane(),
    });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(groundBody);

    // Outer walls
    for (const [w, h, d, x, y, z] of OUTER_WALLS) {
      this.addStaticBox(w, h, d, x, y, z);
    }

    // Interior walls
    for (const [w, h, d, x, y, z] of INTERIOR_WALLS) {
      this.addStaticBox(w, h, d, x, y, z);
    }
  }

  private addStaticBox(w: number, h: number, d: number, x: number, y: number, z: number): void {
    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)),
      position: new CANNON.Vec3(x, y, z),
    });
    this.world.addBody(body);
  }
}

// ── 2D Line-of-Sight helpers ──────────────────────────────────────────────

/** 2D AABB for LOS checks (XZ plane). */
interface AABB2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Pre-compute all wall AABBs (outer + interior + pillars) for fast LOS checks. */
const ALL_WALL_AABBS: AABB2D[] = [
  ...OUTER_WALLS.map(([w, , d, x, , z]) => ({
    minX: x - w / 2, maxX: x + w / 2,
    minZ: z - d / 2, maxZ: z + d / 2,
  })),
  ...INTERIOR_WALLS.map(([w, , d, x, , z]) => ({
    minX: x - w / 2, maxX: x + w / 2,
    minZ: z - d / 2, maxZ: z + d / 2,
  })),
];

/**
 * Test if a 2D line segment (x0,z0)→(x1,z1) intersects an AABB.
 * Uses the slab method for segment-AABB intersection in XZ plane.
 */
function segmentIntersectsAABB2D(
  x0: number, z0: number,
  x1: number, z1: number,
  box: AABB2D,
): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;

  let tmin = 0;
  let tmax = 1;

  // X slab
  if (Math.abs(dx) < 1e-8) {
    if (x0 < box.minX || x0 > box.maxX) return false;
  } else {
    const invD = 1 / dx;
    let t1 = (box.minX - x0) * invD;
    let t2 = (box.maxX - x0) * invD;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  // Z slab
  if (Math.abs(dz) < 1e-8) {
    if (z0 < box.minZ || z0 > box.maxZ) return false;
  } else {
    const invD = 1 / dz;
    let t1 = (box.minZ - z0) * invD;
    let t2 = (box.maxZ - z0) * invD;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  return true;
}
