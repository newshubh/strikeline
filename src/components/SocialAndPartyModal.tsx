import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Check,
  Copy,
  LogOut,
  MessageSquare,
  Send,
  Swords,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  BotDifficulty,
  DirectMessage,
  PartyMode,
  PartyRoomState,
  UserProfile,
} from '../types/game';

interface SocialAndPartyModalProps {
  user: UserProfile | null;
  authToken: string | null;
  party: PartyRoomState | null;
  dmHistory: Record<string, DirectMessage[]>;
  partyError: string | null;
  onAuthSuccess: (token: string, user: UserProfile) => void;
  onLogout: () => void;
  onUserSync: (user: UserProfile) => void;
  onLoadDmHistory: (friendUsername: string) => void;
  onSendDm: (friendUsername: string, text: string) => Promise<string | null>;
  onCreateParty: (mode: PartyMode, fillWithBots: boolean, difficulty: BotDifficulty) => void;
  onJoinParty: (code: string) => void;
  onLeaveParty: () => void;
  onSwitchTeam: () => void;
  onUpdatePartyConfig: (cfg: {
    mode?: PartyMode;
    fillWithBots?: boolean;
    difficulty?: BotDifficulty;
  }) => void;
  onInviteFriend: (friendUsername: string) => void;
  onStartPartyMatch: () => void;
  onClose: () => void;
}

const PARTY_MODES: PartyMode[] = ['1v1', '2v2', '3v3', '4v4'];

