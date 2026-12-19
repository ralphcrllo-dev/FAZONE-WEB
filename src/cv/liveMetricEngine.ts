// Real-time live camera Metric tracking + HomeCourt-style interactive AR feedback engine.
// Zero external npm dependencies. Safe in browser, PWA offline cold-start, and Node tests.

import {
  calibratePxPerMeter,
  computeSayersPeakPowerCmj,
  FAST_SSC_MAX_GCT_MS,
  GRAVITY_MS2,
  interpolateGateCrossing,
  SPRINT_DRILL_SPECS,
  STANDARD_BUMPER_PLATE_MM,
  type LiftExerciseKey,
  type SprintDrillKey,
} from "../data/metricPhysics";
import {
  detectAthleteJumpFrame,
  detectBarbellPlateFrame,
  detectSprintRunnerFrame,
  type CvBBox,
  type CvPoint,
  type ReadableCanvasContext,
} from "./visionEngine";

export type LiveArSuite = "jump" | "lift" | "sprint";

export interface LiveArFlash {
  id: number;
  headline: string;
  subline: string;
  tone: "good" | "pr" | "warn" | "info";
  createdAtMs: number;
  durationMs: number;
}

export interface LiveJumpRepResult {
  repNumber: number;
  heightCm: number;
  heightIn: number;
  flightTimeSec: number;
  gctMs: number | null;
  rsi: number | null;
  peakPowerW: number;
  fastSscValid?: boolean;
  isPr: boolean;
  pctOfBest: number;
  takeoffSec: number;
  landingSec: number;
  contactStartSec: number | null;
}

export interface LiveJumpSnapshot {
  phase: "calibrating" | "armed" | "contact" | "airborne" | "landed";
  calibrationProgress: number;
  repCount: number;
  streakCount: number;
  bestHeightCm: number | null;
  bestRsi: number | null;
  lastRep: LiveJumpRepResult | null;
  reps: LiveJumpRepResult[];
  baselineToeY: number | null;
  currentBox: CvBBox | null;
  currentHipY: number | null;
  currentToeY: number | null;
  frameWidth: number;
  frameHeight: number;
  flash: LiveArFlash | null;
}

export interface LiveLiftRepResult {
  repNumber: number;
  meanVelMs: number;
  peakVelMs: number;
  romCm: number;
  velocityLossPct: number;
  estPowerW: number;
  inZone: boolean;
  stopTriggered: boolean;
}

export interface LiveLiftSnapshot {
  phase: "searching" | "locked" | "eccentric" | "concentric" | "complete";
  repCount: number;
  streakCount: number;
  currentVelMs: number;
  bestMeanVelMs: number | null;
  velocityLossPct: number;
  stopTriggered: boolean;
  lastRep: LiveLiftRepResult | null;
  reps: LiveLiftRepResult[];
  plateCenter: CvPoint | null;
  plateDiameterPx: number;
  pxPerMeter: number;
  barTrail: Array<{ x: number; y: number; vMs: number; concentric: boolean }>;
  frameWidth: number;
  frameHeight: number;
  flash: LiveArFlash | null;
}

export interface LiveSprintRunResult {
  runNumber: number;
  totalSec: number;
  peakSpeedMs: number;
  peakSpeedKmh: number;
  splits: Array<{ distanceM: number; timeSec: number; speedMs: number }>;
  isPr: boolean;
}

export interface LiveSprintSnapshot {
  phase: "armed" | "running" | "finished";
  runCount: number;
  elapsedSec: number;
  bestTotalSec: number | null;
  lastRun: LiveSprintRunResult | null;
  runs: LiveSprintRunResult[];
  liveSplits: Array<{ distanceM: number; timeSec: number; speedMs: number }>;
  runnerBox: CvBBox | null;
  runnerCentroidX: number | null;
  frameWidth: number;
  frameHeight: number;
  startGateFlashedAt: number | null;
  finishGateFlashedAt: number | null;
  flash: LiveArFlash | null;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

// ============================================================================
// 1. LIVE WEB AUDIO & VOICE CUE ENGINE (Offline, Zero Assets)
// ============================================================================

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctor();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playToneSequence(
  notes: ReadonlyArray<{ freq: number; start: number; dur: number; type?: OscillatorType; gain?: number }>
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const base = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type ?? "sine";
      osc.frequency.setValueAtTime(note.freq, base + note.start);
      const peak = note.gain ?? 0.14;
      gain.gain.setValueAtTime(0.0001, base + note.start);
      gain.gain.exponentialRampToValueAtTime(peak, base + note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, base + note.start + note.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(base + note.start);
      osc.stop(base + note.start + note.dur + 0.02);
    }
  } catch {
    // Ignore audio context autoplay errors in restricted contexts
  }
}

export class LiveAudioCoach {
  audioEnabled: boolean;
  voiceEnabled: boolean;

  constructor(audioEnabled = true, voiceEnabled = false) {
    this.audioEnabled = audioEnabled;
    this.voiceEnabled = voiceEnabled;
  }

  playLockCue(): void {
    if (!this.audioEnabled) return;
    playToneSequence([{ freq: 660, start: 0, dur: 0.11, type: "triangle", gain: 0.1 }]);
  }

  playTargetHitCue(isPr = false): void {
    if (!this.audioEnabled) return;
    if (isPr) {
      playToneSequence([
        { freq: 587.33, start: 0, dur: 0.12, type: "triangle", gain: 0.15 },
        { freq: 783.99, start: 0.08, dur: 0.14, type: "triangle", gain: 0.15 },
        { freq: 1046.5, start: 0.16, dur: 0.24, type: "sine", gain: 0.16 },
      ]);
      return;
    }
    playToneSequence([
      { freq: 587.33, start: 0, dur: 0.09, type: "triangle", gain: 0.12 },
      { freq: 880, start: 0.07, dur: 0.14, type: "sine", gain: 0.13 },
    ]);
  }

