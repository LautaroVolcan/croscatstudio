/* croscat studio · page dots
   A regular grid of faint dots fixed behind the whole page.
   Moving the mouse sends out ripples that brighten and nudge the dots. */
(() => {
  'use strict';

  const O = {
    gap: 22,        // grid spacing (CSS px)
    size: 1,        // dot size (CSS px)
    alpha: 0.07,    // resting opacity
    peak: 0.35,     // extra opacity on a ripple crest
    speed: 480,     // ripple speed (px/s)
    life: 1.5,      // ripple life (s)
    width: 40,      // ripple crest width (px)
    push: 2,        // how far a crest nudges the dots (px)
    every: 64,      // min mouse travel between ripples (px)
    max: 6,         // max live ripples
    color: '#F3DDD4',
  };

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const canvas = document.createElement('canvas');
  canvas.className = 'page-dots';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');

  let W = 0, H = 0, dpr = 1, cols = 0, rows = 0, ox = 0, oy = 0;
  let raf = 0, ripples = [], lastX = -1e4, lastY = -1e4, lastT = 0;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    cols = Math.ceil(W / O.gap) + 1;
    rows = Math.ceil(H / O.gap) + 1;
    ox = (W - (cols - 1) * O.gap) / 2;
    oy = (H - (rows - 1) * O.gap) / 2;
    schedule();
  }

  function schedule() { if (!raf) raf = requestAnimationFrame(draw); }

  function draw(now) {
    raf = 0;
    now = now || performance.now();
    const lifeMs = O.life * 1000;
    ripples = ripples.filter((r) => now - r.t0 < lifeMs);
    const live = ripples.map((r) => {
      const k = (now - r.t0) / lifeMs;
      return { x: r.x, y: r.y, rad: k * O.life * O.speed, amp: (1 - k) * (1 - k) };
    });

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = O.color;
    const half = O.size / 2, w = O.width, reach = 2.4 * w;

    for (let j = 0; j < rows; j++) {
      const y = oy + j * O.gap;
      for (let i = 0; i < cols; i++) {
        const x = ox + i * O.gap;
        let glow = 0, dx = 0, dy = 0;
        for (let n = 0; n < live.length; n++) {
          const r = live[n];
          const rx = x - r.x, ry = y - r.y;
          const dist = Math.sqrt(rx * rx + ry * ry);
          const off = dist - r.rad;
          if (off > -reach && off < reach) {
            const e = Math.exp(-(off * off) / (w * w)) * r.amp;
            glow += e;
            if (dist > 0.5) { dx += (rx / dist) * e; dy += (ry / dist) * e; }
          }
        }
        ctx.globalAlpha = glow ? Math.min(1, O.alpha + glow * O.peak) : O.alpha;
        ctx.fillRect(x + dx * O.push - half, y + dy * O.push - half, O.size, O.size);
      }
    }
    ctx.globalAlpha = 1;
    if (ripples.length) schedule();
  }

  if (!reduce && finePointer) {
    window.addEventListener('pointermove', (e) => {
      const now = performance.now();
      const mx = e.clientX - lastX, my = e.clientY - lastY;
      if (mx * mx + my * my < O.every * O.every && now - lastT < 260) return;
      lastX = e.clientX; lastY = e.clientY; lastT = now;
      ripples.push({ x: lastX, y: lastY, t0: now });
      if (ripples.length > O.max) ripples.shift();
      schedule();
    }, { passive: true });
  }

  window.addEventListener('resize', resize);
  resize();
})();
