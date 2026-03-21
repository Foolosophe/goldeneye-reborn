import * as THREE from 'three';

/** How long a tracer line stays visible (seconds). */
const TRACER_LIFETIME = 0.15;

/** Tracer line width factor (via tube radius). */
const TRACER_RADIUS = 0.02;

/** Active tracer entry. */
interface Tracer {
  mesh: THREE.Mesh;
  age: number;
  lifetime: number;
}

/**
 * Renders bullet tracers as thin glowing lines in the 3D scene.
 * Each tracer fades out over its lifetime.
 */
export class TracerSystem {
  private scene: THREE.Scene;
  private tracers: Tracer[] = [];
  private playerTracerMaterial: THREE.MeshBasicMaterial;
  private enemyTracerMaterial: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.playerTracerMaterial = new THREE.MeshBasicMaterial({
      color: 0xffdd44,
      transparent: true,
      opacity: 0.8,
    });

    this.enemyTracerMaterial = new THREE.MeshBasicMaterial({
      color: 0xff4444,
      transparent: true,
      opacity: 0.8,
    });
  }

  /** Spawn a tracer line from origin to end. */
  addTracer(
    origin: [number, number, number],
    end: [number, number, number],
    isOwnShot: boolean,
  ): void {
    const start = new THREE.Vector3(origin[0], origin[1], origin[2]);
    const endVec = new THREE.Vector3(end[0], end[1], end[2]);

    const direction = new THREE.Vector3().subVectors(endVec, start);
    const length = direction.length();
    if (length < 0.1) return;

    // Create a thin cylinder along the shot path
    const geometry = new THREE.CylinderGeometry(TRACER_RADIUS, TRACER_RADIUS, length, 4, 1);
    // Cylinder is along Y by default — rotate to align with direction
    geometry.rotateX(Math.PI / 2);
    geometry.translate(0, 0, length / 2);

    const material = isOwnShot
      ? this.playerTracerMaterial.clone()
      : this.enemyTracerMaterial.clone();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(start);
    mesh.lookAt(endVec);

    this.scene.add(mesh);
    this.tracers.push({ mesh, age: 0, lifetime: TRACER_LIFETIME });
  }

  /** Update all tracers: fade and remove expired ones. */
  update(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tracer = this.tracers[i]!;
      tracer.age += dt;

      if (tracer.age >= tracer.lifetime) {
        this.scene.remove(tracer.mesh);
        tracer.mesh.geometry.dispose();
        (tracer.mesh.material as THREE.MeshBasicMaterial).dispose();
        this.tracers.splice(i, 1);
      } else {
        // Fade out
        const alpha = 1 - tracer.age / tracer.lifetime;
        (tracer.mesh.material as THREE.MeshBasicMaterial).opacity = alpha * 0.8;
      }
    }
  }
}
