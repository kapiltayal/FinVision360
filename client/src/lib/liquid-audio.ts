/**
 * Web Audio API synthesizer for Liquid Ledger:
 * - Calming ambient background soundscape (muted by default)
 * - Subtle toggleable liquid sound effects (pouring, draining, bubble, debt-free chime)
 */

class LiquidAudioEngine {
  private ctx: AudioContext | null = null;
  private musicActive = false;
  private musicMasterGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicNodes: AudioNode[] = [];
  private chordIndex = 0;
  private sfxEnabled = true;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setSfxEnabled(enabled: boolean) {
    this.sfxEnabled = enabled;
  }

  isSfxEnabled(): boolean {
    return this.sfxEnabled;
  }

  isMusicPlaying(): boolean {
    return this.musicActive;
  }

  startAmbientMusic() {
    if (this.musicActive) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.musicActive = true;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 1.8);
    master.connect(ctx.destination);
    this.musicMasterGain = master;

    // Gentle filtered water-shimmer ambient noise bed
    const bufferSize = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 1.8;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = "bandpass";
    noiseFilter.frequency.setValueAtTime(340, ctx.currentTime);
    noiseFilter.Q.setValueAtTime(1.4, ctx.currentTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.12, ctx.currentTime);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);
    noiseSource.start();
    this.musicNodes.push(noiseSource, noiseFilter, noiseGain);

    // Warm calming major-9th / pentatonic chord progression
    const chords = [
      [130.81, 196.0, 246.94, 293.66, 329.63], // Cmaj9
      [110.0, 164.81, 220.0, 261.63, 329.63],  // Am9
      [87.31, 174.61, 220.0, 261.63, 329.63],  // Fmaj7
      [98.0, 196.0, 246.94, 293.66, 392.0],    // G6
    ];

    const playChord = () => {
      if (!this.musicActive || !this.ctx || !this.musicMasterGain) return;
      const now = this.ctx.currentTime;
      const notes = chords[this.chordIndex % chords.length];
      this.chordIndex++;

      const chordFilter = this.ctx.createBiquadFilter();
      chordFilter.type = "lowpass";
      chordFilter.frequency.setValueAtTime(680, now);
      chordFilter.frequency.linearRampToValueAtTime(1100, now + 2.8);
      chordFilter.frequency.linearRampToValueAtTime(620, now + 5.6);
      chordFilter.connect(this.musicMasterGain);

      notes.forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        osc.type = idx % 2 === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime((idx - 2) * 3.5, now);

        const noteGain = this.ctx.createGain();
        const peak = idx === 0 ? 0.16 : 0.085;
        noteGain.gain.setValueAtTime(0.0001, now);
        noteGain.gain.exponentialRampToValueAtTime(peak, now + 1.8);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 5.9);

        osc.connect(noteGain);
        noteGain.connect(chordFilter);
        osc.start(now);
        osc.stop(now + 6.0);
      });
    };

    playChord();
    this.musicTimer = window.setInterval(playChord, 5200);
  }

  stopAmbientMusic() {
    this.musicActive = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx && this.musicMasterGain) {
      const now = this.ctx.currentTime;
      try {
        this.musicMasterGain.gain.cancelScheduledValues(now);
        this.musicMasterGain.gain.setTargetAtTime(0.0001, now, 0.2);
      } catch {
        // ignore audio teardown race
      }
    }
    const nodesToStop = this.musicNodes;
    this.musicNodes = [];
    window.setTimeout(() => {
      nodesToStop.forEach((node) => {
        try {
          if ("stop" in node && typeof (node as AudioBufferSourceNode).stop === "function") {
            (node as AudioBufferSourceNode).stop();
          }
          node.disconnect();
        } catch {
          // ignore
        }
      });
      if (this.musicMasterGain) {
        try {
          this.musicMasterGain.disconnect();
        } catch {
          // ignore
        }
        this.musicMasterGain = null;
      }
    }, 450);
  }

  /** Subtle liquid pouring sound when increasing income or assets */
  playPour() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.28;

    // Filtered water rush
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.6;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1250, now + duration);
    filter.Q.setValueAtTime(3.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);

    // Gentle upward water droplet plink
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(480, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.16);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now + 0.04);
    oscGain.gain.exponentialRampToValueAtTime(0.07, now + 0.07);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now + 0.04);
    osc.stop(now + 0.2);
  }

  /** Subtle liquid draining sound when increasing expenses or losing fluid */
  playDrain() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = 0.32;

    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.65;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + duration);
    filter.Q.setValueAtTime(2.6, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);

    // Downward bubble glug
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now + 0.03);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.22);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.001, now + 0.03);
    oscGain.gain.exponentialRampToValueAtTime(0.06, now + 0.07);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now + 0.03);
    osc.stop(now + 0.25);
  }

  /** Subtle bubble click for neutral adjustments / resets */
  playBubble() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.09);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Celebratory crystalline chime when Liabilities reach $0 */
  playCelebrationChime() {
    if (!this.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5]; // C5 E5 G5 B5 C6

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.09;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);

      const overtone = ctx.createOscillator();
      overtone.type = "triangle";
      overtone.frequency.setValueAtTime(freq * 2, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.0001, start);
      overtoneGain.gain.exponentialRampToValueAtTime(0.03, start + 0.02);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);

      osc.connect(gain);
      overtone.connect(overtoneGain);
      gain.connect(ctx.destination);
      overtoneGain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 1.2);
      overtone.start(start);
      overtone.stop(start + 0.65);
    });
  }
}

export const liquidAudio = new LiquidAudioEngine();
