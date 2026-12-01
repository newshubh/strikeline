import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { soundEngine } from './audio/soundEngine';
import { Crosshair } from './components/Crosshair';
import { HudOverlay } from './components/HudOverlay';
import { InGameChat } from './components/InGameChat';
import { MatchOverModal, PauseModal } from './components/PauseAndEndModal';
import { SettingsModal } from './components/SettingsModal';
import { SocialAndPartyModal } from './components/SocialAndPartyModal';
import { TitleScreen } from './components/TitleScreen';
import { GameEngine } from './game/GameEngine';
import {
  BotDifficulty,
  DirectMessage,
  GameScreen,
  GameSettings,
  HudSnapshot,
  InGameChatMessage,
  PartyInviteAlert,
  PartyMode,
  PartyRoomState,
  UserProfile,
} from './types/game';
import { loadSettings, saveSettings } from './utils/storage';

const INITIAL_HUD: HudSnapshot = {
  playerHp: 100,
  botHp: 100,
  enemyAliveCount: 1,
  enemyTotalCount: 1,
  allyAliveCount: 1,
  allyTotalCount: 1,
  localTeam: 'cyan',
  localAlive: true,
  isMultiplayer: false,
  partyMode: '1v1',
  ammo: 30,
  maxAmmo: 30,
  isReloading: false,
  reloadProgress: 0,
  isAds: false,
  adsBlend: 0,
  stance: 'STAND',
  speed: 0,
  spreadNorm: 0,
  playerRounds: 0,
  botRounds: 0,
  roundsToWin: 5,
  currentRound: 1,
  roundTimeLeft: 75,
  countdownLeft: 3,
  roundPhase: 'countdown',
  roundBannerText: 'ROUND 1',
  roundWinner: null,
  matchWinner: null,
  hitmarkerType: 'none',
  hitmarkerSeq: 0,
  damageIndicatorAngle: null,
  damageIndicatorStrength: 0,
  damageFlashSeq: 0,
  localPlayerName: '',
  pointerLocked: false,
  wallsRemaining: 8,
  wallsTotal: 8,
  fps: 60,
  frameTimeMs: 16.7,
  stats: {
    shotsFired: 0,
    shotsHit: 0,
    headshots: 0,
    damageDealt: 0,
    wallsBroken: 0,
  },
};

