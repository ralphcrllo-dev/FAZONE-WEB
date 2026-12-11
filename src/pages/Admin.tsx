import { useEffect, useState } from "react";
import { Icon } from "../components/Icons";
import { COACHES, type CoachId, getCoachById } from "../config";
import {
  BOOKING_PROGRAMS,
  DIGITAL_SLOT_LABEL,
  isCourtRentalMode,
  peso,
  type ProgramId,
  SOURCE_CHANNELS,
  type SourceChannelId,
  TIME_SLOTS,
  toCm,
} from "../data";
import {
  adminCheckSession,
  adminPostAction,
  type AdminSnapshotResponse,
  type BookingRecordStatus,
} from "../lib/api";
import type { Route } from "../router";

type AdminTab = "bookings" | "logger" | "links";

interface DeepLinkItem {
  id: string;
  label: string;
  hashLink: string;
  channelNote: string;
  autoReplyScript: string;
}

const DEEP_LINKS: DeepLinkItem[] = [
  {
    id: "dl-messenger",
    label: "Facebook Messenger intake link",
    hashLink: "#/book?src=messenger",
    channelNote: "Tags booking source as Messenger DM.",
    autoReplyScript:
      "Welcome to FA Zone. Book your North Caloocan evaluation or unlock the 8-Week Jump Program here: #/book?src=messenger",
  },
  {
    id: "dl-ig",
    label: "Instagram bio & story link",
    hashLink: "#/book?src=ig",
    channelNote: "Tags booking source as Instagram DM or bio link.",
    autoReplyScript:
      "Train your vertical with Coach Flight Albiso, Coach Ralph Carillo, and Coach Chen Mendoza. Reserve a slot: #/book?src=ig",
  },
  {
    id: "dl-tiktok",
    label: "TikTok bio link",
    hashLink: "#/book?src=tiktok",
    channelNote: "Tags booking source as TikTok bio link.",
    autoReplyScript:
      "Start chasing rim height or dunking safely. Book an evaluation or unlock the 8-Week Program: #/book?src=tiktok",
  },
  {
    id: "dl-walkin",
    label: "Front desk walk-in QR standee",
    hashLink: "#/book?src=walkin",
    channelNote: "Used on the Thunderbird North Caloocan court desk QR standee.",
    autoReplyScript:
      "Scan at the FA Zone Thunderbird front desk to register your athlete profile: #/book?src=walkin",
  },
];

