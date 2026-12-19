import { useMemo, useState } from "react";
import { Icon } from "./Icons";
import { formatWeightUnit } from "../data/jumpPhysics";
import {
  getManilaDateKey,
  type StackPlanCategory,
  type StackPlanCustomBlock,
  type StackPlanEntryRecord,
  type WeightUnit,
} from "../db/fazoneDb";

export interface StackCategoryMeta {
  key: StackPlanCategory;
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
  border: string;
  defaultHeavy: boolean;
}

export const STACK_CATEGORY_META: Record<StackPlanCategory, StackCategoryMeta> = {
  strength_vbt: {
    key: "strength_vbt",
    label: "Strength VBT",
    shortLabel: "VBT",
    color: "#22c55e",
    bg: "rgba(34, 197, 94, 0.14)",
    border: "rgba(34, 197, 94, 0.45)",
    defaultHeavy: true,
  },
  plyo_jump: {
    key: "plyo_jump",
    label: "Plyo / Jump",
    shortLabel: "Plyo",
    color: "#f97316",
    bg: "rgba(249, 115, 22, 0.14)",
    border: "rgba(249, 115, 22, 0.45)",
    defaultHeavy: true,
  },
  sprint_speed: {
    key: "sprint_speed",
    label: "Sprint / Speed",
    shortLabel: "Sprint",
    color: "#38bdf8",
    bg: "rgba(56, 189, 248, 0.14)",
    border: "rgba(56, 189, 248, 0.45)",
    defaultHeavy: true,
  },
  game_day: {
    key: "game_day",
    label: "Game Day",
    shortLabel: "Game",
    color: "#f59e0b",
    bg: "rgba(245, 158, 11, 0.16)",
    border: "rgba(245, 158, 11, 0.55)",
    defaultHeavy: false,
  },
  recovery: {
    key: "recovery",
    label: "Recovery",
    shortLabel: "Recov",
    color: "#a78bfa",
    bg: "rgba(167, 139, 250, 0.14)",
    border: "rgba(167, 139, 250, 0.45)",
    defaultHeavy: false,
  },
};

export const STACK_CATEGORIES: readonly StackPlanCategory[] = [
  "strength_vbt",
  "plyo_jump",
  "sprint_speed",
  "game_day",
  "recovery",
];

export const VBT_ZONE_PRESETS = [
  { id: "none", label: "None / General", targetZone: null, targetVelMs: null },
  { id: "speed_strength", label: "> 1.0 m/s Speed-Strength", targetZone: "> 1.0 m/s Speed-Strength", targetVelMs: 1.1 },
  { id: "power", label: "0.75–1.0 m/s Power", targetZone: "0.75–1.0 m/s Power", targetVelMs: 0.85 },
  { id: "strength_speed", label: "0.50–0.75 m/s Strength-Speed", targetZone: "0.50–0.75 m/s Strength-Speed", targetVelMs: 0.62 },
  { id: "max_strength", label: "< 0.50 m/s Max Strength", targetZone: "< 0.50 m/s Max Strength", targetVelMs: 0.42 },
] as const;

const HEAVY_ELIGIBLE_CATEGORIES = new Set<StackPlanCategory>([
  "strength_vbt",
  "plyo_jump",
  "sprint_speed",
]);

const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

export function parseManilaDateUtc(dateKey: string): number {
  const parts = dateKey.split("-").map(Number);
  const y = parts[0] || 2026;
  const m = parts[1] || 1;
  const d = parts[2] || 1;
  return Date.UTC(y, m - 1, d, 12, 0, 0);
}

export function formatUtcDateKey(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftManilaDate(dateKey: string, deltaDays: number): string {
  return formatUtcDateKey(parseManilaDateUtc(dateKey) + deltaDays * 86_400_000);
}

export function getMondayOfWeek(dateKey: string): string {
  const ms = parseManilaDateUtc(dateKey);
  const dow = new Date(ms).getUTCDay(); // 0 = Sun, 1 = Mon ...
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  return shiftManilaDate(dateKey, diffToMon);
}

export function formatDateShort(dateKey: string): { weekday: string; monthDay: string; dayNum: string } {
  const dt = new Date(parseManilaDateUtc(dateKey));
  const dow = dt.getUTCDay();
  const weekday = WEEKDAY_SHORT[dow === 0 ? 6 : dow - 1] ?? "Mon";
  const month = MONTH_SHORT[dt.getUTCMonth()] ?? "Jan";
  const dayNum = String(dt.getUTCDate());
  return { weekday, monthDay: `${month} ${dayNum}`, dayNum };
}

export function getDatesRange(startKey: string, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(shiftManilaDate(startKey, i));
  }
  return out;
}

