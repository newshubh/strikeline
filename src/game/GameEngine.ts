import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from '../audio/soundEngine';
import {
  ArenaId,
  BotDifficulty,
  ControlAction,
  GameScreen,
  GameSettings,
  HudSnapshot,
  MatchStats,
  MovementStance,
  PartyMode,
  RoundPhase,
  ServerFighter,
  ServerMatchSnapshot,
  TeamId,
} from '../types/game';
import { ArenaData, createArena, DestructibleWall } from './arena';
import { CarbineRig, createCarbineModel, createFighterCharacter, FighterRig } from './models';
import { EffectsPool } from './pools';
import { ArenaTextures, createArenaTextures, createFloorTexture } from './textures';

// Pre-allocated math helpers (Zero GC in render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

const PLAYER_RADIUS = 0.42;
const BOT_RADIUS = 0.44;
const STAND_EYE_Y = 1.7;
const CROUCH_EYE_Y = 1.05;
const SLIDE_EYE_Y = 0.84;

const GRAVITY = 27.0;
const JUMP_VELOCITY = 9.8;
const WALK_SPEED = 7.6;
const SPRINT_SPEED = 11.4;
const CROUCH_SPEED = 4.6;
const SLIDE_INITIAL_SPEED = 17.2;
const SLIDE_DURATION = 0.62;

const MAX_AMMO = 30;
const FIRE_INTERVAL = 0.095;
const RELOAD_DURATION = 1.3;
const PLAYER_BODY_DAMAGE = 25;
const PLAYER_HEAD_DAMAGE = 42;
const WALL_DAMAGE = 24;
const ROUNDS_TO_WIN = 5;
const ROUND_TIME_LIMIT = 75;

const BOT_CONFIG: Record<
  BotDifficulty,
  {
    aimJitter: number;
    fireInterval: number;
    bodyDamage: number;
    headDamage: number;
    reactionTime: number;
    strafeSpeed: number;
    burstMin: number;
    burstMax: number;
    burstPause: number;
    jumpChance: number;
    crouchChance: number;
  }
> = {
  casual: {
    aimJitter: 0.165,
    fireInterval: 0.27,
    bodyDamage: 8,
    headDamage: 13,
    reactionTime: 0.65,
    strafeSpeed: 4.4,
    burstMin: 0.28,
    burstMax: 0.48,
    burstPause: 0.9,
    jumpChance: 0.1,
    crouchChance: 0.1,
  },
  competitive: {
    aimJitter: 0.095,
    fireInterval: 0.17,
    bodyDamage: 14,
    headDamage: 22,
    reactionTime: 0.36,
    strafeSpeed: 6.4,
    burstMin: 0.35,
    burstMax: 0.65,
    burstPause: 0.48,
    jumpChance: 0.28,
    crouchChance: 0.28,
  },
  pro: {
    aimJitter: 0.048,
    fireInterval: 0.12,
    bodyDamage: 19,
    headDamage: 30,
    reactionTime: 0.2,
    strafeSpeed: 8.2,
    burstMin: 0.45,
    burstMax: 0.85,
    burstPause: 0.25,
    jumpChance: 0.48,
    crouchChance: 0.45,
  },
};

export interface MultiplayerShootPayload {
  botId?: string;
  start: [number, number, number];
  end: [number, number, number];
  hitKind: 'fighter' | 'wall' | 'world';
  targetId?: string;
  isHead?: boolean;
  wallId?: string;
  hitPoint?: [number, number, number];
}

export interface MultiplayerStatePayload {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: string;
}

export interface MultiplayerBotStatePayload {
  botId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  stance: string;
}

export interface RemoteDamageEvent {
  shooterId: string;
  shooterName: string;
  targetId: string;
  targetName: string;
  dmg: number;
  isHead: boolean;
  hp: number;
  alive: boolean;
  hitPoint?: [number, number, number];
}

export interface GameEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onPauseRequest: () => void;
  onChatToggleRequest: () => void;
  onWebGLContextLost: (lost: boolean) => void;
  onMultiplayerState?: (payload: MultiplayerStatePayload) => void;
  onMultiplayerBotState?: (payload: MultiplayerBotStatePayload) => void;
  onMultiplayerShoot?: (payload: MultiplayerShootPayload) => void;
}

interface FighterSim {
  id: string;
  username: string;
  team: TeamId;
  isBot: boolean;
  hp: number;
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  targetPos: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  pitch: number;
  stance: string;
  grounded: boolean;
  walkCycle: number;
  hitFlashTimer: number;
  muzzleTimer: number;
  rig: FighterRig;
  muzzleLight: THREE.PointLight;
  // Bot AI state (for solo or host-driven bots)
  ammo: number;
  reloadTimer: number;
  fireCooldown: number;
  reactionTimer: number;
  burstTimer: number;
  burstPauseTimer: number;
  strafeDir: number;
  strafeSwitchTimer: number;
  crouching: boolean;
  crouchTimer: number;
  lastKnownTargetPos: THREE.Vector3;
  targetWall: DestructibleWall | null;
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: GameEngineCallbacks;
  private settings: GameSettings;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private maxAnisotropy = 1;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;

  private textures!: ArenaTextures;
  private arena!: ArenaData;
  private effects!: EffectsPool;
  private playerWeapon!: CarbineRig;
  private muzzleLight!: THREE.PointLight;

  private fighters = new Map<string, FighterSim>();
  private raycaster = new THREE.Raycaster();
  private rayTargets: THREE.Object3D[] = [];
  private worldRayTargets: THREE.Object3D[] = [];

  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private screen: GameScreen = 'title';
  private titleOrbitAngle = 0.6;
  private spectatorAngle = 0.4;

  // Mode flags
  private isMultiplayer = false;
  private isMatchHost = false;
  private localFighterId = 'player';
  private localPlayerName = 'PLAYER';
  private localTeam: TeamId = 'cyan';
  private localAlive = true;
  private partyMode: PartyMode = '1v1';
  private multiplayerDifficulty: BotDifficulty = 'competitive';
  private chatOpen = false;
  private stateSendTimer = 0;
  private botSendTimer = 0;

  // Input state
  private heldCodes = new Set<string>();
  private jumpBufferTimer = 0;
  private coyoteTimer = 0;
  private adsToggled = false;
  private sprintToggled = false;
  private crouchToggled = false;
  private pointerLocked = false;

  // Player physics & look
  private playerPos = new THREE.Vector3(0, 0, 19);
  private playerVel = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private grounded = true;
  private currentEyeY = STAND_EYE_Y;
  private cameraRoll = 0;
  private cameraShake = 0;
  private stepDistAccum = 0;

  // Slide state
  private isSliding = false;
  private slideTimer = 0;
  private slideCooldown = 0;
  private slideDir = new THREE.Vector3(0, 0, -1);

  // Player weapon state
  private playerHp = 100;
  private ammo = MAX_AMMO;
  private fireCooldown = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private adsBlend = 0;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private gunKickZ = 0;
  private boltKickZ = 0;
  private weaponBobTime = 0;
  private muzzleFlashTimer = 0;
  private currentSpread = 0;

  // Match & round state
  private roundPhase: RoundPhase = 'countdown';
  private playerRounds = 0;
  private botRounds = 0;
  private currentRound = 1;
  private roundTimeLeft = ROUND_TIME_LIMIT;
  private countdownLeft = 2.4;
  private lastCountdownBeep = 4;
  private roundEndTimer = 0;
  private roundBannerText = '';
  private roundWinner: 'player' | 'bot' | 'draw' | null = null;
  private matchWinner: 'player' | 'bot' | null = null;
  private hitstopTimer = 0;

  // HUD feedback & FPS counters
  private hitmarkerType: 'none' | 'body' | 'head' = 'none';
  private hitmarkerTimer = 0;
  private hitmarkerSeq = 0;
  private damageIndicatorAngle: number | null = null;
  private damageIndicatorStrength = 0;
  private damageIndicatorTimer = 0;
  private damageFlashSeq = 0;
  private hudEmitTimer = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private currentFrameTimeMs = 16.7;

  private stats: MatchStats = {
    shotsFired: 0,
    shotsHit: 0,
    headshots: 0,
    damageDealt: 0,
    wallsBroken: 0,
  };

  constructor(
    container: HTMLElement,
    settings: GameSettings,
    callbacks: GameEngineCallbacks,
  ) {
    this.container = container;
    this.settings = settings;
    this.callbacks = callbacks;

    this.initRendererAndScene();
    this.bindEvents();
    this.resetMatch();
    this.lastTime = performance.now();
    this.loop();
  }