  playZoneWarnCue(): void {
    if (!this.audioEnabled) return;
    playToneSequence([
      { freq: 340, start: 0, dur: 0.12, type: "sawtooth", gain: 0.08 },
      { freq: 255, start: 0.14, dur: 0.22, type: "sawtooth", gain: 0.08 },
    ]);
  }

  playGateTickCue(isFinish = false): void {
    if (!this.audioEnabled) return;
    if (isFinish) {
      playToneSequence([
        { freq: 987.77, start: 0, dur: 0.1, type: "triangle", gain: 0.15 },
        { freq: 1318.5, start: 0.07, dur: 0.18, type: "sine", gain: 0.14 },
      ]);
      return;
    }
    playToneSequence([{ freq: 1046.5, start: 0, dur: 0.07, type: "sine", gain: 0.12 }]);
  }

  speak(text: string): void {
    speakMetricCue(text, this.voiceEnabled);
  }
}

export function speakMetricCue(text: string, enabled: boolean): void {
  if (!enabled || typeof window === "undefined") return;
  try {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return;
    synth.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = "en-US";
    utt.rate = 1.08;
    utt.pitch = 1.0;
    utt.volume = 0.95;
    synth.speak(utt);
  } catch {
    // Gracefully stay silent if SpeechSynthesis is blocked or unsupported
  }
}

// ============================================================================
// 2. LIVE JUMP & RSI TRACKER
// ============================================================================

export interface LiveJumpTrackerOptions {
  isRsiMode: boolean;
  repeat10_5: boolean;
  bodyWeightKg: number;
  targetHeightCm?: number;
  priorBestCm?: number | null;
  priorBestRsi?: number | null;
}

const JUMP_SIM_SEQUENCE = [
  { flightTimeSec: 0.652, gctMs: 212 },
  { flightTimeSec: 0.674, gctMs: 196 },
  { flightTimeSec: 0.688, gctMs: 188 },
  { flightTimeSec: 0.668, gctMs: 204 },
  { flightTimeSec: 0.704, gctMs: 182 },
  { flightTimeSec: 0.642, gctMs: 264 },
] as const;

export class LiveJumpTracker {
  private opts: LiveJumpTrackerOptions;
  private prevGray: Uint8ClampedArray | null = null;
  private calibrationSamples: number[] = [];
  private baselineToeY: number | null = null;
  private phase: LiveJumpSnapshot["phase"] = "calibrating";
  private takeoffConfirmCount = 0;
  private landingConfirmCount = 0;
  private contactStartSec: number | null = null;
  private takeoffSec: number | null = null;
  private reps: LiveJumpRepResult[] = [];
  private bestHeightCm: number | null;
  private bestRsi: number | null;
  private streakCount = 0;
  private currentBox: CvBBox | null = null;
  private currentHipY: number | null = null;
  private currentToeY: number | null = null;
  private frameWidth = 360;
  private frameHeight = 640;
  private flash: LiveArFlash | null = null;
  private flashSeq = 0;
  private simCursor = 0;
  private lastEventTimeSec = 0;

  constructor(opts: LiveJumpTrackerOptions) {
    this.opts = { ...opts };
    this.bestHeightCm =
      typeof opts.priorBestCm === "number" && Number.isFinite(opts.priorBestCm) && opts.priorBestCm > 0
        ? opts.priorBestCm
        : null;
    this.bestRsi =
      typeof opts.priorBestRsi === "number" && Number.isFinite(opts.priorBestRsi) && opts.priorBestRsi > 0
        ? opts.priorBestRsi
        : null;
  }

  updateOptions(patch: Partial<LiveJumpTrackerOptions>): void {
    this.opts = { ...this.opts, ...patch };
  }

  reset(): void {
    this.prevGray = null;
    this.calibrationSamples = [];
    this.baselineToeY = null;
    this.phase = "calibrating";
    this.takeoffConfirmCount = 0;
    this.landingConfirmCount = 0;
    this.contactStartSec = null;
    this.takeoffSec = null;
    this.reps = [];
    this.bestHeightCm =
      typeof this.opts.priorBestCm === "number" && Number.isFinite(this.opts.priorBestCm) && this.opts.priorBestCm > 0
        ? this.opts.priorBestCm
        : null;
    this.bestRsi =
      typeof this.opts.priorBestRsi === "number" && Number.isFinite(this.opts.priorBestRsi) && this.opts.priorBestRsi > 0
        ? this.opts.priorBestRsi
        : null;
    this.streakCount = 0;
    this.currentBox = null;
    this.currentHipY = null;
    this.currentToeY = null;
    this.frameWidth = 360;
    this.frameHeight = 640;
    this.flash = null;
    this.simCursor = 0;
    this.lastEventTimeSec = 0;
  }

  private nextFlash(
    headline: string,
    subline: string,
    tone: LiveArFlash["tone"],
    durationMs = 2000
  ): LiveArFlash {
    this.flashSeq += 1;
    const f: LiveArFlash = {
      id: this.flashSeq,
      headline,
      subline,
      tone,
      createdAtMs: nowMs(),
      durationMs,
    };
    this.flash = f;
    return f;
  }

