import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'strikeline-db.json');

const WALL_IDS = [
  'mid-west',
  'mid-east',
  'ramp-south',
  'ramp-north',
  'flank-west',
  'flank-east',
  'bridge-south',
  'bridge-north',
];

const ROUNDS_TO_WIN = 5;
const ROUND_TIME_LIMIT = 75;
const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

interface UserRecord {
  username: string;
  usernameLower: string;
  passwordHash: string;
  createdAt: number;
  friends: string[];
  incomingRequests: string[];
  outgoingRequests: string[];
  wins: number;
  kills: number;
}

interface DirectMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  ts: number;
}

interface SessionRecord {
  usernameLower: string;
  expiresAt: number;
}

interface DbSchema {
  users: Record<string, UserRecord>;
  dms: Record<string, DirectMessage[]>;
  sessions: Record<string, SessionRecord>;
}

type PartyMode = '1v1' | '2v2' | '3v3' | '4v4';
type TeamId = 'cyan' | 'orange';
type BotDifficulty = 'casual' | 'competitive' | 'pro';

interface PartyMember {
  username: string;
  usernameLower: string;
  team: TeamId;
  ready: boolean;
}

interface MatchFighterState {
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

interface ActiveMatch {
  matchId: string;
  roundNumber: number;
  cyanRounds: number;
  orangeRounds: number;
  roundPhase: 'countdown' | 'active' | 'round_end' | 'match_end';
  countdownLeft: number;
  roundTimeLeft: number;
  roundEndLeft: number;
  roundWinner: TeamId | 'draw' | null;
  matchWinner: TeamId | null;
  walls: Record<string, number>;
  fighters: Record<string, MatchFighterState>;
}

interface PartyRoom {
  partyId: string;
  code: string;
  hostLower: string;
  mode: PartyMode;
  teamSize: number;
  fillWithBots: boolean;
  difficulty: BotDifficulty;
  members: PartyMember[];
  status: 'lobby' | 'in_match';
  match: ActiveMatch | null;
}

// Persistent JSON Store
function loadDb(): DbSchema {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DbSchema>;
      return {
        users: parsed.users || {},
        dms: parsed.dms || {},
        sessions: parsed.sessions || {},
      };
    }
  } catch (err) {
    console.error('Failed to load DB, starting fresh:', err);
  }
  return { users: {}, dms: {}, sessions: {} };
}

let db: DbSchema = loadDb();
let saveTimer: NodeJS.Timeout | null = null;

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = DB_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db), 'utf8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('Failed to persist DB:', err);
    }
  }, 250);
}

// Crypto helpers
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function createSessionToken(usernameLower: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[token] = {
    usernameLower,
    expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  scheduleSave();
  return token;
}

function getUserFromToken(token: string | undefined): UserRecord | null {
  if (!token) return null;
  const sess = db.sessions[token];
  if (!sess) return null;
  if (sess.expiresAt < Date.now()) {
    delete db.sessions[token];
    scheduleSave();
    return null;
  }
  return db.users[sess.usernameLower] || null;
}

function dmKey(aLower: string, bLower: string): string {
  return aLower < bLower ? `${aLower}::${bLower}` : `${bLower}::${aLower}`;
}

// Live Presence & Parties
const userSockets = new Map<string, Set<WebSocket>>();
const socketUser = new Map<WebSocket, string>();
const parties = new Map<string, PartyRoom>();
const partyByCode = new Map<string, string>();
const userParty = new Map<string, string>();

function isOnline(usernameLower: string): boolean {
  const set = userSockets.get(usernameLower);
  return Boolean(set && set.size > 0);
}

function sendWs(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendToUser(usernameLower: string, payload: unknown): void {
  const sockets = userSockets.get(usernameLower);
  if (!sockets) return;
  const data = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  }
}

function sanitizeUserProfile(u: UserRecord) {
  return {
    username: u.username,
    wins: u.wins,
    kills: u.kills,
    friends: u.friends
      .map((fLower) => db.users[fLower])
      .filter(Boolean)
      .map((f) => ({
        username: f.username,
        online: isOnline(f.usernameLower),
        inParty: userParty.has(f.usernameLower),
        wins: f.wins,
      })),
    incomingRequests: u.incomingRequests
      .map((rLower) => db.users[rLower]?.username)
      .filter((x): x is string => Boolean(x)),
    outgoingRequests: u.outgoingRequests
      .map((rLower) => db.users[rLower]?.username)
      .filter((x): x is string => Boolean(x)),
  };
}

function notifyFriendsUpdate(usernameLower: string): void {
  const u = db.users[usernameLower];
  if (!u) return;
  sendToUser(usernameLower, { type: 'social:sync', user: sanitizeUserProfile(u) });
  for (const friendLower of u.friends) {
    const f = db.users[friendLower];
    if (f) {
      sendToUser(friendLower, { type: 'social:sync', user: sanitizeUserProfile(f) });
    }
  }
}

function serializeParty(party: PartyRoom) {
  return {
    partyId: party.partyId,
    code: party.code,
    host: db.users[party.hostLower]?.username || party.hostLower,
    mode: party.mode,
    teamSize: party.teamSize,
    fillWithBots: party.fillWithBots,
    difficulty: party.difficulty,
    status: party.status,
    members: party.members.map((m) => ({
      username: m.username,
      team: m.team,
      ready: m.ready,
      online: isOnline(m.usernameLower),
    })),
  };
}

function broadcastParty(party: PartyRoom, payload: unknown, excludeLower?: string): void {
  const data = JSON.stringify(payload);
  for (const m of party.members) {
    if (excludeLower && m.usernameLower === excludeLower) continue;
    const sockets = userSockets.get(m.usernameLower);
    if (!sockets) continue;
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    }
  }
}

