import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  ARENA_HEIGHT,
  ARENA_MAPS,
  ARENA_WIDTH,
  PLAYER_RADIUS,
  PRE_ROUND_MS,
  ROUND_DURATION_MS,
  ROUND_SUMMARY_MS,
  TOTAL_ROUNDS,
  type ArenaId,
  type ClientMessage,
  type GameEvent,
  type GamePhase,
  type Obstacle,
  type PlayerInput,
  type PlayerSnapshot,
  type RoomSnapshot,
  type RoundResult,
  type ServerMessage,
} from './shared/gameTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const BASE_SPEED_RUNNER = 300;
const BASE_SPEED_IT = 315;
const DASH_SPEED = 620;
const DASH_DURATION_MS = 240;
const DASH_COOLDOWN_MS = 2000;
const BOOST_MULTIPLIER = 1.32;
const BOOST_DURATION_MS = 1100;
const TAG_SHIELD_MS = 1200;

interface InternalPlayer {
  id: string;
  slot: 0 | 1;
  name: string;
  ws: WebSocket | null;
  connected: boolean;
  disconnectedAt: number | null;
  x: number;
  y: number;
  vx: number;
  vy: number;
  lastMoveDirX: number;
  lastMoveDirY: number;
  isIt: boolean;
  score: number;
  dashRemainingMs: number;
  dashCooldownMs: number;
  dashDirX: number;
  dashDirY: number;
  boostMs: number;
  padCooldownMs: number;
  tagsLanded: number;
  input: PlayerInput;
  prevDashInput: boolean;
}

interface InternalRoom {
  code: string;
  hostId: string;
  phase: GamePhase;
  arenaId: ArenaId;
  round: number;
  phaseRemainingMs: number;
  tagShieldMs: number;
  initialItSlot: 0 | 1;
  roundTagCount: number;
  nextRoundItSlot: 0 | 1 | null;
  players: [InternalPlayer | null, InternalPlayer | null];
  roundHistory: RoundResult[];
  lastRoundResult: RoundResult | null;
  matchWinnerSlot: 0 | 1 | 'tie' | null;
  eventSeq: number;
  recentEvents: GameEvent[];
  dirtyImmediate: boolean;
  tickCounter: number;
  createdAt: number;
}

const rooms = new Map<string, InternalRoom>();
const socketMeta = new Map<WebSocket, { code: string; playerId: string }>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 7).toUpperCase();
}

function sanitizeName(raw: string, fallback: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 18);
  return cleaned.length > 0 ? cleaned : fallback;
}

function createEmptyInput(): PlayerInput {
  return { up: false, down: false, left: false, right: false, dash: false };
}

function createInternalPlayer(
  id: string,
  slot: 0 | 1,
  name: string,
  ws: WebSocket,
  arenaId: ArenaId,
): InternalPlayer {
  const spawn = ARENA_MAPS[arenaId].spawns[slot];
  return {
    id,
    slot,
    name,
    ws,
    connected: true,
    disconnectedAt: null,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    lastMoveDirX: slot === 0 ? 1 : -1,
    lastMoveDirY: 0,
    isIt: false,
    score: 0,
    dashRemainingMs: 0,
    dashCooldownMs: 0,
    dashDirX: slot === 0 ? 1 : -1,
    dashDirY: 0,
    boostMs: 0,
    padCooldownMs: 0,
    tagsLanded: 0,
    input: createEmptyInput(),
    prevDashInput: false,
  };
}

function pushEvent(room: InternalRoom, event: Omit<GameEvent, 'seq'>): void {
  room.eventSeq += 1;
  room.recentEvents.push({ ...event, seq: room.eventSeq });
  if (room.recentEvents.length > 16) {
    room.recentEvents.shift();
  }
  room.dirtyImmediate = true;
}

function serializePlayer(p: InternalPlayer | null): PlayerSnapshot | null {
  if (!p) return null;
  return {
    id: p.id,
    slot: p.slot,
    name: p.name,
    connected: p.connected,
    x: Math.round(p.x * 10) / 10,
    y: Math.round(p.y * 10) / 10,
    vx: Math.round(p.vx),
    vy: Math.round(p.vy),
    isIt: p.isIt,
    score: p.score,
    dashCooldownMs: Math.max(0, Math.round(p.dashCooldownMs)),
    dashMaxCooldownMs: DASH_COOLDOWN_MS,
    isDashing: p.dashRemainingMs > 0,
    boostMs: Math.max(0, Math.round(p.boostMs)),
    tagShieldMs: 0,
    tagsLanded: p.tagsLanded,
  };
}