  processFrame(
    ctx: ReadableCanvasContext,
    w: number,
    h: number,
    timeSec: number
  ): { snapshot: LiveJumpSnapshot; event: "calibrated" | "takeoff" | "rep" | "pr" | "slow_ssc" | null } {
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    this.frameWidth = safeW;
    this.frameHeight = safeH;
    const frame = detectAthleteJumpFrame(ctx, safeW, safeH, this.prevGray, this.baselineToeY);
    this.prevGray = frame.grayFrame;
    this.currentBox = frame.bbox;
    this.currentHipY = frame.hipY;
    this.currentToeY = frame.toeY;

    let event: "calibrated" | "takeoff" | "rep" | "pr" | "slow_ssc" | null = null;

    if (this.phase === "calibrating") {
      // Collect 8 baseline samples while athlete stands or steps in
      const sampleToe = frame.confidence >= 0.2 ? frame.toeY : safeH * 0.9;
      this.calibrationSamples.push(sampleToe);
      if (this.calibrationSamples.length >= 8) {
        const sorted = [...this.calibrationSamples].sort((a, b) => a - b);
        this.baselineToeY = roundTo(sorted[Math.floor(sorted.length * 0.7)] ?? safeH * 0.9, 1);
        this.phase = "armed";
        this.nextFlash("READY TO JUMP", this.opts.isRsiMode ? "Drop & rebound crisp" : "Standing baseline locked", "info", 1400);
        event = "calibrated";
      }
      return { snapshot: this.getSnapshot(), event };
    }

    const baseToe = this.baselineToeY ?? safeH * 0.9;
    const liftPx = baseToe - frame.toeY;
    const takeoffThresholdPx = safeH * 0.032;
    const landingThresholdPx = safeH * 0.015;

    if (this.phase === "armed" || this.phase === "landed") {
      if (this.opts.isRsiMode && frame.motionEnergy >= 0.03 && this.contactStartSec === null && liftPx <= takeoffThresholdPx) {
        this.contactStartSec = timeSec;
        this.phase = "contact";
      }

      if (liftPx > takeoffThresholdPx) {
        this.takeoffConfirmCount += 1;
        if (this.takeoffConfirmCount >= 2) {
          this.phase = "airborne";
          this.takeoffSec = timeSec;
          this.landingConfirmCount = 0;
          this.takeoffConfirmCount = 0;
          event = "takeoff";
        }
      } else {
        this.takeoffConfirmCount = 0;
        if (this.phase === "landed" && timeSec - this.lastEventTimeSec > 0.6) {
          this.phase = "armed";
        }
      }
    } else if (this.phase === "contact") {
      if (liftPx > takeoffThresholdPx) {
        this.takeoffConfirmCount += 1;
        if (this.takeoffConfirmCount >= 2) {
          this.phase = "airborne";
          this.takeoffSec = timeSec;
          this.landingConfirmCount = 0;
          this.takeoffConfirmCount = 0;
          event = "takeoff";
        }
      } else if (this.contactStartSec !== null && timeSec - this.contactStartSec > 0.65) {
        // Stale contact window, reset cleanly
        this.contactStartSec = null;
        this.phase = "armed";
      }
    } else if (this.phase === "airborne") {
      const airDur = this.takeoffSec !== null ? timeSec - this.takeoffSec : 0;
      if (liftPx <= landingThresholdPx || frame.toeY >= baseToe - landingThresholdPx) {
        this.landingConfirmCount += 1;
        if (this.landingConfirmCount >= 1 && airDur >= 0.16 && airDur <= 1.25) {
          const gctSec =
            this.opts.isRsiMode && this.contactStartSec !== null && this.takeoffSec !== null
              ? clamp(this.takeoffSec - this.contactStartSec, 0.09, 0.65)
              : null;
          const recorded = this.recordCompletedRep(
            airDur,
            gctSec !== null ? Math.round(gctSec * 1000) : null,
            this.takeoffSec ?? Math.max(0, timeSec - airDur),
            timeSec,
            this.contactStartSec
          );
          event = recorded.event;
          this.phase = "landed";
          this.takeoffSec = null;
          this.contactStartSec = null;
          this.landingConfirmCount = 0;
          this.lastEventTimeSec = timeSec;
        }
      } else if (airDur > 1.35) {
        // Guard against stuck airborne phase
        this.phase = "armed";
        this.takeoffSec = null;
        this.contactStartSec = null;
        this.landingConfirmCount = 0;
      }
    }

    return { snapshot: this.getSnapshot(), event };
  }

