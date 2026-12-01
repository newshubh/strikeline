import React from 'react';
import { motion } from 'motion/react';
import { HudSnapshot } from '../types/game';

interface CrosshairProps {
  hud: HudSnapshot;
}

export const Crosshair: React.FC<CrosshairProps> = ({ hud }) => {
  const gap = 5 + hud.spreadNorm * 16;
  const hipOpacity = Math.max(0, 1 - hud.adsBlend * 1.45);
  const scopeOpacity = Math.max(0, (hud.adsBlend - 0.35) / 0.65);

  const dmgAngle = hud.damageIndicatorAngle;
  const dmgStrength = Math.max(0, Math.min(1, hud.damageIndicatorStrength ?? 0));
  const dmgAlpha = 0.5 + dmgStrength * 0.5;
  const ringScale = 0.85 + dmgStrength * 0.25;
  const glowX = dmgAngle === null ? 50 : 50 + Math.sin(dmgAngle) * 30;
  const glowY = dmgAngle === null ? 50 : 50 - Math.cos(dmgAngle) * 30;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center overflow-hidden">
      {/* Subtle Scope Peripheral Vignette when ADS */}
      {scopeOpacity > 0.01 && (
        <div
          className="fixed inset-0 transition-opacity duration-75"
          style={{
            opacity: scopeOpacity * 0.62,
            background:
              'radial-gradient(circle at center, transparent 22%, rgba(2, 6, 23, 0.55) 46%, rgba(2, 6, 23, 0.92) 78%)',
          }}
        />
      )}

      {/* Subtle, direction-aware damage vignette */}
      {dmgAngle !== null && (
        <motion.div
          key={`dmg-vignette-${hud.damageFlashSeq}`}
          initial={{ opacity: 0.9 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="fixed inset-0"
          style={{
            background: `radial-gradient(ellipse 65% 65% at ${glowX}% ${glowY}%, rgba(249, 115, 22, 0.18) 0%, transparent 70%), radial-gradient(circle at center, transparent 62%, rgba(239, 68, 68, 0.16) 100%)`,
          }}
        />
      )}

      {/* Ring of damage arcs with the source highlighted */}
      {dmgAngle !== null && (
        <div
          className="absolute flex items-center justify-center"
          style={{ transform: `scale(${ringScale})` }}
        >
          <motion.svg
            key={`dmg-ring-${hud.damageFlashSeq}`}
            initial={{ opacity: 1 }}
            animate={{ opacity: [1, 1, 0] }}
            transition={{ duration: 0.8, times: [0, 0.25, 1] }}
            viewBox="-100 -100 200 200"
            className="h-56 w-56 overflow-visible"
            style={{ transform: `rotate(${dmgAngle}rad)` }}
          >
            <defs>
              <linearGradient id="dmg-wedge" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#f97316" stopOpacity="0" />
                <stop offset="100%" stopColor="#ef4444" stopOpacity={0.35 * dmgAlpha} />
              </linearGradient>
              <filter id="dmg-glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <circle
              r="72"
              fill="none"
              stroke="#ef4444"
              strokeOpacity={0.12 * dmgAlpha}
              strokeWidth="1"
            />
            {Array.from({ length: 24 }).map((_, i) => {
              const a = (i * 15 * Math.PI) / 180;
              const half = (4 * Math.PI) / 180;
              const x1 = Math.sin(a - half) * 71;
              const y1 = -Math.cos(a - half) * 71;
              const x2 = Math.sin(a + half) * 71;
              const y2 = -Math.cos(a + half) * 71;
              return (
                <path
                  key={i}
                  d={`M ${x1.toFixed(2)} ${y1.toFixed(2)} A 71 71 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`}
                  fill="none"
                  stroke="#ef4444"
                  strokeOpacity={0.18 * dmgAlpha}
                  strokeWidth="2"
                />
              );
            })}
            <path d="M 0 0 L -38 -62 A 72 72 0 0 1 38 -62 Z" fill="url(#dmg-wedge)" />
            <path
              d="M -20 -69 A 72 72 0 0 1 20 -69"
              fill="none"
              stroke="#f97316"
              strokeOpacity={dmgAlpha}
              strokeWidth={3 + dmgStrength * 5}
              strokeLinecap="round"
              filter="url(#dmg-glow)"
            />
          </motion.svg>
        </div>
      )}

      {/* Hipfire Dynamic Crosshair */}
      <div
        className="relative flex items-center justify-center"
        style={{ opacity: hipOpacity }}
      >
        {/* Center dot */}
        <div className="h-1 w-1 rounded-full bg-cyan-300 shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
        {/* Top tick */}
        <div
          className="absolute w-0.5 h-2.5 bg-white shadow-[0_0_3px_rgba(0,0,0,0.9)]"
          style={{ transform: `translateY(${-gap - 4}px)` }}
        />
        {/* Bottom tick */}
        <div
          className="absolute w-0.5 h-2.5 bg-white shadow-[0_0_3px_rgba(0,0,0,0.9)]"
          style={{ transform: `translateY(${gap + 4}px)` }}
        />
        {/* Left tick */}
        <div
          className="absolute h-0.5 w-2.5 bg-white shadow-[0_0_3px_rgba(0,0,0,0.9)]"
          style={{ transform: `translateX(${-gap - 4}px)` }}
        />
        {/* Right tick */}
        <div
          className="absolute h-0.5 w-2.5 bg-white shadow-[0_0_3px_rgba(0,0,0,0.9)]"
          style={{ transform: `translateX(${gap + 4}px)` }}
        />
      </div>

      {/* Hitmarker X with Snappy Punch Animation */}
      {hud.hitmarkerType !== 'none' && (
        <motion.svg
          key={`hm-${hud.hitmarkerSeq}`}
          initial={{ scale: 0.7, opacity: 1 }}
          animate={{ scale: 1.05, opacity: 1 }}
          transition={{ duration: 0.11, ease: 'easeOut' }}
          viewBox="0 0 36 36"
          className="absolute h-9 w-9"
          style={{
            filter: 'drop-shadow(0 0 3px rgba(0,0,0,0.85))',
          }}
        >
          <g
            stroke={hud.hitmarkerType === 'head' ? '#facc15' : '#f8fafc'}
            strokeWidth={hud.hitmarkerType === 'head' ? 2.6 : 2}
            strokeLinecap="round"
          >
            <line x1="7" y1="7" x2="13" y2="13" />
            <line x1="29" y1="7" x2="23" y2="13" />
            <line x1="7" y1="29" x2="13" y2="23" />
            <line x1="29" y1="29" x2="23" y2="23" />
            {hud.hitmarkerType === 'head' && (
              <>
                <line x1="4" y1="4" x2="9" y2="9" stroke="#ef4444" strokeWidth="2.2" />
                <line x1="32" y1="4" x2="27" y2="9" stroke="#ef4444" strokeWidth="2.2" />
              </>
            )}
          </g>
        </motion.svg>
      )}
    </div>
  );
};
