import { ArenaId, ControlAction, GameSettings, HealthBarColor, HealthBarStyle, Keybinds } from '../types/game';

export const DEFAULT_KEYBINDS: Keybinds = {
  moveForward: 'KeyW',
  moveBackward: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  crouch: 'ControlLeft',
  slide: 'KeyC',
  fire: 'Mouse0',
  ads: 'Mouse2',
  reload: 'KeyR',
  chat: 'KeyT',
};

export const DEFAULT_SETTINGS: GameSettings = {
  keybinds: { ...DEFAULT_KEYBINDS },
  sensitivity: 1.0,
  adsSensitivityMultiplier: 0.65,
  fov: 88,
  holdAds: true,
  holdSprint: true,
  holdCrouch: true,
  musicEnabled: true,
  sfxEnabled: true,
  musicVolume: 0.45,
  sfxVolume: 0.75,
  difficulty: 'casual',
  showFps: true,
  fpsColor: 'cyan',
  fpsSize: 'md',
  fpsShowFrameTime: true,
  arenaId: 'arena-one' as ArenaId,
  healthBarStyle: 'segmented' as HealthBarStyle,
  healthBarColor: 'auto' as HealthBarColor,
  chatBackgroundColor: '#0f172a',
};

export const ACTION_LABELS: Record<ControlAction, { label: string; hint: string }> = {
  moveForward: { label: 'Move Forward', hint: 'Advance (W)' },
  moveBackward: { label: 'Move Backward', hint: 'Retreat (S)' },
  moveLeft: { label: 'Strafe Left', hint: 'Move left (A)' },
  moveRight: { label: 'Strafe Right', hint: 'Move right (D)' },
  jump: { label: 'Jump', hint: 'Leap / slide-hop (Space)' },
  sprint: { label: 'Sprint / Run', hint: 'Boost speed (Shift)' },
  crouch: { label: 'Crouch', hint: 'Lower stance behind cover (Ctrl)' },
  slide: { label: 'Slide', hint: 'High-speed tactical slide (C)' },
  fire: { label: 'Fire Weapon', hint: 'Shoot (Left Click)' },
  ads: { label: 'Scope / Aim (ADS)', hint: 'Look through holo optic (Right Click)' },
  reload: { label: 'Reload', hint: 'Swap 30-round mag (R)' },
  chat: { label: 'In-Game Chat', hint: 'Toggle match chat (T)' },
};

const STORAGE_KEY = 'strikeline_settings_v2';

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneDefaults();
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      keybinds: {
        ...DEFAULT_KEYBINDS,
        ...(parsed.keybinds ?? {}),
      },
    };
  } catch {
    return cloneDefaults();
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function cloneDefaults(): GameSettings {
  return {
    ...DEFAULT_SETTINGS,
    keybinds: { ...DEFAULT_KEYBINDS },
  };
}

export function formatBindingCode(code: string): string {
  if (!code) return 'Unbound';
  if (code === 'Mouse0') return 'Left Click';
  if (code === 'Mouse1') return 'Middle Click';
  if (code === 'Mouse2') return 'Right Click';
  if (code === 'Mouse3') return 'Mouse 4';
  if (code === 'Mouse4') return 'Mouse 5';
  if (code === 'Space') return 'Space';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return code === 'ShiftLeft' ? 'Shift' : 'R-Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return code === 'ControlLeft' ? 'Ctrl' : 'R-Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return code === 'AltLeft' ? 'Alt' : 'R-Alt';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5) + ' Arrow';
  return code;
}

export function formatShortKey(code: string): string {
  if (code === 'Mouse0') return 'LMB';
  if (code === 'Mouse2') return 'RMB';
  if (code === 'Mouse1') return 'MMB';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'Space') return 'Space';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return formatBindingCode(code);
}
