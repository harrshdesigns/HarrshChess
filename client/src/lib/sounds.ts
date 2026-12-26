// All sounds are synthesised, so there are no audio files to ship or license.
import { vibrate } from './device';
import { settings } from './settings';
import { speak } from './speech';

let context: AudioContext | null = null;

function tone(frequency: number, duration: number, type: OscillatorType = 'sine', gain = 0.15, delay = 0) {
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const volume = context.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  volume.gain.setValueAtTime(gain, start);
  volume.gain.exponentialRampToValueAtTime(0.001, start + duration);
  oscillator.connect(volume).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

const SOUNDS = {
  move: () => tone(220, 0.07, 'triangle', 0.3),
  capture: () => {
    tone(160, 0.1, 'square', 0.15);
    tone(320, 0.05, 'triangle', 0.2);
  },
  check: () => {
    tone(660, 0.1, 'triangle');
    tone(880, 0.12, 'triangle', 0.12, 0.08);
  },
  end: () => [523, 659, 784].forEach((f, i) => tone(f, 0.25, 'sine', 0.15, i * 0.12)),
  start: () => [392, 523].forEach((f, i) => tone(f, 0.15, 'sine', 0.15, i * 0.1)),
  low: () => [0, 0.18].forEach(d => tone(1000, 0.09, 'square', 0.1, d)),
  chat: () => tone(740, 0.06, 'sine', 0.08),
  wrong: () => tone(130, 0.25, 'sawtooth', 0.12),
};

export function playSound(name: keyof typeof SOUNDS) {
  vibrate(name);
  if (!settings.get().sound) return;
  try {
    SOUNDS[name]();
  } catch {
    // Audio unavailable.
  }
}

export function soundForSan(san: string) {
  if (settings.get().speakMoves) speak(san);
  playSound(san.includes('+') || san.includes('#') ? 'check' : san.includes('x') ? 'capture' : 'move');
}