function spawnCoords(team: TeamId, slotIdx: number): { x: number; y: number; z: number; yaw: number } {
  const offsets = [0, -4.2, 4.2, -8.4];
  const x = offsets[slotIdx % offsets.length];
  if (team === 'cyan') {
    return { x, y: 0, z: 19.0, yaw: 0 };
  }
  return { x, y: 0, z: -19.0, yaw: Math.PI };
}

function initRoundInMatch(party: PartyRoom, match: ActiveMatch): void {
  match.roundPhase = 'countdown';
  match.countdownLeft = 2.6;
  match.roundTimeLeft = ROUND_TIME_LIMIT;
  match.roundEndLeft = 0;
  match.roundWinner = null;

  for (const wid of WALL_IDS) {
    match.walls[wid] = 120;
  }

  const nextFighters: Record<string, MatchFighterState> = {};
  const cyanMembers = party.members.filter((m) => m.team === 'cyan');
  const orangeMembers = party.members.filter((m) => m.team === 'orange');

  cyanMembers.forEach((m, idx) => {
    const sp = spawnCoords('cyan', idx);
    const prev = match.fighters[m.usernameLower];
    nextFighters[m.usernameLower] = {
      id: m.usernameLower,
      username: m.username,
      isBot: false,
      team: 'cyan',
      hp: 100,
      alive: true,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      yaw: sp.yaw,
      pitch: 0,
      stance: 'STAND',
      kills: prev?.kills || 0,
      deaths: prev?.deaths || 0,
    };
  });

  orangeMembers.forEach((m, idx) => {
    const sp = spawnCoords('orange', idx);
    const prev = match.fighters[m.usernameLower];
    nextFighters[m.usernameLower] = {
      id: m.usernameLower,
      username: m.username,
      isBot: false,
      team: 'orange',
      hp: 100,
      alive: true,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      yaw: sp.yaw,
      pitch: 0,
      stance: 'STAND',
      kills: prev?.kills || 0,
      deaths: prev?.deaths || 0,
    };
  });

  if (party.fillWithBots) {
    for (let i = cyanMembers.length; i < party.teamSize; i++) {
      const botId = `bot_cyan_${i}`;
      const sp = spawnCoords('cyan', i);
      const prev = match.fighters[botId];
      nextFighters[botId] = {
        id: botId,
        username: `Bot-C${i + 1}`,
        isBot: true,
        team: 'cyan',
        hp: 100,
        alive: true,
        x: sp.x,
        y: sp.y,
        z: sp.z,
        yaw: sp.yaw,
        pitch: 0,
        stance: 'STAND',
        kills: prev?.kills || 0,
        deaths: prev?.deaths || 0,
      };
    }

    for (let i = orangeMembers.length; i < party.teamSize; i++) {
      const botId = `bot_orange_${i}`;
      const sp = spawnCoords('orange', i);
      const prev = match.fighters[botId];
      nextFighters[botId] = {
        id: botId,
        username: `Bot-O${i + 1}`,
        isBot: true,
        team: 'orange',
        hp: 100,
        alive: true,
        x: sp.x,
        y: sp.y,
        z: sp.z,
        yaw: sp.yaw,
        pitch: 0,
        stance: 'STAND',
        kills: prev?.kills || 0,
        deaths: prev?.deaths || 0,
      };
    }
  }

  match.fighters = nextFighters;
}

