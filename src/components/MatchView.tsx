import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, LogOut, RotateCcw, Trophy } from 'lucide-react';
import {
  ARENA_MAPS,
  ROUND_DURATION_MS,
  type PlayerInput,
  type PlayerSnapshot,
  type RoomSnapshot,
} from '../../shared/gameTypes';
import { ArenaCanvas } from './ArenaCanvas';
import { soundEngine } from '../utils/sound';

interface MatchViewProps {
  room: RoomSnapshot;
  mySlot: 0 | 1;
  onSendInput: (input: PlayerInput) => void;
  onPlayAgain: () => void;
  onLeaveLobby: () => void;
}

function formatTimerSeconds(ms: number): string {
  const clamped = Math.max(0, ms);
  return (clamped / 1000).toFixed(1);
}

export function MatchView({
  room,
  mySlot,
  onSendInput,
  onPlayAgain,
  onLeaveLobby,
}: MatchViewProps) {
  const [muted, setMuted] = useState(soundEngine.muted);
  const inputRef = useRef<PlayerInput>({
    up: false,
    down: false,
    left: false,
    right: false,
    dash: false,
  });

  const p0 = room.players[0];
  const p1 = room.players[1];

  const emitIfChanged = (next: PlayerInput) => {
    const prev = inputRef.current;
    if (
      prev.up === next.up &&
      prev.down === next.down &&
      prev.left === next.left &&
      prev.right === next.right &&
      prev.dash === next.dash
    ) {
      return;
    }
    inputRef.current = next;
    onSendInput(next);
  };

  useEffect(() => {
    const keysDown = new Set<string>();

    const syncFromKeys = () => {
      emitIfChanged({
        up: keysDown.has('KeyW') || keysDown.has('ArrowUp'),
        down: keysDown.has('KeyS') || keysDown.has('ArrowDown'),
        left: keysDown.has('KeyA') || keysDown.has('ArrowLeft'),
        right: keysDown.has('KeyD') || keysDown.has('ArrowRight'),
        dash: keysDown.has('Space') || keysDown.has('ShiftLeft') || keysDown.has('ShiftRight'),
      });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
      ) {
        e.preventDefault();
      }
      soundEngine.unlock();
      if (!keysDown.has(e.code)) {
        keysDown.add(e.code);
        syncFromKeys();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (keysDown.delete(e.code)) {
        syncFromKeys();
      }
    };

    const handleBlur = () => {
      keysDown.clear();
      syncFromKeys();
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [onSendInput]);

  const toggleMute = () => {
    const next = !muted;
    soundEngine.muted = next;
    setMuted(next);
  };

  const displayTimerMs =
    room.phase === 'COUNTDOWN'
      ? ROUND_DURATION_MS
      : room.phase === 'PLAYING'
        ? room.phaseRemainingMs
        : 0;

  const isUrgent = room.phase === 'PLAYING' && room.phaseRemainingMs <= 5000;
  const isCritical = room.phase === 'PLAYING' && room.phaseRemainingMs <= 3000;

  const countdownNum = Math.max(1, Math.ceil(room.phaseRemainingMs / 860));
  const currentItPlayer = p0?.isIt ? p0 : p1?.isIt ? p1 : null;
  const mapInfo = ARENA_MAPS[room.arenaId];

  return (
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100 select-none">
      {/* Top Match Bar */}
      <header className="border-b border-slate-800/80 bg-[#0F172A]/95 px-4 sm:px-6 py-2.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-xl font-extrabold tracking-tight text-white whitespace-nowrap">
              TAG ARENA
            </span>
            <span className="hidden sm:inline text-xs text-slate-400 truncate">
              Lobby {room.code} · {mapInfo.name}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-700 hover:text-white transition-colors whitespace-nowrap"
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{muted ? 'Muted' : 'Sound'}</span>
            </button>
            <button
              type="button"
              onClick={onLeaveLobby}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-rose-950/70 hover:text-rose-200 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Arena Stage */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-3 sm:py-4 gap-3 max-w-6xl w-full mx-auto">
        {/* Dual Player Scoreboard + Center Round Timer (Visible to Both Players) */}
        <section
          aria-label="Match Scoreboard and Round Timer"
          className="w-full max-w-[1000px] grid grid-cols-[1fr_auto_1fr] items-stretch gap-3 sm:gap-4"
        >
          <PlayerHudCard player={p0} isSelf={mySlot === 0} align="left" />

          {/* Center Round Clock */}
          <div className="flex flex-col items-center justify-center px-5 sm:px-7 py-2 rounded-xl bg-slate-900 border border-slate-800 min-w-[144px] sm:min-w-[180px]">
            <div className="text-xs font-medium text-slate-400 whitespace-nowrap tabular-nums">
              Round {Math.max(1, room.round)} of {room.totalRounds}
            </div>
            <div
              className={`font-mono text-3xl sm:text-4xl font-bold tracking-tight tabular-nums leading-none mt-1 transition-colors ${
                isCritical
                  ? 'text-rose-400'
                  : isUrgent
                    ? 'text-amber-400'
                    : 'text-white'
              }`}
            >
              {formatTimerSeconds(displayTimerMs)}s
            </div>
            <div className="text-[11px] font-medium text-slate-400 mt-1 whitespace-nowrap">
              {room.phase === 'COUNTDOWN'
                ? 'Starting Round'
                : room.phase === 'PLAYING'
                  ? 'Round Timer'
                  : room.phase === 'ROUND_SUMMARY'
                    ? 'Round Complete'
                    : 'Match Complete'}
            </div>
          </div>

          <PlayerHudCard player={p1} isSelf={mySlot === 1} align="right" />
        </section>

        {/* 2D Arena Canvas + Phase Overlays */}
        <div className="relative w-full max-w-[1000px] aspect-[1000/620]">
          <ArenaCanvas room={room} mySlot={mySlot} />

          {/* Pre-Round Countdown Overlay */}
          {room.phase === 'COUNTDOWN' && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] rounded-xl p-4">
              <div className="text-center max-w-md bg-slate-900/95 border border-slate-700/80 rounded-2xl px-8 py-6 shadow-2xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Round {room.round} of {room.totalRounds} · 20.0s
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-1.5 text-balance">
                  {currentItPlayer ? `${currentItPlayer.name} Has the Tag` : 'Get Ready'}
                </h2>
                <p className="text-sm text-slate-300 mt-1.5">
                  {room.round === 1
                    ? 'First round tagger was selected at random.'
                    : 'Lost the previous round and starts as IT.'}
                </p>
                <div className="font-display text-6xl font-extrabold text-rose-400 mt-4 tabular-nums leading-none">
                  {countdownNum}
                </div>
              </div>
            </div>
          )}

          {/* Round Summary Overlay */}
          {room.phase === 'ROUND_SUMMARY' && room.lastRoundResult && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] rounded-xl p-4">
              <div className="text-center max-w-md w-full bg-slate-900/95 border border-slate-700/80 rounded-2xl px-7 py-6 shadow-2xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Round {room.lastRoundResult.round} of {room.totalRounds} Complete
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-emerald-400 mt-1.5 text-balance">
                  {room.players[room.lastRoundResult.winnerSlot]?.name} Wins the Round
                </h2>
                <p className="text-sm text-slate-300 mt-2">
                  {room.lastRoundResult.reason === 'tagged'
                    ? `${room.players[room.lastRoundResult.loserSlot]?.name} was tagged out.`
                    : `${room.players[room.lastRoundResult.loserSlot]?.name} held the tag when time ran out.`}
                </p>
                {room.nextRoundItSlot !== null && (
                  <div className="mt-4 pt-3 border-t border-slate-800 text-sm text-rose-300 font-medium">
                    Next Round: {room.players[room.nextRoundItSlot]?.name} lost and gets the tag
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Match Over Victory Overlay */}
          {room.phase === 'MATCH_OVER' && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm rounded-xl p-4">
              <div className="max-w-lg w-full bg-slate-900 border border-slate-700 rounded-2xl p-6 sm:p-7 shadow-2xl">
                <div className="flex items-center justify-center gap-2 text-amber-400">
                  <Trophy className="w-6 h-6" />
                  <span className="text-xs font-semibold uppercase tracking-wider">
                    Final Match Result
                  </span>
                </div>
                <h2 className="font-display text-4xl font-extrabold text-white text-center mt-2">
                  {room.matchWinnerSlot === 'tie'
                    ? 'Match Tied'
                    : `${room.players[room.matchWinnerSlot ?? 0]?.name} Wins the Match`}
                </h2>
                <p className="text-center text-sm text-slate-400 mt-1 tabular-nums">
                  {p0?.name} {p0?.score ?? 0} — {p1?.score ?? 0} {p1?.name}
                </p>

                {/* 5-Round Breakdown Table */}
                <div className="mt-5 border border-slate-800 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-800/70 text-slate-400">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Round</th>
                        <th className="py-2 px-3 font-semibold">Started IT</th>
                        <th className="py-2 px-3 font-semibold">Winner</th>
                        <th className="py-2 px-3 font-semibold text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {room.roundHistory.map((r) => (
                        <tr key={r.round} className="text-slate-200">
                          <td className="py-2 px-3 font-medium tabular-nums">Round {r.round}</td>
                          <td className="py-2 px-3 text-rose-300">
                            {room.players[r.initialItSlot]?.name}
                          </td>
                          <td className="py-2 px-3 text-emerald-300 font-medium">
                            {room.players[r.winnerSlot]?.name}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-400">
                            {(r.durationMs / 1000).toFixed(1)}s
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-6 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={onPlayAgain}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-rose-500 hover:bg-rose-400 text-white transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Play Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLeaveLobby}
                    className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors whitespace-nowrap"
                  >
                    Leave Lobby
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls Legend + Mobile Touch Pad */}
        <div className="w-full max-w-[1000px] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong className="text-slate-200 font-semibold">Arrow Keys or WASD</strong> Move
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-slate-200 font-semibold">Space</strong> Speed Dash
            </span>
            <span aria-hidden="true">·</span>
            <span>Step on blue pads for a speed boost</span>
          </div>

          <TouchControls
            onInputChange={(touchInput) => {
              soundEngine.unlock();
              emitIfChanged(touchInput);
            }}
          />
        </div>
      </main>
    </div>
  );
}

