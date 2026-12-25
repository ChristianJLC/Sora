import { useEffect, useRef } from 'react';
import { particleFx, type Burst } from '../fx';
import { reducedMotion } from '../settings';
import { ISLAND, PARTICLES } from '../tokens';

const W = ISLAND.chat.w;
const H = ISLAND.chat.h;

interface Particle {
  /** Momento de nacimiento (ms) y vida (s). */
  born: number;
  life: number;
  size: number;
  color: string;
  alpha: number;
  draw(ctx: CanvasRenderingContext2D, age: number, p: Particle): void;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const easeOutCubic = (u: number) => 1 - (1 - u) ** 3;

/** Saludo: ~250 puntitos en anillos elípticos que se abren hacia los bordes y se apagan en 1.5 s. */
function rings(b: Burst, now: number): Particle[] {
  const { rings: cfg } = PARTICLES;
  return Array.from({ length: cfg.count }, (_, i) => {
    const ring = i % cfg.ringScales.length;
    const scale = cfg.ringScales[ring] * rand(0.92, 1.08);
    const angle = rand(0, Math.PI * 2);
    const delay = ring * 0.05 + rand(0, 0.06);
    const streak = Math.random() < cfg.streakChance;
    const pos = (age: number) => {
      const u = Math.max(0, Math.min(1, (age - delay) / (cfg.life - delay)));
      const e = easeOutCubic(u);
      return {
        u,
        x: b.x + Math.cos(angle) * (cfg.startR + cfg.reachX * scale * e),
        y: b.y + Math.sin(angle) * (cfg.startR * 0.7 + cfg.reachY * scale * e),
      };
    };
    return {
      born: now,
      life: cfg.life,
      size: rand(0.5, 1.4),
      color: Math.random() < 0.62 ? '#FFFFFF' : pick(cfg.gold),
      alpha: rand(0.45, 1),
      draw(ctx, age, p) {
        const { u, x, y } = pos(age);
        if (u <= 0) return;
        const a = p.alpha * Math.min(1, u / 0.08) * (1 - u) ** 1.2;
        ctx.globalAlpha = a;
        if (streak) {
          const prev = pos(Math.max(0, age - 0.05));
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(x, y);
          ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(x, y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      },
    };
  });
}

/** Terminado: chispitas verdes que salen hacia arriba y caen con gravedad. */
function sparks(b: Burst, now: number): Particle[] {
  const { sparks: cfg } = PARTICLES;
  return Array.from({ length: cfg.count }, () => {
    const angle = -Math.PI / 2 + rand(-1.25, 1.25);
    const speed = rand(cfg.speed[0], cfg.speed[1]);
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;
    return {
      born: now,
      life: rand(cfg.life[0], cfg.life[1]),
      size: rand(1, 2.1),
      color: pick(cfg.colors),
      alpha: 1,
      draw(ctx, age, p) {
        const x = b.x + vx * age;
        const y = b.y + vy * age + 0.5 * cfg.gravity * age * age;
        const u = age / p.life;
        ctx.globalAlpha = (1 - u) ** 1.5;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(x, y, p.size * (1 - u * 0.4), 0, Math.PI * 2);
        ctx.fill();
      },
    };
  });
}

/**
 * Lienzo de partículas del tamaño máximo del contenido. Solo pide cuadros mientras
 * quedan partículas vivas: en reposo no gasta nada.
 */
export function Particles() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';

    let live: Particle[] = [];
    let raf = 0;

    const frame = (now: number) => {
      ctx.clearRect(0, 0, W, H);
      live = live.filter((p) => (now - p.born) / 1000 < p.life);
      for (const p of live) p.draw(ctx, (now - p.born) / 1000, p);
      ctx.globalAlpha = 1;
      raf = live.length ? requestAnimationFrame(frame) : 0;
    };

    const off = particleFx.on((burst) => {
      if (reducedMotion()) return; // animaciones reducidas: sin partículas
      const now = performance.now();
      live.push(...(burst.kind === 'rings' ? rings(burst, now) : sparks(burst, now)));
      if (!raf) raf = requestAnimationFrame(frame);
    });

    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={ref} className="particles" style={{ width: W, height: H }} />;
}
