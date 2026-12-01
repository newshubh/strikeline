import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Crosshair as CrosshairIcon, Music, Shield, Volume2, VolumeX } from 'lucide-react';
import { FpsColor, FpsSize, GameSettings, HealthBarColor, HudSnapshot } from '../types/game';
import { formatShortKey } from '../utils/storage';

interface HudOverlayProps {
  hud: HudSnapshot;
  settings: GameSettings;
}

const FPS_COLOR_CLASSES: Record<FpsColor, string> = {
  cyan: 'text-cyan-300 border-cyan-500/40',
  emerald: 'text-emerald-300 border-emerald-500/40',
  amber: 'text-amber-300 border-amber-500/40',
  white: 'text-slate-100 border-slate-600/60',
};

const FPS_SIZE_CLASSES: Record<FpsSize, { wrap: string; value: string; sub: string }> = {
  sm: { wrap: 'px-2.5 py-1', value: 'text-xs', sub: 'text-[10px]' },
  md: { wrap: 'px-3 py-1.5', value: 'text-sm', sub: 'text-[11px]' },
  lg: { wrap: 'px-3.5 py-2', value: 'text-base', sub: 'text-xs' },
};

const HEALTH_BAR_COLOR_CLASSES: Record<HealthBarColor, string> = {
  auto: '',
  cyan: 'bg-cyan-400',
  emerald: 'bg-emerald-400',
  amber: 'bg-amber-400',
  red: 'bg-red-500',
};

