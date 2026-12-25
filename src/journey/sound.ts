// A generative score for the film: an organ-like pad that glides to a new chord each chapter,
// a soft clock tick under everything, and rain for the monsoon scenes. Off until the viewer asks.

const CHORDS: number[][] = [
  [110.0, 130.8, 164.8, 220.0], // school: A minor
  [87.3, 110.0, 130.8, 174.6], // the spark: F
  [98.0, 130.8, 164.8, 196.0], // SRM: C / G
  [98.0, 123.5, 146.8, 196.0], // Tech Park: G
  [110.0, 130.8, 164.8, 220.0], // library: A minor
  [73.4, 87.3, 110.0, 146.8], // year three: D minor
  [87.3, 110.0, 130.8, 174.6], // internships: F
  [98.0, 130.8, 164.8, 196.0], // SR Stores: C
  [82.4, 123.5, 164.8, 207.7], // the AI moment: E
  [110.0, 138.6, 164.8, 220.0], // your team: A major
];

let ctx: AudioContext | null = null;
let master: GainNode, rainGain: GainNode, tickGain: GainNode;
const voices: { o: OscillatorNode; o2: OscillatorNode }[] = [];
let on = false, chord = -1, tickTimer = 0;

function build() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.4;
  const pad = ctx.createGain(); pad.gain.value = 0.12; pad.connect(lp).connect(master);
  const swell = ctx.createOscillator(); swell.frequency.value = 0.06;
  const sg = ctx.createGain(); sg.gain.value = 320; swell.connect(sg).connect(lp.frequency); swell.start();
  CHORDS[0].forEach((f, i) => {
    const o = ctx!.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = ctx!.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2.003;
    const g = ctx!.createGain(); g.gain.value = i === 0 ? 0.5 : 0.3;
    const g2 = ctx!.createGain(); g2.gain.value = 0.06;
    const vib = ctx!.createOscillator(); vib.frequency.value = 0.1 + i * 0.03;
    const vg = ctx!.createGain(); vg.gain.value = 0.6; vib.connect(vg).connect(o.frequency); vib.start();
    o.connect(g).connect(pad); o2.connect(g2).connect(pad); o.start(); o2.start();
    voices.push({ o, o2 });
  });
  // rain: looped noise, band-limited
  const len = 2 * ctx.sampleRate, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.5;
  rainGain = ctx.createGain(); rainGain.gain.value = 0;
  src.connect(bp).connect(rainGain).connect(master); src.start();
  tickGain = ctx.createGain(); tickGain.gain.value = 0.5; tickGain.connect(master);
}

function tick() {
  if (!ctx || !on) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 2600;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
  o.connect(hp).connect(g).connect(tickGain); o.start(t); o.stop(t + 0.06);
}

export function toggleSound(): boolean {
  if (!ctx) build();
  on = !on;
  void ctx!.resume();
  const t = ctx!.currentTime;
  master.gain.cancelScheduledValues(t);
  master.gain.setTargetAtTime(on ? 0.2 : 0, t, on ? 1.4 : 0.25);
  clearInterval(tickTimer);
  if (on) tickTimer = window.setInterval(tick, 1250);
  return on;
}

export function setScene(i: number, rain: boolean) {
  if (!ctx || !on) return;
  const t = ctx.currentTime;
  if (i !== chord) {
    chord = i;
    CHORDS[i % CHORDS.length].forEach((f, k) => {
      voices[k].o.frequency.setTargetAtTime(f, t, 0.9);
      voices[k].o2.frequency.setTargetAtTime(f * 2.003, t, 0.9);
    });
  }
  rainGain.gain.setTargetAtTime(rain ? 0.09 : 0, t, 0.8);
}

export function soundOn() { return on; }
