import { useEffect, useRef, useState } from "react";
import type { MotionPattern } from "../data/exercises";
import { deleteMediaBlobById, getMediaBlobById, saveMediaBlobLocal } from "../db/fazoneDb";
import { Icon } from "./Icons";

interface PoseFrame {
  hipX: number;
  hipY: number;
  kneeFlexDeg: number;
  hipHingeDeg: number;
  ankleLift: number;
  armDeg: number;
  phase: "Eccentric" | "Amortization" | "Drive" | "Flight" | "Hold";
  forceRatio: number;
}

function interpolatePose(pattern: MotionPattern, t: number): PoseFrame {
  // t cycles seamlessly from 0 -> 1
  const wave = Math.sin(t * Math.PI * 2);
  const pulse = (1 - Math.cos(t * Math.PI * 2)) * 0.5;

  if (pattern === "cmj_jump" || pattern === "depth_drop") {
    if (t < 0.28) {
      const k = t / 0.28;
      return {
        hipX: 110,
        hipY: 118 + k * 28,
        kneeFlexDeg: 165 - k * 62,
        hipHingeDeg: 170 - k * 48,
        ankleLift: 0,
        armDeg: -20 - k * 95,
        phase: "Eccentric",
        forceRatio: 0.4 + k * 0.3,
      };
    }
    if (t < 0.42) {
      return {
        hipX: 110,
        hipY: 146,
        kneeFlexDeg: 103,
        hipHingeDeg: 122,
        ankleLift: 0,
        armDeg: -115,
        phase: "Amortization",
        forceRatio: 0.95,
      };
    }
    if (t < 0.62) {
      const k = (t - 0.42) / 0.2;
      return {
        hipX: 110,
        hipY: 146 - k * 56,
        kneeFlexDeg: 103 + k * 72,
        hipHingeDeg: 122 + k * 55,
        ankleLift: k * 24,
        armDeg: -115 + k * 255,
        phase: "Drive",
        forceRatio: 1,
      };
    }
    if (t < 0.85) {
      const air = Math.sin(((t - 0.62) / 0.23) * Math.PI);
      return {
        hipX: 110,
        hipY: 90 - air * 18,
        kneeFlexDeg: 174,
        hipHingeDeg: 177,
        ankleLift: 28 + air * 22,
        armDeg: 142,
        phase: "Flight",
        forceRatio: 0.15,
      };
    }
    const land = (t - 0.85) / 0.15;
    return {
      hipX: 110,
      hipY: 110 + land * 10,
      kneeFlexDeg: 168 - land * 14,
      hipHingeDeg: 172 - land * 8,
      ankleLift: (1 - land) * 12,
      armDeg: 40 - land * 50,
      phase: "Eccentric",
      forceRatio: 0.65,
    };
  }

  if (pattern === "pogo_hop") {
    const hop = Math.max(0, Math.sin(t * Math.PI * 2));
    const onGround = hop < 0.12;
    return {
      hipX: 110,
      hipY: 114 - hop * 28,
      kneeFlexDeg: onGround ? 152 : 172,
      hipHingeDeg: 172,
      ankleLift: hop * 34,
      armDeg: onGround ? -15 : 22,
      phase: onGround ? "Amortization" : "Flight",
      forceRatio: onGround ? 0.92 : 0.25,
    };
  }

  if (pattern === "spanish_iso") {
    return {
      hipX: 98,
      hipY: 148 + wave * 2,
      kneeFlexDeg: 95,
      hipHingeDeg: 132,
      ankleLift: 0,
      armDeg: 45,
      phase: "Hold",
      forceRatio: 0.78,
    };
  }

  if (pattern === "calf_raise") {
    return {
      hipX: 110,
      hipY: 114 - pulse * 14,
      kneeFlexDeg: 173,
      hipHingeDeg: 176,
      ankleLift: pulse * 14,
      armDeg: -10,
      phase: pulse > 0.55 ? "Drive" : "Eccentric",
      forceRatio: 0.4 + pulse * 0.55,
    };
  }

  if (pattern === "rdl_hinge" || pattern === "hip_airplane") {
    return {
      hipX: 102 - pulse * 10,
      hipY: 118 + pulse * 12,
      kneeFlexDeg: 160 - pulse * 12,
      hipHingeDeg: 170 - pulse * 68,
      ankleLift: 0,
      armDeg: -25 - pulse * 45,
      phase: pulse > 0.6 ? "Drive" : "Eccentric",
      forceRatio: 0.45 + pulse * 0.45,
    };
  }

  if (pattern === "lunge_bound" || pattern === "sprint_bound" || pattern === "split_squat") {
    return {
      hipX: 110 + (pattern === "split_squat" ? 0 : wave * 12),
      hipY: 120 + (1 - pulse) * 20,
      kneeFlexDeg: 108 + pulse * 52,
      hipHingeDeg: 135 + pulse * 30,
      ankleLift: pattern === "split_squat" ? 0 : pulse * 16,
      armDeg: wave * 58,
      phase: pulse > 0.55 ? "Drive" : "Eccentric",
      forceRatio: 0.5 + pulse * 0.45,
    };
  }

  if (pattern === "core_brace") {
    return {
      hipX: 110,
      hipY: 158,
      kneeFlexDeg: 122 + pulse * 35,
      hipHingeDeg: 115 + pulse * 38,
      ankleLift: 24 + pulse * 10,
      armDeg: 100 + pulse * 35,
      phase: "Hold",
      forceRatio: 0.65,
    };
  }

  // Default squat_drive
  return {
    hipX: 110,
    hipY: 116 + (1 - pulse) * 32,
    kneeFlexDeg: 102 + pulse * 70,
    hipHingeDeg: 122 + pulse * 52,
    ankleLift: 0,
    armDeg: 45 + pulse * 20,
    phase: pulse > 0.55 ? "Drive" : "Eccentric",
    forceRatio: 0.5 + pulse * 0.48,
  };
}

