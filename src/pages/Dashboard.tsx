import { useEffect, useState } from "react";
import { BOOKING_CODE_REGEX } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import TurnstileWidget from "../components/TurnstileWidget";
import { COACHES, type CoachId, getCoachById, MESSENGER_URL } from "../config";
import {
  type BookingState,
  DEFAULT_PAIN_TRACK,
  DEFAULT_PROGRAM_PHASE,
  fromISO,
  getPayMethodLabel,
  getProgram,
  isCourtRentalMode,
  JUMP_CURRICULUM,
  PAIN_TRACKS,
  peso,
  toCm,
} from "../data";
import {
  fetchHealthStatus,
  portalApiCall,
  type JumpLogRecord,
  type PortalDataResponse,
  type PortalOtpRequestResponse,
} from "../lib/api";
import type { Route } from "../router";
import {
  clearOwnSessionTicket,
  setPreviewPain,
  togglePreviewDrill,
  useSessionStore,
} from "../store";

type PortalTab = "program" | "pain" | "logs" | "videos";

function formatBookingStatusLabel(status: string): string {
  switch (status) {
    case "PENDING_VERIFICATION":
      return "Pending payment verification";
    case "PENDING_PAYMENT":
      return "Awaiting PayMongo checkout";
    case "PAID_CONFIRMED":
      return "Paid & confirmed";
    case "CASH_HOLD":
      return "Cash hold (front desk)";
    case "CHECKED_IN":
      return "Checked in";
    case "CANCELLED":
      return "Cancelled";
    case "EXPIRED":
      return "Expired hold";
    default:
      return status.replace(/_/g, " ");
  }
}

const PHASE_TAB_LABELS: Record<string, string> = {
  "phase-1": "Phase 1: Weeks 1-2 tendon stiffness & landing",
  "phase-2": "Phase 2: Weeks 3-5 max force & approach",
  "phase-3": "Phase 3: Weeks 6-8 peak bounce & rim finishes",
};

