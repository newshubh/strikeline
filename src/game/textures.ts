import * as THREE from 'three';
import { ArenaId } from '../types/game';

export interface ArenaTextures {
  skyboxMap: THREE.Texture;
  floorMap: THREE.Texture;
  coverMap: THREE.Texture;
  destructibleMap: THREE.Texture;
  gunmetalMap: THREE.Texture;
  gunmetalNormalMap: THREE.Texture;
  gunmetalArmMap: THREE.Texture;
  characterArmorMap: THREE.Texture;
  destructibleCrackedMap: THREE.CanvasTexture;
  reticleMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

const ASSET = `${import.meta.env.BASE_URL}src/assets/images/`;
const SKYBOX_URL = `${ASSET}arena_skybox_panorama_1796100342121.jpg`;
const COVER_URL = `${ASSET}tex_armor_wall_1796100342514.jpg`;
const BARRIER_URL = `${ASSET}tex_destructible_barrier_1796100343269.jpg`;
// CREDIT: gun metal plate textures by Poly Haven, CC0 — https://polyhaven.com/a/metal_plate_02
const GUNMETAL_DIFF_URL = `${ASSET}gun_metal_plate_diff_2k.jpg`;
const GUNMETAL_NOR_URL = `${ASSET}gun_metal_plate_nor_2k.jpg`;
const GUNMETAL_ARM_URL = `${ASSET}gun_metal_plate_arm_2k.jpg`;
const ARMOR_URL = `${ASSET}tex_character_armor_1796101513740.jpg`;

type FloorPalette = { r: number; g: number; b: number; variance: number; seed: number };

const FLOOR_PALETTES: Record<ArenaId, FloorPalette> = {
  'arena-one': { r: 44, g: 53, b: 66, variance: 22, seed: 101 }, // dark slate
  desert: { r: 201, g: 167, b: 122, variance: 26, seed: 202 }, // sun-baked sand
  ship: { r: 91, g: 107, b: 122, variance: 20, seed: 303 }, // steel deck
  city: { r: 48, g: 52, b: 58, variance: 18, seed: 404 }, // wet asphalt
  reactor: { r: 139, g: 136, b: 128, variance: 16, seed: 505 }, // poured concrete
};

/** Clean, non-lined floor surface: flat base colour plus fine grain and soft blotches only. */
export function createFloorTexture(arenaId: ArenaId, anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const palette = FLOOR_PALETTES[arenaId];

  let state = palette.seed;
  const rand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const image = ctx.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = (rand() - 0.5) * palette.variance;
    image.data[i] = Math.max(0, Math.min(255, palette.r + n));
    image.data[i + 1] = Math.max(0, Math.min(255, palette.g + n));
    image.data[i + 2] = Math.max(0, Math.min(255, palette.b + n));
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);

  // Low-frequency tonal patches — no seams, stripes or grid lines.
  for (let i = 0; i < 26; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const radius = 24 + rand() * 74;
    const light = rand() > 0.5;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, light ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 4);
  tex.anisotropy = anisotropy;
  return tex;
}

export function createArenaTextures(
  maxAnisotropy: number,
  arenaId: ArenaId = 'arena-one',
): ArenaTextures {
  const loader = new THREE.TextureLoader();

  const skyboxMap = loader.load(SKYBOX_URL);
  skyboxMap.colorSpace = THREE.SRGBColorSpace;
  skyboxMap.mapping = THREE.EquirectangularReflectionMapping;

  const floorMap = createFloorTexture(arenaId, maxAnisotropy);

  const coverMap = loader.load(COVER_URL);
  coverMap.colorSpace = THREE.SRGBColorSpace;
  coverMap.wrapS = THREE.RepeatWrapping;
  coverMap.wrapT = THREE.RepeatWrapping;
  coverMap.repeat.set(1.5, 1.5);
  coverMap.anisotropy = maxAnisotropy;

  const destructibleMap = loader.load(BARRIER_URL);
  destructibleMap.colorSpace = THREE.SRGBColorSpace;
  destructibleMap.wrapS = THREE.ClampToEdgeWrapping;
  destructibleMap.wrapT = THREE.ClampToEdgeWrapping;
  destructibleMap.anisotropy = maxAnisotropy;

  const gunmetalMap = loader.load(GUNMETAL_DIFF_URL);
  gunmetalMap.colorSpace = THREE.SRGBColorSpace;
  gunmetalMap.wrapS = THREE.RepeatWrapping;
  gunmetalMap.wrapT = THREE.RepeatWrapping;
  gunmetalMap.anisotropy = maxAnisotropy;

  // OpenGL normal map and packed ARM (AO=R, roughness=G, metallic=B) stay linear.
  const gunmetalNormalMap = loader.load(GUNMETAL_NOR_URL);
  gunmetalNormalMap.wrapS = THREE.RepeatWrapping;
  gunmetalNormalMap.wrapT = THREE.RepeatWrapping;
  gunmetalNormalMap.anisotropy = maxAnisotropy;

  const gunmetalArmMap = loader.load(GUNMETAL_ARM_URL);
  gunmetalArmMap.wrapS = THREE.RepeatWrapping;
  gunmetalArmMap.wrapT = THREE.RepeatWrapping;
  gunmetalArmMap.anisotropy = maxAnisotropy;

  // Carry the companion PBR maps on the diffuse texture so existing carbine
  // call sites (which only receive gunmetalMap) still get a realistic finish.
  gunmetalMap.userData.gunmetalNormalMap = gunmetalNormalMap;
  gunmetalMap.userData.gunmetalArmMap = gunmetalArmMap;

  const characterArmorMap = loader.load(ARMOR_URL);
  characterArmorMap.colorSpace = THREE.SRGBColorSpace;
  characterArmorMap.wrapS = THREE.RepeatWrapping;
  characterArmorMap.wrapT = THREE.RepeatWrapping;
  characterArmorMap.anisotropy = maxAnisotropy;

  const destructibleCrackedMap = buildCrackedBarrierTexture(maxAnisotropy);
  const reticleMap = buildReticleTexture();
  const contactShadowMap = buildContactShadowTexture();

  return {
    skyboxMap,
    floorMap,
    coverMap,
    destructibleMap,
    gunmetalMap,
    gunmetalNormalMap,
    gunmetalArmMap,
    characterArmorMap,
    destructibleCrackedMap,
    reticleMap,
    contactShadowMap,
    dispose: () => {
      skyboxMap.dispose();
      floorMap.dispose();
      coverMap.dispose();
      destructibleMap.dispose();
      gunmetalMap.dispose();
      gunmetalNormalMap.dispose();
      gunmetalArmMap.dispose();
      characterArmorMap.dispose();
      destructibleCrackedMap.dispose();
      reticleMap.dispose();
      contactShadowMap.dispose();
    },
  };
}

function buildCrackedBarrierTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Base scorched kevlar weave
  ctx.fillStyle = '#271e1a';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(x, y, 8, 8);
    }
  }

  // Hazard stripe band
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, size * 0.42, size, 52);
  ctx.fillStyle = '#111827';
  for (let x = -64; x < size + 64; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, size * 0.42);
    ctx.lineTo(x + 24, size * 0.42);
    ctx.lineTo(x - 4, size * 0.42 + 52);
    ctx.lineTo(x - 28, size * 0.42 + 52);
    ctx.closePath();
    ctx.fill();
  }

  // Draw the original barrier image underneath when loaded so cracks blend onto the high-res asset!
  const img = new Image();
  img.onload = () => {
    ctx.drawImage(img, 0, 0, size, size);
    drawFractures(ctx, size);
    tex.needsUpdate = true;
  };
  img.src = BARRIER_URL;

  drawFractures(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function drawFractures(ctx: CanvasRenderingContext2D, size: number): void {
  // Scorch tint
  ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
  ctx.fillRect(0, 0, size, size);

  // Heavy fracture cracks
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 5;
  const cx = size / 2;
  const cy = size / 2;
  const branches = [
    [cx, cy, cx - 90, cy - 110, 38, 28],
    [cx, cy, cx + 110, cy - 95, size - 28, 35],
    [cx, cy, cx - 105, cy + 125, 45, size - 25],
    [cx, cy, cx + 95, cy + 115, size - 42, size - 30],
    [cx, cy, cx - 15, cy - 155, cx + 22, 16],
    [cx, cy, cx + 160, cy + 12, size - 15, cy - 28],
  ];
  for (const b of branches) {
    ctx.beginPath();
    ctx.moveTo(b[0], b[1]);
    ctx.lineTo(b[2], b[3]);
    ctx.lineTo(b[4], b[5]);
    ctx.stroke();
  }

  // Glowing hot orange fracture core
  ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
  ctx.lineWidth = 2;
  for (const b of branches.slice(0, 4)) {
    ctx.beginPath();
    ctx.moveTo(b[0], b[1]);
    ctx.lineTo(b[2], b[3]);
    ctx.stroke();
  }
}

function buildReticleTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const c = size / 2;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(34, 211, 238, 0.95)';
  ctx.lineWidth = 3;
  const r = 34;
  const gap = 0.25;
  for (let i = 0; i < 4; i++) {
    const start = i * (Math.PI / 2) + gap;
    const end = (i + 1) * (Math.PI / 2) - gap;
    ctx.beginPath();
    ctx.arc(c, c, r, start, end);
    ctx.stroke();
  }

  ctx.lineWidth = 2.5;
  const ticks = [
    [c - r - 8, c, c - r + 4, c],
    [c + r - 4, c, c + r + 8, c],
    [c, c - r - 8, c, c - r + 4],
    [c, c + r - 4, c, c + r + 8],
  ];
  for (const [x1, y1, x2, y2] of ticks) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  ctx.fillStyle = '#22d3ee';
  ctx.beginPath();
  ctx.arc(c, c, 3.4, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.6)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNameplateTexture(
  label: string,
  team: 'cyan' | 'orange',
  isBot: boolean,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
  ctx.fillRect(16, 12, 224, 40);

  ctx.strokeStyle = team === 'cyan' ? '#22d3ee' : '#f97316';
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 12, 224, 40);

  ctx.fillStyle = team === 'cyan' ? '#cffafe' : '#ffedd5';
  ctx.font = '700 22px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const display = isBot ? `${label}` : label;
  ctx.fillText(display.slice(0, 16), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
