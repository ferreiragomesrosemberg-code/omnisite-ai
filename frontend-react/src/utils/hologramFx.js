// Efeito sonoro cristalino ultra-sutil de ativação/desativação holográfica (0 KB — Web Audio API)
export function playHologramChime(direction = "in") {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const freqs = direction === "out" ? [784, 523.25] : [440, 659.25, 880];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? "sine" : "triangle";
      const t0 = now + idx * 0.055;
      const dur = direction === "out" ? 0.18 : 0.34;
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(
        direction === "out" ? freq * 0.88 : freq * 1.04,
        t0 + dur
      );
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(direction === "out" ? 0.045 : 0.055, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 650);
  } catch {
    // ignora silenciosamente se o navegador bloquear áudio automático
  }
}
