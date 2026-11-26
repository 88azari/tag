import { useEffect, useRef } from 'react';
import {
  ARENA_HEIGHT,
  ARENA_MAPS,
  ARENA_WIDTH,
  PLAYER_RADIUS,
  type GameEvent,
  type PlayerSnapshot,
  type RoomSnapshot,
} from '../../shared/gameTypes';
import { soundEngine } from '../utils/sound';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface RenderPos {
  x: number;
  y: number;
  trail: Array<{ x: number; y: number }>;
}

interface ArenaCanvasProps {
  room: RoomSnapshot;
  mySlot: 0 | 1;
}

export function ArenaCanvas({ room, mySlot }: ArenaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const roomRef = useRef<RoomSnapshot>(room);
  const mySlotRef = useRef<0 | 1>(mySlot);

  const renderPositionsRef = useRef<[RenderPos, RenderPos]>([
    { x: 110, y: 310, trail: [] },
    { x: 890, y: 310, trail: [] },
  ]);
  const particlesRef = useRef<Particle[]>([]);
  const floatingTextsRef = useRef<FloatingText[]>([]);
  const shakeRef = useRef<number>(0);
  const lastEventSeqRef = useRef<number>(0);

  roomRef.current = room;
  mySlotRef.current = mySlot;

  // Process newly arrived server game events into particles, sound, and camera shake
  useEffect(() => {
    for (const ev of room.recentEvents) {
      if (ev.seq <= lastEventSeqRef.current) continue;
      lastEventSeqRef.current = ev.seq;
      handleGameEvent(ev, room);
    }
  }, [room]);

  function spawnParticles(x: number, y: number, color: string, count: number, speed = 220) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.75);
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        color,
        size: 2.5 + Math.random() * 3,
      });
    }
  }

  function handleGameEvent(ev: GameEvent, snapshot: RoomSnapshot) {
    if (ev.type === 'round_start') {
      soundEngine.playWhistle();
      // Snap interpolated positions cleanly on round start
      snapshot.players.forEach((p, idx) => {
        if (p) {
          renderPositionsRef.current[idx].x = p.x;
          renderPositionsRef.current[idx].y = p.y;
          renderPositionsRef.current[idx].trail = [];
        }
      });
    } else if (ev.type === 'tagged' && ev.x !== undefined && ev.y !== undefined) {
      soundEngine.playTag();
      shakeRef.current = 11;
      spawnParticles(ev.x, ev.y, '#FB7185', 22, 310);
      spawnParticles(ev.x, ev.y, '#FDE047', 10, 190);
      const taggedPlayer = ev.actorSlot !== undefined ? snapshot.players[ev.actorSlot] : null;
      floatingTextsRef.current.push({
        x: ev.x,
        y: ev.y - 24,
        text: taggedPlayer ? `TAG! ${taggedPlayer.name.toUpperCase()} IS IT` : 'TAG!',
        color: '#FDA4AF',
        life: 1.05,
        maxLife: 1.05,
      });
    } else if (ev.type === 'dash' && ev.x !== undefined && ev.y !== undefined) {
      soundEngine.playDash();
      spawnParticles(ev.x, ev.y, '#94A3B8', 8, 130);
    } else if (ev.type === 'boost' && ev.x !== undefined && ev.y !== undefined) {
      soundEngine.playBoost();
      spawnParticles(ev.x, ev.y, '#38BDF8', 14, 200);
      floatingTextsRef.current.push({
        x: ev.x,
        y: ev.y - 18,
        text: 'BOOST!',
        color: '#7DD3FC',
        life: 0.75,
        maxLife: 0.75,
      });
    } else if (ev.type === 'round_end') {
      soundEngine.playRoundEnd();
    } else if (ev.type === 'match_end') {
      soundEngine.playMatchWin();
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let lastTime = performance.now();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = ARENA_WIDTH * dpr;
      const targetH = ARENA_HEIGHT * dpr;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Micro screen-shake decay
      if (shakeRef.current > 0.2) {
        const sx = (Math.random() - 0.5) * shakeRef.current;
        const sy = (Math.random() - 0.5) * shakeRef.current;
        ctx.translate(sx, sy);
        shakeRef.current *= Math.pow(0.02, dt);
      } else {
        shakeRef.current = 0;
      }

      const snap = roomRef.current;
      const map = ARENA_MAPS[snap.arenaId];

      // 1. Arena Court Floor
      ctx.fillStyle = '#121C2E';
      ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      // Subtle athletic court grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
      ctx.lineWidth = 1;
      for (let gx = 50; gx < ARENA_WIDTH; gx += 50) {
        ctx.beginPath();
        ctx.moveTo(gx, 8);
        ctx.lineTo(gx, ARENA_HEIGHT - 8);
        ctx.stroke();
      }
      for (let gy = 50; gy < ARENA_HEIGHT; gy += 50) {
        ctx.beginPath();
        ctx.moveTo(8, gy);
        ctx.lineTo(ARENA_WIDTH - 8, gy);
        ctx.stroke();
      }

      // Court centerline & center tag circle
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ARENA_WIDTH / 2, 12);
      ctx.lineTo(ARENA_WIDTH / 2, ARENA_HEIGHT - 12);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 74, 0, Math.PI * 2);
      ctx.stroke();

      // Spawn zone floor rings
      map.spawns.forEach((sp, idx) => {
        ctx.strokeStyle = idx === 0 ? 'rgba(56, 189, 248, 0.18)' : 'rgba(244, 63, 94, 0.18)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 34, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Outer court boundary
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 6;
      ctx.strokeRect(5, 5, ARENA_WIDTH - 10, ARENA_HEIGHT - 10);

      // 2. Boost Pads
      const pulse = 0.5 + 0.5 * Math.sin(now / 180);
      for (const pad of map.boostPads) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(pad.x, pad.y, pad.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 + pulse * 0.4})`;
        ctx.stroke();

        // Inner chevron symbol
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pad.x - 7, pad.y + 4);
        ctx.lineTo(pad.x, pad.y - 4);
        ctx.lineTo(pad.x + 7, pad.y + 4);
        ctx.stroke();
        ctx.restore();
      }

      // 3. Obstacles (Solid Blocks & Vault Hurdles)
      for (const obs of map.obstacles) {
        if (obs.kind === 'solid') {
          // Drop shadow
          ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
          ctx.fillRect(obs.x + 4, obs.y + 6, obs.w, obs.h);

          // Solid parkour block body
          ctx.fillStyle = '#283548';
          ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

          // Top highlight rim
          ctx.fillStyle = '#3B4D66';
          ctx.fillRect(obs.x, obs.y, obs.w, 6);

          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(obs.x, obs.y, obs.w, obs.h);
        } else {
          // Vault hurdle (passable while Dashing!)
          ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
          ctx.fillRect(obs.x + 2, obs.y + 4, obs.w, obs.h);

          ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
          ctx.fillRect(obs.x, obs.y, obs.w, obs.h);

          ctx.save();
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2;
          ctx.setLineDash([7, 5]);
          ctx.strokeRect(obs.x + 1, obs.y + 1, obs.w - 2, obs.h - 2);
          ctx.restore();

          // Center bar stripe
          ctx.fillStyle = 'rgba(245, 158, 11, 0.5)';
          if (obs.w > obs.h) {
            ctx.fillRect(obs.x + 8, obs.y + obs.h / 2 - 2, obs.w - 16, 4);
          } else {
            ctx.fillRect(obs.x + obs.w / 2 - 2, obs.y + 8, 4, obs.h - 16);
          }
        }
      }

      // 4. Interpolate and render players
      const interpAlpha = Math.min(1, dt * 26);
      snap.players.forEach((player, idx) => {
        if (!player) return;
        const rp = renderPositionsRef.current[idx];
        const distJump = Math.hypot(player.x - rp.x, player.y - rp.y);
        if (distJump > 180) {
          rp.x = player.x;
          rp.y = player.y;
          rp.trail = [];
        } else {
          rp.x += (player.x - rp.x) * interpAlpha;
          rp.y += (player.y - rp.y) * interpAlpha;
        }

        if (player.isDashing || player.boostMs > 0) {
          rp.trail.push({ x: rp.x, y: rp.y });
          if (rp.trail.length > 8) rp.trail.shift();
        } else if (rp.trail.length > 0) {
          rp.trail.shift();
        }
      });

      // Draw proximity tension tether when IT is very close to Runner
      const p0 = snap.players[0];
      const p1 = snap.players[1];
      if (p0 && p1 && snap.phase === 'PLAYING') {
        const r0 = renderPositionsRef.current[0];
        const r1 = renderPositionsRef.current[1];
        const d = Math.hypot(r1.x - r0.x, r1.y - r0.y);
        if (d < 155) {
          const strength = 1 - d / 155;
          ctx.save();
          ctx.strokeStyle = `rgba(244, 63, 94, ${strength * 0.45})`;
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.moveTo(r0.x, r0.y);
          ctx.lineTo(r1.x, r1.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      snap.players.forEach((player, idx) => {
        if (!player) return;
        const rp = renderPositionsRef.current[idx];
        drawPlayer(ctx, player, rp, idx === mySlotRef.current, snap.tagShieldMs, now);
      });

      // 5. Particles
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const pt = particlesRef.current[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= Math.pow(0.08, dt);
        pt.vy *= Math.pow(0.08, dt);
        pt.life -= dt;
        if (pt.life <= 0) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 6. Floating action callouts
      for (let i = floatingTextsRef.current.length - 1; i >= 0; i--) {
        const ft = floatingTextsRef.current[i];
        ft.y -= 34 * dt;
        ft.life -= dt;
        if (ft.life <= 0) {
          floatingTextsRef.current.splice(i, 1);
          continue;
        }
        const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.4);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '800 16px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#0F172A';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.restore();
      animId = requestAnimationFrame(drawFrame);
    };

    animId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block rounded-xl bg-[#121C2E] shadow-2xl border border-slate-700/60"
    />
  );
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerSnapshot,
  rp: RenderPos,
  isSelf: boolean,
  tagShieldMs: number,
  now: number,
) {
  const isIt = player.isIt;
  const primaryColor = isIt ? '#F43F5E' : '#10B981';
  const fillColor = isIt ? '#E11D48' : '#059669';
  const lightAccent = isIt ? '#FDA4AF' : '#6EE7B7';

  // Motion trail
  rp.trail.forEach((t, i) => {
    const ratio = (i + 1) / (rp.trail.length + 1);
    ctx.save();
    ctx.globalAlpha = ratio * 0.28;
    ctx.fillStyle = player.boostMs > 0 ? '#38BDF8' : primaryColor;
    ctx.beginPath();
    ctx.arc(t.x, t.y, PLAYER_RADIUS * (0.55 + ratio * 0.4), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Self locator ring ("YOU")
  if (isSelf) {
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, PLAYER_RADIUS + 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Active IT hunter aura ring
  if (isIt) {
    const pulse = 0.5 + 0.5 * Math.sin(now / 110);
    ctx.save();
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.4 + pulse * 0.45})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, PLAYER_RADIUS + 5 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Tag-back shield indicator on newly tagged IT player
  if (isIt && tagShieldMs > 0) {
    ctx.save();
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, PLAYER_RADIUS + 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Dash cooldown ring arc
  if (player.dashCooldownMs > 0) {
    const readyRatio = 1 - player.dashCooldownMs / player.dashMaxCooldownMs;
    ctx.save();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.75)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(
      rp.x,
      rp.y,
      PLAYER_RADIUS + 3,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * readyRatio,
    );
    ctx.stroke();
    ctx.restore();
  }

  // Shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
  ctx.beginPath();
  ctx.arc(rp.x + 2, rp.y + 4, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  // Player body disc
  ctx.fillStyle = fillColor;
  ctx.beginPath();
  ctx.arc(rp.x, rp.y, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fill();

  // Inner highlight ring
  ctx.strokeStyle = player.isDashing ? '#FFFFFF' : lightAccent;
  ctx.lineWidth = player.isDashing ? 3.5 : 2.2;
  ctx.beginPath();
  ctx.arc(rp.x, rp.y, PLAYER_RADIUS - 1, 0, Math.PI * 2);
  ctx.stroke();

  // Player role text inside disc (non-hue-only clarity!)
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 13px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isIt ? 'IT' : 'RUN', rp.x, rp.y + 1);

  // Name label above player
  const label = isSelf ? `${player.name} (You)` : player.name;
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  const textWidth = ctx.measureText(label).width;
  const boxW = textWidth + 12;
  const boxY = rp.y - PLAYER_RADIUS - 24;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.beginPath();
  ctx.roundRect(rp.x - boxW / 2, boxY, boxW, 18, 5);
  ctx.fill();

  ctx.strokeStyle = isIt ? 'rgba(244, 63, 94, 0.65)' : 'rgba(16, 185, 129, 0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rp.x, boxY + 9);
}
