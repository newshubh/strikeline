export type ControlAction =
  | 'moveForward'
  | 'moveBackward'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'sprint'
  | 'crouch'
  | 'slide'
  | 'fire'
  | 'ads'
  | 'reload'
  | 'chat';

export type Keybinds = Record<ControlAction, string>;

export type BotDifficulty = 'casual' | 'competitive' | 'pro';
export type PartyMode = '1v1' | '2v2' | '3v3' | '4v4';
export type TeamId = 'cyan' | 'orange';
export type ArenaId = 'arena-one' | 'desert' | 'ship' | 'city' | 'reactor';
export type HealthBarStyle = 'segmented' | 'smooth' | 'minimal';
export type HealthBarColor = 'auto' | 'cyan' | 'emerald' | 'amber' | 'red';

export const ARENA_OPTIONS: Array<{ id: ArenaId; label: string; description: string }> = [
  { id: 'arena-one', label: 'Arena One', description: 'Clean tactical stadium' },
  { id: 'desert', label: 'Dust Basin', description: 'Sun-baked desert ruins' },
  { id: 'ship', label: 'Freighter Deck', description: 'Cargo ship at sea' },
  { id: 'city', label: 'Block Seven', description: 'Small city street' },
  { id: 'reactor', label: 'Reactor Yard', description: 'Industrial cooling plant' },
];

export type FpsColor = 'cyan' | 'emerald' | 'amber' | 'white';
export type FpsSize = 'sm' | 'md' | 'lg';

export interface GameSettings {
  keybinds: Keybinds;
  sensitivity: number;
  adsSensitivityMultiplier: number;
  fov: number;
  holdAds: boolean;
  holdSprint: boolean;
  holdCrouch: boolean;
  musicEnabled: boolean;
  sfxEnabled: boolean;
  musicVolume: number;
  sfxVolume: number;
  difficulty: BotDifficulty;
  showFps: boolean;
  fpsColor: FpsColor;
  fpsSize: FpsSize;
  fpsShowFrameTime: boolean;
  arenaId: ArenaId;
  healthBarStyle: HealthBarStyle;
  healthBarColor: HealthBarColor;
  chatBackgroundColor: string;
}

export type GameScreen = 'title' | 'playing' | 'paused' | 'match_over';
export type RoundPhase = 'countdown' | 'active' | 'round_end' | 'match_end';
export type MovementStance = 'STAND' | 'RUN' | 'CROUCH' | 'SLIDE' | 'AIR';

export interface MatchStats {
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  damageDealt: number;
  wallsBroken: number;
}

export interface HudSnapshot {
  playerHp: number;
  botHp: number;
  enemyAliveCount: number;
  enemyTotalCount: number;
  allyAliveCount: number;
  allyTotalCount: number;
  localTeam: TeamId;
  localAlive: boolean;
  isMultiplayer: boolean;
  partyMode: PartyMode;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  reloadProgress: number;
  isAds: boolean;
  adsBlend: number;
  stance: MovementStance;
  speed: number;
  spreadNorm: number;
  playerRounds: number;
  botRounds: number;
  roundsToWin: number;
  currentRound: number;
  roundTimeLeft: number;
  countdownLeft: number;
  roundPhase: RoundPhase;
  roundBannerText: string;
  roundWinner: 'player' | 'bot' | 'draw' | null;
  matchWinner: 'player' | 'bot' | null;
  hitmarkerType: 'none' | 'body' | 'head';
  hitmarkerSeq: number;
  damageIndicatorAngle: number | null;
  damageIndicatorStrength: number;
  damageFlashSeq: number;
  localPlayerName: string;
  pointerLocked: boolean;
  wallsRemaining: number;
  wallsTotal: number;
  fps: number;
  frameTimeMs: number;
  stats: MatchStats;
}

// Social & Multiplayer Types
export interface FriendInfo {
  username: string;
  online: boolean;
  inParty: boolean;
  wins: number;
}

export interface UserProfile {
  username: string;
  wins: number;
  kills: number;
  friends: FriendInfo[];
  incomingRequests: string[];
  outgoingRequests: string[];
}

export interface DirectMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  ts: number;
}

export interface PartyMember {
  username: string;
  team: TeamId;
  ready: boolean;
  online: boolean;
}

export interface PartyRoomState {
  partyId: string;
  code: string;
  host: string;
  mode: PartyMode;
  teamSize: number;
  fillWithBots: boolean;
  difficulty: BotDifficulty;
  status: 'lobby' | 'in_match';
  members: PartyMember[];
}

export interface PartyInviteAlert {
  from: string;
  code: string;
  mode: PartyMode;
}

export interface ServerFighter {
  id: string;
  username: string;
  isBot: boolean;
  team: TeamId;
  hp: number;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: string;
  kills: number;
  deaths: number;
}

export interface ServerMatchSnapshot {
  matchId: string;
  roundNumber: number;
  cyanRounds: number;
  orangeRounds: number;
  roundsToWin: number;
  roundPhase: RoundPhase;
  countdownLeft: number;
  roundTimeLeft: number;
  roundWinner: TeamId | 'draw' | null;
  matchWinner: TeamId | null;
  walls: Record<string, number>;
  fighters: ServerFighter[];
}

export interface InGameChatMessage {
  id: string;
  sender: string;
  team: TeamId;
  text: string;
  ts: number;
}
