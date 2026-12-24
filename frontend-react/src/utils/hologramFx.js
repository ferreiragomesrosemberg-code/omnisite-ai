// Efeito sonoro cristalino ultra-sutil de ativação/desativação holográfica (0 KB — Web Audio API)
export function playHologramChime(direction = "in") {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const freqs = direction === "out" ? [880, 659.25, 440] : [329.63, 493.88, 659.25, 987.77];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? "sine" : "triangle";
      const t0 = now + idx * (direction === "out" ? 0.08 : 0.14);
      const dur = direction === "out" ? 0.28 : 0.65;
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(
        direction === "out" ? freq * 0.85 : freq * 1.03,
        t0 + dur
      );
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(direction === "out" ? 0.045 : 0.05, t0 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // ignora silenciosamente se o navegador bloquear áudio automático
  }
}
