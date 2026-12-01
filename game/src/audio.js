// Procedural WebAudio: every sound is a few oscillators shaped by hand, no audio files.
// Silent until the first user gesture (browsers demand it), and a no-op where audio is off.

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (context) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      context = new AC();
      master = context.createGain();
      master.gain.value = 0.16;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  function blip(freq, dur, type, slideTo, when) {
    if (!ensure() || muted) return;
    try {
      const t0 = context.currentTime + (when || 0);
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      gain.gain.setValueAtTime(0.5, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {
      // Audio is decoration: never let it break the game.
    }
  }

  function noise(dur, lowpass) {
    if (!ensure() || muted) return;
    try {
      const t0 = context.currentTime;
      const len = Math.max(1, Math.floor(context.sampleRate * dur));
      const buffer = context.createBuffer(1, len, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = context.createBufferSource();
      src.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass || 1200;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.35, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(t0);
    } catch {
      // Audio is decoration: never let it break the game.
    }
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    chop() { noise(0.08, 900); blip(180, 0.07, 'triangle', 90); },
    pickup() { blip(660, 0.09, 'sine', 990); },
    craft() { blip(440, 0.1, 'triangle', 660); blip(660, 0.12, 'triangle', 880, 0.08); },
    hit() { noise(0.12, 500); blip(120, 0.12, 'sawtooth', 60); },
    wolfDie() { blip(320, 0.25, 'sawtooth', 70); },
    eat() { blip(520, 0.08, 'sine', 700); blip(700, 0.08, 'sine', 900, 0.07); },
    dawn() { blip(392, 0.3, 'sine', 523); blip(523, 0.35, 'sine', 659, 0.15); },
  };
}