  private recordCompletedRep(
    flightTimeSec: number,
    gctMs: number | null,
    takeoffSec: number,
    landingSec: number,
    contactStartSec: number | null
  ): { rep: LiveJumpRepResult; event: "rep" | "pr" | "slow_ssc" } {
    const heightM = (GRAVITY_MS2 * flightTimeSec * flightTimeSec) / 8;
    const heightCm = roundTo(heightM * 100, 1);
    const heightIn = roundTo(heightCm / 2.54, 1);
    const peakPowerW = computeSayersPeakPowerCmj(heightCm, this.opts.bodyWeightKg) ?? 0;

    let rsi: number | null = null;
    let fastSscValid: boolean | undefined;
    if (this.opts.isRsiMode && gctMs !== null && gctMs > 0) {
      rsi = roundTo(flightTimeSec / (gctMs / 1000), 2);
      fastSscValid = gctMs <= FAST_SSC_MAX_GCT_MS;
    }

    let isPr = false;
    let pctOfBest = 100;

    if (this.opts.isRsiMode && rsi !== null) {
      if (this.bestRsi === null || rsi > this.bestRsi) {
        isPr = this.bestRsi !== null || this.reps.length >= 1;
        pctOfBest = this.bestRsi ? Math.round((rsi / this.bestRsi) * 100) : 100;
        this.bestRsi = rsi;
      } else {
        pctOfBest = Math.round((rsi / this.bestRsi) * 100);
      }
      if (this.bestHeightCm === null || heightCm > this.bestHeightCm) {
        this.bestHeightCm = heightCm;
      }
    } else {
      if (this.bestHeightCm === null || heightCm > this.bestHeightCm) {
        isPr = this.bestHeightCm !== null || this.reps.length >= 1;
        pctOfBest = this.bestHeightCm ? Math.round((heightCm / this.bestHeightCm) * 100) : 100;
        this.bestHeightCm = heightCm;
      } else {
        pctOfBest = Math.round((heightCm / this.bestHeightCm) * 100);
      }
    }

    const hitTarget =
      typeof this.opts.targetHeightCm === "number" && this.opts.targetHeightCm > 0
        ? heightCm >= this.opts.targetHeightCm
        : pctOfBest >= 94;

    if (this.opts.isRsiMode) {
      if (fastSscValid === false) {
        this.streakCount = 0;
      } else {
        this.streakCount += 1;
      }
    } else {
      this.streakCount = hitTarget || isPr ? this.streakCount + 1 : 1;
    }

    const rep: LiveJumpRepResult = {
      repNumber: this.reps.length + 1,
      heightCm,
      heightIn,
      flightTimeSec: roundTo(flightTimeSec, 3),
      gctMs,
      rsi,
      peakPowerW: Math.round(peakPowerW),
      ...(typeof fastSscValid === "boolean" ? { fastSscValid } : {}),
      isPr,
      pctOfBest,
      takeoffSec: roundTo(takeoffSec, 3),
      landingSec: roundTo(landingSec, 3),
      contactStartSec: contactStartSec !== null ? roundTo(contactStartSec, 3) : null,
    };
    this.reps.push(rep);

    if (this.opts.isRsiMode && rsi !== null) {
      if (fastSscValid === false) {
        this.nextFlash(
          `RSI ${rsi.toFixed(2)}`,
          `GCT ${gctMs} ms · SLOW SSC (>250 ms)`,
          "warn",
          2400
        );
        return { rep, event: "slow_ssc" };
      }
      this.nextFlash(
        `RSI ${rsi.toFixed(2)}`,
        isPr
          ? `NEW BEST · ${gctMs} ms GCT`
          : `${this.opts.repeat10_5 ? `HOP ${rep.repNumber}/10` : `REP ${rep.repNumber}`} · ${gctMs} ms GCT`,
        isPr ? "pr" : "good",
        2200
      );
      return { rep, event: isPr ? "pr" : "rep" };
    }

    this.nextFlash(
      `${heightCm.toFixed(1)} cm`,
      isPr
        ? `NEW BEST · ${Math.round(flightTimeSec * 1000)} ms flight`
        : `REP ${rep.repNumber} · ${pctOfBest}% OF PB`,
      isPr ? "pr" : "good",
      2200
    );
    return { rep, event: isPr ? "pr" : "rep" };
  }

  simulateRep(overrides?: Partial<{ flightTimeSec: number; gctMs: number }>): {
    snapshot: LiveJumpSnapshot;
    event: "rep" | "pr" | "slow_ssc";
  } {
    const preset = JUMP_SIM_SEQUENCE[this.simCursor % JUMP_SIM_SEQUENCE.length]!;
    this.simCursor += 1;
    const flightTimeSec = overrides?.flightTimeSec ?? preset.flightTimeSec;
    const gctMs = this.opts.isRsiMode ? (overrides?.gctMs ?? preset.gctMs) : null;
    const contactStartSec = gctMs !== null ? 0.28 : null;
    const takeoffSec = contactStartSec !== null ? contactStartSec + gctMs! / 1000 : 0.42;
    const landingSec = takeoffSec + flightTimeSec;

    this.baselineToeY = 560;
    this.frameWidth = 360;
    this.frameHeight = 640;
    this.currentBox = { x: 112, y: 185, width: 136, height: 375 };
    this.currentHipY = 365;
    this.currentToeY = 560;
    this.phase = "armed";

    const res = this.recordCompletedRep(flightTimeSec, gctMs, takeoffSec, landingSec, contactStartSec);
    return { snapshot: this.getSnapshot(), event: res.event };
  }

  getSnapshot(): LiveJumpSnapshot {
    const lastRep = this.reps.length > 0 ? this.reps[this.reps.length - 1]! : null;
    return {
      phase: this.phase,
      calibrationProgress: clamp(this.calibrationSamples.length / 8, 0, 1),
      repCount: this.reps.length,
      streakCount: this.streakCount,
      bestHeightCm: this.bestHeightCm,
      bestRsi: this.bestRsi,
      lastRep,
      reps: [...this.reps],
      baselineToeY: this.baselineToeY,
      currentBox: this.currentBox,
      currentHipY: this.currentHipY,
      currentToeY: this.currentToeY,
      frameWidth: this.frameWidth,
      frameHeight: this.frameHeight,
      flash: this.flash,
    };
  }
}

// ============================================================================
// 3. LIVE LIFT VBT TRACKER
// ============================================================================

export interface LiveLiftTrackerOptions {
  exerciseKey: LiftExerciseKey;
  loadKg: number;
  plateDiameterMm: number;
  stopLossPct: number;
  targetVelMs?: number;
}

const LIFT_SIM_REPS = [
  { meanVelMs: 0.86, peakVelMs: 1.38, romCm: 61 },
  { meanVelMs: 0.82, peakVelMs: 1.32, romCm: 60 },
  { meanVelMs: 0.77, peakVelMs: 1.24, romCm: 60 },
  { meanVelMs: 0.71, peakVelMs: 1.15, romCm: 59 },
  { meanVelMs: 0.65, peakVelMs: 1.04, romCm: 58 },
] as const;

export class LiveLiftTracker {
  private opts: LiveLiftTrackerOptions;
  private phase: LiveLiftSnapshot["phase"] = "searching";
  private plateHint: { center: CvPoint; diameterPx: number; smoothingAlpha: number } | null = null;
  private plateCenter: CvPoint | null = null;
  private plateDiameterPx = 90;
  private pxPerMeter = 200;
  private lastSample: { y: number; t: number } | null = null;
  private currentVelMs = 0;
  private reps: LiveLiftRepResult[] = [];
  private bestMeanVelMs: number | null = null;
  private velocityLossPct = 0;
  private stopTriggered = false;
  private streakCount = 0;
  private barTrail: LiveLiftSnapshot["barTrail"] = [];
  private frameWidth = 360;
  private frameHeight = 640;
  private flash: LiveArFlash | null = null;
  private flashSeq = 0;
  private simCursor = 0;