function getMatchSnapshot(match: ActiveMatch) {
  return {
    matchId: match.matchId,
    roundNumber: match.roundNumber,
    cyanRounds: match.cyanRounds,
    orangeRounds: match.orangeRounds,
    roundsToWin: ROUNDS_TO_WIN,
    roundPhase: match.roundPhase,
    countdownLeft: Math.ceil(match.countdownLeft),
    roundTimeLeft: Math.ceil(match.roundTimeLeft),
    roundWinner: match.roundWinner,
    matchWinner: match.matchWinner,
    walls: match.walls,
    fighters: Object.values(match.fighters),
  };
}

function finishMatchRound(party: PartyRoom, match: ActiveMatch, winner: TeamId | 'draw'): void {
  if (match.roundPhase !== 'active') return;
  match.roundPhase = 'round_end';
  match.roundEndLeft = 2.2;
  match.roundWinner = winner;

  if (winner === 'cyan') match.cyanRounds++;
  else if (winner === 'orange') match.orangeRounds++;

  if (match.cyanRounds >= ROUNDS_TO_WIN || match.orangeRounds >= ROUNDS_TO_WIN) {
    match.matchWinner = match.cyanRounds >= ROUNDS_TO_WIN ? 'cyan' : 'orange';
    for (const m of party.members) {
      const u = db.users[m.usernameLower];
      if (u && m.team === match.matchWinner) {
        u.wins++;
      }
    }
    scheduleSave();
  }

  broadcastParty(party, {
    type: 'match:round_end',
    winner,
    match: getMatchSnapshot(match),
  });
}

function checkRoundTeamElimination(party: PartyRoom, match: ActiveMatch): void {
  if (match.roundPhase !== 'active') return;
  const fighters = Object.values(match.fighters);
  const cyanAlive = fighters.some((f) => f.team === 'cyan' && f.alive);
  const orangeAlive = fighters.some((f) => f.team === 'orange' && f.alive);

  if (!cyanAlive && !orangeAlive) {
    finishMatchRound(party, match, 'draw');
  } else if (!orangeAlive) {
    finishMatchRound(party, match, 'cyan');
  } else if (!cyanAlive) {
    finishMatchRound(party, match, 'orange');
  }
}

function leaveParty(usernameLower: string): void {
  const pid = userParty.get(usernameLower);
  if (!pid) return;
  userParty.delete(usernameLower);
  const party = parties.get(pid);
  if (!party) return;

  party.members = party.members.filter((m) => m.usernameLower !== usernameLower);
  if (party.members.length === 0) {
    parties.delete(pid);
    partyByCode.delete(party.code);
    return;
  }

  if (party.hostLower === usernameLower) {
    party.hostLower = party.members[0].usernameLower;
  }
  if (party.match && party.match.fighters[usernameLower]) {
    party.match.fighters[usernameLower].alive = false;
    party.match.fighters[usernameLower].hp = 0;
    checkRoundTeamElimination(party, party.match);
  }
  broadcastParty(party, { type: 'party:update', party: serializeParty(party) });
  notifyFriendsUpdate(usernameLower);
}