export default function App() {
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [screen, setScreen] = useState<GameScreen>('title');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [socialOpen, setSocialOpen] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [contextLost, setContextLost] = useState(false);

  // Account, Social & Multiplayer State (Bearer token held strictly in memory)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [party, setParty] = useState<PartyRoomState | null>(null);
  const [partyError, setPartyError] = useState<string | null>(null);
  const [partyInvite, setPartyInvite] = useState<PartyInviteAlert | null>(null);
  const [dmHistory, setDmHistory] = useState<Record<string, DirectMessage[]>>({});

  // In-game chat state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<InGameChatMessage[]>([]);

  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;
  const userRef = useRef<UserProfile | null>(user);
  userRef.current = user;
  const chatOpenRef = useRef<boolean>(chatOpen);
  chatOpenRef.current = chatOpen;

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  // Initialize Three.js engine once
  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;

    const engine = new GameEngine(container, settings, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
        if (snapshot.roundPhase === 'match_end' && screenRef.current !== 'match_over') {
          setScreen('match_over');
        }
      },
      onPauseRequest: () => {
        if (screenRef.current === 'playing' && !chatOpenRef.current) {
          setScreen('paused');
        }
      },
      onChatToggleRequest: () => {
        if (screenRef.current === 'playing') {
          setChatOpen(true);
          engineRef.current?.setChatOpen(true);
        }
      },
      onWebGLContextLost: (lost) => {
        setContextLost(lost);
      },
      onMultiplayerState: (payload) => {
        sendWs({ type: 'match:state', ...payload });
      },
      onMultiplayerBotState: (payload) => {
        sendWs({ type: 'match:bot_state', ...payload });
      },
      onMultiplayerShoot: (payload) => {
        sendWs({ type: 'match:shoot', ...payload });
      },
    });

    engineRef.current = engine;
    engine.updateSettings(settings);

    return () => {
      engine.dispose();
      engineRef.current = null;
      soundEngine.dispose();
    };
    // Mount once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendWs]);

  // WebSocket Connection & Realtime Events
  useEffect(() => {
    if (!authToken) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token: authToken }));
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = String(msg.type || '');

        if (type === 'auth:ok') {
          setUser(msg.user as UserProfile);
          return;
        }
        if (type === 'auth:error') {
          setAuthToken(null);
          setUser(null);
          setParty(null);
          return;
        }
        if (type === 'social:sync') {
          setUser(msg.user as UserProfile);
          return;
        }
        if (type === 'dm:message') {
          const dm = msg.message as DirectMessage;
          const myLower = userRef.current?.username.toLowerCase() || '';
          const otherLower =
            dm.from.toLowerCase() === myLower ? dm.to.toLowerCase() : dm.from.toLowerCase();
          setDmHistory((prev) => {
            const existing = prev[otherLower] || [];
            if (existing.some((x) => x.id === dm.id)) return prev;
            return { ...prev, [otherLower]: [...existing, dm] };
          });
          return;
        }
        if (type === 'party:update') {
          const nextParty = msg.party as PartyRoomState;
          setParty(nextParty);
          setPartyError(null);
          if (nextParty.status === 'lobby' && screenRef.current !== 'title') {
            engineRef.current?.resetMatch();
            engineRef.current?.setScreen('title');
            setScreen('title');
            setSocialOpen(true);
          }
          return;
        }
        if (type === 'party:left') {
          setParty(null);
          return;
        }
        if (type === 'party:error') {
          setPartyError(String(msg.error || 'Party error'));
          return;
        }
        if (type === 'party:invited') {
          setPartyInvite({
            from: String(msg.from || ''),
            code: String(msg.code || ''),
            mode: (msg.mode as PartyMode) || '1v1',
          });
          return;
        }
        if (type === 'match:started') {
          const startedParty = msg.party as PartyRoomState;
          const snapshot = msg.match as Parameters<
            GameEngine['startMultiplayerMatch']
          >[4];
          const myUsernameLower = userRef.current?.username.toLowerCase() || '';
          const isHost = startedParty.host.toLowerCase() === myUsernameLower;

          setParty(startedParty);
          setSocialOpen(false);
          setSettingsOpen(false);
          setPartyInvite(null);
          setChatOpen(false);
          setChatMessages([]);
          soundEngine.unlock();

          engineRef.current?.startMultiplayerMatch(
            myUsernameLower,
            isHost,
            startedParty.difficulty,
            startedParty.mode,
            snapshot,
          );
          engineRef.current?.setScreen('playing');
          setScreen('playing');
          return;
        }
        if (type === 'match:fighter_state') {
          engineRef.current?.applyRemoteFighterState(
            msg.fighter as Parameters<GameEngine['applyRemoteFighterState']>[0],
          );
          return;
        }
        if (type === 'match:tracer') {
          engineRef.current?.applyRemoteTracer(
            String(msg.shooterId || ''),
            (msg.team as 'cyan' | 'orange') || 'cyan',
            msg.start as [number, number, number],
            msg.end as [number, number, number],
          );
          return;
        }
        if (type === 'match:damage') {
          engineRef.current?.applyRemoteDamage(
            msg as unknown as Parameters<GameEngine['applyRemoteDamage']>[0],
          );
          return;
        }
        if (type === 'match:wall_update') {
          engineRef.current?.applyRemoteWallUpdate(
            String(msg.wallId || ''),
            Number(msg.hp ?? 0),
            msg.hitPoint as [number, number, number] | undefined,
            msg.byId ? String(msg.byId) : undefined,
          );
          return;
        }
        if (type === 'match:phase') {
          engineRef.current?.applyServerPhase(
            msg.roundPhase as HudSnapshot['roundPhase'],
            Number(msg.countdownLeft ?? 0),
            Number(msg.roundTimeLeft ?? 75),
          );
          return;
        }
        if (type === 'match:timer') {
          engineRef.current?.applyServerTimer(Number(msg.roundTimeLeft ?? 0));
          return;
        }
        if (type === 'match:round_end') {
          engineRef.current?.applyServerMatchSnapshot(
            msg.match as Parameters<GameEngine['applyServerMatchSnapshot']>[0],
            false,
          );
          if (msg.winner === 'cyan' || msg.winner === 'orange') {
            soundEngine.playRoundCue('win');
          }
          return;
        }
        if (type === 'match:round_start') {
          engineRef.current?.applyServerMatchSnapshot(
            msg.match as Parameters<GameEngine['applyServerMatchSnapshot']>[0],
            true,
          );
          return;
        }
        if (type === 'match:ended') {
          engineRef.current?.applyServerMatchSnapshot(
            msg.match as Parameters<GameEngine['applyServerMatchSnapshot']>[0],
            false,
          );
          engineRef.current?.setScreen('match_over');
          setScreen('match_over');
          return;
        }
        if (type === 'match:chat') {
          const chatMsg: InGameChatMessage = {
            id: String(msg.id || Math.random()),
            sender: String(msg.sender || 'Player'),
            team: (msg.team as 'cyan' | 'orange') || 'cyan',
            text: String(msg.text || ''),
            ts: Number(msg.ts || Date.now()),
          };
          setChatMessages((prev) => [...prev.slice(-59), chatMsg]);
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [authToken]);

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const handleStartMatch = useCallback(() => {
    soundEngine.unlock();
    setChatMessages([]);
    setChatOpen(false);
    engineRef.current?.updateSettings(settings);
    engineRef.current?.resetMatch();
    engineRef.current?.setScreen('playing');
    setScreen('playing');
  }, [settings]);

  const handleResume = useCallback(() => {
    soundEngine.unlock();
    setChatOpen(false);
    engineRef.current?.setChatOpen(false);
    engineRef.current?.setScreen('playing');
    setScreen('playing');
  }, []);

  const handleRestartMatch = useCallback(() => {
    soundEngine.unlock();
    setChatMessages([]);
    setChatOpen(false);
    engineRef.current?.resetMatch();
    engineRef.current?.setScreen('playing');
    setScreen('playing');
  }, []);

  const handleQuitToTitle = useCallback(() => {
    if (hud.isMultiplayer) {
      sendWs({ type: 'party:leave' });
      setParty(null);
    }
    setChatOpen(false);
    setChatMessages([]);
    engineRef.current?.resetMatch();
    engineRef.current?.setScreen('title');
    setScreen('title');
  }, [hud.isMultiplayer, sendWs]);

  const handleReturnPartyToLobby = useCallback(() => {
    sendWs({ type: 'party:return_lobby' });
  }, [sendWs]);

  const handleToggleMusic = useCallback(() => {
    soundEngine.unlock();
    handleUpdateSettings({
      ...settings,
      musicEnabled: !settings.musicEnabled,
    });
  }, [settings, handleUpdateSettings]);

  const handleToggleSfx = useCallback(() => {
    soundEngine.unlock();
    handleUpdateSettings({
      ...settings,
      sfxEnabled: !settings.sfxEnabled,
    });
  }, [settings, handleUpdateSettings]);

  const handleToggleFps = useCallback(() => {
    handleUpdateSettings({
      ...settings,
      showFps: !settings.showFps,
    });
  }, [settings, handleUpdateSettings]);

  const handleChangeDifficulty = useCallback(
    (difficulty: BotDifficulty) => {
      handleUpdateSettings({
        ...settings,
        difficulty,
      });
    },
    [settings, handleUpdateSettings],
  );

  // Social & Party callbacks
  const handleAuthSuccess = useCallback((token: string, nextUser: UserProfile) => {
    setAuthToken(token);
    setUser(nextUser);
  }, []);

  const handleLogout = useCallback(async () => {
    if (authToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
        });
      } catch {
        // Ignore network errors on logout
      }
    }
    setAuthToken(null);
    setUser(null);
    setParty(null);
    setDmHistory({});
  }, [authToken]);

  const handleLoadDmHistory = useCallback(
    async (friendUsername: string) => {
      if (!authToken) return;
      try {
        const res = await fetch(
          `/api/friends/messages/${encodeURIComponent(friendUsername)}`,
          {
            headers: { Authorization: `Bearer ${authToken}` },
          },
        );
        if (res.ok) {
          const data = await res.json();
          setDmHistory((prev) => ({
            ...prev,
            [friendUsername.toLowerCase()]: data.messages || [],
          }));
        }
      } catch {
        // Ignore
      }
    },
    [authToken],
  );

  const handleSendDm = useCallback(
    async (friendUsername: string, text: string): Promise<string | null> => {
      if (!authToken) return 'Not authenticated';
      try {
        const res = await fetch(
          `/api/friends/messages/${encodeURIComponent(friendUsername)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({ text }),
          },
        );
        const data = await res.json();
        if (!res.ok) return data.error || 'Failed to send';
        const dm = data.message as DirectMessage;
        const key = friendUsername.toLowerCase();
        setDmHistory((prev) => {
          const existing = prev[key] || [];
          if (existing.some((x) => x.id === dm.id)) return prev;
          return { ...prev, [key]: [...existing, dm] };
        });
        return null;
      } catch {
        return 'Network error';
      }
    },
    [authToken],
  );

  const handleSendInGameChat = useCallback(
    (text: string) => {
      if (hud.isMultiplayer) {
        sendWs({ type: 'match:chat', text });
      } else {
        setChatMessages((prev) => [
          ...prev.slice(-59),
          {
            id: String(Date.now() + Math.random()),
            sender: user?.username || hud.localPlayerName || 'PLAYER',
            team: 'cyan',
            text,
            ts: Date.now(),
          },
        ]);
      }
    },
    [hud.isMultiplayer, hud.localPlayerName, sendWs, user],
  );

  const handleCloseInGameChat = useCallback(() => {
    setChatOpen(false);
    engineRef.current?.setChatOpen(false);
  }, []);

  // Global keyboard shell shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen) {
        if (e.code === 'Escape') setSettingsOpen(false);
        return;
      }
      if (socialOpen) {
        if (e.code === 'Escape') setSocialOpen(false);
        return;
      }
      if (chatOpen) {
        if (e.code === 'Escape') {
          e.preventDefault();
          handleCloseInGameChat();
        }
        return;
      }

      if (screen === 'title' && e.code === 'Enter') {
        e.preventDefault();
        handleStartMatch();
      } else if (screen === 'playing' && e.code === 'Escape') {
        engineRef.current?.setScreen('paused');
        setScreen('paused');
      } else if (screen === 'paused' && e.code === 'Escape') {
        handleResume();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    screen,
    settingsOpen,
    socialOpen,
    chatOpen,
    handleStartMatch,
    handleResume,
    handleCloseInGameChat,
  ]);

  const isPartyHost = Boolean(
    user && party && party.host.toLowerCase() === user.username.toLowerCase(),
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950">
      {/* Isolated WebGL Canvas Mount */}
      <div ref={canvasContainerRef} className="fixed inset-0 z-0" />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-6 text-center">
          <div className="max-w-sm rounded-lg border border-slate-700 bg-slate-900 p-6">
            <h2 className="font-display text-xl font-bold text-white mb-2">
              Graphics Context Paused
            </h2>
            <p className="text-sm text-slate-300">
              WebGL rendering was interrupted. Reload the page if the arena does not restore automatically.
            </p>
          </div>
        </div>
      )}

      {/* Incoming Party Invite Toast */}
      <AnimatePresence>
        {partyInvite && screen === 'title' && (
          <motion.div
            key="party-invite-toast"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="fixed top-4 right-4 sm:top-6 sm:right-6 z-50 flex items-center gap-4 rounded-lg border border-cyan-400/50 bg-slate-900 px-4 py-3 shadow-2xl"
          >
            <div className="flex flex-col">
              <span className="text-xs font-bold text-cyan-400">
                Party Invite ({partyInvite.mode})
              </span>
              <span className="text-xs text-slate-200">
                {partyInvite.from} invited you to join
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  sendWs({ type: 'party:join', code: partyInvite.code });
                  setPartyInvite(null);
                  setSocialOpen(true);
                }}
                className="rounded bg-cyan-400 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-cyan-300 cursor-pointer"
              >
                Join
              </button>
              <button
                type="button"
                onClick={() => setPartyInvite(null)}
                className="rounded bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Title Screen */}
      <AnimatePresence>
        {screen === 'title' && (
          <TitleScreen
            key="title-screen"
            settings={settings}
            user={user}
            party={party}
            onStartMatch={handleStartMatch}
            onOpenSocial={() => setSocialOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onChangeDifficulty={handleChangeDifficulty}
            onToggleMusic={handleToggleMusic}
            onToggleSfx={handleToggleSfx}
          />
        )}
      </AnimatePresence>

      {/* Active Gameplay HUD & Minecraft-style In-Game Chat */}
      {screen === 'playing' && (
        <>
          {hud.localAlive && <Crosshair hud={hud} />}
          <HudOverlay hud={hud} settings={settings} />
          <InGameChat
            messages={chatMessages}
            chatOpen={chatOpen}
            chatKeyCode={settings.keybinds.chat}
            backgroundColor={settings.chatBackgroundColor}
            onSend={handleSendInGameChat}
            onClose={handleCloseInGameChat}
          />
          {!hud.pointerLocked && !chatOpen && (
            <div
              onClick={() => engineRef.current?.requestLock()}
              className="fixed inset-0 z-20 flex items-center justify-center bg-slate-950/45 cursor-pointer"
            >
              <div className="rounded-md border border-cyan-400/50 bg-slate-950/92 px-6 py-3 text-center shadow-xl">
                <div className="font-display text-base font-bold tracking-wider text-cyan-300">
                  CLICK ANYWHERE TO LOCK AIM
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Press Esc anytime to pause or customize controls
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Pause Modal */}
      <AnimatePresence>
        {screen === 'paused' && !settingsOpen && (
          <PauseModal
            key="pause-modal"
            settings={settings}
            isMultiplayer={hud.isMultiplayer}
            onResume={handleResume}
            onOpenSettings={() => setSettingsOpen(true)}
            onRestart={handleRestartMatch}
            onQuitToTitle={handleQuitToTitle}
            onToggleMusic={handleToggleMusic}
            onToggleSfx={handleToggleSfx}
            onToggleFps={handleToggleFps}
          />
        )}
      </AnimatePresence>

      {/* Match Over Modal */}
      <AnimatePresence>
        {screen === 'match_over' && (
          <MatchOverModal
            key="match-over-modal"
            hud={hud}
            isMultiplayer={hud.isMultiplayer}
            isPartyHost={isPartyHost}
            onPlayAgain={handleRestartMatch}
            onReturnToLobby={handleReturnPartyToLobby}
            onQuitToTitle={handleQuitToTitle}
          />
        )}
      </AnimatePresence>

      {/* Account, Friends & Party Lobby Modal */}
      <AnimatePresence>
        {socialOpen && (
          <SocialAndPartyModal
            key="social-modal"
            user={user}
            authToken={authToken}
            party={party}
            dmHistory={dmHistory}
            partyError={partyError}
            onAuthSuccess={handleAuthSuccess}
            onLogout={handleLogout}
            onUserSync={setUser}
            onLoadDmHistory={handleLoadDmHistory}
            onSendDm={handleSendDm}
            onCreateParty={(mode, fillWithBots, difficulty) =>
              sendWs({ type: 'party:create', mode, fillWithBots, difficulty })
            }
            onJoinParty={(code) => sendWs({ type: 'party:join', code })}
            onLeaveParty={() => sendWs({ type: 'party:leave' })}
            onSwitchTeam={() => sendWs({ type: 'party:switch_team' })}
            onUpdatePartyConfig={(cfg) => sendWs({ type: 'party:config', ...cfg })}
            onInviteFriend={(targetUsername) =>
              sendWs({ type: 'party:invite', targetUsername })
            }
            onStartPartyMatch={() => sendWs({ type: 'party:start' })}
            onClose={() => setSocialOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Customizable Controls, Audio & FPS Modal */}
      <AnimatePresence>
        {settingsOpen && (
          <SettingsModal
            key="settings-modal"
            settings={settings}
            onUpdate={handleUpdateSettings}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
