export const ARENA_WIDTH = 1000;
export const ARENA_HEIGHT = 620;
export const PLAYER_RADIUS = 20;
export const TOTAL_ROUNDS = 5;
export const ROUND_DURATION_MS = 20_000;
export const PRE_ROUND_MS = 2_600;
export const ROUND_SUMMARY_MS = 3_600;

export type GamePhase =
  | 'LOBBY'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'ROUND_SUMMARY'
  | 'MATCH_OVER';

export type ArenaId = 'court-alpha' | 'vault-yard' | 'split-pillars';

export interface Obstacle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'solid' | 'vault';
}

export interface BoostPad {
  id: string;
  x: number;
  y: number;
  r: number;
}

export interface ArenaMap {
  id: ArenaId;
  name: string;
  subtitle: string;
  obstacles: Obstacle[];
  boostPads: BoostPad[];
  spawns: [{ x: number; y: number }, { x: number; y: number }];
}

export const ARENA_MAPS: Record<ArenaId, ArenaMap> = {
  'court-alpha': {
    id: 'court-alpha',
    name: 'Open Court',
    subtitle: 'Wide lanes with 4 simple corner blocks and 2 speed pads',
    spawns: [
      { x: 110, y: 310 },
      { x: 890, y: 310 },
    ],
    obstacles: [
      { id: 'c-top', x: 460, y: 215, w: 80, h: 32, kind: 'solid' },
      { id: 'c-bot', x: 460, y: 373, w: 80, h: 32, kind: 'solid' },
      { id: 'p-nw', x: 225, y: 120, w: 64, h: 48, kind: 'solid' },
      { id: 'p-sw', x: 225, y: 452, w: 64, h: 48, kind: 'solid' },
      { id: 'p-ne', x: 711, y: 120, w: 64, h: 48, kind: 'solid' },
      { id: 'p-se', x: 711, y: 452, w: 64, h: 48, kind: 'solid' },
    ],
    boostPads: [
      { id: 'b-top', x: 500, y: 80, r: 26 },
      { id: 'b-bot', x: 500, y: 540, r: 26 },
    ],
  },
  'vault-yard': {
    id: 'vault-yard',
    name: 'Dash Yard',
    subtitle: 'Open yard with yellow dash-bars you can speed-dash right across',
    spawns: [
      { x: 100, y: 310 },
      { x: 900, y: 310 },
    ],
    obstacles: [
      { id: 'vy-mid', x: 472, y: 270, w: 56, h: 80, kind: 'solid' },
      { id: 'vy-v1', x: 488, y: 100, w: 24, h: 110, kind: 'vault' },
      { id: 'vy-v2', x: 488, y: 410, w: 24, h: 110, kind: 'vault' },
      { id: 'vy-s1', x: 225, y: 278, w: 46, h: 64, kind: 'solid' },
      { id: 'vy-s2', x: 729, y: 278, w: 46, h: 64, kind: 'solid' },
    ],
    boostPads: [
      { id: 'b-nw', x: 160, y: 115, r: 26 },
      { id: 'b-se', x: 840, y: 505, r: 26 },
    ],
  },
  'split-pillars': {
    id: 'split-pillars',
    name: 'Four Corners',
    subtitle: 'Simple 5-pillar court for quick turns and dodges',
    spawns: [
      { x: 110, y: 310 },
      { x: 890, y: 310 },
    ],
    obstacles: [
      { id: 'sp-1', x: 275, y: 155, w: 54, h: 54, kind: 'solid' },
      { id: 'sp-2', x: 275, y: 411, w: 54, h: 54, kind: 'solid' },
      { id: 'sp-4', x: 473, y: 283, w: 54, h: 54, kind: 'solid' },
      { id: 'sp-6', x: 671, y: 155, w: 54, h: 54, kind: 'solid' },
      { id: 'sp-7', x: 671, y: 411, w: 54, h: 54, kind: 'solid' },
    ],
    boostPads: [
      { id: 'b-n', x: 500, y: 80, r: 26 },
      { id: 'b-s', x: 500, y: 540, r: 26 },
    ],
  },
};

export interface PlayerInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  dash: boolean;
}

export interface PlayerSnapshot {
  id: string;
  slot: 0 | 1;
  name: string;
  connected: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  isIt: boolean;
  score: number;
  dashCooldownMs: number;
  dashMaxCooldownMs: number;
  isDashing: boolean;
  boostMs: number;
  tagShieldMs: number;
  tagsLanded: number;
}

export interface RoundResult {
  round: number;
  initialItSlot: 0 | 1;
  winnerSlot: 0 | 1;
  loserSlot: 0 | 1;
  reason: 'time_expired' | 'tagged';
  durationMs: number;
  tagCount: number;
}

export interface GameEvent {
  seq: number;
  type: 'tagged' | 'dash' | 'boost' | 'round_start' | 'round_end' | 'match_end';
  actorSlot?: 0 | 1;
  x?: number;
  y?: number;
}

export interface RoomSnapshot {
  code: string;
  hostId: string;
  phase: GamePhase;
  arenaId: ArenaId;
  round: number;
  totalRounds: number;
  phaseRemainingMs: number;
  roundDurationMs: number;
  tagShieldMs: number;
  players: [PlayerSnapshot | null, PlayerSnapshot | null];
  roundHistory: RoundResult[];
  lastRoundResult: RoundResult | null;
  nextRoundItSlot: 0 | 1 | null;
  matchWinnerSlot: 0 | 1 | 'tie' | null;
  recentEvents: GameEvent[];
}

export type ClientMessage =
  | { type: 'create_lobby'; playerId: string; name: string }
  | { type: 'join_lobby'; playerId: string; name: string; code: string }
  | { type: 'rejoin_lobby'; playerId: string; code: string }
  | { type: 'update_settings'; arenaId?: ArenaId }
  | { type: 'start_match' }
  | { type: 'play_again' }
  | { type: 'leave_lobby' }
  | { type: 'input'; input: PlayerInput };

export type ServerMessage =
  | { type: 'joined'; code: string; playerId: string; slot: 0 | 1; state: RoomSnapshot }
  | { type: 'state'; state: RoomSnapshot }
  | { type: 'error'; message: string }
  | { type: 'left' };
