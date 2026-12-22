
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let on = false;

function build() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);

  const drone = ctx.createGain();
  drone.gain.value = 0.5;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  drone.connect(lp).connect(master);
  [55, 55.4, 82.4, 110.2].forEach((f, i) => {
    const o = ctx!.createOscillator();
    o.type = i < 2 ? 'sine' : 'triangle';
    o.frequency.value = f;
    const g = ctx!.createGain();
    g.gain.value = i < 2 ? 0.32 : 0.08;
    o.connect(g).connect(drone);
    o.start();
  });

  const pad = ctx.createGain();
  pad.gain.value = 0.05;
  pad.connect(master);
  [220, 277.2, 329.6, 440].forEach((f) => {
    const o = ctx!.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    const lfo = ctx!.createOscillator();
    lfo.frequency.value = 0.07 + Math.random() * 0.08;
    const lg = ctx!.createGain();
    lg.gain.value = 1.6;
    lfo.connect(lg).connect(o.frequency);
    o.connect(pad);
    o.start();
    lfo.start();
  });

  const swell = ctx.createOscillator();
  swell.frequency.value = 0.05;
  const sg = ctx.createGain();
  sg.gain.value = 160;
  swell.connect(sg).connect(lp.frequency);
  swell.start();
}

export function toggleSound(): boolean {
  if (!ctx) build();
  on = !on;
  void ctx!.resume();
  const now = ctx!.currentTime;
  master!.gain.cancelScheduledValues(now);
  master!.gain.setTargetAtTime(on ? 0.22 : 0, now, on ? 1.2 : 0.3);
  return on;
}

export function whoosh() {
  if (!ctx || !on || !master) return;
  const len = 2.6;
  const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 1.5);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  const now = ctx.currentTime;
  bp.frequency.setValueAtTime(180, now);
  bp.frequency.exponentialRampToValueAtTime(2600, now + 1.4);
  bp.frequency.exponentialRampToValueAtTime(300, now + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, now);
  g.gain.linearRampToValueAtTime(0.9, now + 0.9);
  g.gain.exponentialRampToValueAtTime(0.001, now + len);
  src.connect(bp).connect(g).connect(master);
  src.start();
}
