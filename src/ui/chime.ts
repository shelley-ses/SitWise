// A soft two-note chime for good moments. Synthesised, so there's no sound file to load. Never used for slouching.

let ctx: AudioContext | null = null;

export function chime() {
  ctx ??= new AudioContext();
  void ctx.resume();
  const t0 = ctx.currentTime + 0.02;
  [659.25, 987.77].forEach((freq, i) => {
    const at = t0 + i * 0.14;
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.09, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(at);
    osc.stop(at + 1);
  });
}
