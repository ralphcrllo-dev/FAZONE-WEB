import { useState } from "react";
import { MAX_ATHLETE_AGE, MIN_ATHLETE_AGE } from "../../shared/catalog";
import { MESSENGER_URL, type CoachId, getCoachById } from "../config";
import {
  analyzeJumpDeficit,
  DEFAULT_PAIN_TRACK,
  FLAGSHIP_PROGRAM,
  getProgram,
  PAIN_TRACKS,
  peso,
  toCm,
  toIn,
  type PainTrackId,
  type ProgramId,
} from "../data";
import type { Route } from "../router";

type PainSubStep = "ask" | "location" | "deep_squat" | "load_stage";

function formatOrdinal(n: number): string {
  const s = ["TH", "ST", "ND", "RD"] as const;
  const v = n % 100;
  const suffix = s[(v - 20) % 10] ?? s[v] ?? s[0] ?? "TH";
  return `${n}${suffix}`;
}

export interface CalcPrefill {
  height: string;
  weight: string;
  age: string;
  standingReach: string;
  currentVertical: string;
}

export default function DeficitTest({
  go,
  book,
}: {
  go: (r: Route, q?: string) => void;
  book: (program?: ProgramId, coachId?: CoachId, calcPrefill?: CalcPrefill) => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [painSubStep, setPainSubStep] = useState<PainSubStep>("ask");

  // Step 1: Tendon pain intake
  const [hasPain, setHasPain] = useState(false);
  const [painLocation, setPainLocation] = useState<"knee" | "achilles" | null>(null);
  const [deepSquatPain, setDeepSquatPain] = useState(2);
  const [halfSquatPain, setHalfSquatPain] = useState(5);
  const [boxDropPain, setBoxDropPain] = useState(4);
  const [approachJumpPain, setApproachJumpPain] = useState(7);

  // Step 2: Jump testing data (PH Metric CM default with instant IN conversion)
  const [jumpUnit, setJumpUnit] = useState<"CM" | "IN">("CM");
  const [approachVertInput, setApproachVertInput] = useState("71");
  const [standingVertInput, setStandingVertInput] = useState("58");
  const [goalVertInput, setGoalVertInput] = useState("89");
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3: Strength & anthropometrics (PH Metric KG / CM default with conversion)
  const [weightUnit, setWeightUnit] = useState<"KG" | "LB">("KG");
  const [heightUnit, setHeightUnit] = useState<"CM" | "FT_IN">("CM");
  const [bodyweightInput, setBodyweightInput] = useState("72");
  const [squatMaxInput, setSquatMaxInput] = useState("105");
  const [powerCleanMaxInput, setPowerCleanMaxInput] = useState("70");
  const [heightCmInput, setHeightCmInput] = useState("178");
  const [heightFtInput, setHeightFtInput] = useState("5");
  const [heightInInput, setHeightInInput] = useState("10");
  const [trainingYearsInput, setTrainingYearsInput] = useState("1");
  const [ageInput, setAgeInput] = useState("20");
  const [step3Error, setStep3Error] = useState<string | null>(null);

  // Step 4: RSI
  const [rsiInput, setRsiInput] = useState("");
  const [rsiSkipped, setRsiSkipped] = useState(false);
  const [showRsiHelp, setShowRsiHelp] = useState(false);

  const progressMap: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 20,
    2: 40,
    3: 65,
    4: 85,
    5: 100,
  };
  const pct = progressMap[step];

  const goTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

  // Unit switch handlers convert active numeric values so math stays consistent
  const switchJumpUnit = (next: "CM" | "IN") => {
    if (next === jumpUnit) return;
    const conv = (raw: string) => {
      const n = Number(raw);
      if (!raw.trim() || !Number.isFinite(n) || n <= 0) return "";
      return String(next === "IN" ? toIn(n) : Math.round(toCm(n)));
    };
    setApproachVertInput(conv(approachVertInput));
    setStandingVertInput(conv(standingVertInput));
    setGoalVertInput(conv(goalVertInput));
    setJumpUnit(next);
    setStep2Error(null);
  };

  const switchWeightUnit = (next: "KG" | "LB") => {
    if (next === weightUnit) return;
    const conv = (raw: string) => {
      const n = Number(raw);
      if (!raw.trim() || !Number.isFinite(n) || n <= 0) return "";
      const val = next === "LB" ? Math.round(n * 2.20462) : Math.round(n / 2.20462);
      return String(val);
    };
    setBodyweightInput(conv(bodyweightInput));
    setSquatMaxInput(conv(squatMaxInput));
    setPowerCleanMaxInput(conv(powerCleanMaxInput));
    setWeightUnit(next);
    setStep3Error(null);
  };

  const switchHeightUnit = (next: "CM" | "FT_IN") => {
    if (next === heightUnit) return;
    if (next === "CM") {
      const ft = Number(heightFtInput);
      const inc = Number(heightInInput);
      if (Number.isFinite(ft) && Number.isFinite(inc) && ft > 0) {
        const cm = Math.round((ft * 12 + inc) * 2.54);
        setHeightCmInput(String(cm));
      }
    } else {
      const cm = Number(heightCmInput);
      if (Number.isFinite(cm) && cm > 0) {
        const totalIn = Math.round(cm / 2.54);
        setHeightFtInput(String(Math.floor(totalIn / 12)));
        setHeightInInput(String(totalIn % 12));
      }
    }
    setHeightUnit(next);
    setStep3Error(null);
  };

  // Validate Step 2
  const validateAndContinueStep2 = () => {
    const aRaw = Number(approachVertInput);
    const sRaw = Number(standingVertInput);
    const gRaw = Number(goalVertInput);
    if (!approachVertInput.trim() || !Number.isFinite(aRaw)) {
      setStep2Error("Enter your approach vertical jump.");
      return;
    }
    if (!standingVertInput.trim() || !Number.isFinite(sRaw)) {
      setStep2Error("Enter your standing vertical jump.");
      return;
    }
    const aCm = jumpUnit === "CM" ? aRaw : toCm(aRaw);
    const sCm = jumpUnit === "CM" ? sRaw : toCm(sRaw);
    if (sCm < 25 || sCm > 130 || aCm < 25 || aCm > 150) {
      setStep2Error("Enter realistic vertical measurements (25 to 150 cm / 10 to 59 in).");
      return;
    }
    if (aCm < sCm) {
      setStep2Error("Approach vertical jump should equal or exceed standing vertical jump.");
      return;
    }
    if (!goalVertInput.trim() || !Number.isFinite(gRaw) || gRaw <= 0) {
      setStep2Error("Enter your target vertical jump goal.");
      return;
    }
    setStep2Error(null);
    setStep(3);
    goTop();
  };

  // Validate Step 3
  const validateAndContinueStep3 = () => {
    const bwRaw = Number(bodyweightInput);
    const sqRaw = Number(squatMaxInput);
    const pcRaw = Number(powerCleanMaxInput);
    const yrsRaw = Number(trainingYearsInput);
    const ageRaw = Number(ageInput);

    if (!bodyweightInput.trim() || !Number.isFinite(bwRaw)) {
      setStep3Error("Enter your bodyweight.");
      return;
    }
    const bwCheckKg = weightUnit === "KG" ? bwRaw : bwRaw / 2.20462;
    if (bwCheckKg < 35 || bwCheckKg > 180) {
      setStep3Error("Enter a bodyweight between 35 and 180 kg.");
      return;
    }
    if (!squatMaxInput.trim() || !Number.isFinite(sqRaw) || sqRaw <= 0) {
      setStep3Error("Enter your deep back squat max (estimate if needed).");
      return;
    }
    if (!powerCleanMaxInput.trim() || !Number.isFinite(pcRaw) || pcRaw < 0) {
      setStep3Error("Enter your power clean max (or estimate).");
      return;
    }
    const hCmCheck =
      heightUnit === "CM"
        ? Number(heightCmInput)
        : (Number(heightFtInput) * 12 + Number(heightInInput)) * 2.54;
    if (!Number.isFinite(hCmCheck) || hCmCheck < 120 || hCmCheck > 230) {
      setStep3Error("Enter a height between 120 and 230 cm.");
      return;
    }
    if (!trainingYearsInput.trim() || !Number.isFinite(yrsRaw) || yrsRaw < 0 || yrsRaw > 40) {
      setStep3Error("Enter jump training years (0 or higher).");
      return;
    }
    if (!ageInput.trim() || !Number.isInteger(ageRaw) || ageRaw < MIN_ATHLETE_AGE || ageRaw > MAX_ATHLETE_AGE) {
      setStep3Error(`Enter an age between ${MIN_ATHLETE_AGE} and ${MAX_ATHLETE_AGE}.`);
      return;
    }

    setStep3Error(null);
    setStep(4);
    goTop();
  };

  // Normalized values for diagnosis math
  const approachVertCm = Math.max(25, jumpUnit === "CM" ? Number(approachVertInput) || 71 : toCm(Number(approachVertInput) || 28));
  const standingVertCm = Math.max(25, jumpUnit === "CM" ? Number(standingVertInput) || 58 : toCm(Number(standingVertInput) || 23));
  const goalVertCm = Math.max(approachVertCm, jumpUnit === "CM" ? Number(goalVertInput) || 89 : toCm(Number(goalVertInput) || 35));
  const approachVertIn = toIn(approachVertCm);
  const goalVertIn = toIn(goalVertCm);

  const bodyweightKg = Math.round((weightUnit === "KG" ? Number(bodyweightInput) || 72 : (Number(bodyweightInput) || 160) / 2.20462) * 10) / 10;
  const squatKg = Math.round((weightUnit === "KG" ? Number(squatMaxInput) || 105 : (Number(squatMaxInput) || 235) / 2.20462) * 10) / 10;
  const powerCleanKg = Math.round((weightUnit === "KG" ? Number(powerCleanMaxInput) || 70 : (Number(powerCleanMaxInput) || 155) / 2.20462) * 10) / 10;

  const heightCm =
    heightUnit === "CM"
      ? Math.round(Number(heightCmInput) || 178)
      : Math.round(((Number(heightFtInput) || 5) * 12 + (Number(heightInInput) || 10)) * 2.54);

  const compositePainScore = hasPain
    ? Math.min(10, Math.max(3, Math.round((deepSquatPain + halfSquatPain + boxDropPain + approachJumpPain) / 4)))
    : 0;

  const parsedRsi = !rsiSkipped && Number(rsiInput) > 0 ? Number(rsiInput) : null;

  const baseAnalysis = analyzeJumpDeficit({
    standingVertCm,
    approachVertCm,
    bodyweightKg,
    squatKg,
    powerCleanKg,
    trainingYears: Number(trainingYearsInput) || 0,
    rsi: parsedRsi,
    kneePainScore: compositePainScore,
  });

  const recommendedPainTrackId: PainTrackId = !hasPain
    ? "healthy"
    : painLocation === "achilles"
      ? "achilles"
      : "patellar";

  const activePainTrack = PAIN_TRACKS.find((t) => t.id === recommendedPainTrackId) ?? DEFAULT_PAIN_TRACK;
  const tendonStage = !hasPain
    ? null
    : approachJumpPain >= 6 || halfSquatPain >= 6
      ? "Stage 1: Heavy Isometrics"
      : "Stage 2: Tempo Strength + Controlled Plyos";

  const recommendedProgramId: ProgramId = baseAnalysis.recommendedProgramId;
  const recommendedCoachId: CoachId = hasPain
    ? painLocation === "achilles"
      ? "chen"
      : "flight"
    : baseAnalysis.recommendedCoachId;

  const recommendedProgram = getProgram(recommendedProgramId) ?? FLAGSHIP_PROGRAM;
  const recommendedCoach = getCoachById(recommendedCoachId);

  return (
    <div className="diag-page">
      <div className="diag-shell">
        <p className="diag-kicker">DEFICIT DIAGNOSIS</p>
        <div className="diag-progress-head">
          <span>Step {step} of 5</span>
          <span>{pct}%</span>
        </div>
        <div className="diag-progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="diag-progress-fill" style={{ width: `${pct}%` }} />
        </div>

        {/* STEP 1: TENDON PAIN SCREEN */}
        {step === 1 && painSubStep === "ask" && (
          <div className="diag-step">
            <h1 className="diag-title">First: do you have tendon pain?</h1>
            <p className="diag-copy">
              Answer a few questions and our model identifies what holds your vertical back and which 4-week phase fits your body.
            </p>
            <div className="diag-choice-stack">
              <button
                type="button"
                className="diag-choice-btn"
                onClick={() => {
                  setHasPain(true);
                  setPainSubStep("location");
                  goTop();
                }}
              >
                Yes, I have knee or Achilles tendon pain
              </button>
              <button
                type="button"
                className="diag-choice-btn"
                onClick={() => {
                  setHasPain(false);
                  setPainLocation(null);
                  setStep(2);
                  goTop();
                }}
              >
                No pain, take me to the deficit test
              </button>
            </div>
          </div>
        )}

        {step === 1 && painSubStep === "location" && (
          <div className="diag-step">
            <h1 className="diag-title">Which hurts more?</h1>
            <p className="diag-copy">
              Tendon pain limits your jump more than strength or technique. Fixing pain lifts braking inhibition first.
            </p>
            <div className="diag-choice-stack">
              <button
                type="button"
                className={`diag-choice-btn${painLocation === "knee" ? " is-selected" : ""}`}
                onClick={() => setPainLocation("knee")}
              >
                Knee (patellar tendon)
              </button>
              <button
                type="button"
                className={`diag-choice-btn${painLocation === "achilles" ? " is-selected" : ""}`}
                onClick={() => setPainLocation("achilles")}
              >
                Achilles (Achilles tendon)
              </button>
            </div>
            <button
              type="button"
              className={`diag-continue-btn${painLocation ? " is-ready" : ""}`}
              disabled={!painLocation}
              onClick={() => {
                setPainSubStep("deep_squat");
                goTop();
              }}
            >
              CONTINUE →
            </button>
            <button type="button" className="diag-back-link" onClick={() => setPainSubStep("ask")}>
              ← Back
            </button>
          </div>
        )}

        {step === 1 && painSubStep === "deep_squat" && (
          <div className="diag-step">
            <h1 className="diag-title">Rate the pain, 1 to 10.</h1>
            <div className="diag-card">
              <div className="diag-slider-block">
                <div className="diag-slider-head">
                  <div>
                    <strong>Deep bodyweight squat</strong>
                    <p className="diag-slider-sub">Check tendon soreness at the bottom of a full bodyweight squat.</p>
                  </div>
                  <span className="diag-pain-score is-accent">{deepSquatPain}/10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={deepSquatPain}
                  onChange={(e) => setDeepSquatPain(Number(e.target.value))}
                  className="diag-range"
                  aria-label="Deep bodyweight squat pain score"
                />
                <div className="diag-range-ends">
                  <span>Mild irritation (1)</span>
                  <span>Worst pain (10)</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              className="diag-continue-btn is-ready"
              onClick={() => {
                setPainSubStep("load_stage");
                goTop();
              }}
            >
              NEXT: FIND YOUR STARTING STAGE →
            </button>
            <button type="button" className="diag-back-link" onClick={() => setPainSubStep("location")}>
              ← Back
            </button>
          </div>
        )}

        {step === 1 && painSubStep === "load_stage" && (
          <div className="diag-step">
            <h1 className="diag-title">How much load can the tendon handle?</h1>
            <p className="diag-copy">
              Rate each movement from 1 to 10 to set your starting rehab stage.
            </p>
            <div className="diag-card diag-card--stack">
              <div className="diag-slider-block">
                <div className="diag-slider-head">
                  <strong>Weighted half squat</strong>
                  <span className="diag-pain-score is-accent">{halfSquatPain}/10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={halfSquatPain}
                  onChange={(e) => setHalfSquatPain(Number(e.target.value))}
                  className="diag-range"
                  aria-label="Weighted half squat pain"
                />
                <div className="diag-range-ends">
                  <span>Mild</span>
                  <span>Severe</span>
                </div>
              </div>
              <div className="diag-divider" />
              <div className="diag-slider-block">
                <div className="diag-slider-head">
                  <strong>Dropping from a box matching your vertical</strong>
                  <span className="diag-pain-score is-accent">{boxDropPain}/10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={boxDropPain}
                  onChange={(e) => setBoxDropPain(Number(e.target.value))}
                  className="diag-range"
                  aria-label="Box drop landing pain"
                />
                <div className="diag-range-ends">
                  <span>Mild</span>
                  <span>Severe</span>
                </div>
              </div>
              <div className="diag-divider" />
              <div className="diag-slider-block">
                <div className="diag-slider-head">
                  <strong>Max-effort approach jump</strong>
                  <span className="diag-pain-score is-accent">{approachJumpPain}/10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={1}
                  value={approachJumpPain}
                  onChange={(e) => setApproachJumpPain(Number(e.target.value))}
                  className="diag-range"
                  aria-label="Max-effort approach jump pain"
                />
                <div className="diag-range-ends">
                  <span>Mild</span>
                  <span>Severe</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              className="diag-continue-btn is-ready"
              onClick={() => {
                setStep(2);
                goTop();
              }}
            >
              NEXT: JUMP BENCHMARKS →
            </button>
            <button type="button" className="diag-back-link" onClick={() => setPainSubStep("deep_squat")}>
              ← Back
            </button>
          </div>
        )}

        {/* STEP 2: JUMP TESTING DATA */}
        {step === 2 && (
          <div className="diag-step">
            <h1 className="diag-title">Jump testing data.</h1>
            <p className="diag-copy">
              Enter your running approach vertical and standing vertical jump. Estimate if needed.
            </p>
            <div className="diag-unit-bar">
              <span>Jump units</span>
              <div className="diag-unit-pills">
                <button
                  type="button"
                  className={jumpUnit === "CM" ? "is-active" : ""}
                  onClick={() => switchJumpUnit("CM")}
                >
                  CM
                </button>
                <button
                  type="button"
                  className={jumpUnit === "IN" ? "is-active" : ""}
                  onClick={() => switchJumpUnit("IN")}
                >
                  IN
                </button>
              </div>
            </div>

            <div className="diag-card diag-card--stack">
              <div className="diag-field">
                <div className="diag-field-head">
                  <label htmlFor="diag-approach-vert">Max approach vertical jump</label>
                  <span>{jumpUnit.toLowerCase()}</span>
                </div>
                <input
                  id="diag-approach-vert"
                  type="number"
                  inputMode="decimal"
                  placeholder={jumpUnit === "CM" ? "71" : "28"}
                  value={approachVertInput}
                  onChange={(e) => {
                    setStep2Error(null);
                    setApproachVertInput(e.target.value);
                  }}
                />
                <small>With a running approach off one or two feet.</small>
              </div>

              <div className="diag-field">
                <div className="diag-field-head">
                  <label htmlFor="diag-standing-vert">Standing vertical jump</label>
                  <span>{jumpUnit.toLowerCase()}</span>
                </div>
                <input
                  id="diag-standing-vert"
                  type="number"
                  inputMode="decimal"
                  placeholder={jumpUnit === "CM" ? "58" : "23"}
                  value={standingVertInput}
                  onChange={(e) => {
                    setStep2Error(null);
                    setStandingVertInput(e.target.value);
                  }}
                />
                <small>Two feet planted, countermovement, no approach steps.</small>
              </div>

              <div className="diag-field">
                <div className="diag-field-head">
                  <label htmlFor="diag-goal-vert">Target vertical goal</label>
                  <span>{jumpUnit.toLowerCase()}</span>
                </div>
                <input
                  id="diag-goal-vert"
                  type="number"
                  inputMode="decimal"
                  placeholder={jumpUnit === "CM" ? "89" : "35"}
                  value={goalVertInput}
                  onChange={(e) => {
                    setStep2Error(null);
                    setGoalVertInput(e.target.value);
                  }}
                />
              </div>
            </div>

            {step2Error && (
              <p className="field-error" role="alert" style={{ margin: 0 }}>
                {step2Error}
              </p>
            )}

            <button type="button" className="diag-continue-btn is-ready" onClick={validateAndContinueStep2}>
              CONTINUE →
            </button>
            <button
              type="button"
              className="diag-back-link"
              onClick={() => {
                setStep(1);
                setPainSubStep(hasPain ? "load_stage" : "ask");
                goTop();
              }}
            >
              ← Back
            </button>
          </div>
        )}

        {/* STEP 3: STRENGTH & ANTHROPOMETRICS */}
        {step === 3 && (
          <div className="diag-step">
            <h1 className="diag-title">How strong are you?</h1>
            <p className="diag-copy">One-rep maxes. Estimate if you do not test 1RM lifts.</p>

            <div className="diag-unit-bar">
              <span>Weight units</span>
              <div className="diag-unit-pills">
                <button
                  type="button"
                  className={weightUnit === "KG" ? "is-active" : ""}
                  onClick={() => switchWeightUnit("KG")}
                >
                  KG
                </button>
                <button
                  type="button"
                  className={weightUnit === "LB" ? "is-active" : ""}
                  onClick={() => switchWeightUnit("LB")}
                >
                  LB
                </button>
              </div>
            </div>

            <div className="diag-card diag-card--stack">
              <div className="diag-field">
                <div className="diag-field-head">
                  <label htmlFor="diag-bw">Bodyweight</label>
                  <span>{weightUnit.toLowerCase()}</span>
                </div>
                <input
                  id="diag-bw"
                  type="number"
                  inputMode="decimal"
                  value={bodyweightInput}
                  onChange={(e) => {
                    setStep3Error(null);
                    setBodyweightInput(e.target.value);
                  }}
                />
              </div>

              <div className="diag-field">
                <div className="diag-field-head">
                  <label htmlFor="diag-squat">Deep back squat max</label>
                  <span>{weightUnit.toLowerCase()}</span>
                </div>
                <input
                  id="diag-squat"
                  type="number"
                  inputMode="decimal"
                  value={squatMaxInput}
                  onChange={(e) => {
                    setStep3Error(null);
                    setSquatMaxInput(e.target.value);
                  }}
                />
                <small>Below parallel</small>
              </div>

              <div className="diag-field">
                <div className="diag-field-head">
                  <label htmlFor="diag-clean">Power clean max</label>
                  <span>{weightUnit.toLowerCase()}</span>
                </div>
                <input
                  id="diag-clean"
                  type="number"
                  inputMode="decimal"
                  value={powerCleanMaxInput}
                  onChange={(e) => {
                    setStep3Error(null);
                    setPowerCleanMaxInput(e.target.value);
                  }}
                />
              </div>

              <div className="diag-field">
                <div className="diag-field-head">
                  <label>Height</label>
                  <div className="diag-unit-pills">
                    <button
                      type="button"
                      className={heightUnit === "CM" ? "is-active" : ""}
                      onClick={() => switchHeightUnit("CM")}
                    >
                      CM
                    </button>
                    <button
                      type="button"
                      className={heightUnit === "FT_IN" ? "is-active" : ""}
                      onClick={() => switchHeightUnit("FT_IN")}
                    >
                      FT / IN
                    </button>
                  </div>
                </div>

                {heightUnit === "CM" ? (
                  <input
                    type="number"
                    inputMode="numeric"
                    placeholder="178"
                    aria-label="Height in centimeters"
                    value={heightCmInput}
                    onChange={(e) => {
                      setStep3Error(null);
                      setHeightCmInput(e.target.value);
                    }}
                  />
                ) : (
                  <div className="diag-height-split">
                    <div className="diag-input-unit-wrap">
                      <input
                        type="number"
                        inputMode="numeric"
                        placeholder="ft"
                        aria-label="Height in feet"
                        value={heightFtInput}
                        onChange={(e) => {
                          setStep3Error(null);
                          setHeightFtInput(e.target.value);
                        }}
                      />
                      <span>ft</span>
                    </div>
                    <div className="diag-input-unit-wrap">
                      <input
                        type="number"
                        inputMode="numeric"
                        placeholder="in"
                        aria-label="Height in inches"
                        value={heightInInput}
                        onChange={(e) => {
                          setStep3Error(null);
                          setHeightInInput(e.target.value);
                        }}
                      />
                      <span>in</span>
                    </div>
                  </div>
                )}
                <small>Taller and shorter athletes require different force ratios for the same vertical.</small>
              </div>

              <div className="diag-field">
                <div className="diag-field-head">
                  <label htmlFor="diag-years">Years of vertical jump training</label>
                  <span>years</span>
                </div>
                <input
                  id="diag-years"
                  type="number"
                  inputMode="decimal"
                  value={trainingYearsInput}
                  onChange={(e) => {
                    setStep3Error(null);
                    setTrainingYearsInput(e.target.value);
                  }}
                />
                <small>Put 0 if you are starting structured jump work now.</small>
              </div>

              <div className="diag-field">
                <div className="diag-field-head">
                  <label htmlFor="diag-age">Age</label>
                  <span>years</span>
                </div>
                  <input
                  id="diag-age"
                  type="number"
                  inputMode="numeric"
                  min={MIN_ATHLETE_AGE}
                  max={MAX_ATHLETE_AGE}
                  value={ageInput}
                  onChange={(e) => {
                    setStep3Error(null);
                    setAgeInput(e.target.value);
                  }}
                />
              </div>
            </div>

            {step3Error && (
              <p className="field-error" role="alert" style={{ margin: 0 }}>
                {step3Error}
              </p>
            )}

            <button type="button" className="diag-continue-btn is-ready" onClick={validateAndContinueStep3}>
              CONTINUE →
            </button>
            <button type="button" className="diag-back-link" onClick={() => setStep(2)}>
              ← Back
            </button>
          </div>
        )}

        {/* STEP 4: RSI */}
        {step === 4 && (
          <div className="diag-step">
            <h1 className="diag-title">Reactive strength index (optional).</h1>

            {!rsiSkipped ? (
              <>
                <div className="diag-card">
                  <div className="diag-field">
                    <div className="diag-field-head">
                      <label htmlFor="diag-rsi">RSI score</label>
                      <button
                        type="button"
                        className="diag-inline-link"
                        onClick={() => setShowRsiHelp((v) => !v)}
                      >
                        How do I measure RSI?
                      </button>
                    </div>
                    <input
                      id="diag-rsi"
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      placeholder="e.g. 2.25"
                      value={rsiInput}
                      onChange={(e) => setRsiInput(e.target.value)}
                    />

                    {showRsiHelp && (
                      <div className="diag-skipped-box" style={{ marginTop: "0.5rem" }}>
                        <p style={{ margin: "0 0 0.5rem" }}>
                          RSI equals jump height in meters divided by ground contact time in seconds during a drop jump. You can measure yours inside the FA Zone Jump Analyzer.
                        </p>
                        <button
                          type="button"
                          className="diag-inline-link is-accent"
                          onClick={() => go("measure")}
                        >
                          Open FA Zone Video Jump &amp; RSI Analyzer →
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  className="diag-secondary-block-btn"
                  onClick={() => setRsiSkipped(true)}
                >
                  Skip RSI measurement
                </button>
              </>
            ) : (
              <>
                <div className="diag-card">
                  <div className="diag-field">
                    <div className="diag-field-head">
                      <strong>RSI skipped</strong>
                    </div>
                    <div className="diag-skipped-box">
                      No problem. We compute your deficit from your approach, standing, squat, and power clean numbers, then verify elastic bounce during your North Caloocan evaluation or through a Messenger video review.
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="diag-secondary-block-btn"
                  onClick={() => setRsiSkipped(false)}
                >
                  Enter my RSI instead
                </button>
              </>
            )}

            <button
              type="button"
              className="diag-continue-btn is-ready"
              onClick={() => {
                setStep(5);
                goTop();
              }}
            >
              SEE MY DEFICIT DIAGNOSIS →
            </button>
            <button type="button" className="diag-back-link" onClick={() => setStep(3)}>
              ← Back
            </button>
          </div>
        )}

        {/* STEP 5: DEFICIT EVALUATION */}
        {step === 5 && (
          <div className="diag-step">
            <h1 className="diag-title">Your deficit diagnosis.</h1>
            <p className="diag-copy">
              Measured at {approachVertCm} cm ({approachVertIn} in) chasing {goalVertCm} cm ({goalVertIn} in) at {bodyweightKg} kg bodyweight.
            </p>

            <div className="diag-card diag-card--highlight">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
                <span className="diag-kicker" style={{ margin: 0 }}>
                  #1 LIMITING FACTOR · {formatOrdinal(baseAnalysis.percentileRank)} PERCENTILE
                </span>
                <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                  <span className="diag-badge">
                    Recommended Level: {baseAnalysis.recommendedTier.toUpperCase()}
                  </span>
                  <span className="diag-badge">
                    Prescribed Coach: {recommendedCoach.name}
                  </span>
                </div>
              </div>

              <h2 style={{ margin: "0.4rem 0 0.5rem", fontSize: "1.4rem", fontWeight: 700 }}>
                {hasPain && painLocation === "achilles"
                  ? "Primary Limiter: Achilles Tendon Pain Inhibition"
                  : baseAnalysis.headline}
              </h2>

              <p style={{ margin: "0 0 1rem", color: "var(--fa-text-secondary)", lineHeight: 1.6 }}>
                {baseAnalysis.diagnosis}
              </p>

              {tendonStage && (
                <div className="diag-skipped-box" style={{ marginBottom: "1rem", borderColor: "var(--fa-border-strong)" }}>
                  <strong style={{ display: "block", color: "var(--fa-white)", marginBottom: "0.25rem" }}>
                    Starting Tendon Rehab Stage: {tendonStage}
                  </strong>
                  <span>
                    Deep squat {deepSquatPain}/10 · Half squat {halfSquatPain}/10 · Box drop {boxDropPain}/10 · Approach jump {approachJumpPain}/10.
                  </span>
                </div>
              )}

              <div className="diag-prescription-box">
                <strong>Next 4 Weeks Action Plan</strong>
                <p>{baseAnalysis.prescription}</p>
              </div>

              <p
                className="muted"
                style={{
                  margin: "0.95rem 0 0",
                  fontSize: "0.78rem",
                  lineHeight: 1.5,
                  borderTop: "1px solid var(--fa-border)",
                  paddingTop: "0.75rem",
                }}
              >
                Coaching guidance notice: Soreness scores and tendon tracks support athletic load management and do not substitute for licensed medical diagnosis or physical therapy. Seek physician evaluation if you have acute injury or worsening pain.
              </p>
            </div>

            <div className="diag-card diag-card--stack">
              <strong style={{ fontSize: "1.02rem" }}>
                Your profile benchmarks
              </strong>

              <div className="deficit-meter">
                <div className="deficit-meter__head">
                  <span>Approach vs. standing gain (+{baseAnalysis.metrics.approachGapCm} cm / +{baseAnalysis.metrics.approachGapIn} in)</span>
                  <strong>Target: +15.2 cm · {baseAnalysis.metrics.techniqueScore}%</strong>
                </div>
                <div className="deficit-meter__bar">
                  <i style={{ width: `${baseAnalysis.metrics.techniqueScore}%` }} />
                </div>
              </div>

              <div className="deficit-meter">
                <div className="deficit-meter__head">
                  <span>Deep back squat ratio ({baseAnalysis.metrics.strengthRatio}x bodyweight)</span>
                  <strong>Target: 1.90x BW · {baseAnalysis.metrics.strengthScore}%</strong>
                </div>
                <div className="deficit-meter__bar">
                  <i style={{ width: `${baseAnalysis.metrics.strengthScore}%` }} />
                </div>
              </div>

              <div className="deficit-meter">
                <div className="deficit-meter__head">
                  <span>
                    Reactive elasticity &amp; clean ({baseAnalysis.metrics.powerCleanRatio}x BW
                    {parsedRsi !== null ? ` · RSI ${parsedRsi.toFixed(2)}` : " · RSI estimated"})
                  </span>
                  <strong>{baseAnalysis.metrics.elasticityScore}%</strong>
                </div>
                <div className="deficit-meter__bar">
                  <i style={{ width: `${baseAnalysis.metrics.elasticityScore}%` }} />
                </div>
              </div>

              <div className="deficit-meter">
                <div className="deficit-meter__head">
                  <span>Tendon readiness ({activePainTrack.name})</span>
                  <strong>{baseAnalysis.metrics.tendonHealthScore}%</strong>
                </div>
                <div className={`deficit-meter__bar${hasPain ? " deficit-meter__bar--warn" : ""}`}>
                  <i style={{ width: `${baseAnalysis.metrics.tendonHealthScore}%` }} />
                </div>
              </div>
            </div>

            <button
              type="button"
              className="diag-continue-btn is-ready"
              onClick={() =>
                book(recommendedProgram.id, recommendedCoach.id, {
                  height: String(heightCm),
                  weight: String(Math.round(bodyweightKg)),
                  age: ageInput.trim() || "20",
                  standingReach: String(Math.round(heightCm * 1.31)),
                  currentVertical: String(approachVertIn),
                })
              }
            >
              START {recommendedProgram.name.toUpperCase()} ({peso(recommendedProgram.price)}) →
            </button>

            <a
              className="diag-secondary-block-btn"
              href={MESSENGER_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: "none", display: "flex", alignItems: "center", justifyContent: "center" }}
            >
              Ask a coach on Messenger about these numbers
            </a>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.75rem" }}>
              <button
                type="button"
                className="diag-back-link"
                onClick={() => {
                  setStep(4);
                  goTop();
                }}
              >
                ← Back to Step 4
              </button>
              <button
                type="button"
                className="diag-back-link"
                onClick={() => {
                  setStep(1);
                  setPainSubStep("ask");
                  goTop();
                }}
              >
                Restart test
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