  // Live concentric accumulator
  private concStartY: number | null = null;
  private concVelSum = 0;
  private concVelCount = 0;
  private concPeakVel = 0;
  private belowLockFrames = 0;

  constructor(opts: LiveLiftTrackerOptions) {
    this.opts = {
      ...opts,
      plateDiameterMm: opts.plateDiameterMm || STANDARD_BUMPER_PLATE_MM,
    };
  }

  updateOptions(patch: Partial<LiveLiftTrackerOptions>): void {
    this.opts = { ...this.opts, ...patch };
  }

  reset(): void {
    this.phase = "searching";
    this.plateHint = null;
    this.plateCenter = null;
    this.plateDiameterPx = 90;
    this.pxPerMeter = 200;
    this.lastSample = null;
    this.currentVelMs = 0;
    this.reps = [];
    this.bestMeanVelMs = null;
    this.velocityLossPct = 0;
    this.stopTriggered = false;
    this.streakCount = 0;
    this.barTrail = [];
    this.frameWidth = 360;
    this.frameHeight = 640;
    this.flash = null;
    this.simCursor = 0;
    this.concStartY = null;
    this.concVelSum = 0;
    this.concVelCount = 0;
    this.concPeakVel = 0;
    this.belowLockFrames = 0;
  }

  private nextFlash(
    headline: string,
    subline: string,
    tone: LiveArFlash["tone"],
    durationMs = 2200
  ): LiveArFlash {
    this.flashSeq += 1;
    const f: LiveArFlash = {
      id: this.flashSeq,
      headline,
      subline,
      tone,
      createdAtMs: nowMs(),
      durationMs,
    };
    this.flash = f;
    return f;
  }

  processFrame(
    ctx: ReadableCanvasContext,
    w: number,
    h: number,
    timeSec: number
  ): { snapshot: LiveLiftSnapshot; event: "locked" | "rep" | "zone_hit" | "stop_loss" | null } {
    this.frameWidth = Math.max(1, w);
    this.frameHeight = Math.max(1, h);
    const det = detectBarbellPlateFrame(ctx, this.frameWidth, this.frameHeight, this.plateHint);
    let event: "locked" | "rep" | "zone_hit" | "stop_loss" | null = null;

    if (det.confidence >= 0.14) {
      if (this.phase === "searching") {
        this.phase = "locked";
        this.nextFlash("PLATE LOCKED", `${this.opts.plateDiameterMm} mm calibration ready`, "info", 1200);
        event = "locked";
      }
      this.plateCenter = det.center;
      this.plateDiameterPx = det.diameterPx;
      this.plateHint = {
        center: det.center,
        diameterPx: det.diameterPx,
        smoothingAlpha: 0.55,
      };
      const calibrated = calibratePxPerMeter(det.diameterPx, this.opts.plateDiameterMm);
      if (calibrated !== null && calibrated > 20) {
        this.pxPerMeter = calibrated;
      }
    }

    if (this.plateCenter) {
      let upwardVelMs = 0;
      if (this.lastSample && timeSec > this.lastSample.t) {
        const dt = Math.max(0.008, timeSec - this.lastSample.t);
        const rawVy = (this.lastSample.y - this.plateCenter.y) / this.pxPerMeter / dt;
        upwardVelMs = clamp(rawVy, -3.0, 3.5);
      }
      this.currentVelMs = roundTo(upwardVelMs, 2);
      this.lastSample = { y: this.plateCenter.y, t: timeSec };

      this.barTrail.push({
        x: this.plateCenter.x,
        y: this.plateCenter.y,
        vMs: upwardVelMs,
        concentric: upwardVelMs > 0.12,
      });
      if (this.barTrail.length > 90) {
        this.barTrail.shift();
      }

      if (this.phase === "locked" || this.phase === "complete") {
        if (upwardVelMs < -0.1) {
          this.phase = "eccentric";
        } else if (upwardVelMs > 0.12) {
          this.phase = "concentric";
          this.concStartY = this.plateCenter.y;
          this.concVelSum = upwardVelMs;
          this.concVelCount = 1;
          this.concPeakVel = upwardVelMs;
          this.belowLockFrames = 0;
        }
      } else if (this.phase === "eccentric") {
        if (upwardVelMs > 0.12) {
          this.phase = "concentric";
          this.concStartY = this.plateCenter.y;
          this.concVelSum = upwardVelMs;
          this.concVelCount = 1;
          this.concPeakVel = upwardVelMs;
          this.belowLockFrames = 0;
        }
      } else if (this.phase === "concentric") {
        if (upwardVelMs > 0.04) {
          this.concVelSum += upwardVelMs;
          this.concVelCount += 1;
          if (upwardVelMs > this.concPeakVel) {
            this.concPeakVel = upwardVelMs;
          }
          this.belowLockFrames = 0;
        } else {
          this.belowLockFrames += 1;
          const romM =
            this.concStartY !== null
              ? Math.max(0, (this.concStartY - this.plateCenter.y) / this.pxPerMeter)
              : 0;
          if (this.belowLockFrames >= 1 && romM >= 0.12 && this.concVelCount >= 2) {
            const meanVelMs = roundTo(this.concVelSum / this.concVelCount, 2);
            const peakVelMs = roundTo(this.concPeakVel, 2);
            const romCm = roundTo(romM * 100, 1);
            const rec = this.recordRep(meanVelMs, peakVelMs, romCm);
            event = rec.event;
            this.phase = rec.rep.stopTriggered ? "complete" : "locked";
            this.concStartY = null;
            this.concVelSum = 0;
            this.concVelCount = 0;
            this.concPeakVel = 0;
            this.belowLockFrames = 0;
          } else if (this.belowLockFrames >= 3) {
            // Short noise movement, cancel concentric tracking
            this.phase = "locked";
            this.concStartY = null;
            this.concVelSum = 0;
            this.concVelCount = 0;
            this.concPeakVel = 0;
            this.belowLockFrames = 0;
          }
        }
      }
    }

    return { snapshot: this.getSnapshot(), event };
  }

