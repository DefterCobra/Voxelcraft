import * as THREE from 'three';
import { BlockId } from '../world/BlockRegistry';

const BLOCK_PARTICLE_COLORS: Readonly<Record<BlockId, number>> = {
  [BlockId.Air]: 0xffffff,
  [BlockId.Grass]: 0x599839,
  [BlockId.Dirt]: 0x866043,
  [BlockId.Stone]: 0x848486,
  [BlockId.Sand]: 0xdece98,
  [BlockId.Water]: 0x2a76d0,
  [BlockId.WoodLog]: 0x664c30,
  [BlockId.Leaves]: 0x387a2c,
  [BlockId.Bedrock]: 0x404044,
  [BlockId.Planks]: 0xb28c56,
  [BlockId.Cobblestone]: 0x707072,
  [BlockId.Glass]: 0xb9e2f0,
};

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  age: number;
  maxAge: number;
}

/**
 * Lightweight cube-fragment burst system for block-breaking feedback.
 */
export class ParticleSystem {
  private readonly scene: THREE.Scene;
  private readonly geometry = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private readonly materialCache = new Map<number, THREE.MeshLambertMaterial>();
  private readonly particles: Particle[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private getMaterial(color: number): THREE.MeshLambertMaterial {
    let mat = this.materialCache.get(color);
    if (!mat) {
      mat = new THREE.MeshLambertMaterial({ color });
      this.materialCache.set(color, mat);
    }
    return mat;
  }

  public spawnBlockBreak(bx: number, by: number, bz: number, blockId: BlockId, count = 12): void {
    const color = BLOCK_PARTICLE_COLORS[blockId] ?? 0xaaaaaa;
    const mat = this.getMaterial(color);

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.geometry, mat);
      mesh.position.set(
        bx + 0.15 + Math.random() * 0.7,
        by + 0.15 + Math.random() * 0.7,
        bz + 0.15 + Math.random() * 0.7,
      );
      const scale = 0.65 + Math.random() * 0.7;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);

      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 4.2,
          1.8 + Math.random() * 3.0,
          (Math.random() - 0.5) * 4.2,
        ),
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
        ),
        age: 0,
        maxAge: 0.4 + Math.random() * 0.3,
      });
    }
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      p.vel.y -= 18 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotSpeed.x * dt;
      p.mesh.rotation.y += p.rotSpeed.y * dt;
      p.mesh.rotation.z += p.rotSpeed.z * dt;

      const lifeLeft = 1 - p.age / p.maxAge;
      p.mesh.scale.setScalar(Math.max(0.05, lifeLeft));
    }
  }

  public dispose(): void {
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
    }
    this.particles.length = 0;
    this.geometry.dispose();
    for (const mat of this.materialCache.values()) {
      mat.dispose();
    }
    this.materialCache.clear();
  }
}