function PlayerHudCard({
  player,
  isSelf,
  align,
}: {
  player: PlayerSnapshot | null;
  isSelf: boolean;
  align: 'left' | 'right';
}) {
  if (!player) {
    return (
      <div className="rounded-xl bg-slate-900/70 border border-slate-800 px-4 py-2.5 flex items-center justify-center text-xs text-slate-500">
        Waiting for player
      </div>
    );
  }

  const dashReadyPct =
    player.dashCooldownMs <= 0
      ? 100
      : Math.round((1 - player.dashCooldownMs / player.dashMaxCooldownMs) * 100);

  return (
    <div
      className={`rounded-xl bg-slate-900 border px-3.5 sm:px-4 py-2.5 flex flex-col justify-between transition-colors ${
        player.isIt ? 'border-rose-500/60' : 'border-emerald-500/40'
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 ${
          align === 'right' ? 'flex-row-reverse text-right' : ''
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 truncate">
            <span className="text-sm sm:text-base font-semibold text-white truncate">
              {player.name}
            </span>
            {isSelf && (
              <span className="text-[11px] font-medium text-slate-400 shrink-0">(You)</span>
            )}
            {!player.connected && (
              <span className="text-[11px] font-medium text-amber-400 shrink-0">
                Reconnecting
              </span>
            )}
          </div>
          <div
            className={`text-xs font-semibold mt-0.5 ${
              player.isIt ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {player.isIt ? 'IT · Chaser' : 'SAFE · Runner'}
          </div>
        </div>

        <div className="font-display text-3xl sm:text-4xl font-extrabold text-white tabular-nums leading-none shrink-0">
          {player.score}
        </div>
      </div>

      {/* Dash Cooldown Meter */}
      <div className="mt-2 flex items-center gap-2">
        <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-75 ${
              dashReadyPct >= 100 ? 'bg-sky-400' : 'bg-slate-500'
            }`}
            style={{ width: `${dashReadyPct}%` }}
          />
        </div>
        <span className="text-[10px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
          {dashReadyPct >= 100 ? 'DASH READY' : `${(player.dashCooldownMs / 1000).toFixed(1)}s`}
        </span>
      </div>
    </div>
  );
}

function TouchControls({ onInputChange }: { onInputChange: (input: PlayerInput) => void }) {
  const stateRef = useRef<PlayerInput>({
    up: false,
    down: false,
    left: false,
    right: false,
    dash: false,
  });

  const setKey = (key: keyof PlayerInput, val: boolean) => {
    const next = { ...stateRef.current, [key]: val };
    stateRef.current = next;
    onInputChange(next);
  };

  return (
    <div className="md:hidden flex items-center gap-2 ml-auto">
      <div className="grid grid-cols-3 gap-1">
        <div />
        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            setKey('up', true);
          }}
          onTouchEnd={() => setKey('up', false)}
          className="w-11 h-11 rounded-lg bg-slate-800 active:bg-slate-700 text-slate-200 font-bold text-sm"
        >
          W
        </button>
        <div />
        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            setKey('left', true);
          }}
          onTouchEnd={() => setKey('left', false)}
          className="w-11 h-11 rounded-lg bg-slate-800 active:bg-slate-700 text-slate-200 font-bold text-sm"
        >
          A
        </button>
        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            setKey('down', true);
          }}
          onTouchEnd={() => setKey('down', false)}
          className="w-11 h-11 rounded-lg bg-slate-800 active:bg-slate-700 text-slate-200 font-bold text-sm"
        >
          S
        </button>
        <button
          type="button"
          onTouchStart={(e) => {
            e.preventDefault();
            setKey('right', true);
          }}
          onTouchEnd={() => setKey('right', false)}
          className="w-11 h-11 rounded-lg bg-slate-800 active:bg-slate-700 text-slate-200 font-bold text-sm"
        >
          D
        </button>
      </div>
      <button
        type="button"
        onTouchStart={(e) => {
          e.preventDefault();
          setKey('dash', true);
        }}
        onTouchEnd={() => setKey('dash', false)}
        className="w-16 h-16 rounded-xl bg-rose-500 active:bg-rose-400 text-white font-bold text-xs"
      >
        DASH
      </button>
    </div>
  );
}