  private recordRep(
    meanVelMs: number,
    peakVelMs: number,
    romCm: number
  ): { rep: LiveLiftRepResult; event: "rep" | "zone_hit" | "stop_loss" } {
    const nextBest =
      this.bestMeanVelMs === null || meanVelMs > this.bestMeanVelMs
        ? meanVelMs
        : this.bestMeanVelMs;
    this.bestMeanVelMs = roundTo(nextBest, 2);

    const lossPct =
      this.bestMeanVelMs > 0
        ? Math.max(0, roundTo(((this.bestMeanVelMs - meanVelMs) / this.bestMeanVelMs) * 100, 1))
        : 0;
    this.velocityLossPct = lossPct;

    const hitStop = lossPct >= this.opts.stopLossPct;
    if (hitStop) {
      this.stopTriggered = true;
    }

    const targetFloor = this.opts.targetVelMs ?? Math.max(0.45, this.bestMeanVelMs * (1 - this.opts.stopLossPct / 100));
    const inZone = !hitStop && meanVelMs >= targetFloor;
    this.streakCount = inZone ? this.streakCount + 1 : 0;

    const estPowerW = Math.round(this.opts.loadKg * GRAVITY_MS2 * meanVelMs);
    const rep: LiveLiftRepResult = {
      repNumber: this.reps.length + 1,
      meanVelMs,
      peakVelMs,
      romCm,
      velocityLossPct: lossPct,
      estPowerW,
      inZone,
      stopTriggered: hitStop,
    };
    this.reps.push(rep);

    if (hitStop) {
      this.nextFlash(
        `STOP SET · -${lossPct.toFixed(0)}% LOSS`,
        `REP ${rep.repNumber} · ${meanVelMs.toFixed(2)} m/s`,
        "warn",
        2800
      );
      return { rep, event: "stop_loss" };
    }

    this.nextFlash(
      `${meanVelMs.toFixed(2)} m/s`,
      `REP ${rep.repNumber} · ${inZone ? "IN ZONE" : `-${lossPct.toFixed(0)}% LOSS`}`,
      inZone ? "good" : "info",
      2200
    );
    return { rep, event: inZone ? "zone_hit" : "rep" };
  }

  simulateRep(): { snapshot: LiveLiftSnapshot; event: "rep" | "zone_hit" | "stop_loss" } {
    const preset = LIFT_SIM_REPS[this.simCursor % LIFT_SIM_REPS.length]!;
    this.simCursor += 1;
    if (this.simCursor % LIFT_SIM_REPS.length === 1 && this.reps.length >= LIFT_SIM_REPS.length) {
      this.reps = [];
      this.bestMeanVelMs = null;
      this.stopTriggered = false;
      this.streakCount = 0;
      this.barTrail = [];
    }

    const res = this.recordRep(preset.meanVelMs, preset.peakVelMs, preset.romCm);
    this.currentVelMs = preset.meanVelMs;
    this.frameWidth = 360;
    this.frameHeight = 640;
    this.plateCenter = { x: 180, y: 260 };
    this.plateDiameterPx = 92;
    this.pxPerMeter = calibratePxPerMeter(92, this.opts.plateDiameterMm) ?? 204;
    this.phase = res.rep.stopTriggered ? "complete" : "locked";

    // Seed a crisp vertical bar-path segment matching the rep velocity
    const startY = 390;
    const endY = 230;
    const pts = 18;
    for (let i = 0; i <= pts; i++) {
      const p = i / pts;
      const sway = Math.sin(p * Math.PI) * (res.rep.repNumber % 2 === 0 ? 5 : -4);
      this.barTrail.push({
        x: 180 + sway,
        y: startY + (endY - startY) * p,
        vMs: preset.meanVelMs * (0.65 + 0.55 * Math.sin(p * Math.PI)),
        concentric: true,
      });
    }
    if (this.barTrail.length > 90) {
      this.barTrail = this.barTrail.slice(-90);
    }

    return { snapshot: this.getSnapshot(), event: res.event };
  }

  getSnapshot(): LiveLiftSnapshot {
    const lastRep = this.reps.length > 0 ? this.reps[this.reps.length - 1]! : null;
    return {
      phase: this.phase,
      repCount: this.reps.length,
      streakCount: this.streakCount,
      currentVelMs: this.currentVelMs,
      bestMeanVelMs: this.bestMeanVelMs,
      velocityLossPct: this.velocityLossPct,
      stopTriggered: this.stopTriggered,
      lastRep,
      reps: [...this.reps],
      plateCenter: this.plateCenter,
      plateDiameterPx: this.plateDiameterPx,
      pxPerMeter: this.pxPerMeter,
      barTrail: [...this.barTrail],
      frameWidth: this.frameWidth,
      frameHeight: this.frameHeight,
      flash: this.flash,
    };
  }
}

// ============================================================================
// 4. LIVE SPRINT VIRTUAL-GATE TRACKER
// ============================================================================

export interface LiveSprintTrackerOptions {
  drill: SprintDrillKey;
  startGatePct: number;
  finishGatePct: number;
  priorBestSec?: number | null;
}

