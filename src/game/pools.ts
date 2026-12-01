import * as THREE from 'three';

interface TracerItem {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
}

interface ParticleItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  active: boolean;
  life: number;
  maxLife: number;
  gravity: number;
  baseScale: number;
}

const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

export class EffectsPool {
  private tracers: TracerItem[] = [];
  private sparks: ParticleItem[] = [];
  private debris: ParticleItem[] = [];
  private group = new THREE.Group();

  private tracerGeo: THREE.CylinderGeometry;
  private sparkGeo: THREE.BoxGeometry;
  private debrisGeo: THREE.BoxGeometry;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);

    this.tracerGeo = new THREE.CylinderGeometry(0.014, 0.014, 1, 6, 1, true);
    this.sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
    this.debrisGeo = new THREE.BoxGeometry(0.28, 0.24, 0.14);

    // Pre-allocate 28 tracers
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.tracerGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.tracers.push({ mesh, active: false, life: 0, maxLife: 0.09 });
    }

    // Pre-allocate 70 sparks
    for (let i = 0; i < 70; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        active: false,
        life: 0,
        maxLife: 0.25,
        gravity: 14,
        baseScale: 1,
      });
    }

    // Pre-allocate 64 destructible wall debris chunks
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0xf59e0b : 0x784c2a,
        roughness: 0.72,
        metalness: 0.15,
      });
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.debris.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        active: false,
        life: 0,
        maxLife: 1.15,
        gravity: 22,
        baseScale: 1,
      });
    }
  }

  public spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number): void {
    let slot = this.tracers.find((t) => !t.active);
    if (!slot) slot = this.tracers[0];

    _dir.subVectors(end, start);
    const dist = _dir.length();
    if (dist < 0.05) return;
    _dir.divideScalar(dist);

    _mid.addVectors(start, end).multiplyScalar(0.5);
    _quat.setFromUnitVectors(_up, _dir);

    slot.mesh.position.copy(_mid);
    slot.mesh.quaternion.copy(_quat);
    slot.mesh.scale.set(1, dist, 1);
    const mat = slot.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.88;
    slot.mesh.visible = true;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.085;
  }

  public spawnSparks(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    colorHex: number,
    count = 6,
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.sparks.length && spawned < count; i++) {
      const p = this.sparks[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.16 + Math.random() * 0.14;
      p.baseScale = 0.75 + Math.random() * 0.6;

      p.mesh.position.copy(pos);
      p.mesh.scale.setScalar(p.baseScale);
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 1;
      p.mesh.visible = true;

      p.vel.set(
        normal.x * (3 + Math.random() * 4) + (Math.random() - 0.5) * 6,
        normal.y * (3 + Math.random() * 4) + Math.random() * 3.5,
        normal.z * (3 + Math.random() * 4) + (Math.random() - 0.5) * 6,
      );
      p.rotVel.set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
      spawned++;
    }
  }

  public spawnWallDebris(center: THREE.Vector3, width: number, height: number, count = 14): void {
    let spawned = 0;
    for (let i = 0; i < this.debris.length && spawned < count; i++) {
      const d = this.debris[i];
      if (d.active) continue;
      d.active = true;
      d.life = 0;
      d.maxLife = 0.8 + Math.random() * 0.55;
      d.baseScale = 0.65 + Math.random() * 0.75;

      d.mesh.position.set(
        center.x + (Math.random() - 0.5) * width * 0.8,
        center.y + (Math.random() - 0.5) * height * 0.8,
        center.z + (Math.random() - 0.5) * 0.4,
      );
      d.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      d.mesh.scale.setScalar(d.baseScale);
      d.mesh.visible = true;

      d.vel.set(
        (Math.random() - 0.5) * 11,
        2.5 + Math.random() * 6.5,
        (Math.random() - 0.5) * 11,
      );
      d.rotVel.set(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
      );
      spawned++;
    }
  }

  public update(dt: number): void {
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life += dt;
      if (t.life >= t.maxLife) {
        t.active = false;
        t.mesh.visible = false;
      } else {
        const alpha = 1 - t.life / t.maxLife;
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = alpha * 0.88;
      }
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      const ratio = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(p.baseScale * ratio);
    }

    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.vel.y -= d.gravity * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      if (d.mesh.position.y < 0.12) {
        d.mesh.position.y = 0.12;
        d.vel.y *= -0.35;
        d.vel.x *= 0.72;
        d.vel.z *= 0.72;
      }
      d.mesh.rotation.x += d.rotVel.x * dt;
      d.mesh.rotation.y += d.rotVel.y * dt;
      d.mesh.rotation.z += d.rotVel.z * dt;
      const ratio = Math.min(1, (1 - d.life / d.maxLife) * 2);
      d.mesh.scale.setScalar(d.baseScale * ratio);
    }
  }

  public clearActive(): void {
    for (const t of this.tracers) {
      t.active = false;
      t.mesh.visible = false;
    }
    for (const p of this.sparks) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const d of this.debris) {
      d.active = false;
      d.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.tracerGeo.dispose();
    this.sparkGeo.dispose();
    this.debrisGeo.dispose();
    for (const t of this.tracers) (t.mesh.material as THREE.Material).dispose();
    for (const p of this.sparks) (p.mesh.material as THREE.Material).dispose();
    for (const d of this.debris) (d.mesh.material as THREE.Material).dispose();
  }
}
