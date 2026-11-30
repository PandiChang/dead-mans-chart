// Synthesised sound effects with the Web Audio API: no audio files, no
// network requests. Everything is an oscillator or filtered noise, built on
// the first user gesture (browsers block audio before one).
export function createAudio() {
  let ctx = null;
  let master = null;
  let waves = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
    } catch {
      return false;
    }
    return true;
  }

  /** Start the soft looping sea ambience (filtered noise, very quiet). */
  function startAmbience() {
    if (!ensure() || waves) return;
    try {
      const length = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      const gain = ctx.createGain();
      gain.gain.value = 0.05;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.12;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.025;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      noise.start();
      lfo.start();
      waves = noise;
    } catch {
      // Sound is garnish: a failure here must never break the game.
    }
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure()) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch {
      // Ignore audio errors.
    }
  }

  function noiseBurst(dur, vol, cutoff) {
    if (!ensure()) return;
    try {
      const length = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      const gain = ctx.createGain();
      gain.gain.value = vol;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
    } catch {
      // Ignore audio errors.
    }
  }

  return {
    /** Call on the first gesture so later sounds are allowed to play. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
      startAmbience();
    },
    cannon() {
      noiseBurst(0.5, 0.9, 420);
      tone(90, 0.45, 'sine', 0.7, 38);
    },
    splash() {
      noiseBurst(0.35, 0.35, 900);
    },
    hit() {
      tone(180, 0.18, 'square', 0.25, 90);
      noiseBurst(0.2, 0.4, 700);
    },
    coin() {
      tone(880, 0.12, 'sine', 0.35);
      setTimeout(() => tone(1318, 0.2, 'sine', 0.3), 90);
    },
    trade() {
      tone(660, 0.1, 'triangle', 0.3);
      setTimeout(() => tone(990, 0.14, 'triangle', 0.28), 80);
    },
    dock() {
      tone(392, 0.25, 'triangle', 0.3, 523);
    },
  };
}
