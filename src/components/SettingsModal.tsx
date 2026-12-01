import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { RotateCcw, X } from 'lucide-react';
import {
  ARENA_OPTIONS,
  BotDifficulty,
  ControlAction,
  FpsColor,
  FpsSize,
  GameSettings,
  HealthBarColor,
  HealthBarStyle,
} from '../types/game';
import { ACTION_LABELS, cloneDefaults, formatBindingCode } from '../utils/storage';

interface SettingsModalProps {
  settings: GameSettings;
  onUpdate: (next: GameSettings) => void;
  onClose: () => void;
}

const ORDERED_ACTIONS: ControlAction[] = [
  'moveForward',
  'moveBackward',
  'moveLeft',
  'moveRight',
  'jump',
  'sprint',
  'crouch',
  'slide',
  'fire',
  'ads',
  'reload',
  'chat',
];

const FPS_COLORS: Array<{ id: FpsColor; label: string; previewClass: string }> = [
  { id: 'cyan', label: 'Cyan', previewClass: 'text-cyan-300 border-cyan-500/50' },
  { id: 'emerald', label: 'Green', previewClass: 'text-emerald-300 border-emerald-500/50' },
  { id: 'amber', label: 'Amber', previewClass: 'text-amber-300 border-amber-500/50' },
  { id: 'white', label: 'White', previewClass: 'text-slate-100 border-slate-500/60' },
];

const FPS_SIZES: Array<{ id: FpsSize; label: string; textClass: string }> = [
  { id: 'sm', label: 'Compact', textClass: 'text-xs' },
  { id: 'md', label: 'Standard', textClass: 'text-sm' },
  { id: 'lg', label: 'Large', textClass: 'text-base' },
];

const HEALTH_BAR_STYLES: Array<{
  id: HealthBarStyle;
  label: string;
  description: string;
}> = [
  { id: 'segmented', label: 'Segmented', description: 'Ten tactical slices' },
  { id: 'smooth', label: 'Smooth', description: 'One continuous bar' },
  { id: 'minimal', label: 'Minimal', description: 'Slim numeric-only bar' },
];

const HEALTH_BAR_COLORS: Array<{ id: HealthBarColor; label: string; swatch: string }> = [
  {
    id: 'auto',
    label: 'Auto',
    swatch: 'bg-gradient-to-r from-cyan-400 via-amber-400 to-red-500',
  },
  { id: 'cyan', label: 'Cyan', swatch: 'bg-cyan-400' },
  { id: 'emerald', label: 'Emerald', swatch: 'bg-emerald-400' },
  { id: 'amber', label: 'Amber', swatch: 'bg-amber-400' },
  { id: 'red', label: 'Red', swatch: 'bg-red-500' },
];