function serializeRoom(room: InternalRoom): RoomSnapshot {
  const p0 = serializePlayer(room.players[0]);
  const p1 = serializePlayer(room.players[1]);
  if (p0 && p0.isIt) p0.tagShieldMs = Math.max(0, Math.round(room.tagShieldMs));
  if (p1 && p1.isIt) p1.tagShieldMs = Math.max(0, Math.round(room.tagShieldMs));
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    arenaId: room.arenaId,
    round: room.round,
    totalRounds: TOTAL_ROUNDS,
    phaseRemainingMs: Math.max(0, Math.round(room.phaseRemainingMs)),
    roundDurationMs: ROUND_DURATION_MS,
    tagShieldMs: Math.max(0, Math.round(room.tagShieldMs)),
    players: [p0, p1],
    roundHistory: room.roundHistory,
    lastRoundResult: room.lastRoundResult,
    nextRoundItSlot: room.nextRoundItSlot,
    matchWinnerSlot: room.matchWinnerSlot,
    recentEvents: room.recentEvents,
  };
}

function sendToSocket(ws: WebSocket | null, message: ServerMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(message));
}

function broadcastRoom(room: InternalRoom): void {
  const payload = JSON.stringify({ type: 'state', state: serializeRoom(room) } satisfies ServerMessage);
  for (const player of room.players) {
    if (player?.ws && player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(payload);
    }
  }
}

function resetPlayersForRound(room: InternalRoom, itSlot: 0 | 1): void {
  const map = ARENA_MAPS[room.arenaId];
  room.initialItSlot = itSlot;
  room.roundTagCount = 0;
  room.tagShieldMs = 0;

  for (const slot of [0, 1] as const) {
    const player = room.players[slot];
    if (!player) continue;
    const spawn = map.spawns[slot];
    player.x = spawn.x;
    player.y = spawn.y;
    player.vx = 0;
    player.vy = 0;
    player.lastMoveDirX = slot === 0 ? 1 : -1;
    player.lastMoveDirY = 0;
    player.isIt = slot === itSlot;
    player.dashRemainingMs = 0;
    player.dashCooldownMs = 0;
    player.boostMs = 0;
    player.padCooldownMs = 0;
  }
}

function startNewMatch(room: InternalRoom): void {
  room.round = 1;
  room.roundHistory = [];
  room.lastRoundResult = null;
  room.matchWinnerSlot = null;
  room.nextRoundItSlot = null;
  for (const p of room.players) {
    if (p) {
      p.score = 0;
      p.tagsLanded = 0;
    }
  }
  const randomFirstIt: 0 | 1 = Math.random() < 0.5 ? 0 : 1;
  resetPlayersForRound(room, randomFirstIt);
  room.phase = 'COUNTDOWN';
  room.phaseRemainingMs = PRE_ROUND_MS;
  room.dirtyImmediate = true;
}

function finishRound(
  room: InternalRoom,
  winnerSlot: 0 | 1,
  loserSlot: 0 | 1,
  reason: 'time_expired' | 'tagged',
  durationMs: number,
): void {
  const winner = room.players[winnerSlot];
  if (winner) {
    winner.score += 1;
  }

  const result: RoundResult = {
    round: room.round,
    initialItSlot: room.initialItSlot,
    winnerSlot,
    loserSlot,
    reason,
    durationMs: Math.min(ROUND_DURATION_MS, Math.max(0, Math.round(durationMs))),
    tagCount: room.roundTagCount,
  };

  room.lastRoundResult = result;
  room.roundHistory.push(result);
  // After Round 1, whoever lost gets the tag for the next round
  room.nextRoundItSlot = room.round < TOTAL_ROUNDS ? loserSlot : null;
  room.phase = 'ROUND_SUMMARY';
  room.phaseRemainingMs = ROUND_SUMMARY_MS;
  pushEvent(room, { type: 'round_end', actorSlot: winnerSlot });
}

