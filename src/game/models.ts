import * as THREE from 'three';
import { TeamId } from '../types/game';
import { ArenaTextures, createNameplateTexture } from './textures';

export interface CarbineRig {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  reticleMesh: THREE.Mesh;
  magMesh: THREE.Mesh;
  boltMesh: THREE.Mesh;
  opticCenterLocal: THREE.Vector3;
  dispose: () => void;
}

export interface FighterRig {
  id: string;
  team: TeamId;
  isBot: boolean;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  torsoGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightKnee: THREE.Group;
  gunArmPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  carbine: CarbineRig;
  contactShadow: THREE.Mesh;
  nameplate: THREE.Sprite;
  nameplateTexture: THREE.CanvasTexture;
  hitboxMeshes: THREE.Mesh[];
  visorMaterial: THREE.MeshStandardMaterial;
  chestMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

// Shared geometries for character rigs (zero duplicate geometry allocations in 4v4)
interface SharedCharGeos {
  shadowGeo: THREE.PlaneGeometry;
  thighGeo: THREE.CapsuleGeometry;
  kneePadGeo: THREE.BoxGeometry;
  shinGeo: THREE.CylinderGeometry;
  bootSoleGeo: THREE.BoxGeometry;
  bootUpperGeo: THREE.BoxGeometry;
  pelvisGeo: THREE.CylinderGeometry;
  pouchGeo: THREE.BoxGeometry;
  chestCoreGeo: THREE.BoxGeometry;
  chestPlateGeo: THREE.BoxGeometry;
  collarGeo: THREE.CylinderGeometry;
  packGeo: THREE.BoxGeometry;
  antennaGeo: THREE.CylinderGeometry;
  neckGeo: THREE.CylinderGeometry;
  helmetDomeGeo: THREE.SphereGeometry;
  jawGuardGeo: THREE.CylinderGeometry;
  visorGeo: THREE.CylinderGeometry;
  earCupGeo: THREE.CylinderGeometry;
  nvgMountGeo: THREE.BoxGeometry;
  pauldronGeo: THREE.SphereGeometry;
  upperArmGeo: THREE.CylinderGeometry;
  forearmGeo: THREE.CylinderGeometry;
  gloveGeo: THREE.BoxGeometry;
}

let sharedCharGeos: SharedCharGeos | null = null;
function getSharedCharGeos(): SharedCharGeos {
  if (sharedCharGeos) return sharedCharGeos;
  sharedCharGeos = {
    shadowGeo: new THREE.PlaneGeometry(1.32, 1.32),
    thighGeo: new THREE.CapsuleGeometry(0.095, 0.24, 4, 8),
    kneePadGeo: new THREE.BoxGeometry(0.14, 0.13, 0.14),
    shinGeo: new THREE.CylinderGeometry(0.082, 0.064, 0.37, 8),
    bootSoleGeo: new THREE.BoxGeometry(0.15, 0.06, 0.27),
    bootUpperGeo: new THREE.BoxGeometry(0.135, 0.09, 0.2),
    pelvisGeo: new THREE.CylinderGeometry(0.21, 0.19, 0.19, 10),
    pouchGeo: new THREE.BoxGeometry(0.09, 0.13, 0.14),
    chestCoreGeo: new THREE.BoxGeometry(0.42, 0.48, 0.26),
    chestPlateGeo: new THREE.BoxGeometry(0.36, 0.34, 0.31),
    collarGeo: new THREE.CylinderGeometry(0.15, 0.19, 0.08, 10),
    packGeo: new THREE.BoxGeometry(0.28, 0.36, 0.13),
    antennaGeo: new THREE.CylinderGeometry(0.008, 0.012, 0.3, 6),
    neckGeo: new THREE.CylinderGeometry(0.075, 0.085, 0.12, 8),
    helmetDomeGeo: new THREE.SphereGeometry(0.165, 14, 10),
    jawGuardGeo: new THREE.CylinderGeometry(0.145, 0.125, 0.12, 10, 1, false, -Math.PI * 0.55, Math.PI * 1.1),
    visorGeo: new THREE.CylinderGeometry(0.155, 0.152, 0.075, 12, 1, false, Math.PI * 0.68, Math.PI * 0.64),
    earCupGeo: new THREE.CylinderGeometry(0.058, 0.058, 0.05, 8),
    nvgMountGeo: new THREE.BoxGeometry(0.07, 0.06, 0.04),
    pauldronGeo: new THREE.SphereGeometry(0.105, 8, 8),
    upperArmGeo: new THREE.CylinderGeometry(0.072, 0.062, 0.27, 8),
    forearmGeo: new THREE.CylinderGeometry(0.062, 0.05, 0.26, 8),
    gloveGeo: new THREE.BoxGeometry(0.085, 0.085, 0.11),
  };
  return sharedCharGeos;
}

export function createCarbineModel(
  reticleMap: THREE.CanvasTexture,
  gunmetalMap?: THREE.Texture,
  accentColor = 0x22d3ee,
  includeReticle = true,
): CarbineRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Companion PBR maps ride on gunmetalMap.userData so every call site that
  // passes the arena's diffuse texture gets the full metal-plate finish.
  const normalMap = (gunmetalMap?.userData?.gunmetalNormalMap as THREE.Texture | undefined) ?? null;
  const armMap = (gunmetalMap?.userData?.gunmetalArmMap as THREE.Texture | undefined) ?? null;