export class LiveSprintTracker {
  private opts: LiveSprintTrackerOptions;
  private prevGray: Uint8ClampedArray | null = null;
  private prevCentroidX: number | null = null;
  private prevTimeSec: number | null = null;
  private phase: LiveSprintSnapshot["phase"] = "armed";
  private runStartSec: number | null = null;
  private finishedAtSec: number | null = null;
  private elapsedSec = 0;
  private runs: LiveSprintRunResult[] = [];
  private liveSplits: LiveSprintSnapshot["liveSplits"] = [];
  private crossedSplitMarks = new Set<number>();
  private bestTotalSec: number | null;
  private runnerBox: CvBBox | null = null;
  private runnerCentroidX: number | null = null;
  private frameWidth = 560;
  private frameHeight = 315;
  private startGateFlashedAt: number | null = null;
  private finishGateFlashedAt: number | null = null;
  private flash: LiveArFlash | null = null;
  private flashSeq = 0;
  private simCursor = 0;
  private sawCodTurnaround = false;

  constructor(opts: LiveSprintTrackerOptions) {
    this.opts = { ...opts };
    this.bestTotalSec =
      typeof opts.priorBestSec === "number" && Number.isFinite(opts.priorBestSec) && opts.priorBestSec > 0
        ? opts.priorBestSec
        : null;
  }

  updateGates(startGatePct: number, finishGatePct: number): void {
    this.opts.startGatePct = clamp(startGatePct, 5, 45);
    this.opts.finishGatePct = clamp(finishGatePct, 55, 95);
  }

  updateDrill(drill: SprintDrillKey): void {
    this.opts.drill = drill;
  }

  reset(): void {
    this.prevGray = null;
    this.prevCentroidX = null;
    this.prevTimeSec = null;
    this.phase = "armed";
    this.runStartSec = null;
    this.finishedAtSec = null;
    this.elapsedSec = 0;
    this.runs = [];
    this.liveSplits = [];
    this.crossedSplitMarks.clear();
    this.bestTotalSec =
      typeof this.opts.priorBestSec === "number" && Number.isFinite(this.opts.priorBestSec) && this.opts.priorBestSec > 0
        ? this.opts.priorBestSec
        : null;
    this.runnerBox = null;
    this.runnerCentroidX = null;
    this.frameWidth = 560;
    this.frameHeight = 315;
    this.startGateFlashedAt = null;
    this.finishGateFlashedAt = null;
    this.flash = null;
    this.simCursor = 0;
    this.sawCodTurnaround = false;
  }

  private nextFlash(
    headline: string,
    subline: string,
    tone: LiveArFlash["tone"],
    durationMs = 2400
  ): LiveArFlash {
    this.flashSeq += 1;
    const f: LiveArFlash = {
      id: this.flashSeq,
      headline,
      subline,
      tone,
      createdAtMs: nowMs(),
      durationMs,
    };
    this.flash = f;
    return f;
  }

  processFrame(
    ctx: ReadableCanvasContext,
    w: number,
    h: number,
    timeSec: number
  ): { snapshot: LiveSprintSnapshot; event: "start" | "split" | "finish" | "pr" | "rearmed" | null } {
    const safeW = Math.max(1, w);
    const safeH = Math.max(1, h);
    this.frameWidth = safeW;
    this.frameHeight = safeH;
    const startGateX = (this.opts.startGatePct / 100) * safeW;
    const finishGateX = (this.opts.finishGatePct / 100) * safeW;
    const spec = SPRINT_DRILL_SPECS[this.opts.drill];

    const det = detectSprintRunnerFrame(
      ctx,
      safeW,
      safeH,
      this.prevGray,
      startGateX,
      finishGateX,
      this.prevCentroidX
    );

    const prevX = this.prevCentroidX;
    const prevT = this.prevTimeSec;
    this.prevGray = det.grayFrame;
    this.runnerBox = det.bbox;
    this.runnerCentroidX = det.centroidX;
    this.prevCentroidX = det.centroidX;
    this.prevTimeSec = timeSec;

    let event: "start" | "split" | "finish" | "pr" | "rearmed" | null = null;

    if (this.phase === "finished") {
      if (this.finishedAtSec !== null && timeSec - this.finishedAtSec >= 2.2) {
        this.phase = "armed";
        this.elapsedSec = 0;
        this.runStartSec = null;
        this.finishedAtSec = null;
        this.sawCodTurnaround = false;
        this.crossedSplitMarks.clear();
        this.nextFlash("READY TO RUN", "Gates re-armed", "info", 1100);
        event = "rearmed";
      }
      return { snapshot: this.getSnapshot(), event };
    }

    if (this.phase === "armed") {
      const crossedStart =
        prevX !== null && prevT !== null && prevX < startGateX && det.centroidX >= startGateX;
      if (crossedStart) {
        const crossT =
          interpolateGateCrossing(prevT!, prevX!, timeSec, det.centroidX, startGateX) ?? timeSec;
        this.runStartSec = crossT;
        this.phase = "running";
        this.elapsedSec = Math.max(0, timeSec - crossT);
        this.liveSplits = [];
        this.crossedSplitMarks.clear();
        this.sawCodTurnaround = false;
        this.startGateFlashedAt = nowMs();
        this.nextFlash("GO!", "Start laser broken", "good", 900);
        event = "start";
      }
      return { snapshot: this.getSnapshot(), event };
    }

    // Running state
    if (this.runStartSec !== null) {
      this.elapsedSec = Math.max(0, roundTo(timeSec - this.runStartSec, 3));
    }

    if (spec.type === "linear" && prevX !== null && prevT !== null && this.runStartSec !== null) {
      for (const markM of spec.splitMarksM) {
        if (markM >= spec.distanceM || this.crossedSplitMarks.has(markM)) continue;
        const gateX = startGateX + (markM / spec.distanceM) * (finishGateX - startGateX);
        if (prevX < gateX && det.centroidX >= gateX) {
          const crossT = interpolateGateCrossing(prevT, prevX, timeSec, det.centroidX, gateX) ?? timeSec;
          const splitTime = Math.max(0.05, roundTo(crossT - this.runStartSec, 2));
          const speedMs = roundTo(markM / splitTime, 2);
          this.crossedSplitMarks.add(markM);
          this.liveSplits.push({ distanceM: markM, timeSec: splitTime, speedMs });
          this.nextFlash(`${splitTime.toFixed(2)} s`, `${markM} m split · ${speedMs.toFixed(1)} m/s`, "info", 1000);
          event = "split";
        }
      }
    }

    if (spec.type === "cods" && prevX !== null && det.centroidX >= finishGateX) {
      this.sawCodTurnaround = true;
    }

    const crossedFinish =
      prevX !== null &&
      prevT !== null &&
      this.runStartSec !== null &&
      (spec.type === "linear"
        ? prevX < finishGateX && det.centroidX >= finishGateX
        : this.sawCodTurnaround && prevX > startGateX && det.centroidX <= startGateX);

    if (crossedFinish && prevX !== null && prevT !== null && this.runStartSec !== null) {
      const targetGateX = spec.type === "linear" ? finishGateX : startGateX;
      const crossT = interpolateGateCrossing(prevT, prevX, timeSec, det.centroidX, targetGateX) ?? timeSec;
      const totalSec = Math.max(0.4, roundTo(crossT - this.runStartSec, 2));
      const peakSpeedMs = roundTo((spec.distanceM / totalSec) * 1.18, 2);
      const splits =
        spec.type === "linear" && this.liveSplits.length > 0
          ? [...this.liveSplits, { distanceM: spec.distanceM, timeSec: totalSec, speedMs: roundTo(spec.distanceM / totalSec, 2) }]
          : [{ distanceM: spec.distanceM, timeSec: totalSec, speedMs: roundTo(spec.distanceM / totalSec, 2) }];
      const res = this.recordFinish(totalSec, peakSpeedMs, splits, timeSec);
      event = res.event;
    }

    return { snapshot: this.getSnapshot(), event };
  }

