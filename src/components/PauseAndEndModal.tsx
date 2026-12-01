import React from 'react';
import { motion } from 'motion/react';
import { Activity, Music, Play, RotateCcw, Settings, Users, Volume2, VolumeX } from 'lucide-react';
import { GameSettings, HudSnapshot } from '../types/game';

interface PauseModalProps {
  settings: GameSettings;
  isMultiplayer: boolean;
  onResume: () => void;
  onOpenSettings: () => void;
  onRestart: () => void;
  onQuitToTitle: () => void;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
  onToggleFps: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  settings,
  isMultiplayer,
  onResume,
  onOpenSettings,
  onRestart,
  onQuitToTitle,
  onToggleMusic,
  onToggleSfx,
  onToggleFps,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/84 p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.17, ease: 'easeOut' }}
        className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-6 shadow-2xl flex flex-col gap-5"
      >
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-2xl font-bold tracking-wider text-white">
            MATCH PAUSED
          </h2>
          <p className="text-xs text-slate-400">
            Click Resume to lock cursor and return to the arena
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-cyan-400 px-5 py-3 font-display text-sm font-bold tracking-wider text-slate-950 hover:bg-cyan-300 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Resume Match</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-700 bg-slate-800 px-5 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-700 active:scale-[0.98] transition-all cursor-pointer"
          >
            <Settings className="h-4 w-4" />
            <span>Controls, Audio & FPS</span>
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onToggleMusic}
              className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                settings.musicEnabled
                  ? 'border-cyan-500/40 bg-slate-800 text-cyan-300'
                  : 'border-slate-700 bg-slate-800/60 text-slate-400'
              }`}
            >
              <Music className="h-3.5 w-3.5" />
              <span>Music</span>
            </button>

            <button
              type="button"
              onClick={onToggleSfx}
              className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                settings.sfxEnabled
                  ? 'border-cyan-500/40 bg-slate-800 text-cyan-300'
                  : 'border-slate-700 bg-slate-800/60 text-slate-400'
              }`}
            >
              {settings.sfxEnabled ? (
                <Volume2 className="h-3.5 w-3.5" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>SFX</span>
            </button>

            <button
              type="button"
              onClick={onToggleFps}
              className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                settings.showFps
                  ? 'border-cyan-500/40 bg-slate-800 text-cyan-300'
                  : 'border-slate-700 bg-slate-800/60 text-slate-400'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>FPS</span>
            </button>
          </div>

          {!isMultiplayer && (
            <button
              type="button"
              onClick={onRestart}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-700 bg-slate-800/70 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700 active:scale-[0.98] transition-all cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Restart Match</span>
            </button>
          )}

          <button
            type="button"
            onClick={onQuitToTitle}
            className="rounded-md px-5 py-2 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            {isMultiplayer ? 'Leave Match & Exit' : 'Exit to Title Screen'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

interface MatchOverModalProps {
  hud: HudSnapshot;
  isMultiplayer: boolean;
  isPartyHost: boolean;
  onPlayAgain: () => void;
  onReturnToLobby?: () => void;
  onQuitToTitle: () => void;
}

export const MatchOverModal: React.FC<MatchOverModalProps> = ({
  hud,
  isMultiplayer,
  isPartyHost,
  onPlayAgain,
  onReturnToLobby,
  onQuitToTitle,
}) => {
  const won = hud.matchWinner === 'player';
  const accuracy =
    hud.stats.shotsFired > 0
      ? Math.round((hud.stats.shotsHit / hud.stats.shotsFired) * 100)
      : 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/88 p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="w-full max-w-md rounded-lg border border-slate-700 bg-slate-900 p-6 sm:p-7 shadow-2xl flex flex-col gap-6"
      >
        <div className="flex flex-col items-center text-center gap-2">
          <span
            className={`font-display text-3xl font-bold tracking-wider ${
              won ? 'text-cyan-400' : 'text-orange-400'
            }`}
          >
            {won ? 'MATCH VICTORY' : 'MATCH DEFEAT'}
          </span>
          <div className="font-mono-num text-2xl font-bold text-white">
            {hud.playerRounds} — {hud.botRounds}
          </div>
          <span className="text-xs text-slate-400">
            First to {hud.roundsToWin} rounds · {hud.partyMode} Arena Duel
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 border-y border-slate-800 py-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-400">Accuracy</span>
            <span className="font-mono-num text-lg font-bold text-white">{accuracy}%</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-400">Headshots</span>
            <span className="font-mono-num text-lg font-bold text-amber-400">
              {hud.stats.headshots}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-400">Damage Dealt</span>
            <span className="font-mono-num text-lg font-bold text-white">
              {hud.stats.damageDealt}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-slate-400">Walls Breached</span>
            <span className="font-mono-num text-lg font-bold text-cyan-400">
              {hud.stats.wallsBroken}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {!isMultiplayer && (
            <button
              type="button"
              onClick={onPlayAgain}
              className="rounded-md bg-cyan-400 px-6 py-3 font-display text-sm font-bold tracking-wider text-slate-950 hover:bg-cyan-300 active:scale-[0.98] transition-all cursor-pointer"
            >
              Play Again
            </button>
          )}

          {isMultiplayer && isPartyHost && onReturnToLobby && (
            <button
              type="button"
              onClick={onReturnToLobby}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-cyan-400 px-6 py-3 font-display text-sm font-bold tracking-wider text-slate-950 hover:bg-cyan-300 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Users className="h-4 w-4" />
              <span>Return Party to Lobby</span>
            </button>
          )}

          {isMultiplayer && !isPartyHost && (
            <div className="rounded border border-slate-800 bg-slate-950/60 py-2.5 text-center text-xs text-slate-400">
              Waiting for party host to return to lobby...
            </div>
          )}

          <button
            type="button"
            onClick={onQuitToTitle}
            className="rounded-md border border-slate-700 bg-slate-800 px-6 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-700 active:scale-[0.98] transition-all cursor-pointer"
          >
            {isMultiplayer ? 'Leave Party & Exit' : 'Return to Title'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