  const gunmetalMat = new THREE.MeshPhysicalMaterial({
    color: 0xb7c2cf,
    map: gunmetalMap ?? null,
    normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    // ARM texture: THREE reads roughness from G and metalness from B.
    roughnessMap: armMap,
    metalnessMap: armMap,
    metalness: 1,
    roughness: 0.9,
    clearcoat: 0.18,
    clearcoatRoughness: 0.3,
  });
  const polymerMat = new THREE.MeshStandardMaterial({
    color: 0x374151,
    map: gunmetalMap ?? null,
    normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: armMap,
    metalnessMap: armMap,
    metalness: 0.3,
    roughness: 1,
  });
  const chromeBarrelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.94,
    roughness: 0.16,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.75,
    metalness: 0.32,
    roughness: 0.35,
  });
  disposables.push(gunmetalMat, polymerMat, chromeBarrelMat, accentMat);

  const addGeo = (geo: THREE.BufferGeometry) => {
    disposables.push(geo);
    return geo;
  };

  // 1. Upper & Lower Receiver + Brass Deflector
  const upperReceiver = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.064, 0.062, 0.36)),
    gunmetalMat,
  );
  upperReceiver.position.set(0, 0.015, 0);
  group.add(upperReceiver);

  const lowerReceiver = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.058, 0.048, 0.28)),
    polymerMat,
  );
  lowerReceiver.position.set(0, -0.026, 0.015);
  group.add(lowerReceiver);

  const deflector = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.018, 0.028, 0.036)),
    gunmetalMat,
  );
  deflector.position.set(0.036, 0.016, 0.035);
  group.add(deflector);

  // 2. Full-length Top Picatinny Rail
  const rail = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.036, 0.014, 0.48)),
    polymerMat,
  );
  rail.position.set(0, 0.053, -0.06);
  group.add(rail);

  // 3. M-LOK Ventilated Handguard + Heat Shields + Angled Foregrip + PEQ Laser Box
  const handguard = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.056, 0.066, 0.27)),
    gunmetalMat,
  );
  handguard.position.set(0, 0.008, -0.305);
  group.add(handguard);

  const mlokStripL = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.006, 0.024, 0.21)),
    polymerMat,
  );
  mlokStripL.position.set(-0.03, 0.008, -0.305);
  const mlokStripR = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.006, 0.024, 0.21)),
    polymerMat,
  );
  mlokStripR.position.set(0.03, 0.008, -0.305);
  group.add(mlokStripL, mlokStripR);

  const foregrip = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.032, 0.082, 0.044)),
    polymerMat,
  );
  foregrip.position.set(0, -0.058, -0.295);
  foregrip.rotation.x = -0.24;
  group.add(foregrip);

  // PEQ Laser Module on forward top rail
  const peqBox = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.046, 0.024, 0.065)),
    polymerMat,
  );
  peqBox.position.set(0.012, 0.068, -0.36);
  group.add(peqBox);

  const peqEmitter = new THREE.Mesh(
    addGeo(new THREE.CylinderGeometry(0.006, 0.006, 0.01, 8)),
    accentMat,
  );
  peqEmitter.rotation.x = Math.PI / 2;
  peqEmitter.position.set(0.022, 0.068, -0.394);
  group.add(peqEmitter);

  // 4. Fluted Stainless Barrel + Gas Block + Multi-Port Compensator
  const barrel = new THREE.Mesh(
    addGeo(new THREE.CylinderGeometry(0.013, 0.015, 0.26, 12)),
    chromeBarrelMat,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, -0.5);
  group.add(barrel);

  const gasBlock = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.032, 0.04, 0.032)),
    gunmetalMat,
  );
  gasBlock.position.set(0, 0.016, -0.46);
  group.add(gasBlock);

  const muzzleBrake = new THREE.Mesh(
    addGeo(new THREE.CylinderGeometry(0.022, 0.018, 0.082, 10)),
    gunmetalMat,
  );
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.set(0, 0.012, -0.648);
  group.add(muzzleBrake);

  // 5. Adjustable Carbine Stock + Cheek Riser
  const stockTube = new THREE.Mesh(
    addGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.21, 8)),
    gunmetalMat,
  );
  stockTube.rotation.x = Math.PI / 2;
  stockTube.position.set(0, 0.012, 0.265);
  group.add(stockTube);

  const stockFrame = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.044, 0.115, 0.12)),
    polymerMat,
  );
  stockFrame.position.set(0, -0.018, 0.34);
  group.add(stockFrame);

  const buttPad = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.048, 0.128, 0.024)),
    gunmetalMat,
  );
  buttPad.position.set(0, -0.02, 0.405);
  group.add(buttPad);

  // 6. Ergonomic Pistol Grip + Trigger Guard
  const grip = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.04, 0.118, 0.052)),
    polymerMat,
  );
  grip.position.set(0, -0.09, 0.095);
  grip.rotation.x = 0.28;
  group.add(grip);

  const triggerGuard = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.016, 0.008, 0.065)),
    gunmetalMat,
  );
  triggerGuard.position.set(0, -0.056, 0.04);
  group.add(triggerGuard);

  // 7. Curved 30-Round Magazine with Team Stripe & Baseplate
  const magMesh = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.036, 0.165, 0.064)),
    polymerMat,
  );
  magMesh.position.set(0, -0.115, -0.075);
  magMesh.rotation.x = -0.16;
  group.add(magMesh);

  const magStripe = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.04, 0.016, 0.066)),
    accentMat,
  );
  magStripe.position.set(0, -0.045, 0);
  magMesh.add(magStripe);

  const magPlate = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.04, 0.016, 0.072)),
    gunmetalMat,
  );
  magPlate.position.set(0, -0.08, 0);
  magMesh.add(magPlate);

  // 8. Reciprocating Bolt Carrier + Receiver Accent Trim
  const boltMesh = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.014, 0.024, 0.078)),
    chromeBarrelMat,
  );
  boltMesh.position.set(0.034, 0.018, -0.015);
  group.add(boltMesh);

  const sideTrim = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.068, 0.01, 0.2)),
    accentMat,
  );
  sideTrim.position.set(0, 0.028, -0.02);
  group.add(sideTrim);

  // 9. Chamfered Holographic Reflex Optic / Scope Assembly
  const scopeBase = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.046, 0.018, 0.095)),
    gunmetalMat,
  );
  scopeBase.position.set(0, 0.068, -0.015);
  group.add(scopeBase);

  const opticCenterY = 0.106;
  const opticZ = -0.015;

  const hoodLeft = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.008, 0.054, 0.082)),
    polymerMat,
  );
  hoodLeft.position.set(-0.025, opticCenterY, opticZ);
  const hoodRight = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.008, 0.054, 0.082)),
    polymerMat,
  );
  hoodRight.position.set(0.025, opticCenterY, opticZ);
  const hoodTop = new THREE.Mesh(
    addGeo(new THREE.BoxGeometry(0.058, 0.009, 0.082)),
    gunmetalMat,
  );
  hoodTop.position.set(0, opticCenterY + 0.027, opticZ);
  const windageDial = new THREE.Mesh(
    addGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8)),
    chromeBarrelMat,
  );
  windageDial.rotation.z = Math.PI / 2;
  windageDial.position.set(0.033, opticCenterY - 0.01, opticZ);
  group.add(hoodLeft, hoodRight, hoodTop, windageDial);

  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.22,
    roughness: 0.05,
    metalness: 0.1,
    depthWrite: false,
  });
  disposables.push(lensMat);
  const lensMesh = new THREE.Mesh(
    addGeo(new THREE.PlaneGeometry(0.042, 0.044)),
    lensMat,
  );
  lensMesh.position.set(0, opticCenterY, opticZ - 0.012);
  group.add(lensMesh);

  const reticleMat = new THREE.MeshBasicMaterial({
    map: reticleMap,
    transparent: true,
    opacity: includeReticle ? 0.96 : 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(reticleMat);
  const reticleMesh = new THREE.Mesh(
    addGeo(new THREE.PlaneGeometry(0.033, 0.033)),
    reticleMat,
  );
  reticleMesh.position.set(0, opticCenterY, opticZ + 0.002);
  group.add(reticleMesh);

  // 10. Muzzle Point + Flash
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.012, -0.695);
  group.add(muzzlePoint);

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposables.push(flashMat);
  const muzzleFlash = new THREE.Mesh(
    addGeo(new THREE.OctahedronGeometry(0.078, 0)),
    flashMat,
  );
  muzzleFlash.scale.set(1, 1, 2.2);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  return {
    group,
    muzzlePoint,
    muzzleFlash,
    reticleMesh,
    magMesh,
    boltMesh,
    opticCenterLocal: new THREE.Vector3(0, opticCenterY, opticZ),
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function createFighterCharacter(
  textures: Pick<
    ArenaTextures,
    'reticleMap' | 'contactShadowMap' | 'gunmetalMap' | 'characterArmorMap'
  >,
  opts: {
    id: string;
    username: string;
    team: TeamId;
    isBot: boolean;
  },
): FighterRig {
  const root = new THREE.Group();
  const geos = getSharedCharGeos();
  const hitboxMeshes: THREE.Mesh[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const isCyan = opts.team === 'cyan';
  const accentHex = isCyan ? 0x06b6d4 : 0xf97316;
  const emissiveHex = isCyan ? 0x0e7490 : 0x7c2d12;
  const visorHex = isCyan ? 0x38bdf8 : 0xff453a;

  const ballisticMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    map: textures.characterArmorMap,
    bumpMap: textures.characterArmorMap,
    bumpScale: 0.015,
    metalness: 0.22,
    roughness: 0.72,
  });
  const armorPlateMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    map: textures.characterArmorMap,
    bumpMap: textures.characterArmorMap,
    bumpScale: 0.01,
    metalness: 0.58,
    roughness: 0.36,
  });
  const chestMaterial = new THREE.MeshStandardMaterial({
    color: accentHex,
    map: textures.characterArmorMap,
    emissive: emissiveHex,
    emissiveIntensity: 0.3,
    metalness: 0.34,
    roughness: 0.42,
  });
  const visorMaterial = new THREE.MeshStandardMaterial({
    color: visorHex,
    emissive: visorHex,
    emissiveIntensity: 1.45,
    metalness: 0.15,
    roughness: 0.12,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  disposables.push(ballisticMat, armorPlateMat, chestMaterial, visorMaterial, shadowMat);

  const contactShadow = new THREE.Mesh(geos.shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.022;
  root.add(contactShadow);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const registerHitbox = (mesh: THREE.Mesh, zone: 'head' | 'body') => {
    mesh.userData.hitbox = zone;
    mesh.userData.fighterId = opts.id;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    hitboxMeshes.push(mesh);
  };

  // Articulated Anatomical Legs (Thigh + Knee Pivot + Knee Pad + Shin + Combat Boot)
  const buildLeg = (xOffset: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(xOffset, 0.88, 0);

    const thigh = new THREE.Mesh(geos.thighGeo, ballisticMat);
    thigh.position.y = -0.21;
    registerHitbox(thigh, 'body');
    legGroup.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.43, 0);
    legGroup.add(kneePivot);

    const kneePad = new THREE.Mesh(geos.kneePadGeo, armorPlateMat);
    kneePad.position.set(0, 0.01, -0.05);
    registerHitbox(kneePad, 'body');
    kneePivot.add(kneePad);

    const shin = new THREE.Mesh(geos.shinGeo, armorPlateMat);
    shin.position.y = -0.2;
    registerHitbox(shin, 'body');
    kneePivot.add(shin);

    const bootSole = new THREE.Mesh(geos.bootSoleGeo, armorPlateMat);
    bootSole.position.set(0, -0.42, -0.04);
    registerHitbox(bootSole, 'body');
    kneePivot.add(bootSole);

    const bootUpper = new THREE.Mesh(geos.bootUpperGeo, ballisticMat);
    bootUpper.position.set(0, -0.37, -0.02);
    registerHitbox(bootUpper, 'body');
    kneePivot.add(bootUpper);

    return { legGroup, kneePivot };
  };

  const leftLegBuild = buildLeg(-0.155);
  const rightLegBuild = buildLeg(0.155);
  const leftLeg = leftLegBuild.legGroup;
  const rightLeg = rightLegBuild.legGroup;
  const leftKnee = leftLegBuild.kneePivot;
  const rightKnee = rightLegBuild.kneePivot;
  bodyPivot.add(leftLeg, rightLeg);

  // Articulated Torso + Ballistic Plate Carrier + Tactical Belt & Spine Pack
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.88, 0);
  bodyPivot.add(torsoGroup);

  const pelvis = new THREE.Mesh(geos.pelvisGeo, ballisticMat);
  pelvis.position.y = 0.06;
  registerHitbox(pelvis, 'body');
  torsoGroup.add(pelvis);

  const leftPouch = new THREE.Mesh(geos.pouchGeo, armorPlateMat);
  leftPouch.position.set(-0.22, 0.08, 0.02);
  const rightPouch = new THREE.Mesh(geos.pouchGeo, armorPlateMat);
  rightPouch.position.set(0.22, 0.08, 0.02);
  registerHitbox(leftPouch, 'body');
  registerHitbox(rightPouch, 'body');
  torsoGroup.add(leftPouch, rightPouch);

  const chestCore = new THREE.Mesh(geos.chestCoreGeo, ballisticMat);
  chestCore.position.y = 0.38;
  registerHitbox(chestCore, 'body');
  torsoGroup.add(chestCore);

  const chestPlate = new THREE.Mesh(geos.chestPlateGeo, chestMaterial);
  chestPlate.position.set(0, 0.41, -0.01);
  registerHitbox(chestPlate, 'body');
  torsoGroup.add(chestPlate);

  const collar = new THREE.Mesh(geos.collarGeo, armorPlateMat);
  collar.position.set(0, 0.65, 0);
  registerHitbox(collar, 'body');
  torsoGroup.add(collar);

  const pack = new THREE.Mesh(geos.packGeo, armorPlateMat);
  pack.position.set(0, 0.4, 0.18);
  registerHitbox(pack, 'body');
  torsoGroup.add(pack);

  const antenna = new THREE.Mesh(geos.antennaGeo, armorPlateMat);
  antenna.position.set(-0.1, 0.72, 0.21);
  torsoGroup.add(antenna);

  // Contoured Helmet, Neck, Jaw Guard, Comms Ear Cups, and Glowing Visor
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.69, 0);
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(geos.neckGeo, ballisticMat);
  neck.position.set(0, 0.04, 0);
  registerHitbox(neck, 'body');
  headGroup.add(neck);

  const helmetDome = new THREE.Mesh(geos.helmetDomeGeo, armorPlateMat);
  helmetDome.scale.set(0.95, 1.05, 1.06);
  helmetDome.position.set(0, 0.22, 0.01);
  registerHitbox(helmetDome, 'head');
  headGroup.add(helmetDome);

  const jawGuard = new THREE.Mesh(geos.jawGuardGeo, ballisticMat);
  jawGuard.rotation.y = Math.PI;
  jawGuard.position.set(0, 0.14, -0.02);
  registerHitbox(jawGuard, 'head');
  headGroup.add(jawGuard);

  const visor = new THREE.Mesh(geos.visorGeo, visorMaterial);
  visor.position.set(0, 0.21, -0.018);
  registerHitbox(visor, 'head');
  headGroup.add(visor);

  const leftEar = new THREE.Mesh(geos.earCupGeo, chestMaterial);
  leftEar.rotation.z = Math.PI / 2;
  leftEar.position.set(-0.165, 0.2, 0.02);
  const rightEar = new THREE.Mesh(geos.earCupGeo, chestMaterial);
  rightEar.rotation.z = Math.PI / 2;
  rightEar.position.set(0.165, 0.2, 0.02);
  registerHitbox(leftEar, 'head');
  registerHitbox(rightEar, 'head');
  headGroup.add(leftEar, rightEar);

  const nvgMount = new THREE.Mesh(geos.nvgMountGeo, armorPlateMat);
  nvgMount.position.set(0, 0.295, -0.155);
  registerHitbox(nvgMount, 'head');
  headGroup.add(nvgMount);

  // Articulated Right & Left Arms gripping the MK-IV Carbine
  const gunArmPivot = new THREE.Group();
  gunArmPivot.position.set(0.26, 0.54, -0.04);
  torsoGroup.add(gunArmPivot);

  const rPauldron = new THREE.Mesh(geos.pauldronGeo, chestMaterial);
  rPauldron.position.set(0.02, 0.02, 0);
  registerHitbox(rPauldron, 'body');
  gunArmPivot.add(rPauldron);

  const rUpperArm = new THREE.Mesh(geos.upperArmGeo, ballisticMat);
  rUpperArm.rotation.x = Math.PI / 2.8;
  rUpperArm.position.set(0, -0.08, -0.11);
  registerHitbox(rUpperArm, 'body');
  gunArmPivot.add(rUpperArm);

  const rForearm = new THREE.Mesh(geos.forearmGeo, armorPlateMat);
  rForearm.rotation.x = Math.PI / 2.1;
  rForearm.position.set(-0.02, -0.1, -0.32);
  registerHitbox(rForearm, 'body');
  gunArmPivot.add(rForearm);

  const rGlove = new THREE.Mesh(geos.gloveGeo, ballisticMat);
  rGlove.position.set(-0.03, -0.08, -0.45);
  registerHitbox(rGlove, 'body');
  gunArmPivot.add(rGlove);

  // Left Support Arm reaching across to the rifle's angled foregrip
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.26, 0.54, -0.04);
  torsoGroup.add(leftArmPivot);

  const lPauldron = new THREE.Mesh(geos.pauldronGeo, chestMaterial);
  lPauldron.position.set(-0.02, 0.02, 0);
  registerHitbox(lPauldron, 'body');
  leftArmPivot.add(lPauldron);

  const lUpperArm = new THREE.Mesh(geos.upperArmGeo, ballisticMat);
  lUpperArm.rotation.x = Math.PI / 2.6;
  lUpperArm.rotation.z = -0.34;
  lUpperArm.position.set(0.06, -0.09, -0.11);
  registerHitbox(lUpperArm, 'body');
  leftArmPivot.add(lUpperArm);

  const lForearm = new THREE.Mesh(geos.forearmGeo, armorPlateMat);
  lForearm.rotation.x = Math.PI / 2.05;
  lForearm.rotation.z = -0.58;
  lForearm.position.set(0.24, -0.09, -0.34);
  registerHitbox(lForearm, 'body');
  leftArmPivot.add(lForearm);

  const lGlove = new THREE.Mesh(geos.gloveGeo, ballisticMat);
  lGlove.position.set(0.38, -0.07, -0.5);
  registerHitbox(lGlove, 'body');
  leftArmPivot.add(lGlove);

  // Equipped MK-IV Carbine held in ready firing stance
  const carbine = createCarbineModel(
    textures.reticleMap,
    textures.gunmetalMap,
    accentHex,
    false,
  );
  carbine.group.scale.setScalar(1.18);
  carbine.group.position.set(-0.05, -0.02, -0.54);
  gunArmPivot.add(carbine.group);

  // Overhead floating nameplate sprite
  const nameplateTexture = createNameplateTexture(opts.username, opts.team, opts.isBot);
  const spriteMat = new THREE.SpriteMaterial({
    map: nameplateTexture,
    transparent: true,
    depthTest: true,
  });
  const nameplate = new THREE.Sprite(spriteMat);
  nameplate.position.set(0, 1.46, 0);
  nameplate.scale.set(1.52, 0.38, 1);
  torsoGroup.add(nameplate);
  disposables.push(nameplateTexture, spriteMat);

  return {
    id: opts.id,
    team: opts.team,
    isBot: opts.isBot,
    root,
    bodyPivot,
    headGroup,
    torsoGroup,
    leftLeg,
    rightLeg,
    leftKnee,
    rightKnee,
    gunArmPivot,
    leftArmPivot,
    carbine,
    contactShadow,
    nameplate,
    nameplateTexture,
    hitboxMeshes,
    visorMaterial,
    chestMaterial,
    dispose: () => {
      carbine.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