const CHAT_BG_PRESETS = ['#0f172a', '#020617', '#1e1b4b', '#052e2b', '#3f1d1d', '#1f2937'];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdate,
  onClose,
}) => {
  const [listeningAction, setListeningAction] = useState<ControlAction | null>(null);
  const [activeTab, setActiveTab] = useState<'controls' | 'gameplay' | 'audio' | 'hud'>(
    'controls',
  );

  useEffect(() => {
    if (!listeningAction) return;

    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningAction(null);
        return;
      }
      onUpdate({
        ...settings,
        keybinds: {
          ...settings.keybinds,
          [listeningAction]: e.code,
        },
      });
      setListeningAction(null);
    };

    const handleMouse = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const code = `Mouse${e.button}`;
      onUpdate({
        ...settings,
        keybinds: {
          ...settings.keybinds,
          [listeningAction]: code,
        },
      });
      setListeningAction(null);
    };

    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('mousedown', handleMouse, true);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('mousedown', handleMouse, true);
    };
  }, [listeningAction, settings, onUpdate]);

  const handleReset = () => {
    setListeningAction(null);
    onUpdate(cloneDefaults());
  };

  const activeFpsColor =
    FPS_COLORS.find((c) => c.id === settings.fpsColor)?.previewClass ||
    FPS_COLORS[0].previewClass;
  const activeFpsSize =
    FPS_SIZES.find((s) => s.id === settings.fpsSize)?.textClass || 'text-sm';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/88 p-3 sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.17, ease: 'easeOut' }}
        className="w-full max-w-2xl rounded-lg border border-slate-700 bg-slate-900 shadow-2xl flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 sm:px-6 py-4">
          <h2 className="font-display text-lg sm:text-xl font-bold tracking-wide text-white">
            Controls & Settings
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 active:scale-[0.98] transition-all cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset Defaults</span>
              <span className="sm:hidden">Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-800 px-4 sm:px-6 py-2.5 bg-slate-950/40">
          {(
            [
              { id: 'controls', label: 'Keybinds' },
              { id: 'gameplay', label: 'Mouse & Movement' },
              { id: 'audio', label: 'Audio & Match' },
              { id: 'hud', label: 'HUD & FPS' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setListeningAction(null);
                setActiveTab(tab.id);
              }}
              className={`rounded-md px-3.5 sm:px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-4 sm:px-6 py-5 flex-1">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.14 }}
          >
            {activeTab === 'controls' && (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-slate-400 mb-2">
                  Click any binding and press a keyboard key or mouse button to customize. Press Escape to cancel.
                </p>
                <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-md bg-slate-950/50">
                  {ORDERED_ACTIONS.map((action) => {
                    const isListening = listeningAction === action;
                    const meta = ACTION_LABELS[action];
                    return (
                      <div
                        key={action}
                        className="flex items-center justify-between gap-3 px-3 sm:px-4 py-2.5"
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="text-sm font-medium text-slate-100">
                            {meta.label}
                          </span>
                          <span className="text-xs text-slate-400 truncate">{meta.hint}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setListeningAction(action)}
                          className={`min-w-[115px] sm:min-w-[130px] rounded border px-3 py-1.5 text-xs font-mono-num font-semibold transition-colors shrink-0 cursor-pointer ${
                            isListening
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                              : 'border-slate-700 bg-slate-800 text-slate-100 hover:border-slate-500'
                          }`}
                        >
                          {isListening
                            ? 'Press Key...'
                            : formatBindingCode(settings.keybinds[action])}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'gameplay' && (
              <div className="flex flex-col gap-5">
                {/* Arena Selection */}
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-slate-200">Battle Arena</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ARENA_OPTIONS.map((arena) => (
                      <button
                        key={arena.id}
                        type="button"
                        onClick={() => onUpdate({ ...settings, arenaId: arena.id })}
                        className={`flex flex-col items-start gap-0.5 rounded border px-3 py-2 text-left transition-colors cursor-pointer ${
                          settings.arenaId === arena.id
                            ? 'border-cyan-400 bg-cyan-500/10'
                            : 'border-slate-700 bg-slate-800 hover:border-slate-500'
                        }`}
                      >
                        <span
                          className={`text-xs font-semibold ${
                            settings.arenaId === arena.id ? 'text-cyan-300' : 'text-slate-100'
                          }`}
                        >
                          {arena.label}
                        </span>
                        <span className="text-[11px] text-slate-400">{arena.description}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mouse Sensitivity */}
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-slate-200">Mouse Sensitivity</span>
                    <span className="font-mono-num text-cyan-400">
                      {settings.sensitivity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={3.0}
                    step={0.05}
                    value={settings.sensitivity}
                    onChange={(e) =>
                      onUpdate({ ...settings, sensitivity: parseFloat(e.target.value) })
                    }
                    className="accent-cyan-400 cursor-pointer"
                  />
                </div>

                {/* ADS Sensitivity Multiplier */}
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-slate-200">
                      Scope (ADS) Sensitivity Scale
                    </span>
                    <span className="font-mono-num text-cyan-400">
                      {Math.round(settings.adsSensitivityMultiplier * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={1.2}
                    step={0.05}
                    value={settings.adsSensitivityMultiplier}
                    onChange={(e) =>
                      onUpdate({
                        ...settings,
                        adsSensitivityMultiplier: parseFloat(e.target.value),
                      })
                    }
                    className="accent-cyan-400 cursor-pointer"
                  />
                </div>

                {/* FOV */}
                <div className="flex flex-col gap-2">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-slate-200">Field of View (FOV)</span>
                    <span className="font-mono-num text-cyan-400">{settings.fov}°</span>
                  </div>
                  <input
                    type="range"
                    min={75}
                    max={105}
                    step={1}
                    value={settings.fov}
                    onChange={(e) =>
                      onUpdate({ ...settings, fov: parseInt(e.target.value, 10) })
                    }
                    className="accent-cyan-400 cursor-pointer"
                  />
                </div>

                {/* Hold vs Toggle Modes */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  {(
                    [
                      { key: 'holdAds', label: 'Scope (ADS)' },
                      { key: 'holdSprint', label: 'Run / Sprint' },
                      { key: 'holdCrouch', label: 'Crouch' },
                    ] as const
                  ).map((item) => {
                    const isHold = settings[item.key];
                    return (
                      <div
                        key={item.key}
                        className="flex flex-col gap-2 rounded border border-slate-800 bg-slate-950/60 p-3"
                      >
                        <span className="text-xs font-medium text-slate-300">{item.label}</span>
                        <div className="flex gap-1 rounded bg-slate-900 p-1">
                          <button
                            type="button"
                            onClick={() => onUpdate({ ...settings, [item.key]: true })}
                            className={`flex-1 rounded py-1 text-xs font-semibold transition-colors cursor-pointer ${
                              isHold ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'
                            }`}
                          >
                            Hold
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdate({ ...settings, [item.key]: false })}
                            className={`flex-1 rounded py-1 text-xs font-semibold transition-colors cursor-pointer ${
                              !isHold ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'
                            }`}
                          >
                            Toggle
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'audio' && (
              <div className="flex flex-col gap-5">
                {/* Music Toggle + Volume */}
                <div className="flex flex-col gap-2.5 rounded border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-100">
                      Arena Synth Music
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate({ ...settings, musicEnabled: !settings.musicEnabled })
                      }
                      className={`rounded px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        settings.musicEnabled
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {settings.musicEnabled ? 'Enabled' : 'Muted'}
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400 w-16">Volume</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.musicVolume}
                      onChange={(e) =>
                        onUpdate({ ...settings, musicVolume: parseFloat(e.target.value) })
                      }
                      className="flex-1 accent-cyan-400 cursor-pointer"
                    />
                    <span className="font-mono-num text-xs text-slate-300 w-10 text-right">
                      {Math.round(settings.musicVolume * 100)}%
                    </span>
                  </div>
                </div>

                {/* Gun & SFX Toggle + Volume */}
                <div className="flex flex-col gap-2.5 rounded border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-100">
                      Gun & Combat Sound Effects
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate({ ...settings, sfxEnabled: !settings.sfxEnabled })
                      }
                      className={`rounded px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        settings.sfxEnabled
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {settings.sfxEnabled ? 'Enabled' : 'Muted'}
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400 w-16">Volume</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.sfxVolume}
                      onChange={(e) =>
                        onUpdate({ ...settings, sfxVolume: parseFloat(e.target.value) })
                      }
                      className="flex-1 accent-cyan-400 cursor-pointer"
                    />
                    <span className="font-mono-num text-xs text-slate-300 w-10 text-right">
                      {Math.round(settings.sfxVolume * 100)}%
                    </span>
                  </div>
                </div>

                {/* Bot Difficulty */}
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-slate-200">Bot Difficulty</span>
                  <div className="flex gap-2">
                    {(['casual', 'competitive', 'pro'] as BotDifficulty[]).map((diff) => (
                      <button
                        key={diff}
                        type="button"
                        onClick={() => onUpdate({ ...settings, difficulty: diff })}
                        className={`flex-1 rounded border py-2 text-xs font-semibold capitalize transition-colors cursor-pointer ${
                          settings.difficulty === diff
                            ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        {diff}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'hud' && (
              <div className="flex flex-col gap-5">
                {/* Toggle In-Match FPS */}
                <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-slate-100">
                      Show Top-Left FPS Counter
                    </span>
                    <span className="text-xs text-slate-400">
                      Displays live frame rate on the top-left corner during matches
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdate({ ...settings, showFps: !settings.showFps })}
                    className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      settings.showFps
                        ? 'bg-cyan-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {settings.showFps ? 'Shown' : 'Hidden'}
                  </button>
                </div>

                {/* Frame Time Toggle */}
                <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-slate-100">
                      Show Frame Time (ms)
                    </span>
                    <span className="text-xs text-slate-400">
                      Include per-frame render time next to the FPS readout
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({ ...settings, fpsShowFrameTime: !settings.fpsShowFrameTime })
                    }
                    className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      settings.fpsShowFrameTime
                        ? 'bg-cyan-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {settings.fpsShowFrameTime ? 'On' : 'Off'}
                  </button>
                </div>

                {/* FPS Color */}
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-slate-200">FPS Display Color</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {FPS_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onUpdate({ ...settings, fpsColor: c.id })}
                        className={`rounded border py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          settings.fpsColor === c.id
                            ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* FPS Size */}
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-slate-200">FPS Display Size</span>
                  <div className="grid grid-cols-3 gap-2">
                    {FPS_SIZES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => onUpdate({ ...settings, fpsSize: s.id })}
                        className={`rounded border py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          settings.fpsSize === s.id
                            ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Health Bar Style */}
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-slate-200">Health Bar Style</span>
                  <div className="grid grid-cols-3 gap-2">
                    {HEALTH_BAR_STYLES.map((style) => (
                      <button
                        key={style.id}
                        type="button"
                        onClick={() => onUpdate({ ...settings, healthBarStyle: style.id })}
                        className={`flex flex-col items-center gap-0.5 rounded border py-2 text-center transition-colors cursor-pointer ${
                          settings.healthBarStyle === style.id
                            ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                            : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        <span className="text-xs font-semibold">{style.label}</span>
                        <span
                          className={`text-[10px] ${
                            settings.healthBarStyle === style.id
                              ? 'text-slate-800'
                              : 'text-slate-500'
                          }`}
                        >
                          {style.description}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Health Bar Color */}
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-semibold text-slate-200">Health Bar Color</span>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {HEALTH_BAR_COLORS.map((color) => (
                      <button
                        key={color.id}
                        type="button"
                        onClick={() => onUpdate({ ...settings, healthBarColor: color.id })}
                        className={`flex flex-col items-center gap-1.5 rounded border py-2 transition-colors cursor-pointer ${
                          settings.healthBarColor === color.id
                            ? 'border-cyan-400 bg-cyan-500/10'
                            : 'border-slate-700 bg-slate-800 hover:border-slate-500'
                        }`}
                      >
                        <span className={`h-1.5 w-8 rounded-full ${color.swatch}`} />
                        <span
                          className={`text-xs font-semibold ${
                            settings.healthBarColor === color.id
                              ? 'text-cyan-300'
                              : 'text-slate-300'
                          }`}
                        >
                          {color.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Chat Background Color */}
                <div className="flex flex-col gap-2 rounded border border-slate-800 bg-slate-950/60 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex flex-col">
                      <span className="text-sm font-semibold text-slate-100">
                        Chat Background Color
                      </span>
                      <span className="text-xs text-slate-400">
                        Applies to the in-match chat panel
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-[11px] uppercase text-slate-400">
                        {settings.chatBackgroundColor}
                      </span>
                      <input
                        type="color"
                        value={settings.chatBackgroundColor}
                        onChange={(e) =>
                          onUpdate({ ...settings, chatBackgroundColor: e.target.value })
                        }
                        aria-label="Chat background color"
                        className="h-8 w-10 cursor-pointer rounded border border-slate-700 bg-slate-800 p-0.5"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {CHAT_BG_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => onUpdate({ ...settings, chatBackgroundColor: preset })}
                        aria-label={`Use chat color ${preset}`}
                        className={`h-6 w-6 rounded border transition-transform cursor-pointer ${
                          settings.chatBackgroundColor.toLowerCase() === preset.toLowerCase()
                            ? 'scale-110 border-cyan-400'
                            : 'border-slate-600 hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset }}
                      />
                    ))}
                  </div>
                </div>

                {/* Live Preview */}
                <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/70 p-4">
                  <span className="text-xs font-medium text-slate-400">Top-Left Preview</span>
                  {settings.showFps ? (
                    <div
                      className={`rounded bg-slate-950/90 border px-3 py-1.5 flex items-baseline gap-2 ${activeFpsColor}`}
                    >
                      <span className={`font-mono-num font-bold leading-none ${activeFpsSize}`}>
                        144 FPS
                      </span>
                      {settings.fpsShowFrameTime && (
                        <span className="font-mono-num text-[11px] text-slate-400 leading-none">
                          6.9 ms
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-slate-500">Hidden in match</span>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-800 px-4 sm:px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-cyan-400 px-6 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-300 active:scale-[0.98] transition-all cursor-pointer"
          >
            Done
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