function resolveCircleRect(
  player: InternalPlayer,
  rect: Obstacle,
): void {
  const closestX = Math.max(rect.x, Math.min(player.x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(player.y, rect.y + rect.h));
  const dx = player.x - closestX;
  const dy = player.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= PLAYER_RADIUS * PLAYER_RADIUS) return;

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = PLAYER_RADIUS - dist;
    player.x += nx * overlap;
    player.y += ny * overlap;
    const dot = player.vx * nx + player.vy * ny;
    if (dot < 0) {
      player.vx -= dot * nx;
      player.vy -= dot * ny;
    }
  } else {
    // Center is inside obstacle (e.g. dash ended inside a vault hurdle): push out shortest axis
    const leftPen = player.x - rect.x;
    const rightPen = rect.x + rect.w - player.x;
    const topPen = player.y - rect.y;
    const botPen = rect.y + rect.h - player.y;
    const minPen = Math.min(leftPen, rightPen, topPen, botPen);
    if (minPen === leftPen) {
      player.x = rect.x - PLAYER_RADIUS;
    } else if (minPen === rightPen) {
      player.x = rect.x + rect.w + PLAYER_RADIUS;
    } else if (minPen === topPen) {
      player.y = rect.y - PLAYER_RADIUS;
    } else {
      player.y = rect.y + rect.h + PLAYER_RADIUS;
    }
  }
}

function clampToArena(player: InternalPlayer): void {
  const minX = PLAYER_RADIUS + 8;
  const maxX = ARENA_WIDTH - PLAYER_RADIUS - 8;
  const minY = PLAYER_RADIUS + 8;
  const maxY = ARENA_HEIGHT - PLAYER_RADIUS - 8;
  if (player.x < minX) {
    player.x = minX;
    if (player.vx < 0) player.vx = 0;
  } else if (player.x > maxX) {
    player.x = maxX;
    if (player.vx > 0) player.vx = 0;
  }
  if (player.y < minY) {
    player.y = minY;
    if (player.vy < 0) player.vy = 0;
  } else if (player.y > maxY) {
    player.y = maxY;
    if (player.vy > 0) player.vy = 0;
  }
}