  private recordFinish(
    totalSec: number,
    peakSpeedMs: number,
    splits: LiveSprintRunResult["splits"],
    timeSec: number
  ): { run: LiveSprintRunResult; event: "finish" | "pr" } {
    const isPr = this.bestTotalSec === null ? this.runs.length >= 1 : totalSec < this.bestTotalSec;
    if (this.bestTotalSec === null || totalSec < this.bestTotalSec) {
      this.bestTotalSec = totalSec;
    }
    const run: LiveSprintRunResult = {
      runNumber: this.runs.length + 1,
      totalSec,
      peakSpeedMs,
      peakSpeedKmh: roundTo(peakSpeedMs * 3.6, 1),
      splits,
      isPr,
    };
    this.runs.push(run);
    this.liveSplits = splits;
    this.elapsedSec = totalSec;
    this.finishedAtSec = timeSec;
    this.phase = "finished";
    this.finishGateFlashedAt = nowMs();

    this.nextFlash(
      `${totalSec.toFixed(2)} s`,
      isPr
        ? `NEW BEST · ${peakSpeedMs.toFixed(1)} m/s PEAK`
        : `RUN ${run.runNumber} · ${peakSpeedMs.toFixed(1)} m/s PEAK`,
      isPr ? "pr" : "good",
      2600
    );

    return { run, event: isPr ? "pr" : "finish" };
  }

  simulateRun(): { snapshot: LiveSprintSnapshot; event: "finish" | "pr" } {
    const spec = SPRINT_DRILL_SPECS[this.opts.drill];
    const baseSec =
      this.opts.drill === "10m"
        ? 1.78
        : this.opts.drill === "20m"
          ? 3.04
          : this.opts.drill === "30m"
            ? 4.24
            : this.opts.drill === "5-0-5"
              ? 2.24
              : this.opts.drill === "t_test"
                ? 9.48
                : 4.18;
    const jitter = [0.06, 0.0, -0.05, 0.02, -0.09][this.simCursor % 5] ?? 0;
    this.simCursor += 1;
    const totalSec = roundTo(Math.max(1.2, baseSec + jitter), 2);
    const avgSpeed = spec.distanceM / totalSec;
    const peakSpeedMs = roundTo(avgSpeed * (spec.type === "linear" ? 1.24 : 1.12), 2);

    const splits: LiveSprintRunResult["splits"] =
      spec.type === "linear"
        ? spec.splitMarksM.map((m) => {
            const frac = Math.pow(m / spec.distanceM, 0.88);
            const t = roundTo(totalSec * frac, 2);
            return { distanceM: m, timeSec: t, speedMs: roundTo(m / Math.max(0.1, t), 2) };
          })
        : [{ distanceM: spec.distanceM, timeSec: totalSec, speedMs: roundTo(avgSpeed, 2) }];

    const nowTs = nowMs();
    this.frameWidth = 560;
    this.frameHeight = 315;
    this.startGateFlashedAt = nowTs - 600;
    const res = this.recordFinish(totalSec, peakSpeedMs, splits, nowTs / 1000);
    return { snapshot: this.getSnapshot(), event: res.event };
  }

  getSnapshot(): LiveSprintSnapshot {
    const lastRun = this.runs.length > 0 ? this.runs[this.runs.length - 1]! : null;
    return {
      phase: this.phase,
      runCount: this.runs.length,
      elapsedSec: this.elapsedSec,
      bestTotalSec: this.bestTotalSec,
      lastRun,
      runs: [...this.runs],
      liveSplits: [...this.liveSplits],
      runnerBox: this.runnerBox,
      runnerCentroidX: this.runnerCentroidX,
      frameWidth: this.frameWidth,
      frameHeight: this.frameHeight,
      startGateFlashedAt: this.startGateFlashedAt,
      finishGateFlashedAt: this.finishGateFlashedAt,
      flash: this.flash,
    };
  }
}
