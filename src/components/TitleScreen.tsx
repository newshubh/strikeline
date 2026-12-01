import React from 'react';
import { motion } from 'motion/react';
import { Music, Settings, UserCircle, Users, Volume2, VolumeX } from 'lucide-react';
import { BotDifficulty, GameSettings, PartyRoomState, UserProfile } from '../types/game';
import { formatShortKey } from '../utils/storage';

interface TitleScreenProps {
  settings: GameSettings;
  user: UserProfile | null;
  party: PartyRoomState | null;
  onStartMatch: () => void;
  onOpenSocial: () => void;
  onOpenSettings: () => void;
  onChangeDifficulty: (diff: BotDifficulty) => void;
  onToggleMusic: () => void;
  onToggleSfx: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  settings,
  user,
  party,
  onStartMatch,
  onOpenSocial,
  onOpenSettings,
  onChangeDifficulty,
  onToggleMusic,
  onToggleSfx,
}) => {
  const kb = settings.keybinds;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 bg-gradient-to-r from-slate-950/92 via-slate-950/65 to-transparent overflow-y-auto"
    >
      {/* Top Bar: Account Status & Audio Quick Toggles */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div className="text-xs font-medium tracking-wide text-slate-400">
          Competitive Arena FPS · 1v1 to 4v4 · Mirror MK-IV Loadout
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSocial}
            className="inline-flex items-center gap-2 rounded border border-cyan-500/40 bg-slate-900/90 px-3 py-2 text-xs font-semibold text-cyan-300 hover:bg-slate-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserCircle className="h-3.5 w-3.5" />
            <span>
              {user
                ? `${user.username}${party ? ` · ${party.mode}` : ''}`
                : 'Log In / Sign Up'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleMusic}
            className={`inline-flex items-center gap-2 rounded border px-3 py-2 text-xs font-semibold active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              settings.musicEnabled
                ? 'border-cyan-500/40 bg-slate-900/90 text-cyan-300 hover:bg-slate-800'
                : 'border-slate-700 bg-slate-900/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Music className="h-3.5 w-3.5" />
            <span>Music {settings.musicEnabled ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleSfx}
            className={`inline-flex items-center gap-2 rounded border px-3 py-2 text-xs font-semibold active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              settings.sfxEnabled
                ? 'border-cyan-500/40 bg-slate-900/90 text-cyan-300 hover:bg-slate-800'
                : 'border-slate-700 bg-slate-900/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            {settings.sfxEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span>Gun SFX {settings.sfxEnabled ? 'On' : 'Off'}</span>
          </button>
        </div>
      </motion.div>

      {/* Main Left-Anchored Title Block */}
      <motion.div
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="max-w-xl flex flex-col gap-5 sm:gap-6 my-auto py-4"
      >
        <div className="flex flex-col gap-3">
          <svg
            viewBox="0 0 460 76"
            className="w-full max-w-[440px] h-auto"
            aria-label="STRIKELINE"
          >
            <defs>
              <linearGradient id="strikelineGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#f8fafc" />
                <stop offset="68%" stopColor="#e2e8f0" />
                <stop offset="100%" stopColor="#22d3ee" />
              </linearGradient>
            </defs>
            <g transform="translate(8, 12)">
              <rect
                x="0"
                y="0"
                width="52"
                height="52"
                rx="4"
                fill="#0f172a"
                stroke="#22d3ee"
                strokeWidth="2.5"
              />
              <line x1="26" y1="7" x2="26" y2="18" stroke="#22d3ee" strokeWidth="2.5" />
              <line x1="26" y1="34" x2="26" y2="45" stroke="#22d3ee" strokeWidth="2.5" />
              <line x1="7" y1="26" x2="18" y2="26" stroke="#22d3ee" strokeWidth="2.5" />
              <line x1="34" y1="26" x2="45" y2="26" stroke="#22d3ee" strokeWidth="2.5" />
              <circle cx="26" cy="26" r="4" fill="#f97316" />
            </g>
            <text
              x="76"
              y="52"
              fill="url(#strikelineGrad)"
              fontFamily="'Chakra Petch', sans-serif"
              fontWeight="700"
              fontSize="48"
              letterSpacing="4"
            >
              STRIKELINE
            </text>
          </svg>

          <p className="text-sm leading-relaxed text-slate-300 max-w-md">
            Fast-paced tactical arena duels. Breach destructible composite barriers, chain slides into jumps, and battle bots or friends in 1v1, 2v2, 3v3, and 4v4 party fights.
          </p>
        </div>

        {/* Bot Difficulty Selector */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-slate-400">Solo Bot Difficulty</span>
          <div className="inline-flex w-fit items-center gap-1 rounded-lg bg-slate-900/95 border border-slate-800 p-1">
            {(['casual', 'competitive', 'pro'] as BotDifficulty[]).map((diff) => {
              const active = settings.difficulty === diff;
              return (
                <button
                  key={diff}
                  type="button"
                  onClick={() => onChangeDifficulty(diff)}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-cyan-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {diff}
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Actions */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onStartMatch}
            className="rounded-md bg-cyan-400 px-7 py-3.5 font-display text-base font-bold tracking-wider text-slate-950 hover:bg-cyan-300 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Solo 1v1 vs Bot
          </button>

          <button
            type="button"
            onClick={onOpenSocial}
            className="inline-flex items-center gap-2 rounded-md border border-cyan-400/50 bg-cyan-500/15 px-5 py-3.5 font-display text-sm font-bold tracking-wide text-cyan-300 hover:bg-cyan-500/25 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="h-4 w-4" />
            <span>{party ? `Party Lobby (${party.mode})` : 'Friends & Party (1v1–4v4)'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 rounded-md border border-slate-700 bg-slate-900/90 px-5 py-3.5 text-sm font-semibold text-slate-100 hover:bg-slate-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="h-4 w-4 text-slate-300" />
            <span>Controls, Audio & FPS</span>
          </button>
        </div>
      </motion.div>

      {/* Single Flat Control-Hint Line */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="text-xs text-slate-400 font-medium"
      >
        {formatShortKey(kb.moveForward)}/{formatShortKey(kb.moveLeft)}/{formatShortKey(kb.moveBackward)}/{formatShortKey(kb.moveRight)} Move ·{' '}
        {formatShortKey(kb.sprint)} Run · {formatShortKey(kb.crouch)} Crouch ·{' '}
        {formatShortKey(kb.slide)} Slide · {formatShortKey(kb.jump)} Jump ·{' '}
        {formatShortKey(kb.ads)} Scope · {formatShortKey(kb.fire)} Fire ·{' '}
        {formatShortKey(kb.reload)} Reload · {formatShortKey(kb.chat)} Chat
      </motion.div>
    </motion.div>
  );
};