export const HudOverlay: React.FC<HudOverlayProps> = ({ hud, settings }) => {
  const [badgeError, setBadgeError] = useState(false);
  const [carbineError, setCarbineError] = useState(false);

  const mins = Math.floor(hud.roundTimeLeft / 60);
  const secs = String(hud.roundTimeLeft % 60).padStart(2, '0');

  const autoHpColor =
    hud.playerHp > 55
      ? 'bg-cyan-400'
      : hud.playerHp > 28
        ? 'bg-amber-400'
        : 'bg-red-500';
  const hpColor =
    settings.healthBarColor === 'auto'
      ? autoHpColor
      : HEALTH_BAR_COLOR_CLASSES[settings.healthBarColor];

  const botHpPct = Math.max(0, Math.min(100, hud.botHp));
  const playerHpPct = Math.max(0, Math.min(100, hud.playerHp));
  const ammoPct = hud.isReloading
    ? Math.max(0, Math.min(1, hud.reloadProgress))
    : Math.max(0, Math.min(1, hud.ammo / Math.max(1, hud.maxAmmo)));
  const isTeamMode = hud.isMultiplayer && (hud.allyTotalCount > 1 || hud.enemyTotalCount > 1);

  const fpsColorClass = FPS_COLOR_CLASSES[settings.fpsColor] || FPS_COLOR_CLASSES.cyan;
  const fpsSizeMeta = FPS_SIZE_CLASSES[settings.fpsSize] || FPS_SIZE_CLASSES.md;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* Top Row: FPS + Arena Info (Left), Round Scoreboard (Center), Enemy HP & Audio (Right) */}
      <div className="flex items-start justify-between gap-2">
        {/* Top Left: Customizable FPS Display & Compact Arena Status */}
        <div className="flex flex-col items-start gap-1.5">
          {settings.showFps && (
            <div
              className={`rounded bg-slate-950/90 border ${fpsColorClass} ${fpsSizeMeta.wrap} flex items-baseline gap-2 shadow-lg`}
            >
              <span className={`font-mono-num font-bold leading-none ${fpsSizeMeta.value}`}>
                {hud.fps} FPS
              </span>
              {settings.fpsShowFrameTime && (
                <span className={`font-mono-num text-slate-400 leading-none ${fpsSizeMeta.sub}`}>
                  {hud.frameTimeMs.toFixed(1)} ms
                </span>
              )}
            </div>
          )}

          <div className="rounded bg-slate-950/85 border border-slate-800 px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs text-slate-300 flex items-center gap-2">
            <span className="font-display font-bold text-cyan-400">{hud.partyMode}</span>
            <span className="text-slate-600" aria-hidden="true">
              |
            </span>
            <span>
              <span className="text-slate-400">Barriers</span>{' '}
              <span className="font-mono-num font-bold text-amber-400">
                {hud.wallsRemaining}/{hud.wallsTotal}
              </span>
            </span>
          </div>
        </div>

        {/* Center: Round Scoreboard */}
        <div className="flex items-center gap-2.5 sm:gap-4 rounded bg-slate-950/90 border border-slate-800 px-3 sm:px-4 py-1.5 sm:py-2 shadow-lg">
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <span className="max-w-[110px] truncate text-[11px] sm:text-xs font-semibold tracking-wider text-cyan-400">
              {hud.isMultiplayer
                ? 'ALLY'
                : hud.localPlayerName?.trim()
                  ? hud.localPlayerName
                  : 'YOU'}
            </span>
            <div className="hidden sm:flex items-center gap-1">
              {Array.from({ length: hud.roundsToWin }).map((_, i) => (
                <div
                  key={i}
                  className={`h-2.5 w-2.5 rounded-xs transition-colors duration-150 ${
                    i < hud.playerRounds ? 'bg-cyan-400' : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>
            <span className="font-mono-num text-lg sm:text-xl font-bold text-white">
              {hud.playerRounds}
            </span>
          </div>

          <div className="flex flex-col items-center px-2 border-x border-slate-800">
            <span className="font-mono-num text-xs sm:text-sm font-bold text-slate-100">
              {mins}:{secs}
            </span>
            <span className="text-[10px] font-medium text-slate-400">R{hud.currentRound}</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <span className="font-mono-num text-lg sm:text-xl font-bold text-white">
              {hud.botRounds}
            </span>
            <div className="hidden sm:flex items-center gap-1">
              {Array.from({ length: hud.roundsToWin }).map((_, i) => (
                <div
                  key={i}
                  className={`h-2.5 w-2.5 rounded-xs transition-colors duration-150 ${
                    i < hud.botRounds ? 'bg-orange-500' : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>
            <span className="text-[11px] sm:text-xs font-semibold tracking-wider text-orange-400">
              {hud.isMultiplayer ? 'ENEMY' : 'BOT'}
            </span>
          </div>
        </div>

        {/* Right: Enemy Status + Quick Hint */}
        <div className="flex flex-col items-end gap-1.5">
          {isTeamMode ? (
            <div className="flex items-center gap-2 sm:gap-3 rounded bg-slate-950/85 border border-slate-800 px-2.5 sm:px-3 py-1 sm:py-1.5 text-[11px] sm:text-xs">
              <span className="font-mono-num font-bold text-cyan-400">
                {hud.allyAliveCount}/{hud.allyTotalCount} Alive
              </span>
              <span className="text-slate-600">vs</span>
              <span className="font-mono-num font-bold text-orange-400">
                {hud.enemyAliveCount}/{hud.enemyTotalCount} Alive
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded bg-slate-950/85 border border-slate-800 px-2.5 sm:px-3 py-1 sm:py-1.5">
              <span className="text-[11px] sm:text-xs font-semibold text-orange-400">
                {hud.isMultiplayer ? 'FOE HP' : 'BOT HP'}
              </span>
              <div className="h-2 w-16 sm:w-24 overflow-hidden rounded-xs bg-slate-800">
                <div
                  className="h-full w-full origin-left bg-orange-500 transition-transform duration-100"
                  style={{ transform: `scaleX(${botHpPct / 100})` }}
                />
              </div>
              <span className="font-mono-num w-6 sm:w-7 text-right text-[11px] sm:text-xs font-bold text-slate-100">
                {hud.botHp}
              </span>
            </div>
          )}

          <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-400 bg-slate-950/80 px-2.5 py-1 rounded border border-slate-800/80">
            <span className="inline-flex items-center gap-1">
              <Music className="h-3 w-3" />
              {settings.musicEnabled ? 'On' : 'Off'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              {settings.sfxEnabled ? (
                <Volume2 className="h-3 w-3" />
              ) : (
                <VolumeX className="h-3 w-3" />
              )}
              {settings.sfxEnabled ? 'On' : 'Off'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatShortKey(settings.keybinds.chat)} Chat</span>
            <span aria-hidden="true">·</span>
            <span>Esc Pause</span>
          </div>
        </div>
      </div>

      {/* Center Banners: Countdown / Round Result / Eliminated Spectator Notice */}
      <div className="flex flex-col items-center justify-center gap-2">
        <AnimatePresence mode="wait">
          {hud.roundPhase === 'countdown' && (
            <motion.div
              key="banner-countdown"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              className="flex flex-col items-center gap-1 rounded bg-slate-950/92 border border-slate-800 px-8 py-4 shadow-xl"
            >
              <span className="font-display text-sm font-bold tracking-widest text-cyan-400">
                {hud.roundBannerText}
              </span>
              <span className="font-mono-num text-5xl font-bold text-white">
                {hud.countdownLeft}
              </span>
            </motion.div>
          )}

          {hud.roundPhase === 'round_end' && (
            <motion.div
              key="banner-round-end"
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18 }}
              className="flex flex-col items-center gap-1 rounded bg-slate-950/92 border border-slate-700 px-8 py-4 shadow-xl"
            >
              <span
                className={`font-display text-3xl font-bold tracking-wider ${
                  hud.roundWinner === 'player'
                    ? 'text-cyan-400'
                    : hud.roundWinner === 'bot'
                      ? 'text-orange-400'
                      : 'text-slate-200'
                }`}
              >
                {hud.roundBannerText}
              </span>
              <span className="text-xs text-slate-400">Next round starting shortly</span>
            </motion.div>
          )}

          {hud.roundPhase === 'active' && !hud.localAlive && (
            <motion.div
              key="banner-spectate"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="rounded bg-slate-950/90 border border-orange-500/40 px-5 py-2 text-center shadow-lg"
            >
              <div className="font-display text-sm font-bold tracking-wider text-orange-400">
                ELIMINATED · SPECTATING ROUND
              </div>
              <div className="text-[11px] text-slate-400">
                Waiting for remaining teammates to finish the round
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Row: Upgraded Health & Operator Badge (Left) & Carbine & Ammo HUD (Right) */}
      <div className="flex items-end justify-between gap-3">
        {/* Left: Operator Health & Armor Plate HUD */}
        <div className="flex items-center gap-3 rounded-md bg-slate-950/92 border border-slate-800 px-3 sm:px-4 py-2.5 sm:py-3 min-w-[230px] sm:min-w-[290px] shadow-xl">
          <div className="h-11 w-11 sm:h-12 sm:w-12 shrink-0 overflow-hidden rounded border border-cyan-500/40 bg-slate-900 flex items-center justify-center">
            {badgeError ? (
              <Shield className="h-6 w-6 text-cyan-400" />
            ) : (
              <img
                src={`${import.meta.env.BASE_URL}src/assets/images/hud_operator_badge_1796101514726.jpg`}
                alt="Operator emblem"
                onError={() => setBadgeError(true)}
                className="h-full w-full object-cover object-[center_26%] scale-125"
              />
            )}
          </div>

          <div className="flex flex-1 flex-col gap-1.5 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono-num text-2xl sm:text-3xl font-bold leading-none text-white">
                  {hud.playerHp}
                </span>
                {settings.healthBarStyle !== 'minimal' && (
                  <span className="text-[10px] font-bold tracking-wider text-slate-400">HP</span>
                )}
              </div>
              <span
                className={`font-display text-xs font-bold tracking-wider ${
                  hud.stance === 'SLIDE'
                    ? 'text-cyan-400'
                    : hud.stance === 'RUN'
                      ? 'text-emerald-400'
                      : hud.stance === 'CROUCH'
                        ? 'text-amber-400'
                        : 'text-slate-400'
                }`}
              >
                {hud.stance}
              </span>
            </div>

            {/* Tactical Health Bar (style customizable) */}
            <div
              className={`relative w-full overflow-hidden bg-slate-800 ${
                settings.healthBarStyle === 'minimal' ? 'h-1 rounded-full' : 'h-2.5 rounded-xs'
              }`}
            >
              <div
                className={`h-full w-full origin-left transition-transform duration-100 ${hpColor}`}
                style={{ transform: `scaleX(${playerHpPct / 100})` }}
              />
              {settings.healthBarStyle === 'segmented' && (
                <div
                  className="pointer-events-none absolute inset-0 grid grid-cols-10"
                  aria-hidden="true"
                >
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div key={idx} className="border-r border-slate-950/65 last:border-r-0" />
                  ))}
                </div>
              )}
            </div>

            <div className="hidden sm:block text-[11px] text-slate-400 truncate">
              {formatShortKey(settings.keybinds.sprint)} Run ·{' '}
              {formatShortKey(settings.keybinds.slide)} Slide ·{' '}
              {formatShortKey(settings.keybinds.crouch)} Crouch ·{' '}
              {formatShortKey(settings.keybinds.jump)} Jump
            </div>
          </div>
        </div>

        {/* Right: MK-IV Carbine Silhouette & Ammo HUD */}
        <div className="flex items-center gap-3 rounded-md bg-slate-950/92 border border-slate-800 px-3 sm:px-4 py-2.5 sm:py-3 min-w-[225px] sm:min-w-[295px] shadow-xl">
          <div className="flex flex-1 flex-col items-end gap-1.5 min-w-0">
            <div className="flex items-baseline gap-2">
              {hud.isReloading ? (
                <span className="font-display text-base sm:text-lg font-bold tracking-wider text-amber-400">
                  RELOADING
                </span>
              ) : (
                <>
                  <span
                    className={`font-mono-num text-2xl sm:text-3xl font-bold leading-none ${
                      hud.ammo <= 7 ? 'text-amber-400' : 'text-white'
                    }`}
                  >
                    {hud.ammo}
                  </span>
                  <span className="font-mono-num text-xs sm:text-sm text-slate-400">
                    / {hud.maxAmmo}
                  </span>
                </>
              )}
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-xs bg-slate-800">
              <div
                className={`h-full w-full origin-left transition-transform duration-75 ${
                  hud.isReloading ? 'bg-amber-400' : 'bg-cyan-400'
                }`}
                style={{ transform: `scaleX(${ammoPct})` }}
              />
            </div>

            <div className="flex w-full items-center justify-between gap-2 text-[10px] sm:text-[11px] text-slate-400">
              <span className="font-semibold text-slate-300">MK-IV Carbine</span>
              <span className="hidden sm:inline">
                {formatShortKey(settings.keybinds.ads)} Scope ·{' '}
                {formatShortKey(settings.keybinds.reload)} Reload
              </span>
            </div>
          </div>

          <div className="h-11 w-16 sm:h-12 sm:w-20 shrink-0 overflow-hidden rounded border border-slate-700 bg-slate-900 flex items-center justify-center">
            {carbineError ? (
              <CrosshairIcon className="h-5 w-5 text-cyan-400" />
            ) : (
              <img
                src={`${import.meta.env.BASE_URL}src/assets/images/hud_carbine_icon_1796101515287.jpg`}
                alt="MK-IV Carbine silhouette"
                onError={() => setCarbineError(true)}
                className="h-full w-full object-cover object-[center_26%] scale-125"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