function ProgressChart({ logs }: { logs: JumpLogRecord[] }) {
  const [active, setActive] = useState(Math.max(0, logs.length - 1));

  useEffect(() => {
    setActive(Math.max(0, logs.length - 1));
  }, [logs.length]);

  if (logs.length === 0) {
    return (
      <div
        style={{
          padding: "1.25rem",
          borderRadius: "0.5rem",
          background: "var(--fa-black)",
          border: "1px solid var(--fa-border)",
          color: "var(--fa-text-secondary)",
          fontSize: "0.9rem",
        }}
      >
        Log your first jump measurement on the right to plot your progression curve.
      </div>
    );
  }

  const clampedActive = Math.min(active, logs.length - 1);
  const cur = logs[clampedActive] ?? logs[logs.length - 1]!;

  const W = 560;
  const H = 220;
  const pad = { l: 44, r: 22, t: 20, b: 34 };

  const values = logs.map((l) => l.verticalInches);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const min = Math.floor(Math.min(rawMin - 1.5, 20));
  const max = Math.ceil(Math.max(rawMax + 1.5, 36));
  const range = Math.max(2, max - min);

  const x = (i: number) =>
    logs.length === 1 ? W / 2 : pad.l + (i * (W - pad.l - pad.r)) / (logs.length - 1);
  const y = (v: number) => pad.t + ((max - v) * (H - pad.t - pad.b)) / range;

  const firstVert = logs[0]?.verticalInches ?? cur.verticalInches;
  const lastLog = logs[logs.length - 1] ?? cur;
  const line =
    logs.length === 1
      ? `M${pad.l},${y(firstVert)} L${W - pad.r},${y(firstVert)}`
      : logs.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.verticalInches)}`).join(" ");

  const area =
    logs.length === 1
      ? `${line} L${W - pad.r},${H - pad.b} L${pad.l},${H - pad.b} Z`
      : `${line} L${x(logs.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`;

  const gridSteps = 5;
  const gridTicks = Array.from({ length: gridSteps }, (_, idx) =>
    Math.round(min + (idx * range) / (gridSteps - 1))
  );

  const curCm = toCm(cur.verticalInches).toFixed(1);
  const maxTouchCm = Math.round(cur.standingReachCm + Number(curCm));
  const curCoach = getCoachById(cur.coachId);

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: "0.75rem",
        }}
      >
        <div>
          <strong style={{ fontSize: "1.05rem", color: "var(--fa-white)" }}>
            {cur.weekLabel} · {cur.recordedDate}
          </strong>
          <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.84rem" }}>
            Reach {cur.standingReachCm} cm · Max touch {maxTouchCm} cm · {cur.coachVerified ? `Verified by ${curCoach.name}` : `Self-logged (${curCoach.name})`}
          </p>
        </div>
        <div
          style={{
            fontFamily: "var(--fa-mono)",
            fontSize: "1.45rem",
            fontWeight: 700,
            color: "var(--fa-green)",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {curCm} cm ({cur.verticalInches.toFixed(1)} in)
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Vertical jump progress chart"
        style={{ width: "100%", height: "auto", overflow: "visible" }}
      >
        <defs>
          <linearGradient id="fa-chart-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22c55e" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridTicks.map((v) => (
          <g key={v}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y(v)}
              y2={y(v)}
              stroke="rgba(255, 255, 255, 0.08)"
              strokeDasharray="3 4"
            />
            <text
              x={pad.l - 10}
              y={y(v) + 4}
              textAnchor="end"
              fill="#8f8d85"
              fontSize="11"
              fontFamily="JetBrains Mono, monospace"
            >
              {Math.round(toCm(v))}cm
            </text>
          </g>
        ))}

        <path d={area} fill="url(#fa-chart-area)" />
        <path d={line} fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />

        {logs.map((p, i) => {
          const isCurrent = i === clampedActive;
          const cx = x(i);
          const cy = y(p.verticalInches);
          return (
            <g
              key={p.id}
              onClick={() => setActive(i)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setActive(i);
                }
              }}
              style={{ cursor: "pointer" }}
              role="button"
              tabIndex={0}
              aria-label={`${p.weekLabel}: ${toCm(p.verticalInches)} cm (${p.verticalInches} inches)`}
            >
              <circle cx={cx} cy={cy} r={14} fill="transparent" />
              <circle
                cx={cx}
                cy={cy}
                r={isCurrent ? 6 : 4}
                fill={isCurrent ? "#22c55e" : "#181a17"}
                stroke="#22c55e"
                strokeWidth="2"
              />
              <text
                x={cx}
                y={H - 8}
                textAnchor="middle"
                fill={isCurrent ? "#f5f5f4" : "#8f8d85"}
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {p.weekLabel}
              </text>
            </g>
          );
        })}
      </svg>

      {cur.coachNote && (
        <div
          style={{
            padding: "0.85rem 1rem",
            borderRadius: "0.5rem",
            background: "var(--fa-black)",
            border: "1px solid var(--fa-border)",
            fontSize: "0.86rem",
            color: "var(--fa-text-secondary)",
            lineHeight: 1.5,
          }}
        >
          <strong style={{ color: "var(--fa-white)" }}>{curCoach.name}:</strong> {cur.coachNote}
        </div>
      )}

      {lastLog.id === cur.id && logs.length > 1 && (
        <span style={{ fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>
          Latest checkpoint selected. Click any week dot above to compare earlier tests.
        </span>
      )}
    </div>
  );
}

export default function Dashboard({
  booking,
  go,
  onPortalSignOut,
}: {
  booking?: BookingState;
  go: (r: Route, q?: string) => void;
  onPortalSignOut?: () => void;
}) {
  const {
    completedDrills: previewDrills,
    morningPainScore: previewPain,
    activePainTrackId: previewTrack,
    lastTicket,
  } = useSessionStore();

  const [authMode, setAuthMode] = useState<"otp" | "credentials">("credentials");
  const [formStartedAt] = useState(() => Date.now());
  const [honeypot, setHoneypot] = useState("");
  const [ticketInput, setTicketInput] = useState(
    booking?.bookingNumber || lastTicket?.bookingNumber || ""
  );
  const [emailInput, setEmailInput] = useState(booking?.athlete.email || "");
  const [phoneInput, setPhoneInput] = useState(booking?.athlete.phone || "");
  const [otpInput, setOtpInput] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [portalData, setPortalData] = useState<PortalDataResponse | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [portalActionError, setPortalActionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [portalTab, setPortalTab] = useState<PortalTab>("program");
  const [selectedPhaseId, setSelectedPhaseId] = useState<string>(DEFAULT_PROGRAM_PHASE.id);

  // Jump log form state (authenticated mode)
  const [newVertCm, setNewVertCm] = useState("72.0");
  const [newReachCm, setNewReachCm] = useState("233");
  const [logCoachId, setLogCoachId] = useState<CoachId>("flight");
  const [newNote, setNewNote] = useState("");
  const [logSavedBanner, setLogSavedBanner] = useState<string | null>(null);

  // Video breakdown form state (authenticated mode)
  const [clipTitle, setClipTitle] = useState("");
  const [videoUrlOrNote, setVideoUrlOrNote] = useState("");
  const [videoCoachId, setVideoCoachId] = useState<CoachId>("ralph");
  const [videoSavedBanner, setVideoSavedBanner] = useState<string | null>(null);

  const applyPortalSessionData = (res: PortalDataResponse) => {
    if (res.authMode) setAuthMode(res.authMode);
    setPortalData(res);
    setPortalActionError(null);
    setNewReachCm(String(res.booking.standingReachCm || 233));
    setNewVertCm(String(Math.max(50, Math.round(toCm(res.booking.currentVerticalIn || 28)))));
    setLogCoachId(res.booking.coachId);
    setVideoCoachId(res.booking.coachId);
  };

  // Discover active portal auth mode & restore HttpOnly portal cookie session if signed in
  useEffect(() => {
    let cancelled = false;
    fetchHealthStatus()
      .then((health) => {
        if (!cancelled && health?.portalAuthMode) {
          setAuthMode(health.portalAuthMode);
        }
      })
      .catch(() => {});

    portalApiCall<{ authenticated?: boolean } & Partial<PortalDataResponse>>({ action: "session" })
      .then((res) => {
        if (!cancelled && res?.authMode) setAuthMode(res.authMode);
        if (!cancelled && res?.booking) {
          applyPortalSessionData(res as PortalDataResponse);
        }
      })
      .catch(() => {
        // Unsigned browser stays in preview/sign-in state
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const t = window.setTimeout(() => setResendCooldownSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldownSec]);

  const handleRequestOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLookupError(null);
    setOtpNotice(null);
    const code = ticketInput.trim().toUpperCase();
    const email = emailInput.trim().toLowerCase();
    if (!BOOKING_CODE_REGEX.test(code) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setLookupError("Enter your FAZ ticket code and the email address used at checkout.");
      return;
    }
    setLoading(true);
    try {
      const res = await portalApiCall<PortalOtpRequestResponse>({
        action: "request_otp",
        bookingNumber: code,
        email,
        _hp: honeypot,
        _startedAt: formStartedAt,
        turnstileToken,
      });
      if (res.authMode) setAuthMode(res.authMode);
      setOtpSent(true);
      setResendCooldownSec(60);
      setOtpNotice(res.message);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Could not send verification code.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    const code = ticketInput.trim().toUpperCase();
    const email = emailInput.trim().toLowerCase();
    const otpCode = otpInput.replace(/\D/g, "");
    if (!BOOKING_CODE_REGEX.test(code) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || otpCode.length !== 6) {
      setLookupError("Enter your ticket code, registered email, and 6-digit verification code.");
      return;
    }
    setLoading(true);
    try {
      const res = await portalApiCall({
        action: "verify_otp",
        bookingNumber: code,
        email,
        otpCode,
      });
      setOtpInput("");
      setOtpSent(false);
      setOtpNotice(null);
      applyPortalSessionData(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Invalid or expired verification code.");
    } finally {
      setLoading(false);
    }
  };

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    const code = ticketInput.trim().toUpperCase();
    const email = emailInput.trim().toLowerCase();
    const fullPhone = phoneInput.trim();
    const phoneDigits = fullPhone.replace(/\D/g, "");
    if (!BOOKING_CODE_REGEX.test(code) || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || phoneDigits.length < 10) {
      setLookupError("Enter your ticket code, registered email, and full 11-digit Philippine mobile number.");
      return;
    }
    setLoading(true);
    try {
      const res = await portalApiCall({
        action: "lookup",
        bookingNumber: code,
        email,
        fullPhone,
        _hp: honeypot,
        _startedAt: formStartedAt,
        turnstileToken,
      });
      applyPortalSessionData(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Could not verify ticket credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignOutPortal = async () => {
    await portalApiCall({ action: "logout" }).catch(() => {});
    clearOwnSessionTicket();
    setPortalData(null);
    setTicketInput("");
    setEmailInput("");
    setPhoneInput("");
    setOtpInput("");
    setOtpSent(false);
    setOtpNotice(null);
    setLookupError(null);
    setPortalActionError(null);
    onPortalSignOut?.();
  };

  const isUnlocked = Boolean(portalData);
  const isPaidEntitled = portalData
    ? (portalData.portalEntitled ??
      (portalData.booking.status === "PAID_CONFIRMED" || portalData.booking.status === "CHECKED_IN"))
    : false;
  const unlockedProgram = getProgram(portalData?.booking.programId ?? null);
  const isRentalPass = isCourtRentalMode(unlockedProgram?.mode);
  const completedDrills = portalData ? portalData.booking.completedDrills : previewDrills;
  const morningPainScore = portalData ? portalData.booking.morningPainScore : previewPain;
  const activePainTrackId = portalData ? portalData.booking.activePainTrackId : previewTrack;
  const logs = portalData ? portalData.jumpLogs : [];
  const videos = portalData ? portalData.videoSubmissions : [];

  const baselineVertIn =
    logs[0]?.verticalInches ?? portalData?.booking.baselineVerticalIn ?? 0;
  const currentVertIn =
    logs[logs.length - 1]?.verticalInches ?? portalData?.booking.currentVerticalIn ?? baselineVertIn;
  const currentVertCm = toCm(currentVertIn);
  const gainCm = Number((currentVertCm - toCm(baselineVertIn)).toFixed(1));
  const standingReachCm =
    logs[logs.length - 1]?.standingReachCm ?? portalData?.booking.standingReachCm ?? 0;
  const maxTouchCm = standingReachCm > 0 && currentVertCm > 0 ? Math.round(standingReachCm + currentVertCm) : 0;
  const assignedCoach = getCoachById(portalData?.booking.coachId ?? "flight");

  const activePainTrack = PAIN_TRACKS.find((t) => t.id === activePainTrackId) ?? DEFAULT_PAIN_TRACK;
  const activePainCoach = getCoachById(activePainTrack.leadCoachId);
  const allDrills = JUMP_CURRICULUM.flatMap((p) => p.drills);
  const totalDrillsCount = allDrills.length;
  const completedCount = allDrills.filter((d) => completedDrills.includes(d.id)).length;
  const curriculumPct = Math.round((completedCount / totalDrillsCount) * 100);
  const activePhase = JUMP_CURRICULUM.find((p) => p.id === selectedPhaseId) ?? DEFAULT_PROGRAM_PHASE;
  const activePhaseCoach = getCoachById(activePhase.leadCoachId);
  const isPhaseGated = activePhase.phaseNumber > 1 && !isPaidEntitled;

  const handleToggleDrill = async (drillId: string) => {
    if (!portalData) {
      togglePreviewDrill(drillId);
      return;
    }
    if (!isPaidEntitled) return;
    setPortalActionError(null);
    try {
      const updated = await portalApiCall({
        action: "toggle_drill",
        drillId,
      });
      setPortalData(updated);
    } catch (err) {
      setPortalActionError(err instanceof Error ? err.message : "Could not save drill progress.");
    }
  };

  const handleSetPain = async (score?: number, trackId?: "healthy" | "patellar" | "achilles") => {
    if (!portalData) {
      setPreviewPain(score ?? previewPain, trackId);
      return;
    }
    if (!isPaidEntitled) return;
    setPortalActionError(null);
    try {
      const updated = await portalApiCall({
        action: "set_pain",
        ...(score !== undefined ? { score } : {}),
        ...(trackId !== undefined ? { trackId } : {}),
      });
      setPortalData(updated);
    } catch (err) {
      setPortalActionError(err instanceof Error ? err.message : "Could not save tendon track setting.");
    }
  };

  const handleAddJumpLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalData || !isPaidEntitled) return;
    const cmVal = Number(newVertCm);
    const vertIn = toInFromCm(cmVal);
    const reach = Number(newReachCm) || portalData.booking.standingReachCm;
    if (!Number.isFinite(vertIn) || vertIn < 12 || vertIn > 55) return;

    try {
      const updated = await portalApiCall({
        action: "add_jump_log",
        verticalInches: vertIn,
        standingReachCm: reach,
        coachId: logCoachId,
        coachNote:
          newNote.trim() ||
          `Portal jump test logged: ${cmVal.toFixed(1)} cm (${vertIn.toFixed(1)} in) with ${getCoachById(logCoachId).name}.`,
      });
      setPortalData(updated);
      setNewNote("");
      setLogSavedBanner(`Saved ${cmVal.toFixed(1)} cm (${vertIn.toFixed(1)} in).`);
    } catch (err) {
      setLogSavedBanner(err instanceof Error ? err.message : "Could not save entry right now.");
    }
  };

  const handleVideoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portalData || !isPaidEntitled) return;
    if (clipTitle.trim().length < 3 || videoUrlOrNote.trim().length < 5) {
      setVideoSavedBanner("Enter a clip title and a valid link or note.");
      return;
    }
    try {
      const updated = await portalApiCall({
        action: "submit_video",
        clipTitle: clipTitle.trim(),
        videoUrlOrNote: videoUrlOrNote.trim(),
        coachId: videoCoachId,
      });
      setPortalData(updated);
      setClipTitle("");
      setVideoUrlOrNote("");
      setVideoSavedBanner(`Queued for ${getCoachById(videoCoachId).name}.`);
    } catch (err) {
      setVideoSavedBanner(err instanceof Error ? err.message : "Could not queue clip right now.");
    }
  };

  const portalTabs: { id: PortalTab; label: string; meta: string }[] = [
    { id: "program", label: "8-Week Jump Program", meta: isPaidEntitled || !isUnlocked ? `${completedCount}/${totalDrillsCount} drills` : "Phase 1 preview" },
    { id: "pain", label: "Pain-Free Tendon Tracks", meta: `${morningPainScore}/10 pain` },
    {
      id: "logs",
      label: "Jump Logs & Progress",
      meta: !isUnlocked
        ? "Ticket locked"
        : !isPaidEntitled
          ? "Pending verification"
          : currentVertCm > 0
            ? `${currentVertCm} cm`
            : "Baseline pending",
    },
    {
      id: "videos",
      label: "Video Review & Booking",
      meta: !isUnlocked ? "Ticket locked" : !isPaidEntitled ? "Status only" : `${videos.length} clips`,
    },
  ];

  return (
    <div className="page dash-page">
      {/* Top Portal Verification & Status Header (Zero public client PII) */}
      <header
        style={{
          display: "grid",
          gap: "1.25rem",
          padding: "1.5rem",
          borderRadius: "0.75rem",
          background: "var(--fa-surface)",
          border: "1px solid var(--fa-border)",
          marginBottom: "1.5rem",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
          <div>
            <p style={{ margin: "0 0 0.25rem", fontSize: "0.82rem", color: isUnlocked && !isPaidEntitled ? "#f59e0b" : "var(--fa-green)", fontWeight: 600 }}>
              {isUnlocked
                ? isPaidEntitled
                  ? "Verified & Paid Athlete Portal"
                  : "Ticket Status Check · Pending Payment Verification"
                : "FA Zone 8-Week Program Preview & Ticket Lookup"}
            </p>
            <h1
              style={{
                margin: 0,
                fontSize: "clamp(1.5rem, 2.5vw, 2rem)",
                fontWeight: 700,
                letterSpacing: "-0.025em",
                color: "var(--fa-white)",
              }}
            >
              {portalData ? portalData.booking.athleteName : "Athlete Training Portal"}
            </h1>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem" }}>
            <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => go("measure")}>
              Jump &amp; RSI Analyzer
            </button>
            <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => go("book")}>
              {isUnlocked ? "Book Another Session" : "Unlock Full Program"}
            </button>
            {isUnlocked && (
              <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={handleSignOutPortal}>
                Sign Out
              </button>
            )}
          </div>
        </div>

        {portalData && !isPaidEntitled && (
          <div
            role="status"
            style={{
              padding: "0.95rem 1.05rem",
              borderRadius: "0.5rem",
              border: "1px solid rgba(245, 158, 11, 0.55)",
              background: "rgba(245, 158, 11, 0.08)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "0.75rem",
            }}
          >
            <div style={{ display: "grid", gap: "0.2rem", maxWidth: "46rem" }}>
              <strong style={{ color: "#fbbf24", fontSize: "0.92rem" }}>
                {portalData.booking.bookingNumber} · {formatBookingStatusLabel(portalData.booking.status)}
              </strong>
              <span style={{ fontSize: "0.84rem", color: "var(--fa-text-secondary)", lineHeight: 1.45 }}>
                {portalData.portalNotice ||
                  "Read-only ticket check is open. Full Phases 2 and 3, drill tracking, jump logs, and video review unlock after coach payment verification or PayMongo settlement."}
              </span>
            </div>
            <a
              href={MESSENGER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="fa-btn fa-btn--primary fa-btn--small"
            >
              <Icon name="messenger" size={16} /> Send Payment Proof
            </a>
          </div>
        )}

        {!isUnlocked ? (
          authMode === "otp" ? (
            <form
              onSubmit={otpSent ? handleVerifyOtp : handleRequestOtp}
              style={{
                display: "grid",
                gap: "0.85rem",
                paddingTop: "1rem",
                borderTop: "1px solid var(--fa-border)",
              }}
            >
              <p className="muted" style={{ fontSize: "0.86rem", lineHeight: 1.5, margin: 0 }}>
                Booked a session, court rental, or the 8-Week Program? Sign in with your ticket code and registered email for a 6-digit login code. Visitors can preview Phase 1 drills and tendon protocols below; Phases 2 and 3 unlock with a confirmed pass.
              </p>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="portal-code">Booking ticket code</label>
                  <input
                    id="portal-code"
                    type="text"
                    placeholder="FAZ-261211-A1B2C3D4"
                    disabled={otpSent}
                    value={ticketInput}
                    onChange={(e) => setTicketInput(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="portal-email">Registered email address</label>
                  <input
                    id="portal-email"
                    type="email"
                    inputMode="email"
                    placeholder="athlete@email.com"
                    disabled={otpSent}
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                  />
                </div>
              </div>
              {!otpSent ? (
                <>
                  <div style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", overflow: "hidden" }} aria-hidden="true">
                    <label htmlFor="portal-website-otp">Leave empty</label>
                    <input id="portal-website-otp" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
                  </div>
                  <TurnstileWidget onToken={setTurnstileToken} />
                </>
              ) : (
                <div className="field">
                  <label htmlFor="portal-otp">6-digit email verification code</label>
                  <input
                    id="portal-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  />
                </div>
              )}
              {otpNotice && (
                <p role="status" style={{ margin: 0, color: "var(--fa-green)", fontSize: "0.85rem" }}>
                  {otpNotice}
                </p>
              )}
              {lookupError && (
                <p className="field-error" role="alert" style={{ margin: 0 }}>
                  {lookupError}
                </p>
              )}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem" }}>
                <button type="submit" className="fa-btn fa-btn--primary fa-btn--small" disabled={loading}>
                  {loading
                    ? otpSent
                      ? "Checking code..."
                      : "Sending code..."
                    : otpSent
                      ? "Verify & Unlock Portal"
                      : "Send 6-Digit Sign-In Code"}
                </button>
                {otpSent && (
                  <>
                    <button
                      type="button"
                      className="fa-btn fa-btn--ghost fa-btn--small"
                      disabled={loading || resendCooldownSec > 0}
                      onClick={() => void handleRequestOtp()}
                    >
                      {resendCooldownSec > 0 ? `Resend in ${resendCooldownSec}s` : "Resend code"}
                    </button>
                    <button
                      type="button"
                      className="fa-btn fa-btn--ghost fa-btn--small"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpInput("");
                        setOtpNotice(null);
                        setLookupError(null);
                      }}
                    >
                      Change ticket
                    </button>
                  </>
                )}
              </div>
            </form>
          ) : (
            <form
              onSubmit={handleCredentialsSubmit}
              style={{
                display: "grid",
                gap: "0.85rem",
                paddingTop: "1rem",
                borderTop: "1px solid var(--fa-border)",
              }}
            >
              <p className="muted" style={{ fontSize: "0.86rem", lineHeight: 1.5, margin: 0 }}>
                Booked a session, court rental, or the 8-Week Program? Unlock your personal pass and training logs with your ticket code, registered email, and full mobile number. Visitors can preview Phase 1 drills and tendon protocols below; Phases 2 and 3 unlock with a confirmed pass.
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 13rem), 1fr))",
                  gap: "0.75rem",
                }}
              >
                <div className="field">
                  <label htmlFor="portal-code">Booking ticket code</label>
                  <input
                    id="portal-code"
                    type="text"
                    placeholder="FAZ-261211-A1B2C3D4"
                    value={ticketInput}
                    onChange={(e) => setTicketInput(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="portal-email">Registered email</label>
                  <input
                    id="portal-email"
                    type="email"
                    inputMode="email"
                    placeholder="athlete@email.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="portal-phone">Registered mobile number</label>
                  <input
                    id="portal-phone"
                    type="tel"
                    inputMode="tel"
                    placeholder="0917 482 1190"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", overflow: "hidden" }} aria-hidden="true">
                <label htmlFor="portal-website-cred">Leave empty</label>
                <input id="portal-website-cred" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
              </div>
              <TurnstileWidget onToken={setTurnstileToken} />
              {lookupError && (
                <p className="field-error" role="alert" style={{ margin: 0 }}>
                  {lookupError}
                </p>
              )}
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem" }}>
                <button type="submit" className="fa-btn fa-btn--primary fa-btn--small" disabled={loading}>
                  {loading ? "Verifying ticket..." : "Unlock My Portal"}
                </button>
              </div>
            </form>
          )
        ) : isRentalPass && portalData ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 12rem), 1fr))",
              gap: "0.75rem",
            }}
          >
            <div style={{ padding: "0.9rem 1rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border-strong)" }}>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>Verified court rental</div>
              <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--fa-green)", marginTop: "0.2rem" }}>
                {portalData.booking.programName}
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-secondary)", marginTop: "0.15rem" }}>
                Ticket {portalData.booking.bookingNumber}
              </div>
            </div>

            <div style={{ padding: "0.9rem 1rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)" }}>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>Reserved schedule</div>
              <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--fa-white)", fontFamily: "var(--fa-mono)", marginTop: "0.2rem" }}>
                {fromISO(portalData.booking.date).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-green)", marginTop: "0.15rem" }}>
                {portalData.booking.time} · Exclusive Court Hour
              </div>
            </div>

            <div style={{ padding: "0.9rem 1rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)" }}>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>Payment status</div>
              <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--fa-white)", fontFamily: "var(--fa-mono)", marginTop: "0.2rem" }}>
                {formatBookingStatusLabel(portalData.booking.status)}
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-secondary)", marginTop: "0.15rem" }}>
                {peso(portalData.booking.totalAmountPhp)} · {portalData.booking.paymentMethod.toUpperCase()}
              </div>
            </div>
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 12rem), 1fr))",
              gap: "0.75rem",
            }}
          >
            <div style={{ padding: "0.9rem 1rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)" }}>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>Current vertical</div>
              <div style={{ fontSize: "1.4rem", fontWeight: 700, color: "var(--fa-white)", fontFamily: "var(--fa-mono)", marginTop: "0.2rem" }}>
                {currentVertCm > 0 ? `${currentVertCm} cm` : "Pending"}
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-green)", marginTop: "0.15rem" }}>
                {currentVertIn > 0 ? `${currentVertIn.toFixed(1)} in (${gainCm >= 0 ? `+${gainCm}` : gainCm} cm)` : "Log Day 1 test"}
              </div>
            </div>

            <div style={{ padding: "0.9rem 1rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)" }}>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>Standing reach</div>
              <div style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--fa-white)", fontFamily: "var(--fa-mono)", marginTop: "0.2rem" }}>
                {standingReachCm} cm
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-secondary)", marginTop: "0.15rem" }}>
                {maxTouchCm > 0 ? `Max touch: ${maxTouchCm} cm` : "Baseline set on check-in"}
              </div>
            </div>

            <div style={{ padding: "0.9rem 1rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)" }}>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>Assigned coach</div>
              <div style={{ fontSize: "1.02rem", fontWeight: 700, color: "var(--fa-white)", marginTop: "0.25rem" }}>
                {assignedCoach.name}
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-secondary)", marginTop: "0.2rem" }}>
                {portalData?.booking.takeoffStyle}
              </div>
            </div>

            <div style={{ padding: "0.9rem 1rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)" }}>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>Morning tendon pain</div>
              <div style={{ fontSize: "1.35rem", fontWeight: 700, color: morningPainScore >= 3 ? "#f59e0b" : "var(--fa-white)", fontFamily: "var(--fa-mono)", marginTop: "0.2rem" }}>
                {morningPainScore}/10
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--fa-text-secondary)", marginTop: "0.15rem" }}>
                {activePainTrack.name}
              </div>
            </div>
          </div>
        )}
      </header>

      {portalActionError && (
        <div
          role="alert"
          style={{
            marginBottom: "1rem",
            padding: "0.85rem 1rem",
            borderRadius: "0.5rem",
            border: "1px solid var(--fa-danger)",
            background: "rgba(239, 68, 68, 0.08)",
            color: "#fca5a5",
            fontSize: "0.86rem",
          }}
        >
          {portalActionError}
        </div>
      )}

      {/* Switchable Tabs */}
      <div
        role="tablist"
        aria-label="Athlete Portal sections"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 13rem), 1fr))",
          gap: "0.5rem",
          marginBottom: "1.5rem",
        }}
      >
        {portalTabs.map((tab) => {
          const isSelected = portalTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setPortalTab(tab.id)}
              style={{
                padding: "0.85rem 1rem",
                borderRadius: "0.6rem",
                border: isSelected ? "1px solid var(--fa-green)" : "1px solid var(--fa-border)",
                background: isSelected ? "var(--fa-surface-raised)" : "var(--fa-surface)",
                color: "var(--fa-white)",
                textAlign: "left",
                cursor: "pointer",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <strong style={{ fontSize: "0.92rem", fontWeight: isSelected ? 700 : 500 }}>
                {tab.label}
              </strong>
              <span
                style={{
                  fontSize: "0.76rem",
                  color: isSelected ? "var(--fa-green)" : "var(--fa-text-muted)",
                  fontVariantNumeric: "tabular-nums",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                {tab.meta}
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: 8-WEEK PROGRAM */}
      {portalTab === "program" && (
        <section className="dcard" aria-labelledby="jump-program-heading">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "flex-end",
              gap: "1rem",
              paddingBottom: "1.15rem",
              borderBottom: "1px solid var(--fa-border)",
            }}
          >
            <div>
              <h2 className="dcard-title" id="jump-program-heading" style={{ margin: 0 }}>
                8-week vertical jump curriculum {!isUnlocked && "(Curriculum Preview)"}
              </h2>
              <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.88rem" }}>
                Three phases targeting tendon stiffness, maximum lower-body force, and approach takeoff velocity.
              </p>
            </div>
            <div style={{ minWidth: "14rem", fontVariantNumeric: "tabular-nums" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.84rem", marginBottom: "0.35rem" }}>
                <span className="muted">Completion</span>
                <strong>
                  {completedCount}/{totalDrillsCount} ({curriculumPct}%)
                </strong>
              </div>
              <div style={{ height: "0.35rem", borderRadius: "999px", background: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
                <div style={{ width: `${curriculumPct}%`, height: "100%", background: "var(--fa-green)", borderRadius: "999px" }} />
              </div>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Program phases"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 15rem), 1fr))",
              gap: "0.65rem",
              marginTop: "1.15rem",
            }}
          >
            {JUMP_CURRICULUM.map((phase) => {
              const isSelected = phase.id === activePhase.id;
              const phaseCoach = getCoachById(phase.leadCoachId);
              const phaseDoneCount = phase.drills.filter((d) => completedDrills.includes(d.id)).length;
              return (
                <button
                  key={phase.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedPhaseId(phase.id)}
                  style={{
                    padding: "0.9rem 1rem",
                    borderRadius: "0.5rem",
                    border: isSelected ? "1px solid var(--fa-green)" : "1px solid var(--fa-border)",
                    background: isSelected ? "var(--fa-surface-raised)" : "var(--fa-black)",
                    color: "var(--fa-white)",
                    textAlign: "left",
                    cursor: "pointer",
                    display: "grid",
                    gap: "0.25rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>
                    <span>
                      Phase {phase.phaseNumber} · {phase.weeksLabel}
                    </span>
                    <span style={{ color: "var(--fa-green)", fontWeight: 600 }}>
                      {phaseDoneCount}/{phase.drills.length}
                    </span>
                  </div>
                  <strong style={{ fontSize: "0.95rem", lineHeight: 1.35 }}>{phase.title}</strong>
                  <span style={{ fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>
                    Lead: {phaseCoach.name}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            style={{
              marginTop: "1rem",
              padding: "0.95rem 1rem",
              borderRadius: "0.5rem",
              background: "var(--fa-black)",
              border: "1px solid var(--fa-border)",
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "0.75rem",
            }}
          >
            <div>
              <strong style={{ fontSize: "0.98rem" }}>{PHASE_TAB_LABELS[activePhase.id] ?? activePhase.title}</strong>
              <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.86rem" }}>
                {activePhase.objective}
              </p>
            </div>
            <span style={{ fontSize: "0.8rem", color: "var(--fa-text-secondary)" }}>
              Lead: {activePhaseCoach.name} · {activePhase.daysPerWeek} days/week
            </span>
          </div>

          {isPhaseGated ? (
            <div
              style={{
                marginTop: "1rem",
                padding: "1.35rem",
                borderRadius: "0.5rem",
                border: "1px solid rgba(245, 158, 11, 0.45)",
                background: "rgba(245, 158, 11, 0.06)",
                display: "grid",
                gap: "0.75rem",
              }}
            >
              <strong style={{ fontSize: "1rem", color: "#fbbf24" }}>
                Phase {activePhase.phaseNumber} unlocks after payment verification
              </strong>
              <p className="muted" style={{ margin: 0, fontSize: "0.88rem", lineHeight: 1.55 }}>
                {isUnlocked && portalData
                  ? `Ticket ${portalData.booking.bookingNumber} is saved as ${formatBookingStatusLabel(portalData.booking.status)}. Full Phases 2 and 3 drill prescriptions unlock once payment is confirmed.`
                  : "Phase 1 is open to preview. Book a session or enter a paid FAZ ticket code above to unlock Phases 2 and 3."}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.65rem" }}>
                {isUnlocked ? (
                  <a
                    href={MESSENGER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="fa-btn fa-btn--primary fa-btn--small"
                  >
                    <Icon name="messenger" size={16} /> Send Payment Proof
                  </a>
                ) : (
                  <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => go("book")}>
                    Unlock Full 8-Week Program
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div
              style={{
                marginTop: "1rem",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 17rem), 1fr))",
                gap: "0.9rem",
              }}
            >
              {activePhase.drills.map((drill) => {
                const isDone = completedDrills.includes(drill.id);
                const drillCoach = getCoachById(drill.coachId);
                const drillLocked = isUnlocked && !isPaidEntitled;
                return (
                  <article
                    key={drill.id}
                    style={{
                      padding: "1.15rem",
                      borderRadius: "0.5rem",
                      border: isDone ? "1px solid var(--fa-green)" : "1px solid var(--fa-border)",
                      background: "var(--fa-black)",
                      display: "grid",
                      gap: "0.65rem",
                      alignContent: "space-between",
                    }}
                  >
                    <div style={{ display: "grid", gap: "0.45rem" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>
                        <span>{drillCoach.name}</span>
                        <span>
                          {drill.plyoContacts ? `${drill.plyoContacts} contacts · ` : ""}
                          Rest {drill.rest}
                        </span>
                      </div>
                      <h3 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 700, color: "var(--fa-white)" }}>
                        {drill.name}
                      </h3>
                      <div style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--fa-green)" }}>
                        {drill.setsReps}
                      </div>
                      <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--fa-text-secondary)", lineHeight: 1.5 }}>
                        {drill.cue}
                      </p>
                    </div>

                    <button
                      type="button"
                      className={`fa-btn fa-btn--small ${isDone ? "fa-btn--primary" : "fa-btn--ghost"}`}
                      disabled={drillLocked}
                      onClick={() => handleToggleDrill(drill.id)}
                    >
                      <Icon name={drillLocked ? "lock" : "check"} size={16} />
                      {drillLocked ? "Locked until verified" : isDone ? "Completed" : "Mark complete"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: PAIN-FREE TENDON TRACKS */}
      {portalTab === "pain" && (
        <section className="dcard" aria-labelledby="pain-track-heading">
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "0.75rem", paddingBottom: "1rem", borderBottom: "1px solid var(--fa-border)" }}>
            <div>
              <h2 className="dcard-title" id="pain-track-heading" style={{ margin: 0 }}>
                Pain-free tendon tracks
              </h2>
              <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.86rem" }}>
                Score morning tendon pain from 0 to 10. Scores of 3/10 or higher switch volume to isometric tendon loading.
              </p>
            </div>
            <span style={{ fontSize: "0.86rem", fontWeight: 600, color: morningPainScore >= 3 ? "#f59e0b" : "var(--fa-green)" }}>
              Morning pain score: {morningPainScore}/10
            </span>
          </div>

          <div
            style={{
              marginTop: "1rem",
              padding: "1rem",
              borderRadius: "0.5rem",
              background: "var(--fa-black)",
              border: "1px solid var(--fa-border)",
              display: "grid",
              gap: "0.75rem",
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
              <strong style={{ fontSize: "0.95rem" }}>Morning knee &amp; Achilles tendon check (0-10)</strong>
              <span style={{ fontSize: "0.8rem", color: "var(--fa-text-secondary)" }}>
                {morningPainScore >= 3
                  ? "Isometric tendon relief track active today"
                  : "Cleared for scheduled jump volume"}
              </span>
            </div>

            {/* Wrapped responsive flex grid prevents horizontal mobile overflow at 390px */}
            <div
              role="group"
              aria-label="Morning tendon pain score 0 to 10"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "0.45rem",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((score) => {
                const isSelected = morningPainScore === score;
                const painLocked = isUnlocked && !isPaidEntitled;
                return (
                  <button
                    key={score}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={painLocked}
                    onClick={() => handleSetPain(score)}
                    style={{
                      flex: "1 0 2.35rem",
                      minHeight: "2.75rem",
                      borderRadius: "0.4rem",
                      border: isSelected ? "1px solid var(--fa-green)" : "1px solid var(--fa-border)",
                      background: isSelected ? "var(--fa-green)" : "var(--fa-surface)",
                      color: isSelected ? "var(--fa-green-ink)" : "var(--fa-white)",
                      fontWeight: isSelected ? 700 : 500,
                      fontSize: "0.86rem",
                      cursor: painLocked ? "not-allowed" : "pointer",
                      opacity: painLocked ? 0.65 : 1,
                    }}
                  >
                    {score}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Tendon loading tracks"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 15rem), 1fr))",
              gap: "0.65rem",
              marginTop: "1.15rem",
            }}
          >
            {PAIN_TRACKS.map((track) => {
              const isSelected = track.id === activePainTrack.id;
              const trackCoach = getCoachById(track.leadCoachId);
              const painLocked = isUnlocked && !isPaidEntitled;
              return (
                <button
                  key={track.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  disabled={painLocked}
                  onClick={() => handleSetPain(undefined, track.id)}
                  style={{
                    padding: "0.9rem 1rem",
                    borderRadius: "0.5rem",
                    border: isSelected ? "1px solid var(--fa-green)" : "1px solid var(--fa-border)",
                    background: isSelected ? "var(--fa-surface-raised)" : "var(--fa-black)",
                    color: "var(--fa-white)",
                    textAlign: "left",
                    cursor: painLocked ? "not-allowed" : "pointer",
                    opacity: painLocked ? 0.7 : 1,
                    display: "grid",
                    gap: "0.25rem",
                  }}
                >
                  <span style={{ fontSize: "0.76rem", color: "var(--fa-text-muted)" }}>
                    {track.painRangeLabel} · {trackCoach.name}
                  </span>
                  <strong style={{ fontSize: "0.95rem" }}>{track.name}</strong>
                </button>
              );
            })}
          </div>

          <div
            style={{
              marginTop: "1rem",
              padding: "1rem",
              borderRadius: "0.5rem",
              background: "var(--fa-black)",
              border: "1px solid var(--fa-border)",
              display: "grid",
              gap: "0.35rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
              <strong style={{ fontSize: "1rem" }}>{activePainTrack.name}</strong>
              <span style={{ fontSize: "0.8rem", color: "var(--fa-text-secondary)" }}>Lead: {activePainCoach.name}</span>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
              {activePainTrack.summary}
            </p>
          </div>

          <div
            style={{
              marginTop: "1rem",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 17rem), 1fr))",
              gap: "0.9rem",
            }}
          >
            {activePainTrack.dailyProtocol.map((item, idx) => (
              <article
                key={item.drill}
                style={{
                  padding: "1.1rem",
                  borderRadius: "0.5rem",
                  border: "1px solid var(--fa-border)",
                  background: "var(--fa-black)",
                  display: "grid",
                  gap: "0.5rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>
                  <span>Step {idx + 1}</span>
                  <span style={{ color: "var(--fa-green)", fontWeight: 600 }}>{item.dosage}</span>
                </div>
                <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 700 }}>{item.drill}</h3>
                <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--fa-text-secondary)", lineHeight: 1.5 }}>
                  {item.loadCue}
                </p>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: JUMP LOGS */}
      {portalTab === "logs" && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 20rem), 1fr))",
            gap: "1.25rem",
            alignItems: "start",
          }}
        >
          <section className="dcard" aria-label="Vertical jump progression chart">
            <h2 className="dcard-title" style={{ marginBottom: "0.75rem" }}>
              Verified jump progression
            </h2>
            {isUnlocked && isPaidEntitled ? (
              <ProgressChart logs={logs} />
            ) : isUnlocked && portalData ? (
              <p className="muted" style={{ fontSize: "0.9rem" }}>
                Jump logs for <strong>{portalData.booking.bookingNumber}</strong> unlock once payment status changes from {formatBookingStatusLabel(portalData.booking.status)} to Paid &amp; confirmed.
              </p>
            ) : (
              <p className="muted" style={{ fontSize: "0.9rem" }}>
                Unlock your Athlete Portal above using your FAZ booking ticket code to inspect or add jump logs.
              </p>
            )}
          </section>

          <section className="dcard" aria-label="Log new vertical measurement">
            <h2 className="dcard-title" style={{ margin: 0 }}>
              Record vertical jump test
            </h2>
            <p className="muted" style={{ margin: "0.25rem 0 1rem", fontSize: "0.85rem" }}>
              Save a Vertec or Jump Analyzer test checkpoint in cm.
            </p>

            {isUnlocked && isPaidEntitled ? (
              <form onSubmit={handleAddJumpLog} style={{ display: "grid", gap: "0.85rem" }}>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="dash-vert-cm">Approach vertical (cm)</label>
                    <input
                      id="dash-vert-cm"
                      type="number"
                      step="0.5"
                      min={30}
                      max={140}
                      required
                      value={newVertCm}
                      onChange={(e) => setNewVertCm(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="dash-reach-cm">Standing reach (cm)</label>
                    <input
                      id="dash-reach-cm"
                      type="number"
                      min={130}
                      max={310}
                      required
                      value={newReachCm}
                      onChange={(e) => setNewReachCm(e.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="dash-coach-id">Verifying coach</label>
                  <select id="dash-coach-id" value={logCoachId} onChange={(e) => setLogCoachId(e.target.value as CoachId)}>
                    {COACHES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="dash-jump-note">Session note (optional)</label>
                  <input
                    id="dash-jump-note"
                    type="text"
                    placeholder="Two-foot approach touch on 3.05 m rim"
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                  />
                </div>

                <button type="submit" className="fa-btn fa-btn--primary fa-btn--small fa-btn--block">
                  Save jump entry
                </button>

                {logSavedBanner && (
                  <p role="status" style={{ margin: 0, color: "var(--fa-green)", fontSize: "0.84rem" }}>
                    {logSavedBanner}
                  </p>
                )}
              </form>
            ) : isUnlocked ? (
              <div style={{ display: "grid", gap: "0.75rem" }}>
                <p className="muted" style={{ margin: 0, fontSize: "0.86rem", lineHeight: 1.5 }}>
                  Vertec and Jump Analyzer test entries lock until your reservation is marked Paid &amp; confirmed.
                </p>
                <a
                  href={MESSENGER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fa-btn fa-btn--ghost fa-btn--small"
                >
                  Send Payment Proof on Messenger
                </a>
              </div>
            ) : (
              <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => go("measure")}>
                Test your vertical free with Jump Analyzer
              </button>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: VIDEO BREAKDOWNS & BOOKING */}
      {portalTab === "videos" && (
        <section className="dcard" aria-labelledby="video-breakdown-heading">
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "0.75rem", paddingBottom: "1rem", borderBottom: "1px solid var(--fa-border)" }}>
            <div>
              <h2 className="dcard-title" id="video-breakdown-heading" style={{ margin: 0 }}>
                Coach video breakdown &amp; booking pass
              </h2>
              <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.86rem" }}>
                Submit jump clip links for plant-angle and arm-swing feedback from FA Zone coaches.
              </p>
            </div>
          </div>

          {!isUnlocked || !portalData ? (
            <div style={{ paddingTop: "1.15rem", display: "grid", gap: "0.75rem" }}>
              <p className="muted" style={{ fontSize: "0.9rem" }}>
                Video review submissions and personal ticket records stay protected. Sign in above with your booking ticket code and registered email to unlock your queue.
              </p>
              <div>
                <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => go("book")}>
                  Book session or unlock 8-week program
                </button>
              </div>
            </div>
          ) : (
            <div
              style={{
                marginTop: "1.15rem",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 20rem), 1fr))",
                gap: "1.25rem",
                alignItems: "start",
              }}
            >
              {isPaidEntitled ? (
                <form
                  onSubmit={handleVideoSubmit}
                  style={{
                    padding: "1.1rem",
                    borderRadius: "0.5rem",
                    background: "var(--fa-black)",
                    border: "1px solid var(--fa-border)",
                    display: "grid",
                    gap: "0.8rem",
                  }}
                >
                  <strong style={{ fontSize: "0.96rem" }}>Submit clip for {portalData.booking.athleteName}</strong>
                  <div className="field">
                    <label htmlFor="video-clip-title">Clip title</label>
                    <input
                      id="video-clip-title"
                      type="text"
                      required
                      placeholder="Two-foot penultimate approach clip"
                      value={clipTitle}
                      onChange={(e) => setClipTitle(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="video-url-note">Video link or note</label>
                    <input
                      id="video-url-note"
                      type="text"
                      required
                      placeholder="drive.google.com/... or IG Reel link"
                      value={videoUrlOrNote}
                      onChange={(e) => setVideoUrlOrNote(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="video-review-coach">Reviewing coach</label>
                    <select id="video-review-coach" value={videoCoachId} onChange={(e) => setVideoCoachId(e.target.value as CoachId)}>
                      {COACHES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button type="submit" className="fa-btn fa-btn--primary fa-btn--small fa-btn--block">
                    Submit video for review
                  </button>
                  {videoSavedBanner && (
                    <p role="status" style={{ margin: 0, color: "var(--fa-green)", fontSize: "0.84rem" }}>
                      {videoSavedBanner}
                    </p>
                  )}
                </form>
              ) : (
                <div
                  style={{
                    padding: "1.1rem",
                    borderRadius: "0.5rem",
                    background: "rgba(245, 158, 11, 0.06)",
                    border: "1px solid rgba(245, 158, 11, 0.45)",
                    display: "grid",
                    gap: "0.75rem",
                  }}
                >
                  <strong style={{ fontSize: "0.96rem", color: "#fbbf24" }}>
                    Video queue unlocks after payment verification
                  </strong>
                  <p className="muted" style={{ margin: 0, fontSize: "0.86rem", lineHeight: 1.5 }}>
                    Your booking pass summary on the right is live for gate verification, while clip submissions unlock once payment confirms.
                  </p>
                  <div>
                    <a
                      href={MESSENGER_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="fa-btn fa-btn--primary fa-btn--small"
                    >
                      <Icon name="messenger" size={16} /> Send Payment Proof
                    </a>
                  </div>
                </div>
              )}

              <div style={{ display: "grid", gap: "0.85rem" }}>
                <article
                  style={{
                    padding: "1.1rem",
                    borderRadius: "0.5rem",
                    border: "1px solid var(--fa-border-strong)",
                    background: "var(--fa-black)",
                    display: "grid",
                    gap: "0.45rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                    <strong style={{ color: "var(--fa-green)", fontFamily: "var(--fa-mono)" }}>
                      {portalData.booking.bookingNumber}
                    </strong>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600 }}>
                      {formatBookingStatusLabel(portalData.booking.status)}
                    </span>
                  </div>
                  <strong>{portalData.booking.programName}</strong>
                  <span className="muted" style={{ fontSize: "0.84rem" }}>
                    {fromISO(portalData.booking.date).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })} · {portalData.booking.time}
                  </span>
                  <span className="muted" style={{ fontSize: "0.82rem" }}>
                    Coach: {assignedCoach.name} · {peso(portalData.booking.totalAmountPhp)} (
                    {getPayMethodLabel(portalData.booking.paymentMethod)})
                  </span>
                </article>

                {videos.map((sub) => {
                  const reviewCoach = getCoachById(sub.coachId);
                  return (
                    <article
                      key={sub.id}
                      style={{
                        padding: "1.1rem",
                        borderRadius: "0.5rem",
                        border: "1px solid var(--fa-border)",
                        background: "var(--fa-black)",
                        display: "grid",
                        gap: "0.45rem",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--fa-text-muted)" }}>
                        <span>{sub.submittedAt}</span>
                        <span style={{ color: sub.status === "REVIEWED" ? "var(--fa-green)" : "var(--fa-text-secondary)", fontWeight: 600 }}>
                          {sub.status}
                        </span>
                      </div>
                      <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 700 }}>{sub.clipTitle}</h3>
                      <p className="muted" style={{ fontSize: "0.8rem", wordBreak: "break-word" }}>
                        Link: {sub.videoUrlOrNote}
                      </p>
                      <p style={{ margin: 0, paddingTop: "0.45rem", borderTop: "1px solid var(--fa-border)", fontSize: "0.85rem", color: "var(--fa-text-secondary)" }}>
                        <strong style={{ color: "var(--fa-white)" }}>{reviewCoach.name}:</strong> {sub.coachFeedback}
                      </p>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function toInFromCm(cm: number): number {
  return Math.round((cm / 2.54) * 10) / 10;
}
