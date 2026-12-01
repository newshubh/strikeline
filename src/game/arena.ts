import * as THREE from 'three';
import { ArenaId } from '../types/game';
import { ArenaTextures } from './textures';

export interface ArenaTheme {
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  keyColor: number;
  rimColor: number;
}

interface ArenaThemeConfig extends ArenaTheme {
  outerColor: number;
  coverColor: number;
  bunkerColor: number;
  perimeterColor: number;
  rampColor: number;
  midLineColor: number;
  midLineEmissive: number;
}

const ARENA_THEMES: Record<ArenaId, ArenaThemeConfig> = {
  'arena-one': {
    skyColor: 0x0b1322,
    fogColor: 0x0b1322,
    fogDensity: 0.0042,
    hemiSky: 0x93c5fd,
    hemiGround: 0x0f172a,
    keyColor: 0xfff3e0,
    rimColor: 0x38bdf8,
    outerColor: 0x0b1322,
    coverColor: 0xdbeafe,
    bunkerColor: 0x94a3b8,
    perimeterColor: 0x475569,
    rampColor: 0x64748b,
    midLineColor: 0xe2e8f0,
    midLineEmissive: 0x38bdf8,
  },
  desert: {
    skyColor: 0xe0a76a,
    fogColor: 0xc98a5b,
    fogDensity: 0.0075,
    hemiSky: 0xffe0b0,
    hemiGround: 0x7c4a2d,
    keyColor: 0xffd9a0,
    rimColor: 0xff9e6b,
    outerColor: 0xb07d4f,
    coverColor: 0xc9a77a,
    bunkerColor: 0xa8845c,
    perimeterColor: 0x8a6a48,
    rampColor: 0xb08d63,
    midLineColor: 0xfde3b8,
    midLineEmissive: 0xf59e0b,
  },
  ship: {
    skyColor: 0x0e3a5c,
    fogColor: 0x0b2f4a,
    fogDensity: 0.005,
    hemiSky: 0x9fd8ff,
    hemiGround: 0x123047,
    keyColor: 0xe8f4ff,
    rimColor: 0x38bdf8,
    outerColor: 0x0a2740,
    coverColor: 0x9fb1c0,
    bunkerColor: 0x6b7f92,
    perimeterColor: 0x516477,
    rampColor: 0x8092a3,
    midLineColor: 0xd6e9f7,
    midLineEmissive: 0x22d3ee,
  },
  city: {
    skyColor: 0x111827,
    fogColor: 0x1e293b,
    fogDensity: 0.0065,
    hemiSky: 0x93b4d8,
    hemiGround: 0x1f2937,
    keyColor: 0xcbd5e1,
    rimColor: 0x818cf8,
    outerColor: 0x111827,
    coverColor: 0x9aa7b5,
    bunkerColor: 0x6b7280,
    perimeterColor: 0x4b5563,
    rampColor: 0x717d8b,
    midLineColor: 0xe5e7eb,
    midLineEmissive: 0x6366f1,
  },
  reactor: {
    skyColor: 0x1c1917,
    fogColor: 0x2a2418,
    fogDensity: 0.007,
    hemiSky: 0xfcd34d,
    hemiGround: 0x3f2d12,
    keyColor: 0xffd28a,
    rimColor: 0xf59e0b,
    outerColor: 0x1c1917,
    coverColor: 0xa8a29e,
    bunkerColor: 0x78716c,
    perimeterColor: 0x57534e,
    rampColor: 0x8a8578,
    midLineColor: 0xfef3c7,
    midLineEmissive: 0xf59e0b,
  },
};

export interface ColliderBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  active: boolean;
}

export interface RampSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yAtMinZ: number;
  yAtMaxZ: number;
}

export interface DestructibleWall {
  id: string;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  collider: ColliderBox;
  center: THREE.Vector3;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  cracked: boolean;
  flashTimer: number;
}