export function isHeavyLowerSession(entry: StackPlanEntryRecord): boolean {
  return Boolean(entry.lowerBodyHeavy) && HEAVY_ELIGIBLE_CATEGORIES.has(entry.category);
}

export interface GameDayConflict {
  entry: StackPlanEntryRecord;
  gameDayDate: string;
  gameDayTitle: string;
  offsetDays: 0 | -1;
}

export function detectGameDayConflicts(entries: StackPlanEntryRecord[]): GameDayConflict[] {
  const gameDays = entries.filter((e) => e.category === "game_day");
  if (gameDays.length === 0) return [];
  const gameDayMap = new Map<string, StackPlanEntryRecord>();
  for (const gd of gameDays) {
    if (!gameDayMap.has(gd.manilaDate)) {
      gameDayMap.set(gd.manilaDate, gd);
    }
  }
  const conflicts: GameDayConflict[] = [];
  for (const entry of entries) {
    if (entry.completed || !isHeavyLowerSession(entry)) continue;
    const sameDayGame = gameDayMap.get(entry.manilaDate);
    if (sameDayGame) {
      conflicts.push({
        entry,
        gameDayDate: sameDayGame.manilaDate,
        gameDayTitle: sameDayGame.title,
        offsetDays: 0,
      });
      continue;
    }
    const nextDay = shiftManilaDate(entry.manilaDate, 1);
    const nextDayGame = gameDayMap.get(nextDay);
    if (nextDayGame) {
      conflicts.push({
        entry,
        gameDayDate: nextDayGame.manilaDate,
        gameDayTitle: nextDayGame.title,
        offsetDays: -1,
      });
    }
  }
  return conflicts;
}

export function computeStackStreakDays(entries: StackPlanEntryRecord[], todayKey = getManilaDateKey()): number {
  const doneByDate = new Set<string>();
  for (const e of entries) {
    if (e.completed) doneByDate.add(e.manilaDate);
  }
  if (doneByDate.size === 0) return 0;
  let cursor = doneByDate.has(todayKey) ? todayKey : shiftManilaDate(todayKey, -1);
  if (!doneByDate.has(cursor)) return 0;
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    if (!doneByDate.has(cursor)) break;
    streak += 1;
    cursor = shiftManilaDate(cursor, -1);
  }
  return streak;
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

interface DraftBlock {
  id: string;
  name: string;
  sets: string;
  reps: string;
  loadInput: string;
  targetRpe: string;
  targetVelMs: string;
}