// Express App & Routes
async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const authMiddleware = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const user = getUserFromToken(token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    (req as express.Request & { user: UserRecord; token: string }).user = user;
    (req as express.Request & { user: UserRecord; token: string }).token = token;
    next();
  };

  app.post('/api/auth/signup', (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (rawUsername.length < 3) {
      res.status(400).json({
        error: 'Username must be at least 3 characters long.',
      });
      return;
    }
    if (!USERNAME_RE.test(rawUsername)) {
      res.status(400).json({
        error: 'Username must be 3–20 characters (letters, numbers, underscores only).',
      });
      return;
    }
    if (password.length < 6 || password.length > 72) {
      res.status(400).json({ error: 'Password must be 6–72 characters.' });
      return;
    }

    const lower = rawUsername.toLowerCase();
    if (db.users[lower]) {
      res.status(409).json({ error: 'That username is already claimed by another player.' });
      return;
    }

    const user: UserRecord = {
      username: rawUsername,
      usernameLower: lower,
      passwordHash: hashPassword(password),
      createdAt: Date.now(),
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      wins: 0,
      kills: 0,
    };
    db.users[lower] = user;
    const token = createSessionToken(lower);
    scheduleSave();

    res.status(201).json({ token, user: sanitizeUserProfile(user) });
  });

  app.post('/api/auth/login', (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (rawUsername.length < 3) {
      res.status(400).json({ error: 'Username must be at least 3 characters long.' });
      return;
    }
    const lower = rawUsername.toLowerCase();

    const user = db.users[lower];
    if (!user || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const token = createSessionToken(lower);
    res.json({ token, user: sanitizeUserProfile(user) });
  });

  app.post('/api/auth/logout', authMiddleware, (req, res) => {
    const token = (req as express.Request & { token: string }).token;
    delete db.sessions[token];
    scheduleSave();
    res.json({ ok: true });
  });

  app.get('/api/auth/me', authMiddleware, (req, res) => {
    const user = (req as express.Request & { user: UserRecord }).user;
    res.json({ user: sanitizeUserProfile(user) });
  });

  app.post('/api/friends/request', authMiddleware, (req, res) => {
    const user = (req as express.Request & { user: UserRecord }).user;
    const targetRaw =
      typeof req.body?.targetUsername === 'string' ? req.body.targetUsername.trim() : '';
    const targetLower = targetRaw.toLowerCase();

    if (!targetLower || targetLower === user.usernameLower) {
      res.status(400).json({ error: 'Enter a valid player username.' });
      return;
    }

    const target = db.users[targetLower];
    if (!target) {
      res.status(404).json({ error: 'No player exists with that username.' });
      return;
    }

    if (user.friends.includes(targetLower)) {
      res.status(400).json({ error: 'Already friends with this player.' });
      return;
    }

    // Auto-accept if mutual request exists
    if (user.incomingRequests.includes(targetLower)) {
      user.incomingRequests = user.incomingRequests.filter((x) => x !== targetLower);
      target.outgoingRequests = target.outgoingRequests.filter((x) => x !== user.usernameLower);
      user.friends.push(targetLower);
      target.friends.push(user.usernameLower);
      scheduleSave();
      notifyFriendsUpdate(user.usernameLower);
      notifyFriendsUpdate(targetLower);
      res.json({ status: 'accepted', user: sanitizeUserProfile(user) });
      return;
    }

    if (!user.outgoingRequests.includes(targetLower)) {
      user.outgoingRequests.push(targetLower);
    }
    if (!target.incomingRequests.includes(user.usernameLower)) {
      target.incomingRequests.push(user.usernameLower);
    }
    scheduleSave();

    sendToUser(user.usernameLower, { type: 'social:sync', user: sanitizeUserProfile(user) });
    sendToUser(targetLower, { type: 'social:sync', user: sanitizeUserProfile(target) });
    res.json({ status: 'requested', user: sanitizeUserProfile(user) });
  });

  app.post('/api/friends/respond', authMiddleware, (req, res) => {
    const user = (req as express.Request & { user: UserRecord }).user;
    const fromRaw = typeof req.body?.fromUsername === 'string' ? req.body.fromUsername.trim() : '';
    const accept = Boolean(req.body?.accept);
    const fromLower = fromRaw.toLowerCase();

    const sender = db.users[fromLower];
    user.incomingRequests = user.incomingRequests.filter((x) => x !== fromLower);
    if (sender) {
      sender.outgoingRequests = sender.outgoingRequests.filter((x) => x !== user.usernameLower);
    }

    if (accept && sender && !user.friends.includes(fromLower)) {
      user.friends.push(fromLower);
      if (!sender.friends.includes(user.usernameLower)) {
        sender.friends.push(user.usernameLower);
      }
    }
    scheduleSave();

    sendToUser(user.usernameLower, { type: 'social:sync', user: sanitizeUserProfile(user) });
    if (sender) {
      sendToUser(fromLower, { type: 'social:sync', user: sanitizeUserProfile(sender) });
    }
    res.json({ user: sanitizeUserProfile(user) });
  });

  app.post('/api/friends/remove', authMiddleware, (req, res) => {
    const user = (req as express.Request & { user: UserRecord }).user;
    const targetRaw =
      typeof req.body?.targetUsername === 'string' ? req.body.targetUsername.trim() : '';
    const targetLower = targetRaw.toLowerCase();
    const target = db.users[targetLower];

    user.friends = user.friends.filter((x) => x !== targetLower);
    if (target) {
      target.friends = target.friends.filter((x) => x !== user.usernameLower);
      sendToUser(targetLower, { type: 'social:sync', user: sanitizeUserProfile(target) });
    }
    scheduleSave();
    sendToUser(user.usernameLower, { type: 'social:sync', user: sanitizeUserProfile(user) });
    res.json({ user: sanitizeUserProfile(user) });
  });

  app.get('/api/friends/messages/:friendUsername', authMiddleware, (req, res) => {
    const user = (req as express.Request & { user: UserRecord }).user;
    const friendLower = String(req.params.friendUsername || '').trim().toLowerCase();
    if (!user.friends.includes(friendLower)) {
      res.status(403).json({ error: 'You can only view chats with friends.' });
      return;
    }
    const key = dmKey(user.usernameLower, friendLower);
    res.json({ messages: db.dms[key] || [] });
  });

  app.post('/api/friends/messages/:friendUsername', authMiddleware, (req, res) => {
    const user = (req as express.Request & { user: UserRecord }).user;
    const friendLower = String(req.params.friendUsername || '').trim().toLowerCase();
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 300) : '';

    if (!user.friends.includes(friendLower)) {
      res.status(403).json({ error: 'You can only message friends.' });
      return;
    }
    if (!text) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    const target = db.users[friendLower];
    if (!target) {
      res.status(404).json({ error: 'Friend not found.' });
      return;
    }

    const msg: DirectMessage = {
      id: crypto.randomUUID(),
      from: user.username,
      to: target.username,
      text,
      ts: Date.now(),
    };

    const key = dmKey(user.usernameLower, friendLower);
    if (!db.dms[key]) db.dms[key] = [];
    db.dms[key].push(msg);
    if (db.dms[key].length > 120) {
      db.dms[key] = db.dms[key].slice(-120);
    }
    scheduleSave();

    sendToUser(user.usernameLower, { type: 'dm:message', message: msg });
    sendToUser(friendLower, { type: 'dm:message', message: msg });
    res.status(201).json({ message: msg });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'auth') {
        const user = getUserFromToken(typeof msg.token === 'string' ? msg.token : undefined);
        if (!user) {
          sendWs(ws, { type: 'auth:error', error: 'Invalid session' });
          return;
        }
        const prev = socketUser.get(ws);
        if (prev && prev !== user.usernameLower) {
          userSockets.get(prev)?.delete(ws);
        }
        socketUser.set(ws, user.usernameLower);
        if (!userSockets.has(user.usernameLower)) {
          userSockets.set(user.usernameLower, new Set());
        }
        userSockets.get(user.usernameLower)!.add(ws);

        sendWs(ws, { type: 'auth:ok', user: sanitizeUserProfile(user) });
        const pid = userParty.get(user.usernameLower);
        if (pid && parties.get(pid)) {
          const p = parties.get(pid)!;
          sendWs(ws, { type: 'party:update', party: serializeParty(p) });
          if (p.status === 'in_match' && p.match) {
            sendWs(ws, {
              type: 'match:started',
              party: serializeParty(p),
              match: getMatchSnapshot(p.match),
            });
          }
        }
        notifyFriendsUpdate(user.usernameLower);
        return;
      }

      const usernameLower = socketUser.get(ws);
      if (!usernameLower) return;
      const user = db.users[usernameLower];
      if (!user) return;

      if (type === 'party:create') {
        leaveParty(usernameLower);
        const mode = (['1v1', '2v2', '3v3', '4v4'].includes(String(msg.mode))
          ? String(msg.mode)
          : '1v1') as PartyMode;
        const teamSize = Number(mode[0]);
        const code = crypto.randomBytes(3).toString('hex').toUpperCase();
        const partyId = crypto.randomUUID();
        const party: PartyRoom = {
          partyId,
          code,
          hostLower: usernameLower,
          mode,
          teamSize,
          fillWithBots: msg.fillWithBots !== false,
          difficulty: (['casual', 'competitive', 'pro'].includes(String(msg.difficulty))
            ? String(msg.difficulty)
            : 'competitive') as BotDifficulty,
          members: [
            {
              username: user.username,
              usernameLower,
              team: 'cyan',
              ready: true,
            },
          ],
          status: 'lobby',
          match: null,
        };
        parties.set(partyId, party);
        partyByCode.set(code, partyId);
        userParty.set(usernameLower, partyId);
        sendWs(ws, { type: 'party:update', party: serializeParty(party) });
        notifyFriendsUpdate(usernameLower);
        return;
      }

      if (type === 'party:join') {
        const code = String(msg.code || '').trim().toUpperCase();
        const pid = partyByCode.get(code);
        const party = pid ? parties.get(pid) : undefined;
        if (!party) {
          sendWs(ws, { type: 'party:error', error: 'Party code not found.' });
          return;
        }
        if (party.status === 'in_match') {
          sendWs(ws, { type: 'party:error', error: 'Match is already in progress.' });
          return;
        }
        if (party.members.length >= party.teamSize * 2) {
          sendWs(ws, { type: 'party:error', error: `Party is full (${party.mode}).` });
          return;
        }
        if (userParty.get(usernameLower) === party.partyId) return;

        leaveParty(usernameLower);
        const cyanCount = party.members.filter((m) => m.team === 'cyan').length;
        const orangeCount = party.members.filter((m) => m.team === 'orange').length;
        const team: TeamId =
          orangeCount < party.teamSize && orangeCount <= cyanCount
            ? 'orange'
            : cyanCount < party.teamSize
              ? 'cyan'
              : 'orange';

        party.members.push({
          username: user.username,
          usernameLower,
          team,
          ready: true,
        });
        userParty.set(usernameLower, party.partyId);
        broadcastParty(party, { type: 'party:update', party: serializeParty(party) });
        notifyFriendsUpdate(usernameLower);
        return;
      }

      if (type === 'party:leave') {
        leaveParty(usernameLower);
        sendWs(ws, { type: 'party:left' });
        return;
      }

      const pid = userParty.get(usernameLower);
      const party = pid ? parties.get(pid) : undefined;
      if (!party) return;

      if (type === 'party:switch_team' && party.status === 'lobby') {
        const member = party.members.find((m) => m.usernameLower === usernameLower);
        if (!member) return;
        const targetTeam: TeamId = member.team === 'cyan' ? 'orange' : 'cyan';
        const targetCount = party.members.filter((m) => m.team === targetTeam).length;
        if (targetCount >= party.teamSize) {
          sendWs(ws, { type: 'party:error', error: 'Target team is already full.' });
          return;
        }
        member.team = targetTeam;
        broadcastParty(party, { type: 'party:update', party: serializeParty(party) });
        return;
      }

      if (type === 'party:config' && party.hostLower === usernameLower && party.status === 'lobby') {
        if (['1v1', '2v2', '3v3', '4v4'].includes(String(msg.mode))) {
          const nextMode = String(msg.mode) as PartyMode;
          const nextSize = Number(nextMode[0]);
          party.mode = nextMode;
          party.teamSize = nextSize;
          // Rebalance overflowed teams
          let cyanC = 0;
          let orangeC = 0;
          for (const m of party.members) {
            if (m.team === 'cyan') {
              if (cyanC < nextSize) cyanC++;
              else {
                m.team = 'orange';
                orangeC++;
              }
            } else {
              if (orangeC < nextSize) orangeC++;
              else if (cyanC < nextSize) {
                m.team = 'cyan';
                cyanC++;
              }
            }
          }
        }
        if (typeof msg.fillWithBots === 'boolean') {
          party.fillWithBots = msg.fillWithBots;
        }
        if (['casual', 'competitive', 'pro'].includes(String(msg.difficulty))) {
          party.difficulty = String(msg.difficulty) as BotDifficulty;
        }
        broadcastParty(party, { type: 'party:update', party: serializeParty(party) });
        return;
      }

      if (type === 'party:invite') {
        const targetLower = String(msg.targetUsername || '').trim().toLowerCase();
        if (!user.friends.includes(targetLower)) return;
        sendToUser(targetLower, {
          type: 'party:invited',
          from: user.username,
          code: party.code,
          mode: party.mode,
        });
        return;
      }

      if (type === 'party:start' && party.hostLower === usernameLower) {
        const cyanCount = party.members.filter((m) => m.team === 'cyan').length;
        const orangeCount = party.members.filter((m) => m.team === 'orange').length;
        if (!party.fillWithBots && (cyanCount === 0 || orangeCount === 0)) {
          sendWs(ws, {
            type: 'party:error',
            error: 'Need at least 1 player on each team or enable Fill Empty Slots with Bots.',
          });
          return;
        }

        const match: ActiveMatch = {
          matchId: crypto.randomUUID(),
          roundNumber: 1,
          cyanRounds: 0,
          orangeRounds: 0,
          roundPhase: 'countdown',
          countdownLeft: 2.6,
          roundTimeLeft: ROUND_TIME_LIMIT,
          roundEndLeft: 0,
          roundWinner: null,
          matchWinner: null,
          walls: {},
          fighters: {},
        };
        initRoundInMatch(party, match);
        party.status = 'in_match';
        party.match = match;

        broadcastParty(party, {
          type: 'match:started',
          party: serializeParty(party),
          match: getMatchSnapshot(match),
        });
        return;
      }

      if (type === 'party:return_lobby' && party.hostLower === usernameLower) {
        party.status = 'lobby';
        party.match = null;
        broadcastParty(party, { type: 'party:update', party: serializeParty(party) });
        return;
      }

      // Active Match Realtime Events
      const match = party.match;
      if (!match) return;

      if (type === 'match:state') {
        const fighter = match.fighters[usernameLower];
        if (!fighter) return;
        fighter.x = Number(msg.x) || 0;
        fighter.y = Number(msg.y) || 0;
        fighter.z = Number(msg.z) || 0;
        fighter.yaw = Number(msg.yaw) || 0;
        fighter.pitch = Number(msg.pitch) || 0;
        fighter.stance = String(msg.stance || 'STAND');

        broadcastParty(
          party,
          {
            type: 'match:fighter_state',
            fighter: {
              id: fighter.id,
              x: fighter.x,
              y: fighter.y,
              z: fighter.z,
              yaw: fighter.yaw,
              pitch: fighter.pitch,
              stance: fighter.stance,
            },
          },
          usernameLower,
        );
        return;
      }

      if (type === 'match:bot_state' && party.hostLower === usernameLower) {
        const botId = String(msg.botId || '');
        const bot = match.fighters[botId];
        if (!bot || !bot.isBot) return;
        bot.x = Number(msg.x) || 0;
        bot.y = Number(msg.y) || 0;
        bot.z = Number(msg.z) || 0;
        bot.yaw = Number(msg.yaw) || 0;
        bot.stance = String(msg.stance || 'STAND');
        broadcastParty(
          party,
          {
            type: 'match:fighter_state',
            fighter: {
              id: bot.id,
              x: bot.x,
              y: bot.y,
              z: bot.z,
              yaw: bot.yaw,
              pitch: 0,
              stance: bot.stance,
            },
          },
          usernameLower,
        );
        return;
      }

      if (type === 'match:shoot') {
        const shooterId =
          typeof msg.botId === 'string' && party.hostLower === usernameLower
            ? msg.botId
            : usernameLower;
        const shooter = match.fighters[shooterId];
        if (!shooter || !shooter.alive || match.roundPhase !== 'active') return;

        // Broadcast visual tracer
        broadcastParty(
          party,
          {
            type: 'match:tracer',
            shooterId,
            team: shooter.team,
            start: msg.start,
            end: msg.end,
          },
          usernameLower,
        );

        const hitKind = String(msg.hitKind || 'world');
        if (hitKind === 'fighter') {
          const targetId = String(msg.targetId || '');
          const target = match.fighters[targetId];
          if (target && target.alive && target.team !== shooter.team) {
            const isHead = Boolean(msg.isHead);
            const rawDmg = shooter.isBot ? (isHead ? 20 : 12) : isHead ? 42 : 25;
            target.hp = Math.max(0, target.hp - rawDmg);

            if (target.hp === 0) {
              target.alive = false;
              target.deaths++;
              shooter.kills++;
              if (!shooter.isBot && db.users[shooter.id]) {
                db.users[shooter.id].kills++;
                scheduleSave();
              }
            }

            broadcastParty(party, {
              type: 'match:damage',
              shooterId,
              shooterName: shooter.username,
              targetId,
              targetName: target.username,
              dmg: rawDmg,
              isHead,
              hp: target.hp,
              alive: target.alive,
              hitPoint: msg.hitPoint,
            });

            if (!target.alive) {
              checkRoundTeamElimination(party, match);
            }
          }
        } else if (hitKind === 'wall') {
          const wallId = String(msg.wallId || '');
          if (wallId in match.walls && match.walls[wallId] > 0) {
            match.walls[wallId] = Math.max(0, match.walls[wallId] - 24);
            broadcastParty(party, {
              type: 'match:wall_update',
              wallId,
              hp: match.walls[wallId],
              hitPoint: msg.hitPoint,
              byId: shooterId,
            });
          }
        }
        return;
      }

      if (type === 'match:chat') {
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 160) : '';
        if (!text) return;
        const member = party.members.find((m) => m.usernameLower === usernameLower);
        broadcastParty(party, {
          type: 'match:chat',
          id: crypto.randomUUID(),
          sender: user.username,
          team: member?.team || 'cyan',
          text,
          ts: Date.now(),
        });
      }
    });

    ws.on('close', () => {
      const usernameLower = socketUser.get(ws);
      socketUser.delete(ws);
      if (!usernameLower) return;
      const set = userSockets.get(usernameLower);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(usernameLower);
          leaveParty(usernameLower);
          notifyFriendsUpdate(usernameLower);
        }
      }
    });
  });

  // Authoritative Party Match Loop (20Hz)
  let lastTick = Date.now();
  setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;

    for (const party of parties.values()) {
      if (party.status !== 'in_match' || !party.match) continue;
      const m = party.match;

      if (m.roundPhase === 'countdown') {
        const prevCeil = Math.ceil(m.countdownLeft);
        m.countdownLeft -= dt;
        const nextCeil = Math.ceil(m.countdownLeft);
        if (m.countdownLeft <= 0) {
          m.countdownLeft = 0;
          m.roundPhase = 'active';
          broadcastParty(party, {
            type: 'match:phase',
            roundPhase: 'active',
            countdownLeft: 0,
            roundTimeLeft: Math.ceil(m.roundTimeLeft),
          });
        } else if (nextCeil !== prevCeil) {
          broadcastParty(party, {
            type: 'match:phase',
            roundPhase: 'countdown',
            countdownLeft: nextCeil,
            roundTimeLeft: Math.ceil(m.roundTimeLeft),
          });
        }
      } else if (m.roundPhase === 'active') {
        const prevSec = Math.ceil(m.roundTimeLeft);
        m.roundTimeLeft -= dt;
        const nextSec = Math.ceil(m.roundTimeLeft);
        if (m.roundTimeLeft <= 0) {
          m.roundTimeLeft = 0;
          const cyanHpSum = Object.values(m.fighters)
            .filter((f) => f.team === 'cyan' && f.alive)
            .reduce((s, f) => s + f.hp, 0);
          const orangeHpSum = Object.values(m.fighters)
            .filter((f) => f.team === 'orange' && f.alive)
            .reduce((s, f) => s + f.hp, 0);
          const winner: TeamId | 'draw' =
            cyanHpSum > orangeHpSum ? 'cyan' : orangeHpSum > cyanHpSum ? 'orange' : 'draw';
          finishMatchRound(party, m, winner);
        } else if (nextSec !== prevSec) {
          broadcastParty(party, {
            type: 'match:timer',
            roundTimeLeft: nextSec,
          });
        }
      } else if (m.roundPhase === 'round_end') {
        m.roundEndLeft -= dt;
        if (m.roundEndLeft <= 0) {
          if (m.matchWinner) {
            m.roundPhase = 'match_end';
            broadcastParty(party, {
              type: 'match:ended',
              match: getMatchSnapshot(m),
            });
          } else {
            m.roundNumber++;
            initRoundInMatch(party, m);
            broadcastParty(party, {
              type: 'match:round_start',
              match: getMatchSnapshot(m),
            });
          }
        }
      }
    }
  }, 50);

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`STRIKELINE server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap();