export default function Admin({
  go,
  book,
}: {
  go: (r: Route, q?: string) => void;
  book?: (program?: ProgramId) => void;
}) {
  const [checkingSession, setCheckingSession] = useState(true);
  const [snapshot, setSnapshot] = useState<AdminSnapshotResponse | null>(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [adminTab, setAdminTab] = useState<AdminTab>("bookings");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | "COACHING" | "DIGITAL" | "RENTAL">("ALL");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | SourceChannelId>("ALL");
  const [coachFilter, setCoachFilter] = useState<"ALL" | CoachId>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | BookingRecordStatus>("ALL");
  const [scheduleDate, setScheduleDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date())
  );

  const [selectedBookingNo, setSelectedBookingNo] = useState("");
  const [loggerCoachId, setLoggerCoachId] = useState<CoachId>("flight");
  const [loggerReachCm, setLoggerReachCm] = useState("233");
  const [loggerVertCm, setLoggerVertCm] = useState("74.0");
  const [loggerNote, setLoggerNote] = useState("");
  const [loggerSuccess, setLoggerSuccess] = useState<string | null>(null);

  const [videoDrafts, setVideoDrafts] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminCheckSession()
      .then((res) => {
        if (!cancelled && res.authenticated) {
          setSnapshot(res);
          const first = res.bookings.find(
            (b) => !isCourtRentalMode(BOOKING_PROGRAMS.find((p) => p.id === b.programId)?.mode)
          );
          if (first) {
            setSelectedBookingNo(first.bookingNumber);
            setLoggerCoachId(first.coachId);
            setLoggerReachCm(String(first.standingReachCm));
          }
        }
      })
      .catch(() => {
        if (!cancelled) setSnapshot(null);
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoggingIn(true);
    try {
      const res = await adminPostAction({ action: "login", password: passwordInput });
      setSnapshot(res);
      setPasswordInput("");
      const first = res.bookings.find(
        (b) => !isCourtRentalMode(BOOKING_PROGRAMS.find((p) => p.id === b.programId)?.mode)
      );
      if (first) {
        setSelectedBookingNo(first.bookingNumber);
        setLoggerCoachId(first.coachId);
        setLoggerReachCm(String(first.standingReachCm));
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Invalid coach password.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await adminPostAction({ action: "logout" }).catch(() => {});
    setSnapshot(null);
  };

  if (checkingSession) {
    return (
      <div className="page admin-page">
        <p className="muted">Verifying coach session...</p>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="page admin-page" style={{ maxWidth: "32rem" }}>
        <header className="page-head">
          <p className="eyebrow">FA Zone Operations · Restricted Access</p>
          <h1 className="page-title">Coach admin sign-in</h1>
          <p className="page-copy">
            Client phone numbers, payment references, and booking controls stay locked behind server authentication.
          </p>
        </header>

        <form className="dcard" onSubmit={handleLogin} style={{ display: "grid", gap: "1rem", border: "1px solid var(--fa-border)" }}>
          <div className="field">
            <label htmlFor="admin-password">Coach admin password</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter coach admin password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
            />
          </div>
          {authError && (
            <p className="field-error" role="alert" style={{ margin: 0 }}>
              {authError}
            </p>
          )}
          <button type="submit" className="fa-btn fa-btn--primary" disabled={loggingIn}>
            <Icon name="lock" size={16} />
            {loggingIn ? "Signing in..." : "Sign in to Coach Console"}
          </button>
          <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => go("home")}>
            Return home
          </button>
        </form>
      </div>
    );
  }

  const { bookings, inquiries, jumpLogs, videoSubmissions, storageMode, catalogSync } = snapshot;

  const confirmedBookings = bookings.filter((b) => b.status === "PAID_CONFIRMED" || b.status === "CHECKED_IN");
  const confirmedRevenuePhp = confirmedBookings.reduce((sum, b) => sum + b.totalAmountPhp, 0);
  const pendingVerifications = bookings.filter(
    (b) => b.status === "PENDING_VERIFICATION" || b.status === "PENDING_PAYMENT" || b.status === "CASH_HOLD"
  );
  const pendingAmountPhp = pendingVerifications.reduce((sum, b) => sum + b.totalAmountPhp, 0);
  const openInquiriesCount = inquiries.filter((i) => !i.resolved).length;

  const filteredBookings = bookings.filter((b) => {
    const prog = BOOKING_PROGRAMS.find((p) => p.id === b.programId);
    if (categoryFilter === "COACHING" && (prog?.mode === "DIGITAL_PROGRAM" || prog?.mode === "COURT_RENTAL")) return false;
    if (categoryFilter === "DIGITAL" && prog?.mode !== "DIGITAL_PROGRAM") return false;
    if (categoryFilter === "RENTAL" && prog?.mode !== "COURT_RENTAL") return false;
    if (sourceFilter !== "ALL" && b.sourceChannel !== sourceFilter) return false;
    if (coachFilter !== "ALL" && b.coachId !== coachFilter) return false;
    if (statusFilter !== "ALL" && b.status !== statusFilter) return false;
    return true;
  });

  const athleteOnlyBookings = bookings.filter((b) => {
    const prog = BOOKING_PROGRAMS.find((p) => p.id === b.programId);
    return prog?.mode !== "COURT_RENTAL";
  });

  const runAdminMutation = async (payload: Record<string, unknown>) => {
    setMutationError(null);
    try {
      const updated = await adminPostAction(payload);
      setSnapshot(updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Coach admin operation failed.";
      if (/unauthorized|sign in again|not signed in|expired/i.test(msg)) {
        setAuthError(msg);
        setSnapshot(null);
      } else {
        setMutationError(msg);
      }
    }
  };

  const handleSelectLoggerBooking = (bookingNumber: string) => {
    setSelectedBookingNo(bookingNumber);
    const rec = bookings.find((b) => b.bookingNumber === bookingNumber);
    if (rec) {
      setLoggerReachCm(String(rec.standingReachCm));
      setLoggerVertCm(String(Math.max(40, Math.round(toCm(rec.currentVerticalIn || 28)))));
      setLoggerCoachId(rec.coachId);
    }
  };

  const handleLogVertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cm = Number(loggerVertCm);
    const vertIn = Math.round((cm / 2.54) * 10) / 10;
    const reach = Number(loggerReachCm) || 233;
    if (!selectedBookingNo || !Number.isFinite(vertIn) || vertIn < 12 || vertIn > 55) return;

    await runAdminMutation({
      action: "log_jump",
      bookingNumber: selectedBookingNo,
      verticalInches: vertIn,
      standingReachCm: reach,
      coachId: loggerCoachId,
      coachNote:
        loggerNote.trim() ||
        `Facility Vertec re-test by ${getCoachById(loggerCoachId).name}: reach ${reach} cm, jump ${cm.toFixed(1)} cm (${vertIn.toFixed(1)} in).`,
    });
    setLoggerNote("");
    setLoggerSuccess(`Saved ${cm.toFixed(1)} cm (${vertIn.toFixed(1)} in) for ${selectedBookingNo}.`);
  };

  const handleCopyDeepLink = (item: DeepLinkItem, copyScript = false) => {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const fullUrl = `${baseUrl}${item.hashLink}`;
    const textToCopy = copyScript ? item.autoReplyScript.replace(item.hashLink, fullUrl) : fullUrl;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(textToCopy).catch(() => {});
    }
    const key = copyScript ? `${item.id}-script` : item.id;
    setCopiedId(key);
    window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
  };

  const exportCsv = () => {
    const headers = ["BookingNumber", "Status", "Program", "Date", "Time", "Coach", "Athlete", "Phone", "Email", "AmountPHP", "Ref"];
    const esc = (v: unknown) => {
      const raw = String(v ?? "");
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = filteredBookings.map((b) =>
      [b.bookingNumber, b.status, b.programName, b.date, b.time, b.coachId, b.athleteName, b.phone, b.email, b.totalAmountPhp, b.paymentReference]
        .map(esc)
        .join(",")
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fazone-roster-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page admin-page">
      <header className="page-head" style={{ maxWidth: "100%", marginBottom: "1.5rem" }}>
        <div style={{ width: "100%", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
          <div>
            <p className="eyebrow">
              Coach Admin · Storage: {storageMode === "supabase" ? "Supabase PostgreSQL" : "Local Preview Memory"}
              {catalogSync?.status === "synced"
                ? ` · DB Catalog Synced (${catalogSync.syncedCount})`
                : catalogSync?.status === "error"
                  ? " · DB Catalog Sync Needed"
                  : ""}
            </p>
            <h1 className="page-title" style={{ textTransform: "none", fontSize: "clamp(1.8rem, 3.4vw, 2.5rem)" }}>
              Coach admin console
            </h1>
            {catalogSync?.status === "error" && catalogSync.error && (
              <p className="field-error" style={{ marginTop: "0.35rem" }}>
                Catalog sync notice: {catalogSync.error}
              </p>
            )}
            {mutationError && (
              <p className="field-error" role="alert" style={{ marginTop: "0.35rem" }}>
                {mutationError}
              </p>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.6rem" }}>
            <button
              type="button"
              className="fa-btn fa-btn--ghost fa-btn--small"
              onClick={() => runAdminMutation({ action: "sync_catalog" })}
              title="Re-sync shared website catalog to Supabase programs table"
            >
              Sync DB Catalog
            </button>
            <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={exportCsv}>
              Export CSV
            </button>
            <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => (book ? book("assessment") : go("book"))}>
              <Icon name="book" size={16} /> New booking
            </button>
            <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        </div>
      </header>

      <section aria-label="Operations metrics" style={{ marginBottom: "1.5rem" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 13rem), 1fr))",
            gap: "0.85rem",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          <article className="dcard" style={{ border: "1px solid var(--fa-border)", padding: "1.1rem" }}>
            <p className="card-kicker" style={{ marginBottom: "0.25rem" }}>Total bookings</p>
            <strong style={{ fontFamily: "var(--fa-mono)", fontSize: "1.8rem" }}>{bookings.length}</strong>
            <p className="muted" style={{ fontSize: "0.78rem", marginTop: "0.25rem" }}>{confirmedBookings.length} verified / checked in</p>
          </article>
          <article className="dcard" style={{ border: "1px solid var(--fa-border)", padding: "1.1rem" }}>
            <p className="card-kicker" style={{ marginBottom: "0.25rem" }}>Confirmed revenue</p>
            <strong style={{ fontFamily: "var(--fa-mono)", fontSize: "1.8rem", color: "var(--fa-green)" }}>{peso(confirmedRevenuePhp)}</strong>
            <p className="muted" style={{ fontSize: "0.78rem", marginTop: "0.25rem" }}>Coaches verified</p>
          </article>
          <article className="dcard" style={{ border: "1px solid var(--fa-border)", padding: "1.1rem" }}>
            <p className="card-kicker" style={{ marginBottom: "0.25rem" }}>Pending verification</p>
            <strong style={{ fontFamily: "var(--fa-mono)", fontSize: "1.8rem", color: pendingVerifications.length > 0 ? "#f59e0b" : "var(--fa-white)" }}>
              {pendingVerifications.length} ({peso(pendingAmountPhp)})
            </strong>
            <p className="muted" style={{ fontSize: "0.78rem", marginTop: "0.25rem" }}>Online transfer reviews</p>
          </article>
          <article className="dcard" style={{ border: "1px solid var(--fa-border)", padding: "1.1rem" }}>
            <p className="card-kicker" style={{ marginBottom: "0.25rem" }}>Open inquiries</p>
            <strong style={{ fontFamily: "var(--fa-mono)", fontSize: "1.8rem" }}>{openInquiriesCount}</strong>
            <p className="muted" style={{ fontSize: "0.78rem", marginTop: "0.25rem" }}>{inquiries.length} total messages</p>
          </article>
        </div>
      </section>

      <div role="tablist" aria-label="Coach admin sections" style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginBottom: "1.5rem" }}>
        {[
          { id: "bookings" as const, label: "Bookings Queue", count: bookings.length },
          { id: "logger" as const, label: "Log Vertec Test", count: jumpLogs.length },
          { id: "links" as const, label: "Links, Videos & Inquiries", count: openInquiriesCount + videoSubmissions.length },
        ].map((t) => {
          const active = adminTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setAdminTab(t.id)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.6rem 1.05rem",
                borderRadius: "var(--fa-radius-pill)",
                border: active ? "1px solid var(--fa-green)" : "1px solid var(--fa-border)",
                background: active ? "var(--fa-green)" : "var(--fa-surface)",
                color: active ? "var(--fa-green-ink)" : "var(--fa-white)",
                fontSize: "0.88rem",
                fontWeight: active ? 700 : 500,
                cursor: "pointer",
              }}
            >
              <span>{t.label}</span>
              <span style={{ fontFamily: "var(--fa-mono)", fontSize: "0.75rem" }}>{t.count}</span>
            </button>
          );
        })}
      </div>

      {/* DAILY COURT CALENDAR LOCK STRIP */}
      <section className="dcard" aria-label="Facility court hourly schedule" style={{ border: "1px solid var(--fa-border)", marginBottom: "1.5rem" }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", marginBottom: "0.9rem" }}>
          <div>
            <p className="card-kicker" style={{ marginBottom: "0.15rem" }}>Thunderbird shared court slab</p>
            <strong style={{ fontSize: "1.02rem" }}>Hourly coaching vs. court rental lock</strong>
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", fontSize: "0.84rem" }}>
            <span className="muted">Date:</span>
            <input
              type="date"
              value={scheduleDate}
              onChange={(e) => setScheduleDate(e.target.value)}
              style={{
                background: "var(--fa-black)",
                color: "var(--fa-white)",
                border: "1px solid var(--fa-border)",
                borderRadius: "var(--corner-sm)",
                padding: "0.3rem 0.6rem",
                fontFamily: "var(--fa-mono)",
                fontSize: "0.82rem",
              }}
            />
          </label>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 10.5rem), 1fr))",
            gap: "0.55rem",
          }}
        >
          {TIME_SLOTS.map((slot) => {
            const slotBookings = bookings.filter((b) => {
              if (b.date !== scheduleDate || b.time !== slot) return false;
              if (b.status === "CANCELLED" || b.status === "EXPIRED") return false;
              if (b.status === "PENDING_PAYMENT") {
                const createdMs = Date.parse(b.createdAt);
                if (Number.isFinite(createdMs) && Date.now() - createdMs > 25 * 60 * 1000) {
                  return false;
                }
              }
              return true;
            });
            const rentalBooking = slotBookings.find((b) => isCourtRentalMode(BOOKING_PROGRAMS.find((p) => p.id === b.programId)?.mode));
            const firstBooking = slotBookings[0];
            const isOccupied = slotBookings.length > 0;
            return (
              <div
                key={slot}
                style={{
                  padding: "0.65rem 0.75rem",
                  borderRadius: "var(--corner-sm)",
                  border: rentalBooking
                    ? "1px solid #f59e0b"
                    : isOccupied
                      ? "1px solid var(--fa-green)"
                      : "1px solid var(--fa-border)",
                  background: isOccupied ? "var(--fa-surface-raised)" : "var(--fa-black)",
                  display: "grid",
                  gap: "0.2rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontFamily: "var(--fa-mono)", fontSize: "0.82rem" }}>{slot}</strong>
                  <span
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      color: rentalBooking ? "#f59e0b" : isOccupied ? "var(--fa-green)" : "var(--fa-text-muted)",
                    }}
                  >
                    {rentalBooking ? "RENTAL" : isOccupied ? "COACHING" : "OPEN"}
                  </span>
                </div>
                <span className="muted" style={{ fontSize: "0.72rem", lineHeight: 1.3 }}>
                  {rentalBooking
                    ? `${rentalBooking.programName} · ${rentalBooking.athleteName}`
                    : firstBooking
                      ? `${firstBooking.programName} (${slotBookings.length})`
                      : "Available"}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* TAB 1: BOOKINGS QUEUE */}
      {adminTab === "bookings" && (
        <section className="dcard" aria-label="Booking Queue" style={{ border: "1px solid var(--fa-border)" }}>
          <div style={{ display: "grid", gap: "0.75rem", paddingBottom: "1rem", borderBottom: "1px solid var(--fa-border)" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
              <span className="muted" style={{ fontSize: "0.78rem", minWidth: "5rem" }}>Type:</span>
              {(
                [
                  { id: "ALL", label: "All Bookings" },
                  { id: "COACHING", label: "1-on-1 & Clinics" },
                  { id: "DIGITAL", label: "8-Week Digital" },
                  { id: "RENTAL", label: "Court Rentals" },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`fa-btn fa-btn--small ${categoryFilter === cat.id ? "fa-btn--primary" : "fa-btn--ghost"}`}
                  onClick={() => setCategoryFilter(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
              <span className="muted" style={{ fontSize: "0.78rem", minWidth: "5rem" }}>Source:</span>
              <button
                type="button"
                className={`fa-btn fa-btn--small ${sourceFilter === "ALL" ? "fa-btn--primary" : "fa-btn--ghost"}`}
                onClick={() => setSourceFilter("ALL")}
              >
                All
              </button>
              {SOURCE_CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className={`fa-btn fa-btn--small ${sourceFilter === ch.id ? "fa-btn--primary" : "fa-btn--ghost"}`}
                  onClick={() => setSourceFilter(ch.id)}
                >
                  {ch.shortLabel}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
              <span className="muted" style={{ fontSize: "0.78rem", minWidth: "5rem" }}>Coach:</span>
              <button
                type="button"
                className={`fa-btn fa-btn--small ${coachFilter === "ALL" ? "fa-btn--primary" : "fa-btn--ghost"}`}
                onClick={() => setCoachFilter("ALL")}
              >
                All
              </button>
              {COACHES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`fa-btn fa-btn--small ${coachFilter === c.id ? "fa-btn--primary" : "fa-btn--ghost"}`}
                  onClick={() => setCoachFilter(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
              <span className="muted" style={{ fontSize: "0.78rem", minWidth: "5rem" }}>Status:</span>
              {(["ALL", "PENDING_VERIFICATION", "PENDING_PAYMENT", "PAID_CONFIRMED", "CHECKED_IN", "CANCELLED", "EXPIRED"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`fa-btn fa-btn--small ${statusFilter === st ? "fa-btn--primary" : "fa-btn--ghost"}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === "ALL" ? "All" : st}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginTop: "1rem", display: "grid", gap: "0.85rem" }}>
            {filteredBookings.length === 0 ? (
              <p className="muted" style={{ padding: "1.25rem 0" }}>
                No athlete bookings recorded yet. Submitted bookings appear here once athletes complete checkout.
              </p>
            ) : (
              filteredBookings.map((b) => {
                const coach = getCoachById(b.coachId);
                const isDigitalBooking = b.time === DIGITAL_SLOT_LABEL;
                const isRentalBooking = isCourtRentalMode(
                  BOOKING_PROGRAMS.find((p) => p.id === b.programId)?.mode
                );
                return (
                  <article
                    key={b.id}
                    style={{
                      padding: "1rem",
                      borderRadius: "var(--corner-md)",
                      border: "1px solid var(--fa-border)",
                      background: "var(--fa-black)",
                      display: "grid",
                      gap: "0.75rem",
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "0.5rem" }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
                        <strong style={{ color: "var(--fa-green)", fontFamily: "var(--fa-mono)" }}>{b.bookingNumber}</strong>
                        <span
                          className={`status-pill ${
                            b.status === "PAID_CONFIRMED" || b.status === "CHECKED_IN"
                              ? "status-pill--paid"
                              : b.status === "CANCELLED" || b.status === "EXPIRED"
                                ? "status-pill--cancelled"
                                : "status-pill--pending"
                          }`}
                        >
                          {b.status}
                        </span>
                        <span className="muted" style={{ fontSize: "0.78rem" }}>{b.sourceChannel}</span>
                      </div>
                      <span className="muted" style={{ fontFamily: "var(--fa-mono)", fontSize: "0.76rem" }}>
                        Ref: {b.paymentReference || "-"} · {b.createdAt}
                      </span>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 12rem), 1fr))",
                        gap: "0.75rem",
                        fontSize: "0.86rem",
                      }}
                    >
                      <div>
                        <strong style={{ display: "block" }}>{b.athleteName} · Age {b.age}</strong>
                        <span className="muted">{b.sport}</span>
                        <div className="muted" style={{ fontSize: "0.76rem" }}>{b.phone} · {b.email}</div>
                      </div>
                      <div>
                        {isRentalBooking ? (
                          <>
                            <strong style={{ display: "block", color: "#f59e0b" }}>Court Rental Slot Lock</strong>
                            <span className="muted">{b.injuryNotes || "Standard facility rental"}</span>
                          </>
                        ) : (
                          <>
                            <strong style={{ fontFamily: "var(--fa-mono)", display: "block" }}>
                              {b.heightCm} cm · Reach {b.standingReachCm} cm
                            </strong>
                            <span className="muted">{b.takeoffStyle} · {b.rimStatus}</span>
                          </>
                        )}
                      </div>
                      <div>
                        <strong style={{ display: "block" }}>{b.programName}</strong>
                        <span className="muted">
                          {isDigitalBooking
                            ? DIGITAL_SLOT_LABEL
                            : `${b.date} · ${b.time}${isRentalBooking ? "" : ` · ${coach.name}`}`}
                        </span>
                      </div>
                      <div>
                        <strong style={{ fontFamily: "var(--fa-mono)", color: "var(--fa-green)" }}>
                          {peso(b.totalAmountPhp)}
                        </strong>
                        <div className="muted" style={{ fontSize: "0.76rem" }}>{b.paymentMethod.toUpperCase()}</div>
                      </div>
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", paddingTop: "0.5rem", borderTop: "1px solid var(--fa-border)" }}>
                      {(b.status === "PENDING_VERIFICATION" || b.status === "PENDING_PAYMENT" || b.status === "CASH_HOLD") && (
                        <button
                          type="button"
                          className="fa-btn fa-btn--primary fa-btn--small"
                          onClick={() => runAdminMutation({ action: "update_status", id: b.id, status: "PAID_CONFIRMED" })}
                        >
                          <Icon name="check" size={15} /> Confirm paid
                        </button>
                      )}
                      {!isDigitalBooking && (
                        <button
                          type="button"
                          className="fa-btn fa-btn--ghost fa-btn--small"
                          disabled={b.status === "CHECKED_IN" || b.status === "CANCELLED" || b.status === "EXPIRED"}
                          onClick={() => runAdminMutation({ action: "update_status", id: b.id, status: "CHECKED_IN" })}
                        >
                          Check in
                        </button>
                      )}
                      <button
                        type="button"
                        className="fa-btn fa-btn--ghost fa-btn--danger-ghost fa-btn--small"
                        disabled={b.status === "CANCELLED" || b.status === "EXPIRED"}
                        onClick={() => runAdminMutation({ action: "update_status", id: b.id, status: "CANCELLED" })}
                      >
                        Cancel
                      </button>
                    </div>
                  </article>
                );
              })
            )}
            {snapshot.hasMoreBookings && (
              <div style={{ display: "flex", justifyContent: "center", paddingTop: "0.5rem" }}>
                <button
                  type="button"
                  className="fa-btn fa-btn--ghost fa-btn--small"
                  disabled={loadingMore}
                  onClick={async () => {
                    setLoadingMore(true);
                    setMutationError(null);
                    try {
                      const nextPage = await adminCheckSession(250, bookings.length);
                      if (nextPage.authenticated) {
                        setSnapshot((prev) =>
                          prev
                            ? {
                                ...prev,
                                bookings: [...prev.bookings, ...nextPage.bookings],
                                hasMoreBookings: nextPage.hasMoreBookings,
                              }
                            : nextPage
                        );
                      }
                    } catch (err) {
                      setMutationError(err instanceof Error ? err.message : "Could not load older bookings.");
                    } finally {
                      setLoadingMore(false);
                    }
                  }}
                >
                  {loadingMore ? "Loading older bookings..." : "Load older bookings"}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: VERTEC LOGGER */}
      {adminTab === "logger" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 20rem), 1fr))", gap: "1.25rem", alignItems: "start" }}>
          <section className="dcard" style={{ border: "1px solid var(--fa-border)" }}>
            <h2 className="dcard-title" style={{ marginBottom: "0.75rem" }}>Log Vertec jump test</h2>
            {athleteOnlyBookings.length === 0 ? (
              <p className="muted">No active athlete bookings to log against yet.</p>
            ) : (
              <form onSubmit={handleLogVertSubmit} style={{ display: "grid", gap: "0.85rem" }}>
                <div className="field">
                  <label htmlFor="admin-booking-select">Athlete booking</label>
                  <select id="admin-booking-select" value={selectedBookingNo} onChange={(e) => handleSelectLoggerBooking(e.target.value)}>
                    {athleteOnlyBookings.map((b) => (
                      <option key={b.bookingNumber} value={b.bookingNumber}>
                        {b.athleteName} ({b.bookingNumber})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="admin-coach-select">Evaluating coach</label>
                  <select id="admin-coach-select" value={loggerCoachId} onChange={(e) => setLoggerCoachId(e.target.value as CoachId)}>
                    {COACHES.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="admin-reach-cm">Standing reach (cm)</label>
                    <input id="admin-reach-cm" type="number" min={130} max={310} value={loggerReachCm} onChange={(e) => setLoggerReachCm(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="admin-vert-cm">Approach vertical (cm)</label>
                    <input id="admin-vert-cm" type="number" step="0.5" min={30} max={140} value={loggerVertCm} onChange={(e) => setLoggerVertCm(e.target.value)} />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="admin-logger-note">Coach note</label>
                  <textarea id="admin-logger-note" rows={2} value={loggerNote} onChange={(e) => setLoggerNote(e.target.value)} />
                </div>
                <button type="submit" className="fa-btn fa-btn--primary">Save Vertec checkpoint</button>
                {loggerSuccess && <p role="status" style={{ color: "var(--fa-green)", margin: 0 }}>{loggerSuccess}</p>}
              </form>
            )}
          </section>

          <section className="dcard" style={{ border: "1px solid var(--fa-border)" }}>
            <h2 className="dcard-title" style={{ marginBottom: "0.75rem" }}>Recent jump logs ({jumpLogs.length})</h2>
            <div style={{ display: "grid", gap: "0.65rem" }}>
              {jumpLogs.slice().reverse().map((log) => (
                <div key={log.id} style={{ padding: "0.85rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                      <strong>{log.athleteName} · {log.weekLabel} ({log.recordedDate})</strong>
                      <span
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: 600,
                          padding: "0.12rem 0.45rem",
                          borderRadius: "var(--fa-radius-pill)",
                          border: log.coachVerified ? "1px solid var(--fa-green)" : "1px solid rgba(245, 158, 11, 0.55)",
                          color: log.coachVerified ? "var(--fa-green)" : "#fbbf24",
                        }}
                      >
                        {log.coachVerified ? "Coach verified" : "Self-logged"}
                      </span>
                    </div>
                    <strong style={{ color: "var(--fa-green)", fontFamily: "var(--fa-mono)" }}>
                      {toCm(log.verticalInches)} cm ({log.verticalInches.toFixed(1)} in)
                    </strong>
                  </div>
                  <p className="muted" style={{ fontSize: "0.8rem", marginTop: "0.25rem" }}>{log.coachNote}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: SOCIAL LINKS, VIDEO REVIEWS & INQUIRIES */}
      {adminTab === "links" && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 20rem), 1fr))", gap: "1.25rem", alignItems: "start" }}>
          <section className="dcard" style={{ border: "1px solid var(--fa-border)", display: "grid", gap: "0.85rem" }}>
            <h2 className="dcard-title" style={{ margin: 0 }}>Social intake links</h2>
            {DEEP_LINKS.map((item) => (
              <div key={item.id} style={{ padding: "0.9rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)", display: "grid", gap: "0.45rem" }}>
                <strong>{item.label}</strong>
                <span className="muted" style={{ fontSize: "0.8rem" }}>{item.channelNote}</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.45rem" }}>
                  <button type="button" className="fa-btn fa-btn--primary fa-btn--small" onClick={() => handleCopyDeepLink(item, false)}>
                    {copiedId === item.id ? "Copied" : "Copy link"}
                  </button>
                  <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => handleCopyDeepLink(item, true)}>
                    {copiedId === `${item.id}-script` ? "Copied reply" : "Copy DM reply"}
                  </button>
                </div>
              </div>
            ))}
          </section>

          <section className="dcard" style={{ border: "1px solid var(--fa-border)", display: "grid", gap: "0.85rem" }}>
            <h2 className="dcard-title" style={{ margin: 0 }}>Video clips &amp; inquiries</h2>
            {videoSubmissions.map((vid) => (
              <div key={vid.id} style={{ padding: "0.9rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)", display: "grid", gap: "0.45rem" }}>
                <strong>{vid.athleteName} · {vid.clipTitle}</strong>
                <span className="muted" style={{ fontSize: "0.8rem", wordBreak: "break-word" }}>{vid.videoUrlOrNote}</span>
                <div className="field">
                  <input
                    type="text"
                    placeholder="Write plant-angle feedback..."
                    value={videoDrafts[vid.id] ?? vid.coachFeedback}
                    onChange={(e) => setVideoDrafts((d) => ({ ...d, [vid.id]: e.target.value }))}
                  />
                </div>
                <button
                  type="button"
                  className="fa-btn fa-btn--primary fa-btn--small"
                  onClick={() =>
                    runAdminMutation({
                      action: "review_video",
                      id: vid.id,
                      coachFeedback: videoDrafts[vid.id] ?? vid.coachFeedback,
                    })
                  }
                >
                  Save Coach Review ({vid.status})
                </button>
              </div>
            ))}

            {inquiries.length === 0 ? (
              <p className="muted">No contact inquiries yet.</p>
            ) : (
              inquiries.map((inq) => (
                <article key={inq.id} style={{ padding: "0.9rem", borderRadius: "0.5rem", background: "var(--fa-black)", border: "1px solid var(--fa-border)", display: "grid", gap: "0.45rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap" }}>
                    <strong>{inq.name} (Age {inq.age})</strong>
                    <span className="muted" style={{ fontSize: "0.75rem" }}>{inq.sourceChannel} · {inq.resolved ? "Resolved" : "Open"}</span>
                  </div>
                  <div className="muted" style={{ fontSize: "0.8rem" }}>{inq.interest} · {inq.phone || "No phone"} · {inq.email}</div>
                  <p style={{ margin: 0, fontSize: "0.86rem" }}>{inq.message}</p>
                  <button
                    type="button"
                    className={`fa-btn fa-btn--small ${inq.resolved ? "fa-btn--ghost" : "fa-btn--primary"}`}
                    onClick={() => runAdminMutation({ action: "resolve_inquiry", id: inq.id, resolved: !inq.resolved })}
                  >
                    {inq.resolved ? "Reopen" : "Mark resolved"}
                  </button>
                </article>
              ))
            )}
          </section>
        </div>
      )}
    </div>
  );
}