export interface ArenaData extends ArenaTheme {
  group: THREE.Group;
  solidColliders: ColliderBox[];
  ramps: RampSurface[];
  destructibleWalls: DestructibleWall[];
  solidRayMeshes: THREE.Object3D[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  resetDestructibleWalls: () => void;
  update: (dt: number) => void;
  dispose: () => void;
}

export function createArena(
  textures: ArenaTextures,
  arenaId: ArenaId = 'arena-one',
): ArenaData {
  const theme = ARENA_THEMES[arenaId];
  const group = new THREE.Group();
  const solidColliders: ColliderBox[] = [];
  const ramps: RampSurface[] = [];
  const destructibleWalls: DestructibleWall[] = [];
  const solidRayMeshes: THREE.Object3D[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const arenaHalfW = 18;
  const arenaHalfL = 24;

  // 0. Sky Dome — the panorama belongs to Arena One; other themes use a solid themed sky.
  const skyGeo = new THREE.SphereGeometry(175, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: arenaId === 'arena-one' ? textures.skyboxMap : null,
    color: arenaId === 'arena-one' ? 0xffffff : theme.skyColor,
    side: THREE.BackSide,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.rotation.y = Math.PI * 0.45;
  group.add(skyDome);
  disposables.push(skyGeo, skyMat);

  // Materials using high-res PBR textures
  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.floorMap,
    bumpMap: textures.floorMap,
    bumpScale: 0.025,
    roughness: 0.72,
    metalness: 0.14,
  });
  const outerFloorMat = new THREE.MeshStandardMaterial({
    color: theme.outerColor,
    roughness: 0.9,
    metalness: 0.08,
  });
  const coverMat = new THREE.MeshStandardMaterial({
    map: textures.coverMap,
    bumpMap: textures.coverMap,
    bumpScale: 0.03,
    color: theme.coverColor,
    roughness: 0.56,
    metalness: 0.28,
  });
  const bunkerMat = new THREE.MeshStandardMaterial({
    map: textures.coverMap,
    bumpMap: textures.coverMap,
    bumpScale: 0.035,
    color: theme.bunkerColor,
    roughness: 0.48,
    metalness: 0.38,
  });
  const cyanTrimMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x0891b2,
    emissiveIntensity: 0.8,
    roughness: 0.28,
    metalness: 0.45,
  });
  const orangeTrimMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.8,
    roughness: 0.28,
    metalness: 0.45,
  });
  const perimeterMat = new THREE.MeshStandardMaterial({
    map: textures.coverMap,
    color: theme.perimeterColor,
    roughness: 0.58,
    metalness: 0.34,
  });
  const rampMat = new THREE.MeshStandardMaterial({
    map: textures.floorMap,
    color: theme.rampColor,
    roughness: 0.65,
    metalness: 0.22,
  });

  disposables.push(
    floorMat,
    outerFloorMat,
    coverMat,
    bunkerMat,
    cyanTrimMat,
    orangeTrimMat,
    perimeterMat,
    rampMat,
  );

  // 1. Extended Exterior Ground
  const outerGroundGeo = new THREE.PlaneGeometry(300, 300);
  const outerGround = new THREE.Mesh(outerGroundGeo, outerFloorMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.025;
  outerGround.receiveShadow = true;
  group.add(outerGround);
  disposables.push(outerGroundGeo);

  // Playable Arena Floor
  const floorGeo = new THREE.PlaneGeometry(arenaHalfW * 2, arenaHalfL * 2);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  group.add(floor);
  solidRayMeshes.push(floor);
  disposables.push(floorGeo);

  // Glowing Team Spawn Zone Lines
  const stripeGeo = new THREE.BoxGeometry(arenaHalfW * 1.9, 0.025, 0.38);
  const cyanStripe = new THREE.Mesh(stripeGeo, cyanTrimMat);
  cyanStripe.position.set(0, 0.012, 15.5);
  const orangeStripe = new THREE.Mesh(stripeGeo, orangeTrimMat);
  orangeStripe.position.set(0, 0.012, -15.5);
  group.add(cyanStripe, orangeStripe);
  disposables.push(stripeGeo);

  // Center Midline Strip
  const midLineMat = new THREE.MeshStandardMaterial({
    color: theme.midLineColor,
    emissive: theme.midLineEmissive,
    emissiveIntensity: 0.25,
    roughness: 0.4,
  });
  const midLine = new THREE.Mesh(stripeGeo, midLineMat);
  midLine.position.set(0, 0.012, 0);
  group.add(midLine);
  disposables.push(midLineMat);

  const addSolidBox = (
    cx: number,
    baseY: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    trimMat?: THREE.Material,
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, baseY + h / 2, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    solidRayMeshes.push(mesh);
    disposables.push(geo);

    if (trimMat) {
      const trimGeo = new THREE.BoxGeometry(w + 0.05, 0.1, d + 0.05);
      const trim = new THREE.Mesh(trimGeo, trimMat);
      trim.position.set(cx, baseY + h - 0.15, cz);
      group.add(trim);
      disposables.push(trimGeo);
    }

    solidColliders.push({
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: baseY,
      maxY: baseY + h,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      active: true,
    });
  };

  const addRamp = (
    cx: number,
    width: number,
    zStart: number,
    zEnd: number,
    yStart: number,
    yEnd: number,
  ) => {
    const minZ = Math.min(zStart, zEnd);
    const maxZ = Math.max(zStart, zEnd);
    const yAtMinZ = zStart < zEnd ? yStart : yEnd;
    const yAtMaxZ = zStart < zEnd ? yEnd : yStart;

    const length = maxZ - minZ;
    const height = Math.abs(yEnd - yStart);
    const hw = width / 2;

    const vertices = new Float32Array([
      -hw, yAtMinZ, minZ,
       hw, yAtMinZ, minZ,
       hw, yAtMaxZ, maxZ,
      -hw, yAtMinZ, minZ,
       hw, yAtMaxZ, maxZ,
      -hw, yAtMaxZ, maxZ,
      -hw, 0, minZ,
      -hw, yAtMinZ, minZ,
      -hw, yAtMaxZ, maxZ,
      -hw, 0, minZ,
      -hw, yAtMaxZ, maxZ,
      -hw, 0, maxZ,
       hw, 0, minZ,
       hw, yAtMaxZ, maxZ,
       hw, yAtMinZ, minZ,
       hw, 0, minZ,
       hw, 0, maxZ,
       hw, yAtMaxZ, maxZ,
    ]);
    const uvs = new Float32Array([
      0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
      0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0,
      0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1,
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, rampMat);
    mesh.position.x = cx;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    solidRayMeshes.push(mesh);
    disposables.push(geo);

    if (length > 0 && height > 0) {
      ramps.push({
        minX: cx - hw,
        maxX: cx + hw,
        minZ,
        maxZ,
        yAtMinZ,
        yAtMaxZ,
      });
    }
  };

  // 2. Central Elevated Platform & Dual Ramps
  addSolidBox(0, 0, 0, 7.6, 2.0, 6.0, bunkerMat);
  addRamp(0, 4.0, -8.0, -3.0, 0, 2.0);
  addRamp(0, 4.0, 8.0, 3.0, 0, 2.0);
  addSolidBox(-3.55, 2.0, 0, 0.5, 0.95, 5.4, coverMat);
  addSolidBox(3.55, 2.0, 0, 0.5, 0.95, 5.4, coverMat);

  // 3. Symmetrical Tactical Cover Obstacles
  addSolidBox(-10.5, 0, 7.5, 3.2, 3.4, 2.2, bunkerMat, cyanTrimMat);
  addSolidBox(10.5, 0, 7.5, 3.2, 3.4, 2.2, bunkerMat, cyanTrimMat);
  addSolidBox(-10.5, 0, -7.5, 3.2, 3.4, 2.2, bunkerMat, orangeTrimMat);
  addSolidBox(10.5, 0, -7.5, 3.2, 3.4, 2.2, bunkerMat, orangeTrimMat);

  addSolidBox(-4.8, 0, 14.0, 3.6, 1.18, 1.1, coverMat, cyanTrimMat);
  addSolidBox(4.8, 0, 14.0, 3.6, 1.18, 1.1, coverMat, cyanTrimMat);
  addSolidBox(-4.8, 0, -14.0, 3.6, 1.18, 1.1, coverMat, orangeTrimMat);
  addSolidBox(4.8, 0, -14.0, 3.6, 1.18, 1.1, coverMat, orangeTrimMat);

  addSolidBox(-14.6, 0, 0, 2.6, 1.9, 3.4, coverMat);
  addSolidBox(14.6, 0, 0, 2.6, 1.9, 3.4, coverMat);

  // 4. Perimeter Arena Walls + Stadium Floodlight Pylons
  const wallH = 4.2;
  const perimThickness = 1.0;
  addSolidBox(0, 0, -arenaHalfL - perimThickness / 2, arenaHalfW * 2 + 2, wallH, perimThickness, perimeterMat, orangeTrimMat);
  addSolidBox(0, 0, arenaHalfL + perimThickness / 2, arenaHalfW * 2 + 2, wallH, perimThickness, perimeterMat, cyanTrimMat);
  addSolidBox(-arenaHalfW - perimThickness / 2, 0, 0, perimThickness, wallH, arenaHalfL * 2, perimeterMat);
  addSolidBox(arenaHalfW + perimThickness / 2, 0, 0, perimThickness, wallH, arenaHalfL * 2, perimeterMat);

  // Purely visual theme dressing: no colliders, no ray targets, identical gameplay.
  const steamPuffs: Array<{ mesh: THREE.Mesh; baseY: number; phase: number }> = [];
  let elapsed = 0;
  let rngState = 0x9e3779b9;
  const rand = () => {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  const decorMat = (params: THREE.MeshStandardMaterialParameters) => {
    const mat = new THREE.MeshStandardMaterial(params);
    disposables.push(mat);
    return mat;
  };
  const glowMat = (color: number) => {
    const mat = new THREE.MeshBasicMaterial({ color });
    disposables.push(mat);
    return mat;
  };
  const addDecor = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotY = 0,
    rotX = 0,
    rotZ = 0,
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotX, rotY, rotZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
    return mesh;
  };
  // A scattered point outside the 36x48 playable rectangle.
  const outsidePoint = (): [number, number] => {
    const along = (rand() * 2 - 1) * 52;
    const dist = 27 + rand() * 34;
    switch (Math.floor(rand() * 4)) {
      case 0:
        return [along, -dist];
      case 1:
        return [along, dist];
      case 2:
        return [-dist, along];
      default:
        return [dist, along];
    }
  };

  function buildThemedDecor(id: ArenaId): void {
    if (id === 'desert') {
      const stone = decorMat({ color: 0xb08a5e, roughness: 0.96, flatShading: true });
      const rust = decorMat({ color: 0x8a4b2a, roughness: 0.8, metalness: 0.32 });
      const duneMat = decorMat({ color: 0xcaa176, roughness: 1 });
      const deadWood = decorMat({ color: 0x5a3a24, roughness: 1 });

      for (let i = 0; i < 22; i++) {
        const [x, z] = outsidePoint();
        const r = 0.6 + rand() * 1.8;
        addDecor(new THREE.DodecahedronGeometry(r, 0), stone, x, r * 0.42, z, rand() * Math.PI);
      }
      for (let i = 0; i < 10; i++) {
        const [x, z] = outsidePoint();
        const h = 1.6 + rand() * 3.4;
        addDecor(
          new THREE.CylinderGeometry(0.45, 0.55, h, 8),
          stone,
          x,
          h / 2,
          z,
          0,
          (rand() - 0.5) * 0.28,
          (rand() - 0.5) * 0.22,
        );
        addDecor(
          new THREE.CylinderGeometry(0.42, 0.42, 1.8 + rand(), 8),
          stone,
          x + 1.6,
          0.42,
          z + 0.8,
          rand() * Math.PI,
          Math.PI / 2,
        );
      }
      for (let i = 0; i < 8; i++) {
        const [x, z] = outsidePoint();
        addDecor(new THREE.BoxGeometry(2.6, 0.9, 0.34), rust, x, 0.45, z, rand() * Math.PI);
      }
      for (let i = 0; i < 7; i++) {
        const [x, z] = outsidePoint();
        const dune = addDecor(new THREE.SphereGeometry(1, 10, 7), duneMat, x, -0.5, z);
        dune.scale.set(7 + rand() * 9, 0.9 + rand() * 1.3, 5 + rand() * 7);
      }
      for (let i = 0; i < 6; i++) {
        const [x, z] = outsidePoint();
        const h = 2.4 + rand() * 2;
        addDecor(new THREE.CylinderGeometry(0.09, 0.16, h, 6), deadWood, x, h / 2, z);
        addDecor(new THREE.ConeGeometry(0.7, 1.6, 6), deadWood, x, h + 0.3, z);
      }
      return;
    }

    if (id === 'ship') {
      const steel = decorMat({ color: 0x64748b, metalness: 0.75, roughness: 0.45 });
      const darkSteel = decorMat({ color: 0x1e293b, metalness: 0.6, roughness: 0.55 });
      const crateMat = decorMat({ color: 0x8b6a45, roughness: 0.85 });
      const containerMats = [0xb91c1c, 0x1d4ed8, 0x15803d, 0xca8a04, 0xea580c, 0x0f766e].map(
        (c) => decorMat({ color: c, metalness: 0.35, roughness: 0.6 }),
      );
      const warningMat = glowMat(0xfacc15);

      for (let i = 0; i < 12; i++) {
        const [x, z] = outsidePoint();
        const mat = containerMats[i % containerMats.length];
        const levels = i % 3 === 0 ? 2 : 1;
        for (let l = 0; l < levels; l++) {
          addDecor(new THREE.BoxGeometry(3.2, 2.4, 6.2), mat, x, 1.2 + l * 2.45, z);
        }
      }

      const postGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.2, 6);
      const posts = new THREE.InstancedMesh(postGeo, darkSteel, 32);
      const dummy = new THREE.Object3D();
      let pi = 0;
      for (const zSide of [-1, 1]) {
        for (let i = 0; i < 8; i++) {
          dummy.position.set(-16 + i * 4.6, 0.6, zSide * 25.6);
          dummy.updateMatrix();
          posts.setMatrixAt(pi++, dummy.matrix);
        }
      }
      for (const xSide of [-1, 1]) {
        for (let i = 0; i < 8; i++) {
          dummy.position.set(xSide * 19.6, 0.6, -19 + i * 5.4);
          dummy.updateMatrix();
          posts.setMatrixAt(pi++, dummy.matrix);
        }
      }
      posts.instanceMatrix.needsUpdate = true;
      posts.computeBoundingSphere();
      group.add(posts);
      disposables.push(postGeo);
      for (const zSide of [-1, 1]) {
        addDecor(new THREE.BoxGeometry(38, 0.09, 0.09), darkSteel, 0, 1.2, zSide * 25.6);
      }
      for (const xSide of [-1, 1]) {
        addDecor(new THREE.BoxGeometry(0.09, 0.09, 37), darkSteel, xSide * 19.6, 1.2, 0);
      }

      for (let i = 0; i < 8; i++) {
        const [x, z] = outsidePoint();
        addDecor(
          new THREE.CylinderGeometry(0.18, 0.18, 4 + rand() * 3, 8),
          steel,
          x,
          0.4,
          z,
          0,
          0,
          Math.PI / 2,
        );
      }
      for (let i = 0; i < 10; i++) {
        const [x, z] = outsidePoint();
        addDecor(new THREE.BoxGeometry(1.3, 1.2, 1.3), crateMat, x, 0.6, z, rand() * 0.4);
      }

      // Cargo crane mast with boom, cable and warning beacon.
      addDecor(new THREE.CylinderGeometry(0.32, 0.42, 16, 10), steel, -27, 8, -31);
      addDecor(new THREE.BoxGeometry(18, 0.5, 0.6), steel, -19, 15.6, -31);
      addDecor(new THREE.BoxGeometry(0.45, 6, 0.45), steel, -10, 12.6, -31);
      addDecor(new THREE.CylinderGeometry(0.025, 0.025, 6, 6), darkSteel, -10, 11, -31);
      addDecor(new THREE.SphereGeometry(0.32, 8, 6), warningMat, -27, 16.2, -31);
      return;
    }

    if (id === 'city') {
      const buildingMats = [0x1f2937, 0x273244, 0x334155].map((c) =>
        decorMat({ color: c, roughness: 0.85, metalness: 0.12 }),
      );
      const windowMat = glowMat(0xfbbf24);
      const lampMat = decorMat({ color: 0x374151, metalness: 0.6, roughness: 0.5 });
      const lampGlow = glowMat(0xffe9b0);
      const signalMats = [glowMat(0xef4444), glowMat(0xfacc15), glowMat(0x22c55e)];
      const carMats = [0x94a3b8, 0x1e3a5f, 0x7f1d1d, 0x14532d].map((c) =>
        decorMat({ color: c, metalness: 0.5, roughness: 0.4 }),
      );
      const paintMat = glowMat(0xe5e7eb);

      for (let i = 0; i < 18; i++) {
        const [x, z] = outsidePoint();
        const w = 5 + rand() * 7;
        const d = 5 + rand() * 7;
        const h = 8 + rand() * 34;
        addDecor(new THREE.BoxGeometry(w, h, d), buildingMats[i % buildingMats.length], x, h / 2, z);
        const bands = Math.min(4, Math.floor(h / 4));
        for (let b = 0; b < bands; b++) {
          addDecor(new THREE.BoxGeometry(w * 0.7, 0.22, 0.06), windowMat, x, 3 + b * 3.5, z - d / 2 - 0.04);
        }
      }

      for (const zSide of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const x = -15 + i * 6;
          const z = zSide * 25.4;
          addDecor(new THREE.CylinderGeometry(0.08, 0.1, 5.5, 6), lampMat, x, 2.75, z);
          addDecor(new THREE.BoxGeometry(0.9, 0.16, 0.3), lampGlow, x, 5.45, z - zSide * 0.35);
        }
      }
      for (const [x, z] of [
        [-19, -25],
        [19, -25],
        [-19, 25],
        [19, 25],
      ]) {
        addDecor(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6), lampMat, x, 1.7, z);
        addDecor(new THREE.BoxGeometry(0.28, 0.85, 0.24), lampMat, x, 3.4, z);
        for (let i = 0; i < 3; i++) {
          addDecor(new THREE.BoxGeometry(0.2, 0.2, 0.05), signalMats[i], x, 3.65 - i * 0.25, z - 0.14);
        }
      }
      for (let i = 0; i < 10; i++) {
        const [x, z] = outsidePoint();
        const mat = carMats[i % carMats.length];
        addDecor(new THREE.BoxGeometry(1.9, 0.7, 4.1), mat, x, 0.45, z);
        addDecor(new THREE.BoxGeometry(1.6, 0.6, 2.1), mat, x, 0.95, z - 0.1);
      }

      const sidewalkMat = decorMat({ color: 0x6b7280, roughness: 0.9 });
      for (const xSide of [-1, 1]) {
        addDecor(
          new THREE.BoxGeometry(0.9, 0.06, arenaHalfL * 2),
          sidewalkMat,
          xSide * (arenaHalfW - 0.6),
          0.03,
          0,
        );
      }
      for (const zSide of [-1, 1]) {
        for (let i = -4; i <= 4; i++) {
          addDecor(new THREE.BoxGeometry(0.65, 0.02, 1.8), paintMat, i * 1.9, 0.016, zSide * 13.2);
        }
      }
      return;
    }

    // reactor — industrial cooling yard
    const concrete = decorMat({ color: 0xa8a29e, roughness: 0.95 });
    const pipeMat = decorMat({ color: 0x6b7280, metalness: 0.7, roughness: 0.45 });
    const hazardDark = decorMat({ color: 0x1c1917, roughness: 0.8 });
    const hazardYellow = glowMat(0xfacc15);
    const amber = glowMat(0xfb923c);
    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xe7e5e4,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    disposables.push(steamMat);

    for (const [x, z] of [
      [-30, -34],
      [30, -34],
      [-32, 30],
      [32, 30],
    ]) {
      addDecor(new THREE.CylinderGeometry(3.6, 5.2, 14, 16, 1, true), concrete, x, 7, z);
      addDecor(new THREE.CylinderGeometry(3.7, 3.7, 0.4, 16), pipeMat, x, 14, z);
      addDecor(new THREE.SphereGeometry(0.4, 8, 6), amber, x, 14.6, z);
      for (let k = 0; k < 3; k++) {
        const baseY = 15.5 + k * 2.4;
        const puff = addDecor(new THREE.ConeGeometry(1.6 + k * 0.7, 3.2, 10, 1, true), steamMat, x, baseY, z);
        puff.castShadow = false;
        puff.receiveShadow = false;
        steamPuffs.push({ mesh: puff, baseY, phase: k * 0.7 + (x < 0 ? 0 : 1.4) });
      }
    }
    for (let i = 0; i < 10; i++) {
      const [x, z] = outsidePoint();
      addDecor(new THREE.CylinderGeometry(0.22, 0.22, 5 + rand() * 4, 8), pipeMat, x, 0.55, z, 0, 0, Math.PI / 2);
      addDecor(new THREE.CylinderGeometry(0.22, 0.22, 2.4, 8), pipeMat, x + 2, 1.3, z);
    }
    for (let i = 0; i < 8; i++) {
      const [x, z] = outsidePoint();
      addDecor(new THREE.BoxGeometry(2.6, 1.1, 0.5), hazardDark, x, 0.55, z);
      for (let s = 0; s < 5; s++) {
        addDecor(new THREE.BoxGeometry(0.24, 1.12, 0.56), hazardYellow, x - 1 + s * 0.5, 0.56, z);
      }
    }
    for (const xSide of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        addDecor(new THREE.BoxGeometry(0.3, 0.3, 0.3), amber, xSide * 22, 4.5, -18 + i * 9);
      }
    }
  }

  if (arenaId === 'arena-one') {
    // Corner stadium light towers + Instanced Perimeter Bollards & Overhead Stadium Gantry
    const pylonGeo = new THREE.BoxGeometry(0.95, 11.5, 0.95);
    const beaconGeo = new THREE.BoxGeometry(1.75, 0.55, 1.75);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const gantryMat = new THREE.MeshStandardMaterial({
      map: textures.gunmetalMap,
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.36,
    });
    disposables.push(pylonGeo, beaconGeo, beaconMat, gantryMat);

    const corners = [
      [-arenaHalfW - 0.6, -arenaHalfL - 0.6, orangeTrimMat],
      [arenaHalfW + 0.6, -arenaHalfL - 0.6, orangeTrimMat],
      [-arenaHalfW - 0.6, arenaHalfL + 0.6, cyanTrimMat],
      [arenaHalfW + 0.6, arenaHalfL + 0.6, cyanTrimMat],
    ] as const;

    for (const [px, pz, tMat] of corners) {
      const pylon = new THREE.Mesh(pylonGeo, gantryMat);
      pylon.position.set(px, 5.75, pz);
      group.add(pylon);

      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(px, 11.55, pz);
      group.add(beacon);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.25, 1.02), tMat);
      strip.position.set(px, 10.1, pz);
      group.add(strip);
      disposables.push(strip.geometry);
    }

    // Overhead stadium steel truss beams (north/south & side span)
    const gantrySpanX = new THREE.BoxGeometry(arenaHalfW * 2 + 2.4, 0.55, 0.7);
    const northBeam = new THREE.Mesh(gantrySpanX, gantryMat);
    northBeam.position.set(0, 11.4, -arenaHalfL - 0.6);
    const southBeam = new THREE.Mesh(gantrySpanX, gantryMat);
    southBeam.position.set(0, 11.4, arenaHalfL + 0.6);
    group.add(northBeam, southBeam);
    disposables.push(gantrySpanX);

    const gantrySpanZ = new THREE.BoxGeometry(0.7, 0.55, arenaHalfL * 2 + 2.4);
    const westBeam = new THREE.Mesh(gantrySpanZ, gantryMat);
    westBeam.position.set(-arenaHalfW - 0.6, 11.4, 0);
    const eastBeam = new THREE.Mesh(gantrySpanZ, gantryMat);
    eastBeam.position.set(arenaHalfW + 0.6, 11.4, 0);
    group.add(westBeam, eastBeam);
    disposables.push(gantrySpanZ);

    // Instanced perimeter steel ribs (24 total in 1 draw call!)
    const ribGeo = new THREE.BoxGeometry(0.32, 4.4, 0.36);
    const ribInst = new THREE.InstancedMesh(ribGeo, gantryMat, 24);
    const dummy = new THREE.Object3D();
    let ribIdx = 0;
    for (let i = 0; i < 6; i++) {
      const z = -18 + i * 7.2;
      dummy.position.set(-arenaHalfW - 0.05, 2.2, z);
      dummy.updateMatrix();
      ribInst.setMatrixAt(ribIdx++, dummy.matrix);

      dummy.position.set(arenaHalfW + 0.05, 2.2, z);
      dummy.updateMatrix();
      ribInst.setMatrixAt(ribIdx++, dummy.matrix);
    }
    for (let i = 0; i < 6; i++) {
      const x = -13 + i * 5.2;
      dummy.position.set(x, 2.2, -arenaHalfL - 0.05);
      dummy.updateMatrix();
      ribInst.setMatrixAt(ribIdx++, dummy.matrix);

      dummy.position.set(x, 2.2, arenaHalfL + 0.05);
      dummy.updateMatrix();
      ribInst.setMatrixAt(ribIdx++, dummy.matrix);
    }
    ribInst.instanceMatrix.needsUpdate = true;
    ribInst.computeBoundingSphere();
    group.add(ribInst);
    disposables.push(ribGeo);
  } else {
    buildThemedDecor(arenaId);
  }

  // 5. Destructible Tactical Barrier Walls (8 total!)
  const addDestructibleWall = (
    id: string,
    cx: number,
    baseY: number,
    cz: number,
    w: number,
    h: number,
    d: number,
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = new THREE.MeshStandardMaterial({
      map: textures.destructibleMap,
      bumpMap: textures.destructibleMap,
      bumpScale: 0.04,
      roughness: 0.58,
      metalness: 0.26,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, baseY + h / 2, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.destructibleId = id;
    group.add(mesh);
    disposables.push(geo, mat);

    const collider: ColliderBox = {
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: baseY,
      maxY: baseY + h,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      active: true,
    };
    solidColliders.push(collider);

    destructibleWalls.push({
      id,
      mesh,
      material: mat,
      collider,
      center: new THREE.Vector3(cx, baseY + h / 2, cz),
      width: w,
      height: h,
      hp: 120,
      maxHp: 120,
      cracked: false,
      flashTimer: 0,
    });
  };

  addDestructibleWall('mid-west', -6.3, 0, 0, 4.2, 2.8, 0.45);
  addDestructibleWall('mid-east', 6.3, 0, 0, 4.2, 2.8, 0.45);
  addDestructibleWall('ramp-south', 0, 0, 10.2, 4.2, 2.4, 0.45);
  addDestructibleWall('ramp-north', 0, 0, -10.2, 4.2, 2.4, 0.45);
  addDestructibleWall('flank-west', -11.8, 0, 0, 3.0, 2.7, 0.45);
  addDestructibleWall('flank-east', 11.8, 0, 0, 3.0, 2.7, 0.45);
  addDestructibleWall('bridge-south', 0, 2.0, 2.45, 3.6, 1.35, 0.32);
  addDestructibleWall('bridge-north', 0, 2.0, -2.45, 3.6, 1.35, 0.32);

  const resetDestructibleWalls = () => {
    for (const wall of destructibleWalls) {
      wall.hp = wall.maxHp;
      wall.cracked = false;
      wall.flashTimer = 0;
      wall.mesh.visible = true;
      wall.collider.active = true;
      wall.material.map = textures.destructibleMap;
      wall.material.emissive.setHex(0x000000);
      wall.material.emissiveIntensity = 0;
      wall.material.needsUpdate = true;
    }
  };

  const update = (dt: number) => {
    for (const wall of destructibleWalls) {
      if (!wall.collider.active) continue;
      if (wall.flashTimer > 0) {
        wall.flashTimer = Math.max(0, wall.flashTimer - dt);
        if (wall.flashTimer === 0) {
          wall.material.emissive.setHex(0x000000);
          wall.material.emissiveIntensity = 0;
        }
      }
    }
    elapsed += dt;
    for (const puff of steamPuffs) {
      const t = (elapsed * 0.35 + puff.phase) % 3;
      puff.mesh.position.y = puff.baseY + t;
      const s = 0.75 + t * 0.35;
      puff.mesh.scale.set(s, s * 0.85, s);
    }
  };

  return {
    group,
    skyColor: theme.skyColor,
    fogColor: theme.fogColor,
    fogDensity: theme.fogDensity,
    hemiSky: theme.hemiSky,
    hemiGround: theme.hemiGround,
    keyColor: theme.keyColor,
    rimColor: theme.rimColor,
    solidColliders,
    ramps,
    destructibleWalls,
    solidRayMeshes,
    bounds: {
      minX: -arenaHalfW + 0.45,
      maxX: arenaHalfW - 0.45,
      minZ: -arenaHalfL + 0.45,
      maxZ: arenaHalfL - 0.45,
    },
    resetDestructibleWalls,
    update,
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}