function stepRoom(room: InternalRoom, dtMs: number): void {
  const p0 = room.players[0];
  const p1 = room.players[1];

  if (room.phase === 'LOBBY' || room.phase === 'MATCH_OVER') {
    return;
  }

  if (!p0 || !p1) {
    room.phase = 'LOBBY';
    room.phaseRemainingMs = 0;
    room.dirtyImmediate = true;
    return;
  }

  room.phaseRemainingMs -= dtMs;

  if (room.phase === 'COUNTDOWN') {
    if (room.phaseRemainingMs <= 0) {
      room.phase = 'PLAYING';
      room.phaseRemainingMs = ROUND_DURATION_MS;
      pushEvent(room, { type: 'round_start' });
    }
    return;
  }

  if (room.phase === 'ROUND_SUMMARY') {
    if (room.phaseRemainingMs <= 0) {
      if (room.round >= TOTAL_ROUNDS) {
        room.phase = 'MATCH_OVER';
        room.phaseRemainingMs = 0;
        room.matchWinnerSlot =
          p0.score > p1.score ? 0 : p1.score > p0.score ? 1 : 'tie';
        pushEvent(room, { type: 'match_end' });
      } else {
        room.round += 1;
        const nextIt: 0 | 1 = room.nextRoundItSlot ?? (room.lastRoundResult?.loserSlot ?? 0);
        resetPlayersForRound(room, nextIt);
        room.phase = 'COUNTDOWN';
        room.phaseRemainingMs = PRE_ROUND_MS;
        room.dirtyImmediate = true;
      }
    }
    return;
  }

  // Active PLAYING phase
  const dtSec = dtMs / 1000;
  const map = ARENA_MAPS[room.arenaId];

  if (room.tagShieldMs > 0) {
    room.tagShieldMs = Math.max(0, room.tagShieldMs - dtMs);
  }

  for (const player of [p0, p1]) {
    if (player.dashCooldownMs > 0) {
      player.dashCooldownMs = Math.max(0, player.dashCooldownMs - dtMs);
    }
    if (player.dashRemainingMs > 0) {
      player.dashRemainingMs = Math.max(0, player.dashRemainingMs - dtMs);
    }
    if (player.boostMs > 0) {
      player.boostMs = Math.max(0, player.boostMs - dtMs);
    }
    if (player.padCooldownMs > 0) {
      player.padCooldownMs = Math.max(0, player.padCooldownMs - dtMs);
    }

    let ix = (player.input.right ? 1 : 0) - (player.input.left ? 1 : 0);
    let iy = (player.input.down ? 1 : 0) - (player.input.up ? 1 : 0);
    const len = Math.hypot(ix, iy);
    if (len > 0) {
      ix /= len;
      iy /= len;
      player.lastMoveDirX = ix;
      player.lastMoveDirY = iy;
    }

    // Trigger Dash on rising edge or held key if off cooldown
    if (player.input.dash && !player.prevDashInput && player.dashCooldownMs <= 0) {
      player.dashRemainingMs = DASH_DURATION_MS;
      player.dashCooldownMs = DASH_COOLDOWN_MS;
      player.dashDirX = len > 0 ? ix : player.lastMoveDirX;
      player.dashDirY = len > 0 ? iy : player.lastMoveDirY;
      pushEvent(room, { type: 'dash', actorSlot: player.slot, x: player.x, y: player.y });
    }
    player.prevDashInput = player.input.dash;

    if (player.dashRemainingMs > 0) {
      player.vx = player.dashDirX * DASH_SPEED;
      player.vy = player.dashDirY * DASH_SPEED;
    } else {
      const baseSpeed = player.isIt ? BASE_SPEED_IT : BASE_SPEED_RUNNER;
      const mult = player.boostMs > 0 ? BOOST_MULTIPLIER : 1;
      const targetVx = ix * baseSpeed * mult;
      const targetVy = iy * baseSpeed * mult;
      const accel = len > 0 ? 18 : 22;
      const blend = Math.min(1, accel * dtSec);
      player.vx += (targetVx - player.vx) * blend;
      player.vy += (targetVy - player.vy) * blend;
    }

    player.x += player.vx * dtSec;
    player.y += player.vy * dtSec;

    // Collide with arena obstacles (dashing allows vaulting over 'vault' hurdles!)
    const isDashing = player.dashRemainingMs > 0;
    for (const obs of map.obstacles) {
      if (isDashing && obs.kind === 'vault') continue;
      resolveCircleRect(player, obs);
    }
    clampToArena(player);

    // Boost pads
    if (player.padCooldownMs <= 0) {
      for (const pad of map.boostPads) {
        const dist = Math.hypot(player.x - pad.x, player.y - pad.y);
        if (dist <= PLAYER_RADIUS + pad.r - 4) {
          player.boostMs = Math.max(player.boostMs, BOOST_DURATION_MS);
          player.padCooldownMs = 2200;
          pushEvent(room, { type: 'boost', actorSlot: player.slot, x: pad.x, y: pad.y });
          break;
        }
      }
    }
  }

  // Player-to-player collision & Tag detection
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dist = Math.hypot(dx, dy);
  const tagDistance = PLAYER_RADIUS * 2 + 4;

  if (dist <= tagDistance) {
    const itPlayer = p0.isIt ? p0 : p1;
    const runnerPlayer = p0.isIt ? p1 : p0;

    if (room.tagShieldMs <= 0) {
      room.roundTagCount += 1;
      itPlayer.tagsLanded += 1;
      const contactX = (p0.x + p1.x) / 2;
      const contactY = (p0.y + p1.y) / 2;

      // Classic 20s Tag: Tag transfers to Runner, newly safe player gets quick escape burst + separation
      itPlayer.isIt = false;
      runnerPlayer.isIt = true;
      room.tagShieldMs = TAG_SHIELD_MS;
      itPlayer.boostMs = Math.max(itPlayer.boostMs, 650);

      const nx = dist > 0.01 ? dx / dist : 1;
      const ny = dist > 0.01 ? dy / dist : 0;
      const sep = 18;
      p0.x -= nx * sep;
      p0.y -= ny * sep;
      p1.x += nx * sep;
      p1.y += ny * sep;
      for (const obs of map.obstacles) {
        resolveCircleRect(p0, obs);
        resolveCircleRect(p1, obs);
      }
      clampToArena(p0);
      clampToArena(p1);

      pushEvent(room, {
        type: 'tagged',
        actorSlot: runnerPlayer.slot,
        x: contactX,
        y: contactY,
      });
    } else {
      // Soft physical separation while shield is active
      const minSep = PLAYER_RADIUS * 2;
      if (dist < minSep && dist > 0.01) {
        const overlap = (minSep - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        p0.x -= nx * overlap;
        p0.y -= ny * overlap;
        p1.x += nx * overlap;
        p1.y += ny * overlap;
        clampToArena(p0);
        clampToArena(p1);
      }
    }
  }

  // Round timer expired (20.0s complete)
  if (room.phaseRemainingMs <= 0) {
    const itSlot: 0 | 1 = p0.isIt ? 0 : 1;
    const runnerSlot: 0 | 1 = itSlot === 0 ? 1 : 0;
    // Whoever has the tag when time expires loses the round!
    finishRound(room, runnerSlot, itSlot, 'time_expired', ROUND_DURATION_MS);
  }
}

function handleDisconnect(ws: WebSocket): void {
  const meta = socketMeta.get(ws);
  if (!meta) return;
  socketMeta.delete(ws);

  const room = rooms.get(meta.code);
  if (!room) return;

  const player = room.players.find((p) => p?.id === meta.playerId);
  if (!player) return;
  if (player.ws !== ws) return;

  player.ws = null;
  player.connected = false;
  player.disconnectedAt = Date.now();
  player.input = createEmptyInput();
  broadcastRoom(room);
}

function removePlayerFromRoom(room: InternalRoom, playerId: string): void {
  const idx = room.players.findIndex((p) => p?.id === playerId);
  if (idx === -1) return;

  room.players[idx] = null;
  const remaining = room.players.find((p) => p !== null);
  if (!remaining) {
    rooms.delete(room.code);
    return;
  }

  // Promote remaining player to slot 0 & host if needed
  if (remaining.slot === 1) {
    remaining.slot = 0;
    room.players[0] = remaining;
    room.players[1] = null;
  }
  room.hostId = remaining.id;
  room.phase = 'LOBBY';
  room.phaseRemainingMs = 0;
  room.round = 0;
  room.roundHistory = [];
  room.lastRoundResult = null;
  room.nextRoundItSlot = null;
  room.matchWinnerSlot = null;
  remaining.isIt = false;
  remaining.score = 0;
  const spawn = ARENA_MAPS[room.arenaId].spawns[0];
  remaining.x = spawn.x;
  remaining.y = spawn.y;
  broadcastRoom(room);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientMessage;
      } catch {
        sendToSocket(ws, { type: 'error', message: 'Invalid message format.' });
        return;
      }

      if (msg.type === 'create_lobby') {
        // Leave any previous room this socket was in
        const prev = socketMeta.get(ws);
        if (prev) {
          const oldRoom = rooms.get(prev.code);
          if (oldRoom) removePlayerFromRoom(oldRoom, prev.playerId);
          socketMeta.delete(ws);
        }

        const code = generateRoomCode();
        const playerId = msg.playerId.trim().slice(0, 64) || crypto.randomUUID();
        const name = sanitizeName(msg.name || '', 'Player 1');
        const arenaId: ArenaId = 'court-alpha';
        const host = createInternalPlayer(playerId, 0, name, ws, arenaId);

        const room: InternalRoom = {
          code,
          hostId: playerId,
          phase: 'LOBBY',
          arenaId,
          round: 0,
          phaseRemainingMs: 0,
          tagShieldMs: 0,
          initialItSlot: 0,
          roundTagCount: 0,
          nextRoundItSlot: null,
          players: [host, null],
          roundHistory: [],
          lastRoundResult: null,
          matchWinnerSlot: null,
          eventSeq: 0,
          recentEvents: [],
          dirtyImmediate: false,
          tickCounter: 0,
          createdAt: Date.now(),
        };

        rooms.set(code, room);
        socketMeta.set(ws, { code, playerId });
        sendToSocket(ws, {
          type: 'joined',
          code,
          playerId,
          slot: 0,
          state: serializeRoom(room),
        });
        return;
      }

      if (msg.type === 'join_lobby' || msg.type === 'rejoin_lobby') {
        const code = (msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendToSocket(ws, {
            type: 'error',
            message: `Lobby "${code || '—'}" was not found. Check the 5-character code and try again.`,
          });
          return;
        }

        const playerId = msg.playerId.trim().slice(0, 64);
        // Check if player is already in this room (reconnecting)
        const existing = room.players.find((p) => p?.id === playerId);
        if (existing) {
          existing.ws = ws;
          existing.connected = true;
          existing.disconnectedAt = null;
          if (msg.type === 'join_lobby' && msg.name) {
            existing.name = sanitizeName(msg.name, existing.name);
          }
          socketMeta.set(ws, { code, playerId });
          sendToSocket(ws, {
            type: 'joined',
            code,
            playerId,
            slot: existing.slot,
            state: serializeRoom(room),
          });
          broadcastRoom(room);
          return;
        }

        if (msg.type === 'rejoin_lobby') {
          sendToSocket(ws, { type: 'error', message: 'Session expired. Please join the lobby again.' });
          return;
        }

        const openSlot: 0 | 1 | -1 = room.players[0] === null ? 0 : room.players[1] === null ? 1 : -1;
        if (openSlot === -1) {
          sendToSocket(ws, { type: 'error', message: `Lobby ${code} is already full (2/2 players).` });
          return;
        }

        const defaultName = openSlot === 0 ? 'Player 1' : 'Player 2';
        const name = sanitizeName(msg.name || '', defaultName);
        const joinedPlayer = createInternalPlayer(playerId, openSlot, name, ws, room.arenaId);
        room.players[openSlot] = joinedPlayer;
        socketMeta.set(ws, { code, playerId });

        sendToSocket(ws, {
          type: 'joined',
          code,
          playerId,
          slot: openSlot,
          state: serializeRoom(room),
        });
        broadcastRoom(room);
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.code);
      if (!room) return;
      const player = room.players.find((p) => p?.id === meta.playerId);
      if (!player) return;

      if (msg.type === 'leave_lobby') {
        socketMeta.delete(ws);
        removePlayerFromRoom(room, meta.playerId);
        sendToSocket(ws, { type: 'left' });
        return;
      }

      if (msg.type === 'update_settings') {
        if (room.hostId !== player.id || room.phase !== 'LOBBY') return;
        if (msg.arenaId && msg.arenaId in ARENA_MAPS) {
          room.arenaId = msg.arenaId;
          for (const slot of [0, 1] as const) {
            const p = room.players[slot];
            if (p) {
              const spawn = ARENA_MAPS[room.arenaId].spawns[slot];
              p.x = spawn.x;
              p.y = spawn.y;
            }
          }
        }
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'start_match') {
        if (room.hostId !== player.id || room.phase !== 'LOBBY') return;
        if (!room.players[0] || !room.players[1]) {
          sendToSocket(ws, { type: 'error', message: 'Waiting for Player 2 to join before starting.' });
          return;
        }
        startNewMatch(room);
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'play_again') {
        if (room.phase !== 'MATCH_OVER') return;
        if (!room.players[0] || !room.players[1]) return;
        startNewMatch(room);
        broadcastRoom(room);
        return;
      }

      if (msg.type === 'input') {
        player.input = {
          up: Boolean(msg.input.up),
          down: Boolean(msg.input.down),
          left: Boolean(msg.input.left),
          right: Boolean(msg.input.right),
          dash: Boolean(msg.input.dash),
        };
      }
    });

    ws.on('close', () => {
      handleDisconnect(ws);
    });
  });

  // 60Hz authoritative game loop
  let lastTick = Date.now();
  setInterval(() => {
    const now = Date.now();
    const dtMs = Math.min(50, Math.max(1, now - lastTick));
    lastTick = now;

    for (const room of rooms.values()) {
      // Expire disconnected players after 45 seconds
      for (const p of room.players) {
        if (p && !p.connected && p.disconnectedAt && now - p.disconnectedAt > 45_000) {
          removePlayerFromRoom(room, p.id);
        }
      }
      if (!rooms.has(room.code)) continue;

      stepRoom(room, dtMs);
      room.tickCounter += 1;

      if (room.dirtyImmediate || (room.phase !== 'LOBBY' && room.phase !== 'MATCH_OVER' && room.tickCounter % 2 === 0)) {
        room.dirtyImmediate = false;
        broadcastRoom(room);
      }
    }
  }, 16);

  // Vite dev middleware or production static assets
  const distPath = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(distPath, 'index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Tag Arena server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
