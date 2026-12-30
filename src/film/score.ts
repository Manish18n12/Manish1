// A generative score: a slow organ pad that glides to a new chord with each chapter, a soft
// clock under it, and a wind that rises with the speed of the flight. Off until asked for.

const CHORDS = [
  [110.0, 164.8, 220.0, 261.6], // prologue: A minor, open
  [98.0, 146.8, 196.0, 246.9], // islands: G
  [87.3, 130.8, 174.6, 220.0], // circles: F
  [73.4, 110.0, 146.8, 174.6], // gates: D minor
  [82.4, 123.5, 164.8, 207.7], // worlds: E
  [110.0, 138.6, 164.8, 220.0], // horizon: A major
];

export class Score {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private wind!: GainNode;
  private windF!: BiquadFilterNode;
  private voices: OscillatorNode[] = [];
  private on = false;
  private chord = -1;
  private tick = 0;
  private build() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.3;
    const pad = ctx.createGain(); pad.gain.value = 0.1; pad.connect(lp).connect(this.master);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
    const lg = ctx.createGain(); lg.gain.value = 380; lfo.connect(lg).connect(lp.frequency); lfo.start();
    CHORDS[0].forEach((f, i) => {
      for (const [type, mult, g] of [['sine', 1, i === 0 ? 0.5 : 0.28], ['triangle', 2.003, 0.05]] as const) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * mult;
        const gn = ctx.createGain(); gn.gain.value = g;
        const v = ctx.createOscillator(); v.frequency.value = 0.09 + i * 0.03;
        const vg = ctx.createGain(); vg.gain.value = 0.5; v.connect(vg).connect(o.frequency); v.start();
        o.connect(gn).connect(pad); o.start();
        this.voices.push(o);
      }
    });
    // wind: band-passed noise whose level follows the flight speed
    const len = 2 * ctx.sampleRate, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    this.windF = ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 500; this.windF.Q.value = 0.7;
    this.wind = ctx.createGain(); this.wind.gain.value = 0;
    src.connect(this.windF).connect(this.wind).connect(this.master); src.start();
  }
  toggle(): boolean {
    if (!this.ctx) this.build();
    this.on = !this.on;
    void this.ctx!.resume();
    const t = this.ctx!.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(this.on ? 0.22 : 0, t, this.on ? 1.2 : 0.2);
    clearInterval(this.tick);
    if (this.on) this.tick = window.setInterval(() => this.click(), 1400);
    return this.on;
  }
  private click() {
    const ctx = this.ctx!; const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 1900;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.025, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.1);
  }
  update(chapter: number, speed: number) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    if (chapter !== this.chord) {
      this.chord = chapter;
      const ch = CHORDS[Math.min(CHORDS.length - 1, chapter)];
      this.voices.forEach((o, k) => o.frequency.setTargetAtTime(ch[k >> 1] * (k % 2 ? 2.003 : 1), t, 1.1));
    }
    const s = Math.min(1, speed * 0.35);
    this.wind.gain.setTargetAtTime(s * 0.18, t, 0.3);
    this.windF.frequency.setTargetAtTime(300 + s * 1400, t, 0.3);
  }
}