export default function ExerciseMotionPlayer({
  exerciseId,
  title,
  pattern,
  profileId,
}: {
  exerciseId: string;
  title: string;
  pattern: MotionPattern;
  profileId: string;
}) {
  const [playing, setPlaying] = useState(true);
  const [slowMo, setSlowMo] = useState(false);
  const [phaseTick, setPhaseTick] = useState(0);
  const [viewMode, setViewMode] = useState<"vector" | "clip">("vector");
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [clipHint, setClipHint] = useState<string | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastMsRef = useRef<number>(0);

  const clipKey = `exclip-${profileId}-${exerciseId}`;

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    getMediaBlobById(clipKey)
      .then((rec) => {
        if (!active) return;
        if (rec?.blob) {
          objectUrl = URL.createObjectURL(rec.blob);
          setClipUrl(objectUrl);
        } else {
          setClipUrl(null);
          setViewMode("vector");
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [clipKey]);

  useEffect(() => {
    if (!playing || viewMode !== "vector") return;
    lastMsRef.current = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.08, (now - lastMsRef.current) / 1000);
      lastMsRef.current = now;
      const speed = slowMo ? 0.24 : 0.48;
      setPhaseTick((prev) => (prev + dt * speed) % 1);
      rafRef.current = window.requestAnimationFrame(step);
    };

    rafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [playing, slowMo, viewMode]);

  const handleAttachVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 45 * 1024 * 1024) {
      setClipHint("Keep local clip under 45 MB for fast offline playback.");
      return;
    }
    await saveMediaBlobLocal({
      id: clipKey,
      profileId,
      kind: "exercise_video",
      label: title,
      exerciseId,
      mimeType: file.type || "video/mp4",
      blob: file,
      createdAt: new Date().toISOString(),
    });
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    const nextUrl = URL.createObjectURL(file);
    setClipUrl(nextUrl);
    setViewMode("clip");
    setClipHint("Saved offline inside device clip vault.");
  };

  const handleRemoveClip = async () => {
    await deleteMediaBlobById(clipKey);
    if (clipUrl) URL.revokeObjectURL(clipUrl);
    setClipUrl(null);
    setViewMode("vector");
    setClipHint(null);
  };

  const pose = interpolatePose(pattern, phaseTick);
  const floorY = 192;
  const footY = floorY - pose.ankleLift;
  const thighLen = 36;
  const shinLen = 35;

  const kneeAngleRad = ((180 - pose.kneeFlexDeg) * Math.PI) / 180;
  const hipX = pose.hipX;
  const hipY = Math.min(footY - 26, pose.hipY);
  const kneeX = hipX + Math.sin(kneeAngleRad * 0.65) * thighLen;
  const kneeY = hipY + Math.cos(kneeAngleRad * 0.65) * thighLen;
  const ankleX = hipX - 4;
  const ankleY = Math.min(footY, kneeY + shinLen);

  const trunkRad = ((180 - pose.hipHingeDeg) * Math.PI) / 180;
  const shoulderX = hipX + Math.sin(trunkRad) * 44;
  const shoulderY = hipY - Math.cos(trunkRad) * 44;
  const headX = shoulderX + Math.sin(trunkRad * 0.5) * 14;
  const headY = shoulderY - 14;

  const armRad = (pose.armDeg * Math.PI) / 180;
  const handX = shoulderX + Math.sin(armRad) * 34;
  const handY = shoulderY + Math.cos(armRad) * 34;

  const phaseColor =
    pose.phase === "Drive" || pose.phase === "Flight"
      ? "#22c55e"
      : pose.phase === "Amortization"
        ? "#f59e0b"
        : "#60a5fa";

  return (
    <div className="motion-player">
      <div className="motion-player__head">
        <div>
          <strong className="motion-player__title">{title}</strong>
          <span className="muted" style={{ display: "block", fontSize: "0.78rem" }}>
            {viewMode === "clip" ? "Your Offline Clip" : "60fps Biomechanical Loop"}
          </span>
        </div>
        {clipUrl && (
          <div className="motion-player__tabs">
            <button
              type="button"
              className={`mini-pill ${viewMode === "vector" ? "is-active" : ""}`}
              onClick={() => setViewMode("vector")}
            >
              Motion Loop
            </button>
            <button
              type="button"
              className={`mini-pill ${viewMode === "clip" ? "is-active" : ""}`}
              onClick={() => setViewMode("clip")}
            >
              My Video
            </button>
          </div>
        )}
      </div>

      {viewMode === "clip" && clipUrl ? (
        <div className="motion-player__video-wrap">
          <video src={clipUrl} controls playsInline loop muted className="motion-player__video" />
          <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={handleRemoveClip}>
            Remove local clip
          </button>
        </div>
      ) : (
        <div className="motion-player__canvas">
          <svg
            viewBox="0 0 240 220"
            className="motion-player__svg"
            role="img"
            aria-label={`Animated jump mechanics guide for ${title}`}
          >
            <defs>
              <linearGradient id="forceGrad" x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor="#22c55e" stopOpacity="0.1" />
                <stop offset="100%" stopColor="#22c55e" stopOpacity="0.95" />
              </linearGradient>
            </defs>

            {/* Court Calibration Grid */}
            <g stroke="rgba(255,255,255,0.06)" strokeWidth="1">
              <line x1="20" y1="52" x2="220" y2="52" />
              <line x1="20" y1="98" x2="220" y2="98" />
              <line x1="20" y1="145" x2="220" y2="145" />
              <line x1="65" y1="24" x2="65" y2="195" />
              <line x1="155" y1="24" x2="155" y2="195" />
            </g>

            {/* Ground Force Plate */}
            <line x1="28" y1={floorY} x2="212" y2={floorY} stroke="rgba(255,255,255,0.22)" strokeWidth="2" strokeLinecap="round" />
            <rect
              x="86"
              y={floorY - 3}
              width="48"
              height="6"
              rx="3"
              fill={phaseColor}
              opacity={0.35 + pose.forceRatio * 0.55}
            />

            {/* Vertical Force Vector Bar */}
            <g transform="translate(196, 188)">
              <rect x="0" y="-110" width="8" height="110" rx="4" fill="rgba(255,255,255,0.07)" />
              <rect
                x="0"
                y={-Math.round(pose.forceRatio * 110)}
                width="8"
                height={Math.round(pose.forceRatio * 110)}
                rx="4"
                fill="url(#forceGrad)"
              />
              <text x="4" y="14" textAnchor="middle" fill="#9ba399" fontSize="8" fontFamily="monospace">
                GRF
              </text>
            </g>

            {/* Skeleton Segments */}
            {pattern === "core_brace" ? (
              <g stroke="#e6eee4" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none">
                <line x1="62" y1="168" x2="112" y2="168" />
                <line x1="112" y1="168" x2={138} y2={145 - pose.ankleLift * 0.3} />
                <line x1="138" y1={145 - pose.ankleLift * 0.3} x2={166} y2={150 - pose.ankleLift * 0.4} />
                <line x1="68" y1="166" x2={52} y2={136} />
                <circle cx="52" cy="158" r="10" fill="#181b17" stroke="#22c55e" strokeWidth="2.5" />
              </g>
            ) : (
              <g strokeLinecap="round" strokeLinejoin="round" fill="none">
                {/* Back Shadow Leg */}
                <polyline
                  points={`${hipX - 4},${hipY + 2} ${kneeX - 5},${kneeY + 2} ${ankleX - 6},${ankleY}`}
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="5"
                />
                {/* Primary Drive Leg */}
                <polyline
                  points={`${hipX},${hipY} ${kneeX},${kneeY} ${ankleX},${ankleY}`}
                  stroke="#f4f8f3"
                  strokeWidth="6.5"
                />
                {/* Foot */}
                <line x1={ankleX - 2} y1={ankleY} x2={ankleX + 16} y2={ankleY} stroke="#f4f8f3" strokeWidth="5.5" />

                {/* Torso */}
                <line x1={hipX} y1={hipY} x2={shoulderX} y2={shoulderY} stroke="#f4f8f3" strokeWidth="7" />

                {/* Arm Whip */}
                <line x1={shoulderX} y1={shoulderY} x2={handX} y2={handY} stroke={phaseColor} strokeWidth="4.5" />
                <circle cx={handX} cy={handY} r="3.5" fill={phaseColor} />

                {/* Head */}
                <circle cx={headX} cy={headY} r="10.5" fill="#151814" stroke="#f4f8f3" strokeWidth="2.5" />

                {/* Active Joint Nodes */}
                <circle cx={hipX} cy={hipY} r="4.5" fill="#22c55e" />
                <circle cx={kneeX} cy={kneeY} r="4.5" fill={phaseColor} />
                <circle cx={ankleX} cy={ankleY} r="4" fill="#22c55e" />
              </g>
            )}

            {/* Telemetry Readout Inside Frame */}
            <g fontFamily="JetBrains Mono, monospace">
              <rect x="14" y="14" width="110" height="22" rx="11" fill="rgba(20,23,18,0.88)" stroke="rgba(255,255,255,0.12)" />
              <circle cx="26" cy="25" r="3.5" fill={phaseColor} />
              <text x="35" y="28" fill="#f4f7f2" fontSize="9.5" fontWeight="700">
                {pose.phase.toUpperCase()}
              </text>

              <text x="14" y="54" fill="#9ba399" fontSize="9">
                KNEE: {Math.round(pose.kneeFlexDeg)} deg
              </text>
              <text x="14" y="68" fill="#9ba399" fontSize="9">
                HIP : {Math.round(pose.hipHingeDeg)} deg
              </text>
            </g>
          </svg>
        </div>
      )}

      <div className="motion-player__controls">
        {viewMode === "vector" && (
          <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
            <button
              type="button"
              className="mini-pill"
              onClick={() => setPlaying((p) => !p)}
            >
              <Icon name={playing ? "pause" : "play"} size={14} />
              {playing ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              className={`mini-pill ${slowMo ? "is-active" : ""}`}
              onClick={() => setSlowMo((s) => !s)}
            >
              0.5x Slow
            </button>
          </div>
        )}

        <label className="mini-pill" style={{ cursor: "pointer" }}>
          <Icon name="video" size={14} />
          {clipUrl ? "Replace Form Clip" : "Add Form Clip"}
          <input
            type="file"
            accept="video/*"
            onChange={handleAttachVideo}
            style={{ display: "none" }}
          />
        </label>
      </div>
      {clipHint && <p className="muted" style={{ margin: 0, fontSize: "0.75rem" }}>{clipHint}</p>}
    </div>
  );
}