  private detectSoftwareGl(): boolean {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return false;
    }
  }

  private initRendererAndScene(): void {
    this.isSoftwareGl = this.detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5),
    );
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x0b1628);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0x0c192c, 0.0085);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const aspect = Math.max(1, this.container.clientWidth) / Math.max(1, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, aspect, 0.05, 240);
    this.scene.add(this.camera);

    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.8);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff3e0, 1.65);
    this.keyLight.position.set(18, 34, 16);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 90;
    this.keyLight.shadow.camera.left = -26;
    this.keyLight.shadow.camera.right = 26;
    this.keyLight.shadow.camera.top = 28;
    this.keyLight.shadow.camera.bottom = -28;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.62);
    this.rimLight.position.set(-20, 16, -24);
    this.scene.add(this.rimLight);

    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createArenaTextures(this.maxAnisotropy, this.settings.arenaId);
    this.arena = createArena(this.textures, this.settings.arenaId);
    this.scene.add(this.arena.group);
    this.worldRayTargets = [
      ...this.arena.solidRayMeshes,
      ...this.arena.destructibleWalls.map((w) => w.mesh),
    ];
    this.applyArenaTheme();

    this.effects = new EffectsPool(this.scene);

    this.playerWeapon = createCarbineModel(
      this.textures.reticleMap,
      this.textures.gunmetalMap,
      0x22d3ee,
      true,
    );
    this.playerWeapon.group.position.set(0.24, -0.22, -0.44);
    this.camera.add(this.playerWeapon.group);

    this.muzzleLight = new THREE.PointLight(0xfde047, 0, 6);
    this.muzzleLight.position.set(0.15, -0.1, -0.9);
    this.camera.add(this.muzzleLight);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private applyArenaTheme(): void {
    // Theme fields are optional so this stays compatible with arenas that don't provide them.
    const theme = this.arena as ArenaData &
      Partial<{
        skyColor: number;
        fogColor: number;
        fogDensity: number;
        hemiSky: number;
        hemiGround: number;
        keyColor: number;
        rimColor: number;
      }>;

    if (typeof theme.skyColor === 'number') {
      this.scene.background = new THREE.Color(theme.skyColor);
    }
    const fog = this.scene.fog;
    if (fog instanceof THREE.FogExp2) {
      if (typeof theme.fogColor === 'number') fog.color.setHex(theme.fogColor);
      if (typeof theme.fogDensity === 'number') fog.density = theme.fogDensity;
    }
    if (typeof theme.hemiSky === 'number') this.hemiLight.color.setHex(theme.hemiSky);
    if (typeof theme.hemiGround === 'number') this.hemiLight.groundColor.setHex(theme.hemiGround);
    if (typeof theme.keyColor === 'number') this.keyLight.color.setHex(theme.keyColor);
    if (typeof theme.rimColor === 'number') this.rimLight.color.setHex(theme.rimColor);
  }

  private switchArena(arenaId: ArenaId): void {
    this.scene.remove(this.arena.group);
    this.arena.dispose();

    const oldFloorMap = this.textures.floorMap;
    this.textures.floorMap = createFloorTexture(arenaId, this.maxAnisotropy);
    oldFloorMap.dispose();

    this.arena = createArena(this.textures, arenaId);
    this.scene.add(this.arena.group);
    this.worldRayTargets = [
      ...this.arena.solidRayMeshes,
      ...this.arena.destructibleWalls.map((w) => w.mesh),
    ];
    this.rebuildRayTargets();
    this.applyArenaTheme();

    if (this.isMultiplayer) {
      // Live match state is server-authoritative: swap visuals only, leave the round alone.
      this.effects.clearActive();
    } else {
      this.resetMatch();
    }
    this.emitHudNow();
  }

  private clearFighters(): void {
    for (const f of this.fighters.values()) {
      this.scene.remove(f.rig.root);
      f.rig.dispose();
    }
    this.fighters.clear();
  }

  private spawnFighterSim(opts: {
    id: string;
    username: string;
    team: TeamId;
    isBot: boolean;
    x: number;
    y: number;
    z: number;
    yaw: number;
    hp?: number;
    alive?: boolean;
  }): FighterSim {
    const rig = createFighterCharacter(this.textures, {
      id: opts.id,
      username: opts.username,
      team: opts.team,
      isBot: opts.isBot,
    });
    const muzzleLight = new THREE.PointLight(opts.team === 'cyan' ? 0x38bdf8 : 0xfb923c, 0, 7);
    rig.root.add(muzzleLight);
    rig.root.position.set(opts.x, opts.y, opts.z);
    rig.root.rotation.y = opts.yaw;
    this.scene.add(rig.root);

    const diff = this.isMultiplayer ? this.multiplayerDifficulty : this.settings.difficulty;
    const sim: FighterSim = {
      id: opts.id,
      username: opts.username,
      team: opts.team,
      isBot: opts.isBot,
      hp: opts.hp ?? 100,
      alive: opts.alive ?? true,
      pos: new THREE.Vector3(opts.x, opts.y, opts.z),
      vel: new THREE.Vector3(),
      targetPos: new THREE.Vector3(opts.x, opts.y, opts.z),
      yaw: opts.yaw,
      targetYaw: opts.yaw,
      pitch: 0,
      stance: 'STAND',
      grounded: true,
      walkCycle: 0,
      hitFlashTimer: 0,
      muzzleTimer: 0,
      rig,
      muzzleLight,
      ammo: MAX_AMMO,
      reloadTimer: 0,
      fireCooldown: 0,
      reactionTimer: BOT_CONFIG[diff].reactionTime,
      burstTimer: 0,
      burstPauseTimer: 0,
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      strafeSwitchTimer: 1.0 + Math.random() * 0.6,
      crouching: false,
      crouchTimer: 0,
      lastKnownTargetPos: new THREE.Vector3(0, 1.4, opts.team === 'cyan' ? -19 : 19),
      targetWall: null,
    };

    if (this.isMultiplayer && opts.id === this.localFighterId) {
      rig.root.visible = false;
    } else {
      rig.root.visible = sim.alive;
    }

    this.fighters.set(opts.id, sim);
    return sim;
  }

  private rebuildRayTargets(): void {
    const fighterMeshes: THREE.Object3D[] = [];
    for (const f of this.fighters.values()) {
      if (this.isMultiplayer && f.id === this.localFighterId) continue;
      fighterMeshes.push(...f.rig.hitboxMeshes);
    }
    this.rayTargets = [...this.worldRayTargets, ...fighterMeshes];
  }

  // Event Handlers
  private onKeyDown = (e: KeyboardEvent) => {
    if (this.screen !== 'playing') return;
    if (this.chatOpen) return;

    if (e.code === this.settings.keybinds.chat) {
      e.preventDefault();
      this.callbacks.onChatToggleRequest();
      return;
    }

    if (e.code === 'Escape') return;
    this.heldCodes.add(e.code);
    this.handleEdgeAction(e.code, true);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldCodes.delete(e.code);
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.screen !== 'playing' || this.chatOpen) return;
    soundEngine.unlock();

    if (!this.pointerLocked) {
      this.requestLock();
      return;
    }

    const code = `Mouse${e.button}`;
    this.heldCodes.add(code);
    this.handleEdgeAction(code, true);
  };

  private onMouseUp = (e: MouseEvent) => {
    const code = `Mouse${e.button}`;
    this.heldCodes.delete(code);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.screen !== 'playing' || !this.pointerLocked || this.chatOpen) return;
    const baseSens = 0.0021 * this.settings.sensitivity;
    const adsScale =
      1 - this.adsBlend * (1 - this.settings.adsSensitivityMultiplier);
    const sens = baseSens * adsScale;

    const dx = THREE.MathUtils.clamp(e.movementX, -220, 220);
    const dy = THREE.MathUtils.clamp(e.movementY, -220, 220);

    this.yaw -= dx * sens;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch - dy * sens,
      -Math.PI / 2 + 0.06,
      Math.PI / 2 - 0.06,
    );
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.screen === 'playing') {
      e.preventDefault();
    }
  };

  private onPointerLockChange = () => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.pointerLocked = locked;
    if (!locked) {
      this.clearHeldInputs();
      if (this.screen === 'playing' && !this.chatOpen) {
        this.callbacks.onPauseRequest();
      }
    }
    this.emitHudNow();
  };

  private onWindowBlur = () => {
    this.clearHeldInputs();
  };

  private onResize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5),
    );
  };

  private onWebGLContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onWebGLContextLost(true);
  };

  private onWebGLContextRestored = () => {
    this.callbacks.onWebGLContextLost(false);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onWebGLContextLost);
    dom.addEventListener('webglcontextrestored', this.onWebGLContextRestored);
  }

  private clearHeldInputs(): void {
    this.heldCodes.clear();
    this.adsToggled = false;
    this.sprintToggled = false;
    this.crouchToggled = false;
  }

  private handleEdgeAction(code: string, isDown: boolean): void {
    if (!isDown || !this.localAlive) return;
    const kb = this.settings.keybinds;

    if (code === kb.jump) {
      this.jumpBufferTimer = 0.12;
    }
    if (code === kb.reload) {
      this.tryStartReload();
    }
    if (code === kb.slide) {
      this.tryStartSlide();
    }
    if (code === kb.ads && !this.settings.holdAds) {
      this.adsToggled = !this.adsToggled;
    }
    if (code === kb.sprint && !this.settings.holdSprint) {
      this.sprintToggled = !this.sprintToggled;
    }
    if (code === kb.crouch && !this.settings.holdCrouch) {
      this.crouchToggled = !this.crouchToggled;
    }
  }

  private isActionActive(action: ControlAction): boolean {
    if (this.chatOpen) return false;
    const code = this.settings.keybinds[action];
    const held = this.heldCodes.has(code);
    if (action === 'ads' && !this.settings.holdAds) return this.adsToggled;
    if (action === 'sprint' && !this.settings.holdSprint) return this.sprintToggled;
    if (action === 'crouch' && !this.settings.holdCrouch) return this.crouchToggled;
    return held;
  }

  // Public Controls
  public setChatOpen(open: boolean): void {
    this.chatOpen = open;
    if (open) {
      this.clearHeldInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    } else if (this.screen === 'playing') {
      this.requestLock();
    }
    this.emitHudNow();
  }

  public setScreen(nextScreen: GameScreen): void {
    this.screen = nextScreen;
    if (nextScreen === 'playing') {
      this.playerWeapon.group.visible = this.localAlive;
      soundEngine.unlock();
      if (!this.chatOpen) {
        this.requestLock();
      }
    } else {
      this.chatOpen = false;
      this.clearHeldInputs();
      if (nextScreen === 'title') {
        this.playerWeapon.group.visible = false;
      }
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    }
    this.emitHudNow();
  }

  public requestLock(): void {
    try {
      this.renderer.domElement.requestPointerLock();
    } catch {
      // Ignore pointer lock rejection
    }
  }

  public updateSettings(next: GameSettings): void {
    const arenaChanged = next.arenaId !== this.settings.arenaId;
    this.settings = next;
    soundEngine.configure({
      sfxEnabled: next.sfxEnabled,
      musicEnabled: next.musicEnabled,
      sfxVolume: next.sfxVolume,
      musicVolume: next.musicVolume,
    });
    if (arenaChanged) this.switchArena(next.arenaId);
  }

  // Solo 1v1 Match Setup
  public resetMatch(): void {
    this.isMultiplayer = false;
    this.isMatchHost = false;
    this.localFighterId = 'player';
    this.localPlayerName = 'PLAYER';
    this.localTeam = 'cyan';
    this.localAlive = true;
    this.partyMode = '1v1';
    this.playerRounds = 0;
    this.botRounds = 0;
    this.currentRound = 1;
    this.matchWinner = null;
    this.stats = {
      shotsFired: 0,
      shotsHit: 0,
      headshots: 0,
      damageDealt: 0,
      wallsBroken: 0,
    };

    this.clearFighters();
    this.spawnFighterSim({
      id: 'bot',
      username: 'Rival Bot',
      team: 'orange',
      isBot: true,
      x: 0,
      y: 0,
      z: -19,
      yaw: Math.PI,
    });
    this.rebuildRayTargets();
    this.resetSoloRound();
  }

  private resetSoloRound(): void {
    this.arena.resetDestructibleWalls();
    this.effects.clearActive();
    this.resetLocalPlayer(0, 0, 19, 0);

    const bot = this.fighters.get('bot');
    if (bot) {
      bot.hp = 100;
      bot.alive = true;
      bot.pos.set(0, 0, -19);
      bot.vel.set(0, 0, 0);
      bot.yaw = Math.PI;
      bot.grounded = true;
      bot.ammo = MAX_AMMO;
      bot.reloadTimer = 0;
      bot.fireCooldown = 0;
      bot.reactionTimer = BOT_CONFIG[this.settings.difficulty].reactionTime;
      bot.burstTimer = 0;
      bot.burstPauseTimer = 0;
      bot.strafeDir = Math.random() > 0.5 ? 1 : -1;
      bot.strafeSwitchTimer = 1.2;
      bot.crouching = false;
      bot.crouchTimer = 0;
      bot.hitFlashTimer = 0;
      bot.targetWall = null;
      bot.lastKnownTargetPos.set(0, 1.4, 19);
      bot.rig.root.visible = true;
      bot.rig.root.position.copy(bot.pos);
      bot.rig.root.rotation.y = bot.yaw;
      bot.rig.chestMaterial.emissive.setHex(0x7c2d12);
      bot.rig.chestMaterial.emissiveIntensity = 0.3;
    }

    this.roundPhase = 'countdown';
    this.roundTimeLeft = ROUND_TIME_LIMIT;
    this.countdownLeft = 2.4;
    this.lastCountdownBeep = 4;
    this.roundWinner = null;
    this.roundBannerText = 'ROUND ' + this.currentRound;
    this.hitstopTimer = 0;
    this.emitHudNow();
  }

  // Multiplayer Match Sync Methods
  public startMultiplayerMatch(
    localId: string,
    isHost: boolean,
    difficulty: BotDifficulty,
    partyMode: PartyMode,
    snapshot: ServerMatchSnapshot,
  ): void {
    this.isMultiplayer = true;
    this.isMatchHost = isHost;
    this.localFighterId = localId;
    this.localPlayerName = localId.trim() || this.localPlayerName;
    this.multiplayerDifficulty = difficulty;
    this.partyMode = partyMode;
    this.stats = {
      shotsFired: 0,
      shotsHit: 0,
      headshots: 0,
      damageDealt: 0,
      wallsBroken: 0,
    };

    const me = snapshot.fighters.find((f) => f.id === localId);
    this.localTeam = me?.team || 'cyan';

    this.applyServerMatchSnapshot(snapshot, true);
  }

  public applyServerMatchSnapshot(snapshot: ServerMatchSnapshot, isRoundStart: boolean): void {
    this.currentRound = snapshot.roundNumber;
    this.roundPhase = snapshot.roundPhase;
    this.countdownLeft = snapshot.countdownLeft;
    this.roundTimeLeft = snapshot.roundTimeLeft;

    this.playerRounds =
      this.localTeam === 'cyan' ? snapshot.cyanRounds : snapshot.orangeRounds;
    this.botRounds =
      this.localTeam === 'cyan' ? snapshot.orangeRounds : snapshot.cyanRounds;

    if (snapshot.roundWinner === 'draw') {
      this.roundWinner = 'draw';
      this.roundBannerText = 'DRAW ROUND';
    } else if (snapshot.roundWinner) {
      this.roundWinner = snapshot.roundWinner === this.localTeam ? 'player' : 'bot';
      this.roundBannerText =
        snapshot.roundWinner === this.localTeam ? 'ROUND WON' : 'ROUND LOST';
    } else if (snapshot.roundPhase === 'countdown') {
      this.roundWinner = null;
      this.roundBannerText = 'ROUND ' + snapshot.roundNumber;
    } else {
      this.roundBannerText = '';
    }

    if (snapshot.matchWinner) {
      this.matchWinner = snapshot.matchWinner === this.localTeam ? 'player' : 'bot';
    } else {
      this.matchWinner = null;
    }

    if (isRoundStart) {
      this.arena.resetDestructibleWalls();
      this.effects.clearActive();
      this.clearFighters();

      for (const sf of snapshot.fighters) {
        this.spawnFighterSim(sf);
        if (sf.id === this.localFighterId) {
          this.localTeam = sf.team;
          this.localAlive = sf.alive;
          this.resetLocalPlayer(sf.x, sf.y, sf.z, sf.yaw);
          this.playerHp = sf.hp;
        }
      }
      this.rebuildRayTargets();
    } else {
      // Sync wall HP & fighter HP/alive states
      for (const wall of this.arena.destructibleWalls) {
        const hp = snapshot.walls[wall.id];
        if (typeof hp === 'number') {
          this.syncWallVisual(wall, hp);
        }
      }
      for (const sf of snapshot.fighters) {
        if (sf.id === this.localFighterId) {
          this.playerHp = sf.hp;
          this.localAlive = sf.alive;
          this.playerWeapon.group.visible = sf.alive && this.screen === 'playing';
        }
        const sim = this.fighters.get(sf.id);
        if (sim) {
          sim.hp = sf.hp;
          sim.alive = sf.alive;
          if (sim.id !== this.localFighterId) {
            sim.rig.root.visible = sf.alive;
          }
        }
      }
    }

    this.emitHudNow();
  }

  public applyRemoteFighterState(f: {
    id: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    stance: string;
  }): void {
    const sim = this.fighters.get(f.id);
    if (!sim || f.id === this.localFighterId) return;
    sim.targetPos.set(f.x, f.y, f.z);
    sim.targetYaw = f.yaw;
    sim.pitch = f.pitch;
    sim.stance = f.stance;
  }

  public applyRemoteTracer(
    shooterId: string,
    team: TeamId,
    start: [number, number, number],
    end: [number, number, number],
  ): void {
    if (shooterId === this.localFighterId) return;
    if (this.isMatchHost && this.fighters.get(shooterId)?.isBot) return;

    _vecA.set(start[0], start[1], start[2]);
    _vecB.set(end[0], end[1], end[2]);
    const color = team === 'cyan' ? 0x38bdf8 : 0xf97316;
    this.effects.spawnTracer(_vecA, _vecB, color);

    const sim = this.fighters.get(shooterId);
    if (sim) {
      sim.rig.carbine.muzzleFlash.visible = true;
      sim.rig.carbine.muzzleFlash.rotation.z = Math.random() * Math.PI;
      sim.muzzleTimer = 0.045;
      sim.muzzleLight.intensity = 2.4;
      const dist = _vecA.distanceTo(this.playerPos);
      soundEngine.playBotShot(dist);
    }
  }

  public applyRemoteDamage(evt: RemoteDamageEvent): void {
    if (evt.shooterId === this.localFighterId) {
      this.stats.shotsHit++;
      this.stats.damageDealt += evt.dmg;
      if (evt.isHead) this.stats.headshots++;
      this.hitmarkerType = evt.isHead ? 'head' : 'body';
      this.hitmarkerTimer = 0.16;
      this.hitmarkerSeq++;
      soundEngine.playHitmarker(evt.isHead);
    }

    if (evt.targetId === this.localFighterId) {
      this.playerHp = evt.hp;
      this.localAlive = evt.alive;
      this.cameraShake = Math.max(this.cameraShake, 0.045);
      this.damageFlashSeq++;

      const shooter = this.fighters.get(evt.shooterId);
      if (shooter) {
        const dx = shooter.pos.x - this.playerPos.x;
        const dz = shooter.pos.z - this.playerPos.z;
        const forwardDot = dx * -Math.sin(this.yaw) + dz * -Math.cos(this.yaw);
        const rightDot = dx * Math.cos(this.yaw) + dz * -Math.sin(this.yaw);
        this.damageIndicatorAngle = Math.atan2(rightDot, forwardDot);
        this.damageIndicatorStrength = Math.max(0.35, Math.min(1, evt.dmg / 42));
        this.damageIndicatorTimer = 0.85;
      }
      soundEngine.playPlayerHit();

      if (!evt.alive) {
        this.playerWeapon.group.visible = false;
        this.clearHeldInputs();
      }
    }

    const targetSim = this.fighters.get(evt.targetId);
    if (targetSim) {
      targetSim.hp = evt.hp;
      targetSim.alive = evt.alive;
      targetSim.hitFlashTimer = 0.09;
      targetSim.rig.chestMaterial.emissive.setHex(evt.isHead ? 0xfef08a : 0xffffff);
      targetSim.rig.chestMaterial.emissiveIntensity = 1.6;

      if (evt.hitPoint) {
        _vecA.set(evt.hitPoint[0], evt.hitPoint[1], evt.hitPoint[2]);
        this.effects.spawnSparks(
          _vecA,
          _vecB.set(0, 1, 0),
          evt.isHead ? 0xfacc15 : 0xf97316,
          evt.isHead ? 10 : 6,
        );
      }
      if (!evt.alive && evt.targetId !== this.localFighterId) {
        targetSim.rig.root.visible = false;
        this.effects.spawnWallDebris(
          _vecD.set(targetSim.pos.x, targetSim.pos.y + 1.1, targetSim.pos.z),
          0.8,
          1.4,
          14,
        );
      }
    }

    this.emitHudNow();
  }

  public applyRemoteWallUpdate(
    wallId: string,
    hp: number,
    hitPoint?: [number, number, number],
    byId?: string,
  ): void {
    const wall = this.arena.destructibleWalls.find((w) => w.id === wallId);
    if (!wall) return;

    const wasActive = wall.collider.active;
    if (hitPoint) {
      _vecA.set(hitPoint[0], hitPoint[1], hitPoint[2]);
      this.effects.spawnSparks(_vecA, _vecB.set(0, 1, 0), 0xf59e0b, 5);
    }

    this.syncWallVisual(wall, hp);

    if (wasActive && hp <= 0) {
      if (byId === this.localFighterId) this.stats.wallsBroken++;
      soundEngine.playWallHit(true);
      this.effects.spawnWallDebris(wall.center, wall.width, wall.height, 18);
      this.cameraShake = Math.max(this.cameraShake, 0.018);
    } else if (hp > 0) {
      soundEngine.playWallHit(false);
    }
  }

  public applyServerPhase(
    roundPhase: RoundPhase,
    countdownLeft: number,
    roundTimeLeft: number,
  ): void {
    const prevPhase = this.roundPhase;
    this.roundPhase = roundPhase;
    this.countdownLeft = countdownLeft;
    this.roundTimeLeft = roundTimeLeft;
    if (roundPhase === 'countdown' && countdownLeft >= 1) {
      soundEngine.playRoundCue('countdown');
    } else if (roundPhase === 'active' && prevPhase === 'countdown') {
      this.roundBannerText = '';
      soundEngine.playRoundCue('go');
    }
    this.emitHudNow();
  }

  public applyServerTimer(roundTimeLeft: number): void {
    this.roundTimeLeft = roundTimeLeft;
  }

  private syncWallVisual(wall: DestructibleWall, hp: number): void {
    wall.hp = hp;
    if (hp <= 0) {
      wall.mesh.visible = false;
      wall.collider.active = false;
    } else {
      wall.mesh.visible = true;
      wall.collider.active = true;
      wall.flashTimer = 0.06;
      wall.material.emissive.setHex(0xf59e0b);
      wall.material.emissiveIntensity = 0.45;
      if (!wall.cracked && hp <= wall.maxHp * 0.55) {
        wall.cracked = true;
        wall.material.map = this.textures.destructibleCrackedMap;
        wall.material.needsUpdate = true;
      }
    }
  }

  private resetLocalPlayer(x: number, y: number, z: number, yaw: number): void {
    this.playerPos.set(x, y, z);
    this.playerVel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.grounded = true;
    this.currentEyeY = STAND_EYE_Y;
    this.isSliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.playerHp = 100;
    this.localAlive = true;
    this.ammo = MAX_AMMO;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.adsBlend = 0;
    this.adsToggled = false;
    this.crouchToggled = false;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.gunKickZ = 0;
    this.boltKickZ = 0;
    this.cameraRoll = 0;
    this.cameraShake = 0;
    this.damageIndicatorAngle = null;
    this.damageIndicatorStrength = 0;
    this.damageIndicatorTimer = 0;
    this.hitmarkerType = 'none';
    this.hitmarkerTimer = 0;
    this.playerWeapon.group.visible = this.screen === 'playing';
  }

  // Loop & Software-WebGL Pacing
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private loop = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.3) {
      this.currentFps = Math.max(1, Math.round(this.fpsFrames / this.fpsAccum));
      this.currentFrameTimeMs = Number(((this.fpsAccum / this.fpsFrames) * 1000).toFixed(1));
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.update(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  private update(dt: number): void {
    if (this.screen === 'title') {
      this.updateTitleShowcase(dt);
      return;
    }

    if (this.screen === 'paused' || this.screen === 'match_over') {
      this.effects.update(dt * 0.25);
      this.arena.update(dt);
      this.updateCameraTransform(dt, 'STAND');
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.effects.update(dt * 0.15);
      this.updateCameraTransform(dt, 'STAND');
      return;
    }

    const simDt = this.roundPhase === 'round_end' ? dt * 0.35 : dt;

    if (!this.isMultiplayer) {
      this.updateSoloRoundFlow(dt);
    }

    this.arena.update(simDt);
    this.effects.update(simDt);

    let stance: MovementStance = 'STAND';
    if (this.localAlive) {
      stance = this.updatePlayerMovement(simDt);
      this.updatePlayerWeapon(simDt, stance);

      if (this.isMultiplayer) {
        const localSim = this.fighters.get(this.localFighterId);
        if (localSim) {
          localSim.pos.copy(this.playerPos);
          localSim.yaw = this.yaw;
          localSim.pitch = this.pitch;
          localSim.stance = stance;
        }
        this.stateSendTimer += dt;
        if (this.stateSendTimer >= 0.04) {
          this.stateSendTimer = 0;
          this.callbacks.onMultiplayerState?.({
            x: Number(this.playerPos.x.toFixed(3)),
            y: Number(this.playerPos.y.toFixed(3)),
            z: Number(this.playerPos.z.toFixed(3)),
            yaw: Number(this.yaw.toFixed(4)),
            pitch: Number(this.pitch.toFixed(4)),
            stance,
          });
        }
      }
    }

    // Update all remote fighters & AI bots
    this.updateFighters(simDt);

    this.updateCameraTransform(simDt, stance);

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
      if (this.hitmarkerTimer === 0) this.hitmarkerType = 'none';
    }
    if (this.damageIndicatorTimer > 0) {
      const prevTimer = this.damageIndicatorTimer;
      this.damageIndicatorTimer = Math.max(0, prevTimer - dt);
      // Fade strength linearly over the indicator's remaining lifetime.
      this.damageIndicatorStrength *= this.damageIndicatorTimer / prevTimer;
      if (this.damageIndicatorTimer === 0) {
        this.damageIndicatorAngle = null;
        this.damageIndicatorStrength = 0;
      }
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.045) {
      this.hudEmitTimer = 0;
      this.emitHudNow(stance);
    }
  }

  private updateTitleShowcase(dt: number): void {
    this.titleOrbitAngle += dt * 0.16;
    const radius = 25;
    this.camera.position.set(
      Math.cos(this.titleOrbitAngle) * radius,
      9.5,
      Math.sin(this.titleOrbitAngle) * radius,
    );
    this.camera.lookAt(0, 1.5, 0);
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();

    const showcase = this.fighters.values().next().value as FighterSim | undefined;
    if (showcase) {
      showcase.rig.root.position.set(0, 2.0, 0);
      showcase.rig.root.rotation.y = this.titleOrbitAngle + Math.PI * 0.75;
      this.animateFighterPose(showcase, dt, 0.2);
    }
  }

  private updateSoloRoundFlow(dt: number): void {
    if (this.roundPhase === 'countdown') {
      this.countdownLeft -= dt;
      const ceilSec = Math.ceil(this.countdownLeft);
      if (ceilSec < this.lastCountdownBeep && ceilSec >= 1) {
        this.lastCountdownBeep = ceilSec;
        soundEngine.playRoundCue('countdown');
      }
      if (this.countdownLeft <= 0) {
        this.countdownLeft = 0;
        this.roundPhase = 'active';
        this.roundBannerText = '';
        soundEngine.playRoundCue('go');
        this.emitHudNow();
      }
      return;
    }

    if (this.roundPhase === 'active') {
      this.roundTimeLeft -= dt;
      if (this.roundTimeLeft <= 0) {
        this.roundTimeLeft = 0;
        const bot = this.fighters.get('bot');
        const bHp = bot ? bot.hp : 0;
        if (this.playerHp > bHp) {
          this.finishSoloRound('player');
        } else if (bHp > this.playerHp) {
          this.finishSoloRound('bot');
        } else {
          this.finishSoloRound('draw');
        }
      }
      return;
    }

    if (this.roundPhase === 'round_end') {
      this.roundEndTimer -= dt;
      if (this.roundEndTimer <= 0) {
        if (this.playerRounds >= ROUNDS_TO_WIN || this.botRounds >= ROUNDS_TO_WIN) {
          this.roundPhase = 'match_end';
          this.matchWinner = this.playerRounds >= ROUNDS_TO_WIN ? 'player' : 'bot';
          this.setScreen('match_over');
        } else {
          this.currentRound++;
          this.resetSoloRound();
        }
      }
    }
  }

  private finishSoloRound(winner: 'player' | 'bot' | 'draw'): void {
    if (this.roundPhase !== 'active') return;
    this.roundPhase = 'round_end';
    this.roundWinner = winner;
    this.roundEndTimer = 1.9;
    this.hitstopTimer = 0.045;

    if (winner === 'player') {
      this.playerRounds++;
      this.roundBannerText = 'ROUND WON';
      soundEngine.playRoundCue('win');
    } else if (winner === 'bot') {
      this.botRounds++;
      this.roundBannerText = 'ROUND LOST';
      soundEngine.playRoundCue('lose');
    } else {
      this.roundBannerText = 'DRAW ROUND';
    }
    this.emitHudNow();
  }

  // Movement: WASD, Shift Run, Ctrl Crouch, C Slide, Space Jump
  private tryStartSlide(): void {
    if (!this.grounded || this.isSliding || this.slideCooldown > 0) return;
    if (this.roundPhase === 'countdown') return;

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const moveZ =
      (this.isActionActive('moveForward') ? 1 : 0) -
      (this.isActionActive('moveBackward') ? 1 : 0);
    const moveX =
      (this.isActionActive('moveRight') ? 1 : 0) -
      (this.isActionActive('moveLeft') ? 1 : 0);

    this.slideDir.set(0, 0, 0);
    this.slideDir.addScaledVector(_forward, moveZ);
    this.slideDir.addScaledVector(_right, moveX);
    if (this.slideDir.lengthSq() < 0.01) {
      this.slideDir.copy(_forward);
    } else {
      this.slideDir.normalize();
    }

    this.isSliding = true;
    this.slideTimer = SLIDE_DURATION;
    this.slideCooldown = 0.42;
    this.playerVel.x = this.slideDir.x * SLIDE_INITIAL_SPEED;
    this.playerVel.z = this.slideDir.z * SLIDE_INITIAL_SPEED;
    soundEngine.playSlide();
  }

  private updatePlayerMovement(dt: number): MovementStance {
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.slideCooldown > 0) this.slideCooldown = Math.max(0, this.slideCooldown - dt);

    if (this.grounded) {
      this.coyoteTimer = 0.11;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    const canMove = this.roundPhase === 'active' || this.roundPhase === 'round_end';

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    let wishX = 0;
    let wishZ = 0;
    if (canMove) {
      const f =
        (this.isActionActive('moveForward') ? 1 : 0) -
        (this.isActionActive('moveBackward') ? 1 : 0);
      const r =
        (this.isActionActive('moveRight') ? 1 : 0) -
        (this.isActionActive('moveLeft') ? 1 : 0);
      _vecA.set(0, 0, 0).addScaledVector(_forward, f).addScaledVector(_right, r);
      if (_vecA.lengthSq() > 0.001) {
        _vecA.normalize();
        wishX = _vecA.x;
        wishZ = _vecA.z;
      }
    }

    const wantsAds = this.isActionActive('ads') && !this.isReloading;
    const wantsCrouch = this.isActionActive('crouch');
    const wantsSprint =
      this.isActionActive('sprint') &&
      !wantsAds &&
      !wantsCrouch &&
      (wishX !== 0 || wishZ !== 0);

    if (canMove && this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.playerVel.y = JUMP_VELOCITY;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      if (this.isSliding) {
        this.isSliding = false;
        this.slideTimer = 0;
        this.playerVel.x *= 0.92;
        this.playerVel.z *= 0.92;
      }
      soundEngine.playJump(false);
    }

    if (this.isSliding) {
      this.slideTimer -= dt;
      const decay = Math.exp(-1.55 * dt);
      this.playerVel.x = this.playerVel.x * decay + wishX * 4.5 * dt;
      this.playerVel.z = this.playerVel.z * decay + wishZ * 4.5 * dt;

      if (this.slideTimer <= 0) {
        this.isSliding = false;
      }
    } else {
      const targetSpeed = wantsCrouch
        ? CROUCH_SPEED
        : wantsSprint
          ? SPRINT_SPEED
          : wantsAds
            ? WALK_SPEED * 0.74
            : WALK_SPEED;

      const accel = this.grounded ? 18.5 : 5.8;
      this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, wishX * targetSpeed, accel, dt);
      this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, wishZ * targetSpeed, accel, dt);
    }

    this.playerVel.y -= GRAVITY * dt;

    const wasGrounded = this.grounded;
    this.moveCharacterWithCollisions(
      this.playerPos,
      this.playerVel,
      PLAYER_RADIUS,
      wantsCrouch || this.isSliding ? 1.15 : 1.85,
      dt,
      (isNowGrounded) => {
        if (!wasGrounded && isNowGrounded && this.playerVel.y < -4.5) {
          soundEngine.playJump(true);
        }
        this.grounded = isNowGrounded;
      },
    );

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.grounded && !this.isSliding && horizSpeed > 2.2) {
      this.stepDistAccum += horizSpeed * dt;
      const stepLen = wantsSprint ? 2.65 : 2.15;
      if (this.stepDistAccum >= stepLen) {
        this.stepDistAccum = 0;
        soundEngine.playFootstep(wantsSprint);
      }
    }

    const targetEye = this.isSliding
      ? SLIDE_EYE_Y
      : wantsCrouch
        ? CROUCH_EYE_Y
        : STAND_EYE_Y;
    this.currentEyeY = THREE.MathUtils.damp(this.currentEyeY, targetEye, 16, dt);

    if (this.isSliding) return 'SLIDE';
    if (!this.grounded) return 'AIR';
    if (wantsCrouch) return 'CROUCH';
    if (wantsSprint && horizSpeed > 8.2) return 'RUN';
    return 'STAND';
  }

  private moveCharacterWithCollisions(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    radius: number,
    height: number,
    dt: number,
    setGrounded: (g: boolean) => void,
  ): void {
    const colliders = this.arena.solidColliders;
    const stepUpMax = 0.35;

    pos.x += vel.x * dt;
    pos.x = THREE.MathUtils.clamp(
      pos.x,
      this.arena.bounds.minX + radius,
      this.arena.bounds.maxX - radius,
    );
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (!b.active) continue;
      if (pos.y + stepUpMax >= b.maxY || pos.y + height <= b.minY) continue;
      if (pos.z + radius > b.minZ && pos.z - radius < b.maxZ) {
        if (pos.x + radius > b.minX && pos.x - radius < b.maxX) {
          const pushLeft = pos.x + radius - b.minX;
          const pushRight = b.maxX - (pos.x - radius);
          pos.x = pushLeft < pushRight ? b.minX - radius : b.maxX + radius;
          vel.x = 0;
        }
      }
    }

    pos.z += vel.z * dt;
    pos.z = THREE.MathUtils.clamp(
      pos.z,
      this.arena.bounds.minZ + radius,
      this.arena.bounds.maxZ - radius,
    );
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (!b.active) continue;
      if (pos.y + stepUpMax >= b.maxY || pos.y + height <= b.minY) continue;
      if (pos.x + radius > b.minX && pos.x - radius < b.maxX) {
        if (pos.z + radius > b.minZ && pos.z - radius < b.maxZ) {
          const pushFront = pos.z + radius - b.minZ;
          const pushBack = b.maxZ - (pos.z - radius);
          pos.z = pushFront < pushBack ? b.minZ - radius : b.maxZ + radius;
          vel.z = 0;
        }
      }
    }

    let supportY = 0;
    for (let i = 0; i < this.arena.ramps.length; i++) {
      const r = this.arena.ramps[i];
      if (
        pos.x + radius * 0.5 > r.minX &&
        pos.x - radius * 0.5 < r.maxX &&
        pos.z >= r.minZ &&
        pos.z <= r.maxZ
      ) {
        const t = THREE.MathUtils.clamp((pos.z - r.minZ) / (r.maxZ - r.minZ), 0, 1);
        const rampY = THREE.MathUtils.lerp(r.yAtMinZ, r.yAtMaxZ, t);
        if (rampY <= pos.y + 0.55 && rampY > supportY) {
          supportY = rampY;
        }
      }
    }

    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (!b.active) continue;
      if (
        pos.x + radius * 0.85 > b.minX &&
        pos.x - radius * 0.85 < b.maxX &&
        pos.z + radius * 0.85 > b.minZ &&
        pos.z - radius * 0.85 < b.maxZ
      ) {
        if (b.maxY <= pos.y + 0.45 && b.maxY > supportY) {
          supportY = b.maxY;
        }
      }
    }

    pos.y += vel.y * dt;
    if (pos.y <= supportY) {
      pos.y = supportY;
      if (vel.y < 0) vel.y = 0;
      setGrounded(true);
    } else {
      setGrounded(false);
    }
  }

  // Weapon & Scope
  private tryStartReload(): void {
    if (this.isReloading || this.ammo >= MAX_AMMO) return;
    this.isReloading = true;
    this.reloadTimer = RELOAD_DURATION;
    this.adsToggled = false;
    soundEngine.playReload();
  }

  private updatePlayerWeapon(dt: number, stance: MovementStance): void {
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.ammo = MAX_AMMO;
      }
    }

    const wantsAds = this.isActionActive('ads') && !this.isReloading;
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, wantsAds ? 1 : 0, 16, dt);

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    let spread = wantsAds ? 0.0008 : 0.007;
    if (!this.grounded) spread += wantsAds ? 0.007 : 0.024;
    else if (stance === 'CROUCH') spread *= 0.65;
    else if (horizSpeed > 1.5) spread += (horizSpeed / SPRINT_SPEED) * (wantsAds ? 0.0038 : 0.014);
    this.currentSpread = spread;

    if (
      this.roundPhase === 'active' &&
      this.pointerLocked &&
      !this.chatOpen &&
      this.isActionActive('fire') &&
      !this.isReloading &&
      this.fireCooldown <= 0
    ) {
      if (this.ammo > 0) {
        this.firePlayerWeapon(spread, wantsAds);
      } else {
        this.tryStartReload();
      }
    }

    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 14, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 14, dt);
    this.gunKickZ = THREE.MathUtils.damp(this.gunKickZ, 0, 18, dt);
    this.boltKickZ = THREE.MathUtils.damp(this.boltKickZ, 0, 26, dt);
    this.playerWeapon.boltMesh.position.z = -0.015 + this.boltKickZ;

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.playerWeapon.muzzleFlash.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    const bobAmp = this.grounded && horizSpeed > 1.5 ? (1 - this.adsBlend * 0.85) * 0.012 : 0;
    this.weaponBobTime += dt * (horizSpeed * 1.15);

    const hipX = 0.235;
    const hipY = -0.215;
    const hipZ = -0.44;
    const adsX = 0;
    const adsY = -this.playerWeapon.opticCenterLocal.y;
    const adsZ = -0.28;

    let wx = THREE.MathUtils.lerp(hipX, adsX, this.adsBlend) + Math.cos(this.weaponBobTime) * bobAmp;
    let wy =
      THREE.MathUtils.lerp(hipY, adsY, this.adsBlend) +
      Math.abs(Math.sin(this.weaponBobTime)) * bobAmp;
    const wz = THREE.MathUtils.lerp(hipZ, adsZ, this.adsBlend) + this.gunKickZ;

    let rotX = this.recoilPitch * 1.6;
    let rotY = 0;
    let rotZ = 0;

    if (stance === 'RUN' && this.adsBlend < 0.2) {
      wx -= 0.04;
      wy -= 0.03;
      rotY = 0.32;
      rotX -= 0.14;
    } else if (stance === 'SLIDE') {
      rotZ = -0.22 * (1 - this.adsBlend * 0.7);
      wy -= 0.02 * (1 - this.adsBlend);
    }

    if (this.isReloading) {
      const t = 1 - this.reloadTimer / RELOAD_DURATION;
      const dip = Math.sin(t * Math.PI);
      wy -= dip * 0.16;
      rotX -= dip * 0.55;
      rotZ += dip * 0.35;
      this.playerWeapon.magMesh.position.y = -0.115 - dip * 0.14;
    } else {
      this.playerWeapon.magMesh.position.y = -0.115;
    }

    this.playerWeapon.group.position.set(wx, wy, wz);
    this.playerWeapon.group.rotation.set(rotX, rotY, rotZ);

    const retMat = this.playerWeapon.reticleMesh.material as THREE.MeshBasicMaterial;
    retMat.opacity = 0.78 + this.adsBlend * 0.22;
  }

  private firePlayerWeapon(spread: number, isAds: boolean): void {
    this.ammo--;
    this.fireCooldown = FIRE_INTERVAL;
    this.stats.shotsFired++;
    soundEngine.playPlayerShot(isAds);

    const kickPitch = isAds ? 0.01 : 0.016;
    this.recoilPitch = Math.min(0.095, this.recoilPitch + kickPitch);
    this.recoilYaw += (Math.random() - 0.5) * (isAds ? 0.005 : 0.011);
    this.gunKickZ = 0.055;
    this.boltKickZ = 0.048;
    this.cameraShake = Math.max(this.cameraShake, isAds ? 0.008 : 0.014);

    this.playerWeapon.muzzleFlash.visible = true;
    this.playerWeapon.muzzleFlash.rotation.z = Math.random() * Math.PI;
    this.muzzleFlashTimer = 0.04;
    this.muzzleLight.intensity = 2.6;

    _rayOrigin.copy(this.camera.position);
    _rayDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    _rayDir.x += (Math.random() - 0.5) * spread * 2;
    _rayDir.y += (Math.random() - 0.5) * spread * 2;
    _rayDir.z += (Math.random() - 0.5) * spread * 2;
    _rayDir.normalize();

    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.near = 0.1;
    this.raycaster.far = 140;

    const hits = this.raycaster.intersectObjects(this.rayTargets, false);
    this.playerWeapon.muzzlePoint.getWorldPosition(_vecB);

    let endPoint = _vecC.copy(_rayOrigin).addScaledVector(_rayDir, 90);
    let hitKind: 'fighter' | 'wall' | 'world' = 'world';
    let hitFighterId: string | undefined;
    let isHead = false;
    let hitWallId: string | undefined;
    let hitPointArr: [number, number, number] | undefined;

    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      const obj = hit.object;
      if (!obj.visible) continue;

      if (obj.userData.fighterId) {
        const fid = obj.userData.fighterId as string;
        const sim = this.fighters.get(fid);
        if (!sim || !sim.alive) continue;
        // Skip friendly fire on teammates
        if (sim.team === this.localTeam) continue;

        endPoint = hit.point;
        hitKind = 'fighter';
        hitFighterId = fid;
        isHead = obj.userData.hitbox === 'head';
        hitPointArr = [hit.point.x, hit.point.y, hit.point.z];
        _hitNormal.copy(hit.face ? hit.face.normal : _vecD.set(0, 1, 0)).transformDirection(obj.matrixWorld);

        if (!this.isMultiplayer) {
          this.applySoloDamageToBot(
            sim,
            isHead ? PLAYER_HEAD_DAMAGE : PLAYER_BODY_DAMAGE,
            isHead,
            hit.point,
            _hitNormal,
          );
        } else {
          this.effects.spawnSparks(hit.point, _hitNormal, isHead ? 0xfacc15 : 0xf97316, isHead ? 8 : 5);
        }
        break;
      }

      endPoint = hit.point;
      _hitNormal.copy(hit.face ? hit.face.normal : _vecD.set(0, 1, 0)).transformDirection(obj.matrixWorld);

      if (obj.userData.destructibleId) {
        hitKind = 'wall';
        hitWallId = obj.userData.destructibleId as string;
        hitPointArr = [hit.point.x, hit.point.y, hit.point.z];
        if (!this.isMultiplayer) {
          this.damageSoloDestructibleWall(hitWallId, WALL_DAMAGE, hit.point, _hitNormal, true);
        } else {
          this.effects.spawnSparks(hit.point, _hitNormal, 0xf59e0b, 5);
        }
      } else {
        this.effects.spawnSparks(hit.point, _hitNormal, 0xfde047, 5);
      }
      break;
    }

    const tracerColor = this.localTeam === 'cyan' ? 0x38bdf8 : 0xf97316;
    this.effects.spawnTracer(_vecB, endPoint, tracerColor);

    if (this.isMultiplayer) {
      this.callbacks.onMultiplayerShoot?.({
        start: [_vecB.x, _vecB.y, _vecB.z],
        end: [endPoint.x, endPoint.y, endPoint.z],
        hitKind,
        targetId: hitFighterId,
        isHead,
        wallId: hitWallId,
        hitPoint: hitPointArr,
      });
    }

    if (this.ammo === 0) {
      this.tryStartReload();
    }
  }

  private applySoloDamageToBot(
    bot: FighterSim,
    dmg: number,
    isHead: boolean,
    hitPos: THREE.Vector3,
    normal: THREE.Vector3,
  ): void {
    if (bot.hp <= 0 || this.roundPhase !== 'active') return;
    bot.hp = Math.max(0, bot.hp - dmg);
    this.stats.shotsHit++;
    this.stats.damageDealt += dmg;
    if (isHead) this.stats.headshots++;

    this.hitmarkerType = isHead ? 'head' : 'body';
    this.hitmarkerTimer = 0.16;
    this.hitmarkerSeq++;
    soundEngine.playHitmarker(isHead);

    bot.hitFlashTimer = 0.085;
    bot.rig.chestMaterial.emissive.setHex(isHead ? 0xfef08a : 0xffffff);
    bot.rig.chestMaterial.emissiveIntensity = 1.6;

    this.effects.spawnSparks(hitPos, normal, isHead ? 0xfacc15 : 0xf97316, isHead ? 10 : 6);

    if (bot.hp <= 0) {
      bot.alive = false;
      bot.rig.root.visible = false;
      this.effects.spawnWallDebris(
        _vecD.set(bot.pos.x, bot.pos.y + 1.1, bot.pos.z),
        0.8,
        1.4,
        16,
      );
      this.finishSoloRound('player');
    }
  }

  private damageSoloDestructibleWall(
    id: string,
    dmg: number,
    hitPos: THREE.Vector3,
    normal: THREE.Vector3,
    byPlayer: boolean,
  ): void {
    const wall = this.arena.destructibleWalls.find((w) => w.id === id);
    if (!wall || !wall.collider.active) return;

    wall.hp -= dmg;
    wall.flashTimer = 0.06;
    wall.material.emissive.setHex(0xf59e0b);
    wall.material.emissiveIntensity = 0.5;
    this.effects.spawnSparks(hitPos, normal, 0xf59e0b, 6);

    if (!wall.cracked && wall.hp <= wall.maxHp * 0.55) {
      wall.cracked = true;
      wall.material.map = this.textures.destructibleCrackedMap;
      wall.material.needsUpdate = true;
    }

    if (wall.hp <= 0) {
      wall.hp = 0;
      wall.mesh.visible = false;
      wall.collider.active = false;
      if (byPlayer) this.stats.wallsBroken++;
      soundEngine.playWallHit(true);
      this.effects.spawnWallDebris(wall.center, wall.width, wall.height, 18);
      this.cameraShake = Math.max(this.cameraShake, 0.018);
    } else {
      soundEngine.playWallHit(false);
    }
  }

  // Remote fighters + Bot AI
  private updateFighters(dt: number): void {
    let sendBotUpdates = false;
    if (this.isMultiplayer && this.isMatchHost) {
      this.botSendTimer += dt;
      if (this.botSendTimer >= 0.05) {
        this.botSendTimer = 0;
        sendBotUpdates = true;
      }
    }

    for (const f of this.fighters.values()) {
      if (this.isMultiplayer && f.id === this.localFighterId) continue;

      if (f.hitFlashTimer > 0) {
        f.hitFlashTimer -= dt;
        if (f.hitFlashTimer <= 0) {
          f.rig.chestMaterial.emissive.setHex(f.team === 'cyan' ? 0x0e7490 : 0x7c2d12);
          f.rig.chestMaterial.emissiveIntensity = 0.3;
        }
      }
      if (f.muzzleTimer > 0) {
        f.muzzleTimer -= dt;
        if (f.muzzleTimer <= 0) {
          f.rig.carbine.muzzleFlash.visible = false;
          f.muzzleLight.intensity = 0;
        }
      }

      if (!f.alive) continue;

      const isControlledBot = f.isBot && (!this.isMultiplayer || this.isMatchHost);
      if (isControlledBot) {
        if (this.roundPhase === 'active') {
          this.updateBotSim(f, dt);
          if (sendBotUpdates) {
            this.callbacks.onMultiplayerBotState?.({
              botId: f.id,
              x: Number(f.pos.x.toFixed(3)),
              y: Number(f.pos.y.toFixed(3)),
              z: Number(f.pos.z.toFixed(3)),
              yaw: Number(f.yaw.toFixed(4)),
              stance: f.stance,
            });
          }
        } else {
          this.animateFighterPose(f, dt, 0);
        }
      } else {
        // Interpolate remote player or non-host bot
        const prevX = f.pos.x;
        const prevZ = f.pos.z;
        f.pos.x = THREE.MathUtils.damp(f.pos.x, f.targetPos.x, 18, dt);
        f.pos.y = THREE.MathUtils.damp(f.pos.y, f.targetPos.y, 18, dt);
        f.pos.z = THREE.MathUtils.damp(f.pos.z, f.targetPos.z, 18, dt);

        let diff = f.targetYaw - f.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        f.yaw += diff * Math.min(1, 18 * dt);

        f.crouching = f.stance === 'CROUCH' || f.stance === 'SLIDE';
        f.rig.root.position.copy(f.pos);
        f.rig.root.rotation.y = f.yaw;

        const horizSpeed = Math.hypot(f.pos.x - prevX, f.pos.z - prevZ) / Math.max(0.001, dt);
        this.animateFighterPose(f, dt, horizSpeed);
      }
    }
  }

  private findNearestEnemyForBot(bot: FighterSim): {
    id: string;
    x: number;
    y: number;
    z: number;
    eyeHeight: number;
    evasive: boolean;
  } | null {
    let best: {
      id: string;
      x: number;
      y: number;
      z: number;
      eyeHeight: number;
      evasive: boolean;
    } | null = null;
    let bestDistSq = Infinity;

    if (this.localAlive && this.localTeam !== bot.team) {
      const d =
        (this.playerPos.x - bot.pos.x) ** 2 + (this.playerPos.z - bot.pos.z) ** 2;
      bestDistSq = d;
      best = {
        id: this.localFighterId,
        x: this.playerPos.x,
        y: this.playerPos.y,
        z: this.playerPos.z,
        eyeHeight: this.currentEyeY,
        evasive: !this.grounded || this.isSliding,
      };
    }

    for (const other of this.fighters.values()) {
      if (other.id === bot.id || other.id === this.localFighterId) continue;
      if (!other.alive || other.team === bot.team) continue;
      const d = (other.pos.x - bot.pos.x) ** 2 + (other.pos.z - bot.pos.z) ** 2;
      if (d < bestDistSq) {
        bestDistSq = d;
        best = {
          id: other.id,
          x: other.pos.x,
          y: other.pos.y,
          z: other.pos.z,
          eyeHeight: other.crouching ? 1.05 : 1.65,
          evasive: other.stance === 'SLIDE' || other.stance === 'AIR',
        };
      }
    }

    return best;
  }

  private updateBotSim(bot: FighterSim, dt: number): void {
    const diff = this.isMultiplayer ? this.multiplayerDifficulty : this.settings.difficulty;
    const cfg = BOT_CONFIG[diff];

    if (bot.fireCooldown > 0) bot.fireCooldown -= dt;
    if (bot.reloadTimer > 0) {
      bot.reloadTimer -= dt;
      if (bot.reloadTimer <= 0) bot.ammo = MAX_AMMO;
    }

    const target = this.findNearestEnemyForBot(bot);
    if (!target) {
      this.animateFighterPose(bot, dt, 0);
      return;
    }

    const botEyeY = bot.pos.y + (bot.crouching ? 1.0 : 1.55);
    _rayOrigin.set(bot.pos.x, botEyeY, bot.pos.z);
    _vecA.set(target.x, target.y + target.eyeHeight * 0.82, target.z);
    _rayDir.subVectors(_vecA, _rayOrigin);
    const distToTarget = _rayDir.length();
    _rayDir.divideScalar(Math.max(0.001, distToTarget));

    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.near = 0.2;
    this.raycaster.far = distToTarget;

    const losHits = this.raycaster.intersectObjects(this.worldRayTargets, false);
    let hasClearLos = true;
    let blockingDestructible: DestructibleWall | null = null;

    for (let i = 0; i < losHits.length; i++) {
      const h = losHits[i];
      if (!h.object.visible) continue;
      if (h.distance < distToTarget - 0.5) {
        hasClearLos = false;
        if (h.object.userData.destructibleId) {
          const w = this.arena.destructibleWalls.find(
            (item) => item.id === h.object.userData.destructibleId,
          );
          if (w && w.collider.active) blockingDestructible = w;
        }
        break;
      }
    }

    bot.targetWall = blockingDestructible;

    if (hasClearLos) {
      bot.lastKnownTargetPos.copy(_vecA);
      bot.reactionTimer = Math.max(0, bot.reactionTimer - dt);
    } else {
      bot.reactionTimer = Math.min(cfg.reactionTime, bot.reactionTimer + dt * 0.6);
    }

    const lookX = hasClearLos ? target.x : bot.lastKnownTargetPos.x;
    const lookZ = hasClearLos ? target.z : bot.lastKnownTargetPos.z;
    const desiredYaw = Math.atan2(bot.pos.x - lookX, bot.pos.z - lookZ);
    let yawDiff = desiredYaw - bot.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    bot.yaw += yawDiff * Math.min(1, 9 * dt);

    bot.strafeSwitchTimer -= dt;
    if (bot.strafeSwitchTimer <= 0) {
      bot.strafeSwitchTimer = 0.7 + Math.random() * 1.1;
      bot.strafeDir = Math.random() > 0.5 ? 1 : -1;

      if (hasClearLos && bot.grounded) {
        if (Math.random() < cfg.jumpChance) {
          bot.vel.y = JUMP_VELOCITY * 0.92;
          bot.grounded = false;
        } else if (Math.random() < cfg.crouchChance) {
          bot.crouching = true;
          bot.crouchTimer = 0.55 + Math.random() * 0.6;
        }
      }
    }

    if (bot.crouchTimer > 0) {
      bot.crouchTimer -= dt;
      if (bot.crouchTimer <= 0) bot.crouching = false;
    }

    let moveX = 0;
    let moveZ = 0;

    if (bot.reloadTimer > 0 || bot.hp < 30) {
      const awayX = (bot.pos.x - target.x) / Math.max(1, distToTarget);
      const awayZ = (bot.pos.z - target.z) / Math.max(1, distToTarget);
      moveX = awayX * 0.45 - awayZ * bot.strafeDir * 0.85;
      moveZ = awayZ * 0.45 + awayX * bot.strafeDir * 0.85;
    } else if (hasClearLos) {
      const toX = (target.x - bot.pos.x) / Math.max(1, distToTarget);
      const toZ = (target.z - bot.pos.z) / Math.max(1, distToTarget);
      const perpX = -toZ * bot.strafeDir;
      const perpZ = toX * bot.strafeDir;
      const pushFactor = distToTarget > 17 ? 0.55 : distToTarget < 8 ? -0.5 : 0.1;
      moveX = perpX + toX * pushFactor;
      moveZ = perpZ + toZ * pushFactor;
    } else {
      const toX = bot.lastKnownTargetPos.x - bot.pos.x;
      const toZ = bot.lastKnownTargetPos.z - bot.pos.z;
      const len = Math.max(0.1, Math.hypot(toX, toZ));
      moveX = toX / len + (-toZ / len) * bot.strafeDir * 0.55;
      moveZ = toZ / len + (toX / len) * bot.strafeDir * 0.55;
    }

    const mLen = Math.hypot(moveX, moveZ);
    if (mLen > 0.01) {
      moveX /= mLen;
      moveZ /= mLen;
    }

    const botSpeed = bot.crouching ? CROUCH_SPEED : cfg.strafeSpeed;
    bot.vel.x = THREE.MathUtils.damp(bot.vel.x, moveX * botSpeed, 10, dt);
    bot.vel.z = THREE.MathUtils.damp(bot.vel.z, moveZ * botSpeed, 10, dt);
    bot.vel.y -= GRAVITY * dt;

    this.moveCharacterWithCollisions(
      bot.pos,
      bot.vel,
      BOT_RADIUS,
      bot.crouching ? 1.2 : 1.9,
      dt,
      (g) => {
        bot.grounded = g;
      },
    );

    bot.stance = !bot.grounded ? 'AIR' : bot.crouching ? 'CROUCH' : 'STAND';
    bot.rig.root.position.copy(bot.pos);
    bot.rig.root.rotation.y = bot.yaw;

    const wantsToShoot =
      bot.reloadTimer <= 0 &&
      ((hasClearLos && bot.reactionTimer <= 0) ||
        (blockingDestructible !== null && distToTarget < 26));

    if (wantsToShoot) {
      if (bot.burstPauseTimer > 0) {
        bot.burstPauseTimer -= dt;
      } else {
        if (bot.burstTimer <= 0) {
          bot.burstTimer = THREE.MathUtils.randFloat(cfg.burstMin, cfg.burstMax);
        }
        bot.burstTimer -= dt;
        if (bot.burstTimer <= 0) {
          bot.burstPauseTimer = cfg.burstPause;
        }

        if (bot.fireCooldown <= 0) {
          if (bot.ammo > 0) {
            const effectiveJitter = cfg.aimJitter + (target.evasive ? 0.06 : 0);
            this.fireBotWeapon(bot, cfg, effectiveJitter, blockingDestructible, target);
          } else {
            bot.reloadTimer = RELOAD_DURATION;
          }
        }
      }
    }

    const horizSpeed = Math.hypot(bot.vel.x, bot.vel.z);
    this.animateFighterPose(bot, dt, horizSpeed);
  }

  private fireBotWeapon(
    bot: FighterSim,
    cfg: (typeof BOT_CONFIG)[BotDifficulty],
    aimJitter: number,
    targetWall: DestructibleWall | null,
    target: {
      id: string;
      x: number;
      y: number;
      z: number;
      eyeHeight: number;
    },
  ): void {
    bot.ammo--;
    bot.fireCooldown = cfg.fireInterval;
    const distToCamera = bot.pos.distanceTo(this.camera.position);
    soundEngine.playBotShot(distToCamera);

    bot.rig.carbine.muzzleFlash.visible = true;
    bot.rig.carbine.muzzleFlash.rotation.z = Math.random() * Math.PI;
    bot.muzzleTimer = 0.045;
    bot.muzzleLight.intensity = 2.4;

    const botEyeY = bot.pos.y + (bot.crouching ? 1.0 : 1.52);
    _rayOrigin.set(bot.pos.x, botEyeY, bot.pos.z);

    if (targetWall) {
      _vecA.copy(targetWall.center);
    } else {
      _vecA.set(target.x, target.y + target.eyeHeight * 0.85, target.z);
    }

    _rayDir.subVectors(_vecA, _rayOrigin).normalize();
    _rayDir.x += (Math.random() - 0.5) * aimJitter;
    _rayDir.y += (Math.random() - 0.5) * aimJitter * 0.85;
    _rayDir.z += (Math.random() - 0.5) * aimJitter;
    _rayDir.normalize();

    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.near = 0.25;
    this.raycaster.far = 110;
    const worldHits = this.raycaster.intersectObjects(this.worldRayTargets, false);

    let worldDist = 110;
    let worldHitPoint = _vecC.copy(_rayOrigin).addScaledVector(_rayDir, 90);
    let hitWallId: string | undefined;

    for (let i = 0; i < worldHits.length; i++) {
      const h = worldHits[i];
      if (!h.object.visible) continue;
      worldDist = h.distance;
      worldHitPoint = h.point;
      if (h.object.userData.destructibleId) {
        hitWallId = h.object.userData.destructibleId as string;
      }
      _hitNormal.copy(h.face ? h.face.normal : _vecD.set(0, 1, 0)).transformDirection(h.object.matrixWorld);
      break;
    }

    // Ray-Cylinder check against opposing fighters
    let hitFighterId: string | undefined;
    let bestFighterDist = Infinity;
    let hitIsHead = false;

    const checkFighterHit = (
      fid: string,
      fx: number,
      fy: number,
      fz: number,
      eyeH: number,
      isSlide: boolean,
    ) => {
      const minY = fy;
      const maxY = fy + (isSlide ? 0.95 : eyeH + 0.16);
      const dx = fx - _rayOrigin.x;
      const dz = fz - _rayOrigin.z;
      const horizDirSq = _rayDir.x * _rayDir.x + _rayDir.z * _rayDir.z;
      if (horizDirSq <= 0.0001) return;
      const t = (dx * _rayDir.x + dz * _rayDir.z) / horizDirSq;
      if (t > 0.2 && t < worldDist && t < bestFighterDist) {
        const cx = _rayOrigin.x + _rayDir.x * t;
        const cy = _rayOrigin.y + _rayDir.y * t;
        const cz = _rayOrigin.z + _rayDir.z * t;
        const radialDist = Math.hypot(cx - fx, cz - fz);
        if (radialDist <= PLAYER_RADIUS * 0.92 && cy >= minY && cy <= maxY) {
          bestFighterDist = t;
          hitFighterId = fid;
          hitIsHead = cy > fy + eyeH - 0.16;
        }
      }
    };

    if (this.localAlive && this.localTeam !== bot.team) {
      checkFighterHit(
        this.localFighterId,
        this.playerPos.x,
        this.playerPos.y,
        this.playerPos.z,
        this.currentEyeY,
        this.isSliding,
      );
    }

    if (this.isMultiplayer) {
      for (const other of this.fighters.values()) {
        if (other.id === bot.id || other.id === this.localFighterId) continue;
        if (!other.alive || other.team === bot.team) continue;
        checkFighterHit(
          other.id,
          other.pos.x,
          other.pos.y,
          other.pos.z,
          other.crouching ? 1.05 : 1.65,
          other.stance === 'SLIDE',
        );
      }
    }

    bot.rig.carbine.muzzlePoint.getWorldPosition(_vecB);
    bot.muzzleLight.position.copy(_vecB).sub(bot.pos);

    const tracerColor = bot.team === 'cyan' ? 0x38bdf8 : 0xf97316;

    if (hitFighterId && bestFighterDist < worldDist) {
      const hitPos = _vecD.copy(_rayOrigin).addScaledVector(_rayDir, bestFighterDist);
      this.effects.spawnTracer(_vecB, hitPos, tracerColor);

      if (!this.isMultiplayer) {
        this.applySoloDamageToPlayer(
          bot,
          hitIsHead ? cfg.headDamage : cfg.bodyDamage,
        );
      } else {
        this.callbacks.onMultiplayerShoot?.({
          botId: bot.id,
          start: [_vecB.x, _vecB.y, _vecB.z],
          end: [hitPos.x, hitPos.y, hitPos.z],
          hitKind: 'fighter',
          targetId: hitFighterId,
          isHead: hitIsHead,
          hitPoint: [hitPos.x, hitPos.y, hitPos.z],
        });
      }
    } else {
      this.effects.spawnTracer(_vecB, worldHitPoint, tracerColor);
      if (hitWallId) {
        if (!this.isMultiplayer) {
          this.damageSoloDestructibleWall(hitWallId, WALL_DAMAGE, worldHitPoint, _hitNormal, false);
        } else {
          this.effects.spawnSparks(worldHitPoint, _hitNormal, 0xf59e0b, 4);
          this.callbacks.onMultiplayerShoot?.({
            botId: bot.id,
            start: [_vecB.x, _vecB.y, _vecB.z],
            end: [worldHitPoint.x, worldHitPoint.y, worldHitPoint.z],
            hitKind: 'wall',
            wallId: hitWallId,
            hitPoint: [worldHitPoint.x, worldHitPoint.y, worldHitPoint.z],
          });
        }
      } else {
        this.effects.spawnSparks(worldHitPoint, _hitNormal, 0xfb923c, 4);
      }
    }

    if (bot.ammo === 0) {
      bot.reloadTimer = RELOAD_DURATION;
    }
  }

  private applySoloDamageToPlayer(attacker: FighterSim, dmg: number): void {
    if (this.playerHp <= 0 || this.roundPhase !== 'active') return;
    this.playerHp = Math.max(0, this.playerHp - dmg);
    this.cameraShake = Math.max(this.cameraShake, 0.04);
    this.damageFlashSeq++;

    const dx = attacker.pos.x - this.playerPos.x;
    const dz = attacker.pos.z - this.playerPos.z;
    const forwardDot = dx * -Math.sin(this.yaw) + dz * -Math.cos(this.yaw);
    const rightDot = dx * Math.cos(this.yaw) + dz * -Math.sin(this.yaw);
    this.damageIndicatorAngle = Math.atan2(rightDot, forwardDot);
    this.damageIndicatorStrength = Math.max(0.35, Math.min(1, dmg / 42));
    this.damageIndicatorTimer = 0.85;

    soundEngine.playPlayerHit();

    if (this.playerHp <= 0) {
      this.finishSoloRound('bot');
    } else {
      this.emitHudNow();
    }
  }

  private animateFighterPose(f: FighterSim, dt: number, horizSpeed: number): void {
    const isSlide = f.stance === 'SLIDE';
    const targetCrouchOffset = isSlide ? -0.52 : f.crouching ? -0.38 : 0;
    const targetTorsoPitch = isSlide ? 0.28 : f.crouching ? 0.14 : 0;

    f.rig.torsoGroup.position.y = THREE.MathUtils.damp(
      f.rig.torsoGroup.position.y,
      0.88 + targetCrouchOffset,
      14,
      dt,
    );
    f.rig.torsoGroup.rotation.x = THREE.MathUtils.damp(
      f.rig.torsoGroup.rotation.x,
      targetTorsoPitch,
      14,
      dt,
    );

    const aimPitch = THREE.MathUtils.clamp(f.pitch * 0.72, -0.65, 0.65);
    f.rig.gunArmPivot.rotation.x = THREE.MathUtils.damp(
      f.rig.gunArmPivot.rotation.x,
      aimPitch,
      16,
      dt,
    );
    f.rig.leftArmPivot.rotation.x = f.rig.gunArmPivot.rotation.x;
    f.rig.headGroup.rotation.x = THREE.MathUtils.damp(
      f.rig.headGroup.rotation.x,
      THREE.MathUtils.clamp(f.pitch * 0.5, -0.48, 0.48),
      16,
      dt,
    );

    if (isSlide) {
      f.rig.leftLeg.rotation.x = THREE.MathUtils.damp(f.rig.leftLeg.rotation.x, -0.85, 14, dt);
      f.rig.rightLeg.rotation.x = THREE.MathUtils.damp(f.rig.rightLeg.rotation.x, 0.45, 14, dt);
      f.rig.leftKnee.rotation.x = THREE.MathUtils.damp(f.rig.leftKnee.rotation.x, 0.25, 14, dt);
      f.rig.rightKnee.rotation.x = THREE.MathUtils.damp(f.rig.rightKnee.rotation.x, 0.95, 14, dt);
    } else if (f.crouching) {
      f.rig.leftLeg.rotation.x = THREE.MathUtils.damp(f.rig.leftLeg.rotation.x, -0.68, 14, dt);
      f.rig.rightLeg.rotation.x = THREE.MathUtils.damp(f.rig.rightLeg.rotation.x, -0.52, 14, dt);
      f.rig.leftKnee.rotation.x = THREE.MathUtils.damp(f.rig.leftKnee.rotation.x, 1.05, 14, dt);
      f.rig.rightKnee.rotation.x = THREE.MathUtils.damp(f.rig.rightKnee.rotation.x, 0.9, 14, dt);
    } else if (horizSpeed > 0.5 && f.grounded) {
      f.walkCycle += dt * horizSpeed * 1.85;
      const swing = Math.sin(f.walkCycle) * 0.58;
      f.rig.leftLeg.rotation.x = swing;
      f.rig.rightLeg.rotation.x = -swing;
      f.rig.leftKnee.rotation.x = Math.max(0, -Math.cos(f.walkCycle)) * 0.72;
      f.rig.rightKnee.rotation.x = Math.max(0, Math.cos(f.walkCycle)) * 0.72;
    } else if (!f.grounded) {
      f.rig.leftLeg.rotation.x = THREE.MathUtils.damp(f.rig.leftLeg.rotation.x, -0.32, 10, dt);
      f.rig.rightLeg.rotation.x = THREE.MathUtils.damp(f.rig.rightLeg.rotation.x, 0.18, 10, dt);
      f.rig.leftKnee.rotation.x = THREE.MathUtils.damp(f.rig.leftKnee.rotation.x, 0.65, 10, dt);
      f.rig.rightKnee.rotation.x = THREE.MathUtils.damp(f.rig.rightKnee.rotation.x, 0.35, 10, dt);
    } else {
      f.rig.leftLeg.rotation.x = THREE.MathUtils.damp(f.rig.leftLeg.rotation.x, 0, 12, dt);
      f.rig.rightLeg.rotation.x = THREE.MathUtils.damp(f.rig.rightLeg.rotation.x, 0, 12, dt);
      f.rig.leftKnee.rotation.x = THREE.MathUtils.damp(f.rig.leftKnee.rotation.x, 0, 12, dt);
      f.rig.rightKnee.rotation.x = THREE.MathUtils.damp(f.rig.rightKnee.rotation.x, 0, 12, dt);
    }

    f.rig.visorMaterial.emissiveIntensity = f.targetWall || f.burstTimer > 0 ? 2.15 : 1.35;
  }

  private updateCameraTransform(dt: number, stance: MovementStance): void {
    if (this.isMultiplayer && !this.localAlive && this.screen === 'playing') {
      // Tactical spectator camera when eliminated mid-round
      this.spectatorAngle += dt * 0.22;
      this.camera.position.set(
        Math.cos(this.spectatorAngle) * 20,
        11.5,
        Math.sin(this.spectatorAngle) * 20,
      );
      this.camera.lookAt(0, 1.5, 0);
      this.camera.fov = 76;
      this.camera.updateProjectionMatrix();
      return;
    }

    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 18, dt);

    const shakeX = (Math.random() - 0.5) * this.cameraShake;
    const shakeY = (Math.random() - 0.5) * this.cameraShake;

    const strafeInput =
      (this.isActionActive('moveRight') ? 1 : 0) -
      (this.isActionActive('moveLeft') ? 1 : 0);
    const targetRoll =
      stance === 'SLIDE'
        ? -0.065
        : -strafeInput * 0.025 * (1 - this.adsBlend * 0.7);
    this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, targetRoll, 12, dt);

    this.camera.position.set(
      this.playerPos.x + shakeX,
      this.playerPos.y + this.currentEyeY + shakeY,
      this.playerPos.z,
    );

    _euler.set(
      THREE.MathUtils.clamp(this.pitch + this.recoilPitch, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05),
      this.yaw + this.recoilYaw,
      this.cameraRoll,
    );
    this.camera.quaternion.setFromEuler(_euler);

    const speedFovBoost =
      stance === 'SLIDE' ? 7 : stance === 'RUN' ? 4.5 : 0;
    const hipFov = this.settings.fov + speedFovBoost;
    const adsFov = this.settings.fov * 0.62;
    const targetFov = THREE.MathUtils.lerp(hipFov, adsFov, this.adsBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 16, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private emitHudNow(stance: MovementStance = 'STAND'): void {
    let wallsRemaining = 0;
    for (let i = 0; i < this.arena.destructibleWalls.length; i++) {
      if (this.arena.destructibleWalls[i].collider.active) wallsRemaining++;
    }

    let enemyAlive = 0;
    let enemyTotal = 0;
    let allyAlive = this.localAlive ? 1 : 0;
    let allyTotal = 1;
    let singleEnemyHp = 0;

    for (const f of this.fighters.values()) {
      if (this.isMultiplayer && f.id === this.localFighterId) continue;
      if (f.team === this.localTeam) {
        allyTotal++;
        if (f.alive) allyAlive++;
      } else {
        enemyTotal++;
        if (f.alive) enemyAlive++;
        singleEnemyHp = Math.max(singleEnemyHp, Math.ceil(f.hp));
      }
    }

    this.callbacks.onHudUpdate({
      playerHp: Math.ceil(this.playerHp),
      botHp: singleEnemyHp,
      enemyAliveCount: enemyAlive,
      enemyTotalCount: enemyTotal,
      allyAliveCount: allyAlive,
      allyTotalCount: allyTotal,
      localTeam: this.localTeam,
      localAlive: this.localAlive,
      isMultiplayer: this.isMultiplayer,
      partyMode: this.partyMode,
      ammo: this.ammo,
      maxAmmo: MAX_AMMO,
      isReloading: this.isReloading,
      reloadProgress: this.isReloading ? 1 - this.reloadTimer / RELOAD_DURATION : 0,
      isAds: this.adsBlend > 0.5,
      adsBlend: this.adsBlend,
      stance,
      speed: Math.hypot(this.playerVel.x, this.playerVel.z),
      spreadNorm: THREE.MathUtils.clamp(this.currentSpread / 0.04, 0, 1),
      playerRounds: this.playerRounds,
      botRounds: this.botRounds,
      roundsToWin: ROUNDS_TO_WIN,
      currentRound: this.currentRound,
      roundTimeLeft: Math.max(0, Math.ceil(this.roundTimeLeft)),
      countdownLeft: Math.max(0, Math.ceil(this.countdownLeft)),
      roundPhase: this.roundPhase,
      roundBannerText: this.roundBannerText,
      roundWinner: this.roundWinner,
      matchWinner: this.matchWinner,
      hitmarkerType: this.hitmarkerType,
      hitmarkerSeq: this.hitmarkerSeq,
      damageIndicatorAngle: this.damageIndicatorAngle,
      damageIndicatorStrength: this.damageIndicatorStrength,
      damageFlashSeq: this.damageFlashSeq,
      localPlayerName: this.localPlayerName,
      pointerLocked: this.pointerLocked,
      wallsRemaining,
      wallsTotal: this.arena.destructibleWalls.length,
      fps: this.currentFps,
      frameTimeMs: this.currentFrameTimeMs,
      stats: { ...this.stats },
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);

    const dom = this.renderer.domElement;
    dom.removeEventListener('mousedown', this.onMouseDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onWebGLContextLost);
    dom.removeEventListener('webglcontextrestored', this.onWebGLContextRestored);

    if (document.pointerLockElement === dom) {
      document.exitPointerLock();
    }

    this.clearFighters();
    this.playerWeapon.dispose();
    this.arena.dispose();
    this.textures.dispose();
    this.effects.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