export default function TrainingStackCalendar({
  profileId,
  entries,
  weightUnit,
  onSavePlanEntry,
  onDeletePlanEntry,
  onOpenLabSuite,
}: {
  profileId: string;
  entries: StackPlanEntryRecord[];
  weightUnit: WeightUnit;
  onSavePlanEntry: (
    entry: Omit<StackPlanEntryRecord, "syncStatus" | "manilaDate" | "updatedAt"> & {
      manilaDate?: string;
      updatedAt?: string;
    }
  ) => Promise<void> | void;
  onDeletePlanEntry: (id: string) => Promise<void> | void;
  onOpenLabSuite?: (suite: "jump" | "lift" | "sprint") => void;
}) {
  const todayKey = useMemo(() => getManilaDateKey(), []);
  const [viewMode, setViewMode] = useState<"week" | "block">("week");
  const [weekStart, setWeekStart] = useState<string>(() => getMondayOfWeek(getManilaDateKey()));
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  // Composer state
  const [category, setCategory] = useState<StackPlanCategory>("strength_vbt");
  const [title, setTitle] = useState<string>("");
  const [zonePresetId, setZonePresetId] = useState<string>("strength_speed");
  const [targetRpe, setTargetRpe] = useState<string>("8");
  const [lowerBodyHeavy, setLowerBodyHeavy] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>("");
  const [blocks, setBlocks] = useState<DraftBlock[]>([]);

  const visibleDates = useMemo(
    () => getDatesRange(weekStart, viewMode === "week" ? 7 : 28),
    [weekStart, viewMode]
  );

  const visibleDateSet = useMemo(() => new Set(visibleDates), [visibleDates]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, StackPlanEntryRecord[]>();
    for (const e of entries) {
      const list = map.get(e.manilaDate) ?? [];
      list.push(e);
      map.set(e.manilaDate, list);
    }
    return map;
  }, [entries]);

  const weekDates = useMemo(() => getDatesRange(weekStart, 7), [weekStart]);
  const weekEntries = useMemo(
    () => entries.filter((e) => weekDates.includes(e.manilaDate)),
    [entries, weekDates]
  );
  const weekDone = weekEntries.filter((e) => e.completed).length;
  const weekCompliancePct = weekEntries.length > 0 ? Math.round((weekDone / weekEntries.length) * 100) : null;
  const streakDays = useMemo(() => computeStackStreakDays(entries, todayKey), [entries, todayKey]);

  const breakdown = useMemo(() => {
    const counts: Record<StackPlanCategory, number> = {
      strength_vbt: 0,
      plyo_jump: 0,
      sprint_speed: 0,
      game_day: 0,
      recovery: 0,
    };
    for (const e of entries) {
      if (visibleDateSet.has(e.manilaDate)) {
        counts[e.category] += 1;
      }
    }
    return counts;
  }, [entries, visibleDateSet]);

  const conflicts = useMemo(() => detectGameDayConflicts(entries), [entries]);
  const visibleConflicts = useMemo(
    () => conflicts.filter((c) => visibleDateSet.has(c.entry.manilaDate) || visibleDateSet.has(c.gameDayDate)),
    [conflicts, visibleDateSet]
  );

  const weekLabel = useMemo(() => {
    const first = formatDateShort(weekStart);
    const last = formatDateShort(shiftManilaDate(weekStart, viewMode === "week" ? 6 : 27));
    return `${first.monthDay} – ${last.monthDay}`;
  }, [weekStart, viewMode]);

  const openComposerForDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    setComposerOpen(true);
    setStatusMsg(null);
  };

  const handleCategoryChange = (next: StackPlanCategory) => {
    setCategory(next);
    setLowerBodyHeavy(STACK_CATEGORY_META[next].defaultHeavy);
    if (next === "strength_vbt") {
      setZonePresetId("strength_speed");
    } else if (next === "plyo_jump") {
      setZonePresetId("speed_strength");
    } else if (next !== "sprint_speed") {
      setZonePresetId("none");
    }
  };

  const addBlockRow = () => {
    setBlocks((prev) => [
      ...prev,
      {
        id: makeUid("blk"),
        name: "",
        sets: "3",
        reps: "5",
        loadInput: "",
        targetRpe: "8",
        targetVelMs: "",
      },
    ]);
  };

  const updateBlockRow = (id: string, patch: Partial<DraftBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const removeBlockRow = (id: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
  };

  const handleCreateEntry = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setStatusMsg("Enter a session title before adding it to your stack.");
      return;
    }
    const preset = VBT_ZONE_PRESETS.find((z) => z.id === zonePresetId) ?? VBT_ZONE_PRESETS[0];
    const parsedRpe = targetRpe.trim() ? Number(targetRpe) : null;
    const safeRpe =
      parsedRpe !== null && Number.isFinite(parsedRpe) ? Math.min(10, Math.max(6, Math.round(parsedRpe * 2) / 2)) : null;

    const customBlocks: StackPlanCustomBlock[] = [];
    for (const b of blocks) {
      const bName = b.name.trim();
      if (!bName) continue;
      const setsNum = Math.min(20, Math.max(1, Math.round(Number(b.sets) || 3)));
      const rawLoad = b.loadInput.trim() ? Number(b.loadInput) : NaN;
      const loadKg =
        Number.isFinite(rawLoad) && rawLoad >= 0
          ? weightUnit === "lb"
            ? Math.round((rawLoad / 2.20462) * 10) / 10
            : Math.round(rawLoad * 10) / 10
          : undefined;
      const bRpeRaw = b.targetRpe.trim() ? Number(b.targetRpe) : NaN;
      const bRpe = Number.isFinite(bRpeRaw) ? Math.min(10, Math.max(6, bRpeRaw)) : undefined;
      const bVelRaw = b.targetVelMs.trim() ? Number(b.targetVelMs) : NaN;
      const bVel = Number.isFinite(bVelRaw) && bVelRaw > 0 && bVelRaw <= 5 ? bVelRaw : undefined;
      customBlocks.push({
        name: bName.slice(0, 60),
        sets: setsNum,
        reps: (b.reps.trim() || "5").slice(0, 24),
        ...(loadKg !== undefined ? { loadKg } : {}),
        ...(bRpe !== undefined ? { targetRpe: bRpe } : {}),
        ...(bVel !== undefined ? { targetVelMs: bVel } : {}),
      });
    }

    setBusy(true);
    try {
      await onSavePlanEntry({
        id: makeUid("stk"),
        profileId,
        manilaDate: selectedDate,
        category,
        title: cleanTitle.slice(0, 80),
        targetRpe: safeRpe,
        targetVelMs: preset.targetVelMs,
        targetZone: preset.targetZone,
        lowerBodyHeavy: HEAVY_ELIGIBLE_CATEGORIES.has(category) ? lowerBodyHeavy : false,
        completed: false,
        notes: notes.trim().slice(0, 220),
        customBlocks,
      });
      setTitle("");
      setNotes("");
      setBlocks([]);
      setComposerOpen(false);
      setStatusMsg(`Added "${cleanTitle}" on ${selectedDate}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCompleted = async (entry: StackPlanEntryRecord) => {
    await onSavePlanEntry({
      ...entry,
      completed: !entry.completed,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSeedDefaultWeek = async () => {
    setBusy(true);
    setStatusMsg(null);
    const seed: Array<{
      dayOffset: number;
      category: StackPlanCategory;
      title: string;
      targetRpe: number | null;
      targetVelMs: number | null;
      targetZone: string | null;
      lowerBodyHeavy: boolean;
      notes: string;
      customBlocks: StackPlanCustomBlock[];
    }> = [
      {
        dayOffset: 0,
        category: "strength_vbt",
        title: "Strength VBT: Lower Power",
        targetRpe: 8,
        targetVelMs: 0.62,
        targetZone: "0.50–0.75 m/s Strength-Speed",
        lowerBodyHeavy: true,
        notes: "Stop sets at 20% velocity loss to preserve explosiveness.",
        customBlocks: [
          { name: "Back Squat (Full)", sets: 4, reps: "4", loadKg: 100, targetRpe: 8, targetVelMs: 0.62 },
          { name: "RDL", sets: 3, reps: "6", loadKg: 80, targetRpe: 7.5 },
        ],
      },
      {
        dayOffset: 1,
        category: "sprint_speed",
        title: "10–20m Accel & Mechanics",
        targetRpe: 7.5,
        targetVelMs: null,
        targetZone: null,
        lowerBodyHeavy: false,
        notes: "Full 2–3 min recovery between maximal sprint reps.",
        customBlocks: [
          { name: "10m Start Splits", sets: 4, reps: "1", targetRpe: 8 },
          { name: "20m Flying Build", sets: 3, reps: "1", targetRpe: 7.5 },
        ],
      },
      {
        dayOffset: 2,
        category: "recovery",
        title: "Tendon Isos & Mobility Reset",
        targetRpe: null,
        targetVelMs: null,
        targetZone: null,
        lowerBodyHeavy: false,
        notes: "Spanish squat iso holds, ankle dorsiflexion, 8h+ sleep target.",
        customBlocks: [],
      },
      {
        dayOffset: 3,
        category: "plyo_jump",
        title: "Reactive Plyo & Depth RSI",
        targetRpe: 8,
        targetVelMs: 1.1,
        targetZone: "> 1.0 m/s Speed-Strength",
        lowerBodyHeavy: true,
        notes: "Prioritize minimal GCT (<=250 ms) and crisp landing mechanics.",
        customBlocks: [
          { name: "Depth Jump (30cm)", sets: 4, reps: "4", targetRpe: 8 },
          { name: "Repeat 10/5 Hops", sets: 2, reps: "10", targetRpe: 7.5 },
        ],
      },
      {
        dayOffset: 4,
        category: "strength_vbt",
        title: "Speed-Strength Primer",
        targetRpe: 6.5,
        targetVelMs: 1.1,
        targetZone: "> 1.0 m/s Speed-Strength",
        lowerBodyHeavy: false,
        notes: "Light, fast intent day ahead of weekend competition.",
        customBlocks: [
          { name: "Trap Bar Jump", sets: 3, reps: "3", loadKg: 60, targetVelMs: 1.1 },
        ],
      },
      {
        dayOffset: 5,
        category: "game_day",
        title: "Game Day / Scrimmage",
        targetRpe: 9,
        targetVelMs: null,
        targetZone: null,
        lowerBodyHeavy: false,
        notes: "Auto-balancer protects this day and D-1 from heavy lower-body fatigue.",
        customBlocks: [],
      },
      {
        dayOffset: 6,
        category: "recovery",
        title: "Active Flush & Fueling",
        targetRpe: null,
        targetVelMs: null,
        targetZone: null,
        lowerBodyHeavy: false,
        notes: "Light walk, tissue work, electrolytes, and sleep recovery.",
        customBlocks: [],
      },
    ];

    try {
      for (const item of seed) {
        const manilaDate = shiftManilaDate(weekStart, item.dayOffset);
        await onSavePlanEntry({
          id: makeUid(`seed-${item.dayOffset}`),
          profileId,
          manilaDate,
          category: item.category,
          title: item.title,
          targetRpe: item.targetRpe,
          targetVelMs: item.targetVelMs,
          targetZone: item.targetZone,
          lowerBodyHeavy: item.lowerBodyHeavy,
          completed: false,
          notes: item.notes,
          customBlocks: item.customBlocks,
        });
      }
      setStatusMsg(`Seeded balanced 7-day FA Zone hybrid week starting ${weekStart}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleRebalanceWeek = async () => {
    const activeConflicts = detectGameDayConflicts(entries);
    if (activeConflicts.length === 0) return;

    setBusy(true);
    setStatusMsg(null);

    const gameDateSet = new Set(entries.filter((e) => e.category === "game_day").map((e) => e.manilaDate));
    const heavyCountByDate = new Map<string, number>();
    for (const e of entries) {
      if (isHeavyLowerSession(e)) {
        heavyCountByDate.set(e.manilaDate, (heavyCountByDate.get(e.manilaDate) ?? 0) + 1);
      }
    }

    const isSafeDate = (dateKey: string): boolean => {
      if (gameDateSet.has(dateKey)) return false;
      const nextDay = shiftManilaDate(dateKey, 1);
      if (gameDateSet.has(nextDay)) return false;
      return true;
    };

    const movedSummaries: string[] = [];
    const candidateOffsets = [2, 3, 4, -2, -3, 5, 6, -4, -5, 7];

    try {
      for (const conflict of activeConflicts) {
        const { entry, gameDayDate } = conflict;
        const oldDate = entry.manilaDate;
        let chosenDate: string | null = null;

        // Pass 1: find an open safe day with zero heavy lower-body sessions
        for (const off of candidateOffsets) {
          const cand = shiftManilaDate(gameDayDate, off);
          if (isSafeDate(cand) && (heavyCountByDate.get(cand) ?? 0) === 0) {
            chosenDate = cand;
            break;
          }
        }
        // Pass 2: fallback to any safe non-game, non-(D-1) day
        if (!chosenDate) {
          for (const off of candidateOffsets) {
            const cand = shiftManilaDate(gameDayDate, off);
            if (isSafeDate(cand)) {
              chosenDate = cand;
              break;
            }
          }
        }

        if (!chosenDate) continue;

        heavyCountByDate.set(oldDate, Math.max(0, (heavyCountByDate.get(oldDate) ?? 1) - 1));
        heavyCountByDate.set(chosenDate, (heavyCountByDate.get(chosenDate) ?? 0) + 1);

        const tag = `[Rebalanced off ${gameDayDate}]`;
        const nextNotes = entry.notes.includes(tag) ? entry.notes : `${entry.notes ? `${entry.notes} ` : ""}${tag}`.slice(0, 220);

        await onSavePlanEntry({
          ...entry,
          manilaDate: chosenDate,
          notes: nextNotes,
          updatedAt: new Date().toISOString(),
        });
        movedSummaries.push(`${entry.title}: ${oldDate} → ${chosenDate}`);
      }
      setStatusMsg(
        movedSummaries.length > 0
          ? `Rebalanced ${movedSummaries.length} session(s): ${movedSummaries.join("; ")}.`
          : "No open non-conflicting date found nearby."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-section stk-shell">
      {/* Header & View Controls */}
      <section className="dcard stk-header-card">
        <div className="stk-header-top">
          <div>
            <h2 className="stk-title">Training Stack Planner</h2>
            <p className="muted" style={{ fontSize: "0.84rem" }}>
              Schedule VBT lifts, plyos, sprints, games &amp; recovery in one microcycle.
            </p>
          </div>
          <div className="stk-header-actions">
            <div className="stk-toggle-group" role="tablist" aria-label="Planner view range">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "week"}
                className={`stk-toggle-btn ${viewMode === "week" ? "is-active" : ""}`}
                onClick={() => setViewMode("week")}
              >
                7-Day
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "block"}
                className={`stk-toggle-btn ${viewMode === "block" ? "is-active" : ""}`}
                onClick={() => setViewMode("block")}
              >
                4-Week
              </button>
            </div>
            <button
              type="button"
              className="fa-btn fa-btn--primary fa-btn--small"
              onClick={() => openComposerForDate(selectedDate)}
            >
              <Icon name="plus" size={14} /> Add Session
            </button>
          </div>
        </div>

        {/* Date Navigation & Quick-Seed */}
        <div className="stk-nav-row">
          <div className="stk-nav-arrows">
            <button
              type="button"
              className="mini-pill"
              onClick={() => setWeekStart(shiftManilaDate(weekStart, viewMode === "week" ? -7 : -28))}
              aria-label="Previous period"
            >
              <Icon name="back" size={14} /> Prev
            </button>
            <button
              type="button"
              className="mini-pill"
              onClick={() => setWeekStart(getMondayOfWeek(todayKey))}
            >
              This Week
            </button>
            <button
              type="button"
              className="mini-pill"
              onClick={() => setWeekStart(shiftManilaDate(weekStart, viewMode === "week" ? 7 : 28))}
              aria-label="Next period"
            >
              Next <Icon name="chevron" size={14} />
            </button>
          </div>

          <span className="stk-range-label">{weekLabel}</span>

          <button
            type="button"
            className="mini-pill"
            disabled={busy}
            onClick={() => void handleSeedDefaultWeek()}
          >
            <Icon name="refresh" size={13} /> Seed Default Week
          </button>
        </div>

        {/* Live Compliance, Streak & Category Breakdown */}
        <div className="stk-kpi-strip">
          <div className="stk-kpi">
            <span>Weekly Compliance</span>
            <strong style={{ color: "var(--fa-green)" }}>
              {weekCompliancePct !== null ? `${weekCompliancePct}%` : "—"}
            </strong>
            <small>{weekDone}/{weekEntries.length} done</small>
          </div>
          <div className="stk-kpi">
            <span>Current Streak</span>
            <strong>{streakDays}d</strong>
            <small>consecutive</small>
          </div>
          <div className="stk-kpi stk-kpi--breakdown">
            <span>Category Breakdown</span>
            <div className="stk-breakdown-pills">
              {STACK_CATEGORIES.map((cat) => {
                const meta = STACK_CATEGORY_META[cat];
                return (
                  <span
                    key={cat}
                    className="stk-cat-count"
                    style={{ borderColor: meta.border, color: meta.color, background: meta.bg }}
                  >
                    {meta.shortLabel} <b>{breakdown[cat]}</b>
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Game-Day Auto-Balancer Warning Banner */}
      {visibleConflicts.length > 0 && (
        <section className="stk-conflict-banner" role="alert">
          <div className="stk-conflict-body">
            <div className="stk-conflict-title">
              <Icon name="activity" size={16} />
              <strong>
                Game-Day Conflict Detected ({visibleConflicts.length})
              </strong>
            </div>
            <p className="stk-conflict-text">
              Heavy lower-body work is scheduled on a game day (D) or the day before (D-1):{" "}
              {visibleConflicts
                .slice(0, 3)
                .map(
                  (c) =>
                    `"${c.entry.title}" (${c.offsetDays === 0 ? `same day as ${c.gameDayDate}` : `D-1 before ${c.gameDayDate}`})`
                )
                .join(", ")}
              {visibleConflicts.length > 3 ? ` +${visibleConflicts.length - 3} more` : ""}.
            </p>
          </div>
          <button
            type="button"
            className="fa-btn fa-btn--primary fa-btn--small"
            disabled={busy}
            onClick={() => void handleRebalanceWeek()}
          >
            <Icon name="swap" size={14} /> Rebalance Week
          </button>
        </section>
      )}

      {statusMsg && (
        <div className="stk-status-note" role="status">
          <span>{statusMsg}</span>
          <button type="button" className="link-btn" onClick={() => setStatusMsg(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Custom Session / Block Composer */}
      {composerOpen && (
        <section className="dcard stk-composer" aria-label="Custom session composer">
          <div className="stk-composer__head">
            <h3 style={{ margin: 0, fontSize: "1.02rem" }}>Add Session / Training Block</h3>
            <button
              type="button"
              className="mini-pill"
              onClick={() => setComposerOpen(false)}
              aria-label="Close composer"
            >
              <Icon name="close" size={14} /> Close
            </button>
          </div>

          <form className="stk-composer__form" onSubmit={handleCreateEntry}>
            <div className="stk-form-grid">
              <label className="field">
                <span>Date</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value || todayKey)}
                  required
                />
              </label>

              <label className="field">
                <span>Category</span>
                <select
                  value={category}
                  onChange={(e) => handleCategoryChange(e.target.value as StackPlanCategory)}
                >
                  {STACK_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {STACK_CATEGORY_META[cat].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field stk-col-span-2">
                <span>Session Title</span>
                <input
                  type="text"
                  placeholder="e.g. Heavy Squat VBT + Reactive Hops"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={80}
                  required
                />
              </label>

              <label className="field">
                <span>VBT Target Velocity Zone</span>
                <select value={zonePresetId} onChange={(e) => setZonePresetId(e.target.value)}>
                  {VBT_ZONE_PRESETS.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Target RPE (6–10)</span>
                <input
                  type="number"
                  min={6}
                  max={10}
                  step={0.5}
                  value={targetRpe}
                  onChange={(e) => setTargetRpe(e.target.value)}
                  placeholder="8"
                />
              </label>
            </div>

            {HEAVY_ELIGIBLE_CATEGORIES.has(category) && (
              <label className="stk-heavy-toggle">
                <input
                  type="checkbox"
                  checked={lowerBodyHeavy}
                  onChange={(e) => setLowerBodyHeavy(e.target.checked)}
                />
                <span>
                  <strong>Heavy Lower-Body</strong> — flag for Game-Day Auto-Balancer (warns on D or D-1)
                </span>
              </label>
            )}

            {/* Optional Exercise Blocks */}
            <div className="stk-blocks-builder">
              <div className="stk-blocks-builder__head">
                <strong>Exercise Blocks (optional)</strong>
                <button type="button" className="mini-pill" onClick={addBlockRow}>
                  <Icon name="plus" size={13} /> Add Exercise
                </button>
              </div>
              {blocks.map((b) => (
                <div key={b.id} className="stk-block-row">
                  <input
                    type="text"
                    placeholder="Exercise name"
                    value={b.name}
                    onChange={(e) => updateBlockRow(b.id, { name: e.target.value })}
                  />
                  <input
                    type="number"
                    min={1}
                    max={20}
                    placeholder="Sets"
                    aria-label="Sets"
                    value={b.sets}
                    onChange={(e) => updateBlockRow(b.id, { sets: e.target.value })}
                  />
                  <input
                    type="text"
                    placeholder="Reps"
                    aria-label="Reps"
                    value={b.reps}
                    onChange={(e) => updateBlockRow(b.id, { reps: e.target.value })}
                  />
                  <input
                    type="number"
                    min={0}
                    step={0.5}
                    placeholder={weightUnit.toUpperCase()}
                    aria-label={`Load in ${weightUnit}`}
                    value={b.loadInput}
                    onChange={(e) => updateBlockRow(b.id, { loadInput: e.target.value })}
                  />
                  <input
                    type="number"
                    min={6}
                    max={10}
                    step={0.5}
                    placeholder="RPE"
                    aria-label="Target RPE"
                    value={b.targetRpe}
                    onChange={(e) => updateBlockRow(b.id, { targetRpe: e.target.value })}
                  />
                  <input
                    type="number"
                    min={0.1}
                    max={3.5}
                    step={0.05}
                    placeholder="m/s"
                    aria-label="Target velocity m/s"
                    value={b.targetVelMs}
                    onChange={(e) => updateBlockRow(b.id, { targetVelMs: e.target.value })}
                  />
                  <button
                    type="button"
                    className="stk-icon-del"
                    aria-label="Remove block"
                    onClick={() => removeBlockRow(b.id)}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              ))}
            </div>

            <label className="field">
              <span>Notes</span>
              <textarea
                rows={2}
                placeholder="Stop thresholds, warm-up focus, or recovery notes..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={220}
              />
            </label>

            <div className="stk-composer__foot">
              <button type="button" className="fa-btn fa-btn--ghost fa-btn--small" onClick={() => setComposerOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="fa-btn fa-btn--primary fa-btn--small" disabled={busy}>
                <Icon name="check" size={14} /> Save to Stack
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Empty State Quick-Seed Prompt */}
      {entries.length === 0 && !composerOpen && (
        <section className="dcard stk-empty-card">
          <Icon name="calendar" size={28} />
          <h3>No sessions scheduled yet</h3>
          <p className="muted" style={{ maxWidth: "44ch" }}>
            Load a balanced 7-day hybrid microcycle combining Strength VBT, Sprint Mechanics, Depth Jump RSI, Game Day, and Recovery — or add custom sessions.
          </p>
          <div style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap", justifyContent: "center" }}>
            <button
              type="button"
              className="fa-btn fa-btn--primary fa-btn--small"
              disabled={busy}
              onClick={() => void handleSeedDefaultWeek()}
            >
              <Icon name="zap" size={14} /> Quick-Seed Default FA Zone Week
            </button>
            <button
              type="button"
              className="fa-btn fa-btn--ghost fa-btn--small"
              onClick={() => openComposerForDate(todayKey)}
            >
              <Icon name="plus" size={14} /> Create Custom Session
            </button>
          </div>
        </section>
      )}

      {/* 7-Day Week Grid OR 4-Week Block Grid */}
      <div className={viewMode === "week" ? "stk-week-grid" : "stk-block-grid"}>
        {visibleDates.map((dateKey) => {
          const dInfo = formatDateShort(dateKey);
          const dayItems = entriesByDate.get(dateKey) ?? [];
          const isToday = dateKey === todayKey;
          const conflictIds = new Set(
            conflicts.filter((c) => c.entry.manilaDate === dateKey).map((c) => c.entry.id)
          );

          if (viewMode === "block") {
            return (
              <div
                key={dateKey}
                className={`stk-block-cell ${isToday ? "is-today" : ""} ${conflictIds.size > 0 ? "is-conflict" : ""}`}
                onClick={() => openComposerForDate(dateKey)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openComposerForDate(dateKey);
                  }
                }}
              >
                <div className="stk-block-cell__head">
                  <span className="stk-block-cell__num">{dInfo.dayNum}</span>
                  <span className="stk-block-cell__wd">{dInfo.weekday}</span>
                </div>
                <div className="stk-block-dots">
                  {dayItems.map((it) => {
                    const meta = STACK_CATEGORY_META[it.category];
                    return (
                      <span
                        key={it.id}
                        className={`stk-block-chip ${it.completed ? "is-done" : ""}`}
                        style={{ borderLeftColor: meta.color, background: meta.bg }}
                        title={`${it.title}${it.completed ? " (Done)" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleCompleted(it);
                        }}
                      >
                        {it.completed ? "✓ " : ""}
                        {meta.shortLabel}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          }

          return (
            <section
              key={dateKey}
              className={`stk-day-card ${isToday ? "is-today" : ""} ${conflictIds.size > 0 ? "is-conflict" : ""}`}
            >
              <header className="stk-day-card__head">
                <div>
                  <strong className="stk-day-card__wd">{dInfo.weekday}</strong>
                  <span className="stk-day-card__date">{dInfo.monthDay}</span>
                  {isToday && <span className="stk-today-badge">Today</span>}
                </div>
                <button
                  type="button"
                  className="stk-add-mini"
                  aria-label={`Add session on ${dateKey}`}
                  onClick={() => openComposerForDate(dateKey)}
                >
                  <Icon name="plus" size={14} />
                </button>
              </header>

              {dayItems.length === 0 ? (
                <p className="stk-day-empty">Open slot</p>
              ) : (
                <div className="stk-day-items">
                  {dayItems.map((item) => {
                    const meta = STACK_CATEGORY_META[item.category];
                    const hasConflict = conflictIds.has(item.id);
                    const labSuite =
                      item.category === "strength_vbt"
                        ? "lift"
                        : item.category === "plyo_jump"
                          ? "jump"
                          : item.category === "sprint_speed"
                            ? "sprint"
                            : null;
                    return (
                      <article
                        key={item.id}
                        className={`stk-item-card ${item.completed ? "is-done" : ""} ${hasConflict ? "is-conflict" : ""}`}
                        style={{ borderLeftColor: meta.color }}
                      >
                        <div className="stk-item-card__top">
                          <span
                            className="stk-cat-badge"
                            style={{ color: meta.color, background: meta.bg, borderColor: meta.border }}
                          >
                            {meta.label}
                          </span>
                          <div className="stk-item-actions">
                            <button
                              type="button"
                              className={`stk-done-btn ${item.completed ? "is-checked" : ""}`}
                              aria-label={item.completed ? `Mark ${item.title} pending` : `Mark ${item.title} done`}
                              onClick={() => void handleToggleCompleted(item)}
                            >
                              <Icon name="check" size={12} />
                              {item.completed ? "Done" : "Pending"}
                            </button>
                            <button
                              type="button"
                              className="stk-icon-del"
                              aria-label={`Delete ${item.title}`}
                              onClick={() => void onDeletePlanEntry(item.id)}
                            >
                              <Icon name="close" size={13} />
                            </button>
                          </div>
                        </div>

                        <strong className="stk-item-title">{item.title}</strong>

                        <div className="stk-item-meta">
                          {item.targetZone && <span>{item.targetZone}</span>}
                          {item.targetRpe !== null && <span>RPE {item.targetRpe}</span>}
                          {isHeavyLowerSession(item) && (
                            <span className="stk-heavy-tag">Heavy Lower</span>
                          )}
                          {hasConflict && (
                            <span className="stk-conflict-tag">Game-Day Conflict</span>
                          )}
                        </div>

                        {item.customBlocks.length > 0 && (
                          <ul className="stk-item-blocks">
                            {item.customBlocks.map((b, i) => (
                              <li key={`${item.id}-b-${i}`}>
                                <span>{b.name}</span>
                                <b>
                                  {b.sets}×{b.reps}
                                  {b.loadKg !== undefined ? ` @ ${formatWeightUnit(b.loadKg, weightUnit)}` : ""}
                                  {b.targetVelMs !== undefined ? ` · ${b.targetVelMs} m/s` : ""}
                                </b>
                              </li>
                            ))}
                          </ul>
                        )}

                        {item.notes && <p className="stk-item-notes">{item.notes}</p>}

                        {labSuite && onOpenLabSuite && (
                          <button
                            type="button"
                            className="stk-open-lab-link"
                            onClick={() => onOpenLabSuite(labSuite)}
                          >
                            Open {labSuite === "lift" ? "Lift VBT" : labSuite === "jump" ? "Jump Lab" : "Sprint Lab"} →
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
