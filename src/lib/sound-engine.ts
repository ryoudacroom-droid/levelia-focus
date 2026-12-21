// Warm harmonic Web Audio API sound engine for Levelia Focus
// Handles browser autoplay policies cleanly via explicit unlockAudioContext()
// called synchronously inside user gesture handlers (Start / Resume / Preview).

let sharedAudioCtx: AudioContext | null = null;

function getAudioContextClass(): (new () => AudioContext) | null {
  if (typeof window === "undefined") return null;
  const ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: new () => AudioContext })
      .webkitAudioContext;
  return ctor ?? null;
}

function ensureAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Call synchronously inside a user click handler (Start, Resume, Preview Sound)
 * to unlock/resume the AudioContext so completion chimes play reliably even after
 * long 25–90 minute focus sessions.
 */
export function unlockAudioContext(): void {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    // Play a tiny silent buffer once to guarantee iOS/Android WebView unlock
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore autoplay or restricted environment errors gracefully
  }
}

interface NoteSpec {
  freq: number;
  delay: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
}

function scheduleChime(notes: NoteSpec[]): void {
  try {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const base = ctx.currentTime + 0.015;

    for (const note of notes) {
      const start = base + note.delay;
      const end = start + note.duration;

      // Primary warm tone
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type ?? "sine";
      osc.frequency.setValueAtTime(note.freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(note.gain, start + 0.028);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);

      // Subtle soft overtone for bell-like warmth (no harsh buzzing)
      const overtone = ctx.createOscillator();
      const overGain = ctx.createGain();
      overtone.type = "triangle";
      overtone.frequency.setValueAtTime(note.freq * 2, start);

      overGain.gain.setValueAtTime(0.0001, start);
      overGain.gain.linearRampToValueAtTime(note.gain * 0.16, start + 0.02);
      overGain.gain.exponentialRampToValueAtTime(0.0001, start + note.duration * 0.65);

      overtone.connect(overGain);
      overGain.connect(ctx.destination);
      overtone.start(start);
      overtone.stop(start + note.duration * 0.7);
    }
  } catch {
    // Audio playback unavailable or blocked
  }
}

/**
 * Warm ascending 4-note harmonic chime for Focus session completion (C5-E5-G5-C6).
 */
export function playFocusCompleteChime(): void {
  scheduleChime([
    { freq: 523.25, delay: 0.0, duration: 0.7, gain: 0.14, type: "sine" },
    { freq: 659.25, delay: 0.13, duration: 0.72, gain: 0.13, type: "sine" },
    { freq: 783.99, delay: 0.26, duration: 0.78, gain: 0.13, type: "sine" },
    { freq: 1046.5, delay: 0.4, duration: 1.05, gain: 0.15, type: "sine" },
  ]);
}

/**
 * Softer, calmer 3-note chime for Rest / Break completion (G4-B4-D5).
 */
export function playRestCompleteChime(): void {
  scheduleChime([
    { freq: 392.0, delay: 0.0, duration: 0.65, gain: 0.11, type: "sine" },
    { freq: 493.88, delay: 0.16, duration: 0.7, gain: 0.1, type: "sine" },
    { freq: 587.33, delay: 0.34, duration: 0.9, gain: 0.11, type: "sine" },
  ]);
}

/**
 * Gentle, distinct 2-note reminder tone for Deep Focus 30-second grace alert.
 */
export function playDeepFocusWarningTone(): void {
  scheduleChime([
    { freq: 587.33, delay: 0.0, duration: 0.32, gain: 0.12, type: "triangle" },
    { freq: 440.0, delay: 0.18, duration: 0.42, gain: 0.12, type: "triangle" },
  ]);
}

export function playCompletionChime(mode: "focus" | "rest"): void {
  if (mode === "rest") {
    playRestCompleteChime();
  } else {
    playFocusCompleteChime();
  }
}

export function previewCompletionChime(mode: "focus" | "rest" = "focus"): void {
  unlockAudioContext();
  playCompletionChime(mode);
}
