
export function startTrail(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = () => {
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  };
  size();
  window.addEventListener('resize', size);

  type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; hue: number };
  const ps: P[] = [];
  let lx = -1, ly = -1;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const x = e.clientX * dpr, y = e.clientY * dpr;
    if (lx < 0) { lx = x; ly = y; }
    const dist = Math.hypot(x - lx, y - ly);
    const count = Math.min(6, Math.floor(dist / (9 * dpr)) + 1);
    for (let i = 0; i < count && ps.length < 220; i++) {
      const k = i / count;
      ps.push({
        x: lx + (x - lx) * k, y: ly + (y - ly) * k,
        vx: (Math.random() - 0.5) * 0.5 * dpr, vy: (Math.random() - 0.5) * 0.5 * dpr - 0.15 * dpr,
        life: 0, max: 0.5 + Math.random() * 0.7, r: (0.6 + Math.random() * 1.6) * dpr,
        hue: Math.random(),
      });
    }
    lx = x; ly = y;
  }, { passive: true });

  let last = performance.now();
  let dirty = false;
  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (ps.length || dirty) g.clearRect(0, 0, canvas.width, canvas.height);
    dirty = ps.length > 0;
    if (ps.length) {
      g.globalCompositeOperation = 'lighter';
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life += dt;
        if (p.life > p.max) { ps.splice(i, 1); continue; }
        p.x += p.vx; p.y += p.vy;
        const a = 1 - p.life / p.max;
        const c = p.hue < 0.5 ? '120, 220, 255' : '178, 120, 255';
        const rad = p.r * (1 + (1 - a) * 2.5);
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad * 3);
        gr.addColorStop(0, `rgba(255, 255, 255, ${0.9 * a})`);
        gr.addColorStop(0.25, `rgba(${c}, ${0.55 * a})`);
        gr.addColorStop(1, `rgba(${c}, 0)`);
        g.fillStyle = gr;
        g.fillRect(p.x - rad * 3, p.y - rad * 3, rad * 6, rad * 6);
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
