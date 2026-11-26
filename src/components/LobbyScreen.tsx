import { useState, type FormEvent } from 'react';
import { Copy, Check, Play, Users, ArrowRight, Link2, LogOut } from 'lucide-react';
import {
  ARENA_HEIGHT,
  ARENA_MAPS,
  ARENA_WIDTH,
  type ArenaId,
  type RoomSnapshot,
} from '../../shared/gameTypes';

interface LobbyScreenProps {
  connected: boolean;
  serverUnreachable: boolean;
  room: RoomSnapshot | null;
  playerId: string;
  initialJoinCode: string;
  errorMessage: string | null;
  onClearError: () => void;
  onCreateLobby: (name: string) => void;
  onJoinLobby: (name: string, code: string) => void;
  onUpdateSettings: (settings: { arenaId?: ArenaId }) => void;
  onStartMatch: () => void;
  onLeaveLobby: () => void;
}

export function LobbyScreen({
  connected,
  serverUnreachable,
  room,
  playerId,
  initialJoinCode,
  errorMessage,
  onClearError,
  onCreateLobby,
  onJoinLobby,
  onUpdateSettings,
  onStartMatch,
  onLeaveLobby,
}: LobbyScreenProps) {
  const [name, setName] = useState('');
  const [joinOpen, setJoinOpen] = useState(Boolean(initialJoinCode));
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase());
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault();
    onClearError();
    onJoinLobby(name, joinCode.trim().toUpperCase());
  };

  // Waiting Room View once inside a lobby
  if (room) {
    const isHost = room.hostId === playerId;
    const p0 = room.players[0];
    const p1 = room.players[1];
    const bothPresent = Boolean(p0 && p1);
    const currentMap = ARENA_MAPS[room.arenaId];

    const copyCode = async () => {
      try {
        await navigator.clipboard.writeText(room.code);
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } catch {
        // Clipboard permission denied
      }
    };

    const copyInviteLink = async () => {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('join', room.code);
        await navigator.clipboard.writeText(url.toString());
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      } catch {
        // Clipboard permission denied
      }
    };

    return (
      <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100">
        <header className="border-b border-slate-800/80 px-6 py-4">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-8">
            <span className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
              TAG ARENA
            </span>
            <button
              type="button"
              onClick={onLeaveLobby}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave Lobby</span>
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-6 py-10">
          <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Left Column: Lobby Code & Players */}
            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="text-xs font-medium text-slate-400">
                  Classic Tag · 5 Rounds · 20s Each
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-1">
                  Share This Lobby Code
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Have the other player click Join Lobby on Chrome and type this 5-letter code.
                </p>

                {/* Lobby Code Display */}
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <div className="px-6 py-4 rounded-xl bg-slate-950 border border-slate-700 font-mono text-4xl sm:text-5xl font-bold tracking-[0.22em] text-white select-all">
                    {room.code}
                  </div>
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={copyCode}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 transition-colors whitespace-nowrap"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Code Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={copyInviteLink}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 transition-colors whitespace-nowrap"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Link Copied</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Players Roster */}
                <div className="mt-8 space-y-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>Players</span>
                    <span className="tabular-nums">{bothPresent ? '2 / 2 Ready' : '1 / 2 Waiting'}</span>
                  </div>

                  <div className="divide-y divide-slate-800 border border-slate-800 rounded-xl overflow-hidden bg-slate-950/60">
                    <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-emerald-600/20 border border-emerald-500/50 flex items-center justify-center text-xs font-bold text-emerald-300 shrink-0">
                          P1
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {p0?.name} {p0?.id === playerId ? '(You)' : ''}
                          </div>
                          <div className="text-xs text-slate-400">Host</div>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-emerald-400 shrink-0">
                        Ready
                      </span>
                    </div>

                    <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                      {p1 ? (
                        <>
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-rose-600/20 border border-rose-500/50 flex items-center justify-center text-xs font-bold text-rose-300 shrink-0">
                              P2
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {p1.name} {p1.id === playerId ? '(You)' : ''}
                              </div>
                              <div className="text-xs text-slate-400">Player 2</div>
                            </div>
                          </div>
                          <span className="text-xs font-medium text-emerald-400 shrink-0">
                            Ready
                          </span>
                        </>
                      ) : (
                        <div className="flex items-center gap-3 text-slate-400">
                          <div className="w-9 h-9 rounded-full border border-dashed border-slate-700 flex items-center justify-center text-xs font-semibold text-slate-500 shrink-0">
                            P2
                          </div>
                          <div>
                            <div className="text-sm font-medium text-slate-300">
                              Waiting for Player 2...
                            </div>
                            <div className="text-xs text-slate-500">
                              Join with code {room.code}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {errorMessage && (
                <div className="mt-4 px-4 py-2.5 rounded-lg bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200">
                  {errorMessage}
                </div>
              )}

              <div className="mt-8 pt-6 border-t border-slate-800 flex items-center justify-between gap-4">
                <div className="text-xs text-slate-400">
                  {isHost
                    ? bothPresent
                      ? 'Both players are in. Press Start Match!'
                      : 'Waiting for Player 2 to join.'
                    : `Waiting for ${p0?.name || 'Host'} to start the game.`}
                </div>

                {isHost && (
                  <button
                    type="button"
                    disabled={!bothPresent}
                    onClick={onStartMatch}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold bg-rose-500 hover:bg-rose-400 disabled:bg-slate-800 disabled:text-slate-500 text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start Match</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right Column: Simple Arena Picker & Controls */}
            <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  {isHost ? 'Arena Map' : `Arena: ${currentMap.name}`}
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  {isHost
                    ? 'Pick a court layout to play on.'
                    : 'Selected by the lobby host.'}
                </p>

                {isHost && (
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {(Object.keys(ARENA_MAPS) as ArenaId[]).map((id) => {
                      const active = room.arenaId === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onUpdateSettings({ arenaId: id })}
                          className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap truncate ${
                            active
                              ? 'bg-slate-800 border-rose-500/60 text-white'
                              : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {ARENA_MAPS[id].name}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="mt-4">
                  <ArenaPreviewSvg arenaId={room.arenaId} />
                  <p className="text-xs text-slate-400 mt-2">{currentMap.subtitle}</p>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-800 text-xs text-slate-300 space-y-1.5">
                <div>
                  <strong className="text-white">Move:</strong> Arrow Keys or WASD
                </div>
                <div>
                  <strong className="text-white">Speed Dash:</strong> Spacebar
                </div>
                <div className="text-slate-400 pt-1">
                  5 rounds × 20 seconds · Don&apos;t hold the tag when time runs out!
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Landing Screen (Create Lobby / Join Lobby)
  return (
    <div className="min-h-screen flex flex-col bg-[#0B1120] text-slate-100">
      <header className="border-b border-slate-800/80 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-8">
          <span className="font-display text-2xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
            TAG ARENA
          </span>
          <div className="text-xs text-slate-400 whitespace-nowrap">
            {connected
              ? 'Ready to Play'
              : serverUnreachable
                ? 'Game Server Offline'
                : 'Connecting...'}
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Column: Create or Join Lobby */}
          <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-slate-400">
                2-Player Online Tag · 5 Rounds · 20 Seconds Each
              </div>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white mt-2 text-balance">
                Classic 1v1 Tag
              </h1>
              <p className="text-sm sm:text-base text-slate-300 mt-3 leading-relaxed">
                Create a lobby to get a code, send it to your opponent on another browser, and play
                5 quick rounds of tag.
              </p>

              {/* Player Name Input */}
              <div className="mt-7">
                <label
                  htmlFor="player-name"
                  className="block text-xs font-semibold text-slate-300 mb-2"
                >
                  Your Name
                </label>
                <input
                  id="player-name"
                  type="text"
                  maxLength={18}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Type your name (optional)"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500 transition-colors"
                />
              </div>

              {serverUnreachable && !connected && (
                <div className="mt-4 px-4 py-3 rounded-lg bg-amber-950/60 border border-amber-500/40 text-xs text-amber-200 leading-relaxed">
                  No multiplayer server is running at this URL. GitHub Pages only hosts static files—to
                  connect two players, deploy this repo on a Node host like Render or Railway, or open
                  the AI Studio Shared App link.
                </div>
              )}

              {errorMessage && (
                <div className="mt-4 px-4 py-2.5 rounded-lg bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200">
                  {errorMessage}
                </div>
              )}

              {/* Primary Create / Join Actions */}
              <div className="mt-6 flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => {
                    onClearError();
                    onCreateLobby(name);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-rose-500 hover:bg-rose-400 disabled:bg-slate-800 disabled:text-slate-500 text-white transition-colors whitespace-nowrap"
                >
                  <Users className="w-4 h-4" />
                  <span>Create Lobby</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClearError();
                    setJoinOpen((prev) => !prev);
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold border transition-colors whitespace-nowrap ${
                    joinOpen
                      ? 'bg-slate-800 border-slate-600 text-white'
                      : 'bg-slate-950 border-slate-700 hover:border-slate-500 text-slate-200'
                  }`}
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>Join Lobby</span>
                </button>
              </div>

              {/* Join Lobby Code Form */}
              {joinOpen && (
                <form
                  onSubmit={handleJoinSubmit}
                  className="mt-5 pt-5 border-t border-slate-800 flex flex-col sm:flex-row gap-3"
                >
                  <input
                    type="text"
                    maxLength={5}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    placeholder="ENTER CODE"
                    aria-label="Lobby Code"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-base font-bold tracking-[0.2em] uppercase text-white placeholder:text-slate-600 placeholder:tracking-normal placeholder:font-sans placeholder:font-normal focus:outline-none focus:border-emerald-500"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={!connected || joinCode.trim().length < 5}
                    className="px-6 py-2.5 rounded-xl text-sm font-semibold bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 transition-colors whitespace-nowrap"
                  >
                    Join Game
                  </button>
                </form>
              )}
            </div>

            <div className="mt-8 pt-5 border-t border-slate-800 grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="font-display text-2xl font-bold text-white tabular-nums">5</div>
                <div className="text-xs text-slate-400">Rounds</div>
              </div>
              <div>
                <div className="font-display text-2xl font-bold text-white tabular-nums">20s</div>
                <div className="text-xs text-slate-400">Per Round</div>
              </div>
              <div>
                <div className="font-display text-2xl font-bold text-white">1v1</div>
                <div className="text-xs text-slate-400">Online</div>
              </div>
            </div>
          </div>

          {/* Right Column: Simple How to Play */}
          <div className="lg:col-span-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">How to Play</h2>
              <p className="text-xs text-slate-400 mt-1">
                Simple controls — chase, dodge, and don&apos;t get stuck as IT when the timer hits zero.
              </p>

              <div className="mt-4">
                <ArenaPreviewSvg arenaId="court-alpha" />
              </div>

              <ol className="mt-6 space-y-3 text-sm text-slate-300">
                <li className="flex gap-3">
                  <span className="font-mono text-xs font-bold text-rose-400 pt-0.5 tabular-nums">
                    01
                  </span>
                  <span>
                    <strong className="text-white">Random Start:</strong> Round 1 picks a random
                    player to be IT.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-xs font-bold text-rose-400 pt-0.5 tabular-nums">
                    02
                  </span>
                  <span>
                    <strong className="text-white">20-Second Timer:</strong> Both players see the
                    same countdown. Tag the other player to pass IT!
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-xs font-bold text-rose-400 pt-0.5 tabular-nums">
                    03
                  </span>
                  <span>
                    <strong className="text-white">Loser Takes the Tag:</strong> Whoever holds the
                    tag at 0.0s loses the round and starts the next round as IT.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono text-xs font-bold text-rose-400 pt-0.5 tabular-nums">
                    04
                  </span>
                  <span>
                    <strong className="text-white">Easy Controls:</strong> Move with Arrow Keys or
                    WASD, and press Space for a quick speed dash.
                  </span>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function ArenaPreviewSvg({ arenaId }: { arenaId: ArenaId }) {
  const map = ARENA_MAPS[arenaId];
  return (
    <svg
      viewBox={`0 0 ${ARENA_WIDTH} ${ARENA_HEIGHT}`}
      className="w-full rounded-xl border border-slate-700/70 bg-[#121C2E]"
      aria-label={`${map.name} arena layout`}
    >
      <line
        x1={ARENA_WIDTH / 2}
        y1={12}
        x2={ARENA_WIDTH / 2}
        y2={ARENA_HEIGHT - 12}
        stroke="rgba(148,163,184,0.18)"
        strokeWidth="3"
      />
      <circle
        cx={ARENA_WIDTH / 2}
        cy={ARENA_HEIGHT / 2}
        r={72}
        fill="none"
        stroke="rgba(148,163,184,0.18)"
        strokeWidth="3"
      />
      {map.boostPads.map((pad) => (
        <circle
          key={pad.id}
          cx={pad.x}
          cy={pad.y}
          r={pad.r}
          fill="rgba(14,165,233,0.22)"
          stroke="#38BDF8"
          strokeWidth="3"
        />
      ))}
      {map.obstacles.map((obs) =>
        obs.kind === 'solid' ? (
          <rect
            key={obs.id}
            x={obs.x}
            y={obs.y}
            width={obs.w}
            height={obs.h}
            fill="#334155"
            stroke="#64748B"
            strokeWidth="2"
          />
        ) : (
          <rect
            key={obs.id}
            x={obs.x}
            y={obs.y}
            width={obs.w}
            height={obs.h}
            fill="rgba(245,158,11,0.2)"
            stroke="#F59E0B"
            strokeWidth="3"
            strokeDasharray="10 6"
          />
        ),
      )}
      <circle cx={map.spawns[0].x} cy={map.spawns[0].y} r={19} fill="#10B981" />
      <circle cx={map.spawns[1].x} cy={map.spawns[1].y} r={19} fill="#F43F5E" />
    </svg>
  );
}