export const SocialAndPartyModal: React.FC<SocialAndPartyModalProps> = ({
  user,
  authToken,
  party,
  dmHistory,
  partyError,
  onAuthSuccess,
  onLogout,
  onUserSync,
  onLoadDmHistory,
  onSendDm,
  onCreateParty,
  onJoinParty,
  onLeaveParty,
  onSwitchTeam,
  onUpdatePartyConfig,
  onInviteFriend,
  onStartPartyMatch,
  onClose,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<'party' | 'friends'>('party');
  const [friendInput, setFriendInput] = useState('');
  const [friendStatus, setFriendStatus] = useState<string | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<string | null>(null);
  const [dmInput, setDmInput] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [selectedMode, setSelectedMode] = useState<PartyMode>('1v1');
  const [copiedCode, setCopiedCode] = useState(false);

  const dmScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (selectedFriend) {
      onLoadDmHistory(selectedFriend);
    }
  }, [selectedFriend, onLoadDmHistory]);

  const activeMessages = selectedFriend
    ? dmHistory[selectedFriend.toLowerCase()] || []
    : [];

  useEffect(() => {
    if (dmScrollRef.current) {
      dmScrollRef.current.scrollTop = dmScrollRef.current.scrollHeight;
    }
  }, [activeMessages.length, selectedFriend]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUsername = usernameInput.trim();
    if (cleanedUsername.length < 3) {
      setAuthError('Username must be at least 3 characters long.');
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanedUsername)) {
      setAuthError('Username must be 3–20 characters (letters, numbers, or _).');
      return;
    }

    setAuthError(null);
    setAuthBusy(true);
    try {
      const endpoint = authMode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanedUsername,
          password: passwordInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
      } else {
        setPasswordInput('');
        onAuthSuccess(data.token, data.user);
      }
    } catch {
      setAuthError('Network error while connecting to server.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken || !friendInput.trim()) return;
    setFriendStatus(null);
    try {
      const res = await fetch('/api/friends/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ targetUsername: friendInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFriendStatus(data.error || 'Could not send request.');
      } else {
        onUserSync(data.user);
        setFriendInput('');
        setFriendStatus(
          data.status === 'accepted' ? 'Friend added.' : 'Friend request sent.',
        );
      }
    } catch {
      setFriendStatus('Network error.');
    }
  };

  const handleRespondRequest = async (fromUsername: string, accept: boolean) => {
    if (!authToken) return;
    const res = await fetch('/api/friends/respond', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ fromUsername, accept }),
    });
    if (res.ok) {
      const data = await res.json();
      onUserSync(data.user);
    }
  };

  const handleRemoveFriend = async (targetUsername: string) => {
    if (!authToken) return;
    const res = await fetch('/api/friends/remove', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ targetUsername }),
    });
    if (res.ok) {
      const data = await res.json();
      onUserSync(data.user);
      if (selectedFriend?.toLowerCase() === targetUsername.toLowerCase()) {
        setSelectedFriend(null);
      }
    }
  };

  const handleSendDmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFriend || !dmInput.trim()) return;
    const text = dmInput.trim();
    setDmInput('');
    await onSendDm(selectedFriend, text);
  };

  const handleCopyCode = () => {
    if (!party) return;
    navigator.clipboard?.writeText(party.code);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const isHost = Boolean(
    user && party && party.host.toLowerCase() === user.username.toLowerCase(),
  );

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
        className="w-full max-w-4xl rounded-lg border border-slate-700 bg-slate-900 shadow-2xl flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 sm:px-6 py-4">
          <div className="flex items-center gap-3">
            <Swords className="h-5 w-5 text-cyan-400" />
            <h2 className="font-display text-xl font-bold tracking-wide text-white">
              {user ? `ONLINE LOBBY · ${user.username}` : 'PLAYER ACCOUNT & ONLINE PLAY'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Log Out</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close lobby"
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Unauthenticated: Global Unique Username & Password Sign Up / Log In */}
        {!user ? (
          <div className="p-6 sm:p-8 flex flex-col items-center">
            <div className="w-full max-w-md flex flex-col gap-5">
              <div className="flex rounded-md bg-slate-950 p-1 border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthError(null);
                  }}
                  className={`flex-1 rounded py-2 text-xs font-bold transition-colors cursor-pointer ${
                    authMode === 'signup'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Create Unique Account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthError(null);
                  }}
                  className={`flex-1 rounded py-2 text-xs font-bold transition-colors cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Log In
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">
                    Global Unique Username
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={20}
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder="At least 3 characters (letters, numbers, _)"
                    className="rounded border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  {authMode === 'signup' && (
                    <span className="text-[11px] text-slate-400">
                      Minimum 3 characters. Reserved worldwide — only your account can own this username.
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    maxLength={72}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="At least 6 characters"
                    className="rounded border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                {authError && (
                  <div className="rounded border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-300">
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="rounded-md bg-cyan-400 py-3 font-display text-sm font-bold tracking-wider text-slate-950 hover:bg-cyan-300 disabled:opacity-50 cursor-pointer"
                >
                  {authBusy
                    ? 'Connecting...'
                    : authMode === 'signup'
                      ? 'Claim Username & Sign Up'
                      : 'Log In to Strikeline'}
                </button>
              </form>
            </div>
          </div>
        ) : (
          /* Authenticated View: Party Fights (1v1-4v4) + Friends & Chat */
          <div className="flex flex-col flex-1 min-h-0">
            {/* Section Tabs */}
            <div className="flex items-center justify-between border-b border-slate-800 px-6 py-2.5 bg-slate-950/40">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('party')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                    activeTab === 'party'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Swords className="h-3.5 w-3.5" />
                  <span>Party Duels (1v1 – 4v4)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('friends')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                    activeTab === 'friends'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>
                    Friends & Chat ({user.friends.length})
                    {user.incomingRequests.length > 0 &&
                      ` · ${user.incomingRequests.length} req`}
                  </span>
                </button>
              </div>

              <div className="text-xs text-slate-400 font-mono-num">
                Wins: <span className="text-cyan-400 font-bold">{user.wins}</span> · Kills:{' '}
                <span className="text-white font-bold">{user.kills}</span>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {activeTab === 'party' && (
                <div className="flex flex-col gap-5">
                  {partyError && (
                    <div className="rounded border border-red-500/40 bg-red-950/50 px-3.5 py-2 text-xs text-red-300">
                      {partyError}
                    </div>
                  )}

                  {!party ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {/* Create Party */}
                      <div className="flex flex-col gap-4 rounded-lg border border-slate-800 bg-slate-950/60 p-5">
                        <h3 className="font-display text-base font-bold text-white">
                          Host a Party Match
                        </h3>
                        <p className="text-xs text-slate-400">
                          Choose team size and invite friends for competitive duels or squad fights.
                        </p>
                        <div className="grid grid-cols-4 gap-2">
                          {PARTY_MODES.map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setSelectedMode(m)}
                              className={`rounded border py-2.5 font-display text-sm font-bold cursor-pointer ${
                                selectedMode === m
                                  ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => onCreateParty(selectedMode, true, 'casual')}
                          className="rounded-md bg-cyan-400 py-3 font-display text-sm font-bold tracking-wider text-slate-950 hover:bg-cyan-300 cursor-pointer"
                        >
                          Create {selectedMode} Party
                        </button>
                      </div>

                      {/* Join Party by Code */}
                      <div className="flex flex-col gap-4 rounded-lg border border-slate-800 bg-slate-950/60 p-5">
                        <h3 className="font-display text-base font-bold text-white">
                          Join Friend&apos;s Party
                        </h3>
                        <p className="text-xs text-slate-400">
                          Enter a 6-character party code or accept a friend invite.
                        </p>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            maxLength={8}
                            value={joinCodeInput}
                            onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                            placeholder="CODE (e.g. A4F91B)"
                            className="flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-2.5 font-mono-num text-sm uppercase text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (joinCodeInput.trim()) onJoinParty(joinCodeInput.trim());
                            }}
                            className="rounded-md border border-cyan-500/50 bg-cyan-500/20 px-5 py-2.5 text-sm font-bold text-cyan-300 hover:bg-cyan-500/30 cursor-pointer"
                          >
                            Join
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Active Party Room */
                    <div className="flex flex-col gap-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="font-display text-lg font-bold text-cyan-400">
                            {party.mode} PARTY
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono-num text-xs font-bold text-slate-200 hover:border-cyan-400 cursor-pointer"
                          >
                            <span>Code: {party.code}</span>
                            {copiedCode ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 text-slate-400" />
                            )}
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={onSwitchTeam}
                            className="rounded border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                          >
                            Switch Team
                          </button>
                          <button
                            type="button"
                            onClick={onLeaveParty}
                            className="rounded border border-red-500/40 bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-900/40 cursor-pointer"
                          >
                            Leave Party
                          </button>
                        </div>
                      </div>

                      {/* Teams Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {(['cyan', 'orange'] as const).map((teamId) => {
                          const teamMembers = party.members.filter((m) => m.team === teamId);
                          const emptySlots = Math.max(0, party.teamSize - teamMembers.length);
                          return (
                            <div
                              key={teamId}
                              className={`rounded-lg border p-4 flex flex-col gap-2.5 ${
                                teamId === 'cyan'
                                  ? 'border-cyan-500/40 bg-cyan-950/15'
                                  : 'border-orange-500/40 bg-orange-950/15'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span
                                  className={`font-display text-sm font-bold tracking-wider uppercase ${
                                    teamId === 'cyan' ? 'text-cyan-400' : 'text-orange-400'
                                  }`}
                                >
                                  Team {teamId}
                                </span>
                                <span className="font-mono-num text-xs text-slate-400">
                                  {teamMembers.length}/{party.teamSize}
                                </span>
                              </div>

                              <div className="flex flex-col gap-1.5">
                                {teamMembers.map((m) => (
                                  <div
                                    key={m.username}
                                    className="flex items-center justify-between rounded bg-slate-900/90 border border-slate-800 px-3 py-2 text-xs"
                                  >
                                    <span className="font-semibold text-white">
                                      {m.username}
                                      {m.username.toLowerCase() === party.host.toLowerCase() && (
                                        <span className="ml-2 text-amber-400">(Host)</span>
                                      )}
                                    </span>
                                    <span className="text-emerald-400">Ready</span>
                                  </div>
                                ))}
                                {Array.from({ length: emptySlots }).map((_, i) => (
                                  <div
                                    key={i}
                                    className="flex items-center justify-between rounded border border-dashed border-slate-800 px-3 py-2 text-xs text-slate-500"
                                  >
                                    <span>
                                      {party.fillWithBots
                                        ? `AI Bot (${party.difficulty})`
                                        : 'Empty Slot'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Host Controls + Invite Friends */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                          <span className="text-xs font-semibold text-slate-300">
                            Match Format & Bot Fill
                          </span>
                          <div className="grid grid-cols-4 gap-1.5">
                            {PARTY_MODES.map((m) => (
                              <button
                                key={m}
                                type="button"
                                disabled={!isHost}
                                onClick={() => onUpdatePartyConfig({ mode: m })}
                                className={`rounded py-1.5 font-display text-xs font-bold cursor-pointer disabled:cursor-default ${
                                  party.mode === m
                                    ? 'bg-cyan-500 text-slate-950'
                                    : 'bg-slate-900 text-slate-400'
                                }`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>

                          <div className="flex items-center justify-between text-xs pt-1">
                            <span className="text-slate-300">Fill empty slots with bots</span>
                            <button
                              type="button"
                              disabled={!isHost}
                              onClick={() =>
                                onUpdatePartyConfig({ fillWithBots: !party.fillWithBots })
                              }
                              className={`rounded px-3 py-1 font-semibold cursor-pointer disabled:opacity-60 ${
                                party.fillWithBots
                                  ? 'bg-cyan-500 text-slate-950'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {party.fillWithBots ? 'On' : 'Off'}
                            </button>
                          </div>

                          {party.fillWithBots && (
                            <div className="flex gap-1.5">
                              {(['casual', 'competitive', 'pro'] as BotDifficulty[]).map((d) => (
                                <button
                                  key={d}
                                  type="button"
                                  disabled={!isHost}
                                  onClick={() => onUpdatePartyConfig({ difficulty: d })}
                                  className={`flex-1 rounded py-1 text-xs font-semibold capitalize cursor-pointer disabled:opacity-60 ${
                                    party.difficulty === d
                                      ? 'bg-slate-700 text-white border border-cyan-400/50'
                                      : 'bg-slate-900 text-slate-400'
                                  }`}
                                >
                                  {d}
                                </button>
                              ))}
                            </div>
                          )}

                          {isHost ? (
                            <button
                              type="button"
                              onClick={onStartPartyMatch}
                              className="mt-1 rounded-md bg-cyan-400 py-2.5 font-display text-sm font-bold tracking-wider text-slate-950 hover:bg-cyan-300 cursor-pointer"
                            >
                              Start {party.mode} Match
                            </button>
                          ) : (
                            <div className="mt-1 rounded bg-slate-900 py-2.5 text-center text-xs text-slate-400">
                              Waiting for {party.host} to start match...
                            </div>
                          )}
                        </div>

                        {/* Quick Invite Online Friends */}
                        <div className="flex flex-col gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                          <span className="text-xs font-semibold text-slate-300">
                            Invite Friends to Party
                          </span>
                          {user.friends.length === 0 ? (
                            <div className="text-xs text-slate-500">
                              Add friends in the Friends & Chat tab to invite them directly.
                            </div>
                          ) : (
                            <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                              {user.friends.map((f) => (
                                <div
                                  key={f.username}
                                  className="flex items-center justify-between rounded bg-slate-900 px-3 py-1.5 text-xs"
                                >
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`h-2 w-2 rounded-full ${
                                        f.online ? 'bg-emerald-400' : 'bg-slate-600'
                                      }`}
                                    />
                                    <span className="text-slate-100 font-medium">
                                      {f.username}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={!f.online}
                                    onClick={() => onInviteFriend(f.username)}
                                    className="rounded bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/30 disabled:opacity-40 cursor-pointer"
                                  >
                                    {f.online ? 'Invite' : 'Offline'}
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'friends' && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 min-h-[340px]">
                  {/* Left: Add Friend + Requests + Friend List */}
                  <div className="md:col-span-5 flex flex-col gap-4">
                    <form onSubmit={handleAddFriend} className="flex gap-2">
                      <input
                        type="text"
                        value={friendInput}
                        onChange={(e) => setFriendInput(e.target.value)}
                        placeholder="Add friend by username..."
                        className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded bg-cyan-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300 cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>Add</span>
                      </button>
                    </form>
                    {friendStatus && (
                      <div className="text-xs text-cyan-300">{friendStatus}</div>
                    )}

                    {/* Incoming Requests */}
                    {user.incomingRequests.length > 0 && (
                      <div className="flex flex-col gap-1.5 rounded border border-amber-500/30 bg-amber-950/15 p-3">
                        <span className="text-[11px] font-bold text-amber-300">
                          Friend Requests
                        </span>
                        {user.incomingRequests.map((reqUser) => (
                          <div
                            key={reqUser}
                            className="flex items-center justify-between text-xs text-slate-100"
                          >
                            <span>{reqUser}</span>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleRespondRequest(reqUser, true)}
                                className="rounded bg-emerald-500 px-2 py-0.5 text-[11px] font-bold text-slate-950 cursor-pointer"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRespondRequest(reqUser, false)}
                                className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 cursor-pointer"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Friend List */}
                    <div className="flex flex-col gap-1.5 rounded border border-slate-800 bg-slate-950/60 p-3 flex-1 overflow-y-auto max-h-72">
                      <span className="text-[11px] font-semibold text-slate-400">
                        Your Friends
                      </span>
                      {user.friends.length === 0 ? (
                        <div className="text-xs text-slate-500 py-4 text-center">
                          No friends added yet.
                        </div>
                      ) : (
                        user.friends.map((f) => {
                          const active =
                            selectedFriend?.toLowerCase() === f.username.toLowerCase();
                          return (
                            <div
                              key={f.username}
                              className={`flex items-center justify-between rounded px-2.5 py-2 text-xs border ${
                                active
                                  ? 'border-cyan-400/60 bg-slate-800'
                                  : 'border-slate-800/70 bg-slate-900/70'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedFriend(f.username)}
                                className="flex items-center gap-2 text-left flex-1 cursor-pointer"
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    f.online ? 'bg-emerald-400' : 'bg-slate-600'
                                  }`}
                                />
                                <div className="flex flex-col">
                                  <span className="font-semibold text-white">
                                    {f.username}
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    {f.online ? (f.inParty ? 'In Party' : 'Online') : 'Offline'} ·{' '}
                                    {f.wins} wins
                                  </span>
                                </div>
                              </button>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  title="Chat"
                                  onClick={() => setSelectedFriend(f.username)}
                                  className="rounded p-1.5 text-cyan-300 hover:bg-slate-700 cursor-pointer"
                                >
                                  <MessageSquare className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Remove friend"
                                  onClick={() => handleRemoveFriend(f.username)}
                                  className="rounded p-1.5 text-slate-500 hover:text-red-400 cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Right: Direct Chat Panel */}
                  <div className="md:col-span-7 flex flex-col rounded-lg border border-slate-800 bg-slate-950/70 overflow-hidden min-h-[300px]">
                    {selectedFriend ? (
                      <>
                        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 bg-slate-900/80">
                          <div className="flex items-center gap-2 text-xs font-bold text-white">
                            <UserCheck className="h-4 w-4 text-cyan-400" />
                            <span>Chat with {selectedFriend}</span>
                          </div>
                          {party && (
                            <button
                              type="button"
                              onClick={() => onInviteFriend(selectedFriend)}
                              className="rounded bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/30 cursor-pointer"
                            >
                              Invite to {party.mode}
                            </button>
                          )}
                        </div>

                        <div
                          ref={dmScrollRef}
                          className="flex-1 overflow-y-auto p-4 flex flex-col gap-2 max-h-64"
                        >
                          {activeMessages.length === 0 ? (
                            <div className="text-xs text-slate-500 text-center my-auto">
                              Start a conversation with {selectedFriend}.
                            </div>
                          ) : (
                            activeMessages.map((m) => {
                              const mine =
                                m.from.toLowerCase() === user.username.toLowerCase();
                              return (
                                <div
                                  key={m.id}
                                  className={`flex flex-col max-w-[82%] rounded px-3 py-1.5 text-xs ${
                                    mine
                                      ? 'self-end bg-cyan-500/20 border border-cyan-500/40 text-slate-100'
                                      : 'self-start bg-slate-800 text-slate-200'
                                  }`}
                                >
                                  <span className="text-[10px] font-semibold text-slate-400">
                                    {m.from}
                                  </span>
                                  <span className="break-words">{m.text}</span>
                                </div>
                              );
                            })
                          )}
                        </div>

                        <form
                          onSubmit={handleSendDmSubmit}
                          className="flex gap-2 border-t border-slate-800 p-3 bg-slate-900/60"
                        >
                          <input
                            type="text"
                            maxLength={300}
                            value={dmInput}
                            onChange={(e) => setDmInput(e.target.value)}
                            placeholder={`Message ${selectedFriend}...`}
                            className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 rounded bg-cyan-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300 cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Send</span>
                          </button>
                        </form>
                      </>
                    ) : (
                      <div className="flex flex-1 flex-col items-center justify-center text-xs text-slate-500 p-6 text-center">
                        <MessageSquare className="h-8 w-8 text-slate-700 mb-2" />
                        Select a friend on the left to chat or invite them to a duel.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
};
