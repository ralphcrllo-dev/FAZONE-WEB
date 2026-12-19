import { useCallback, useEffect, useMemo, useState } from "react";
import type { AthleteTier, EquipmentTrack } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import TrainingStackCalendar from "../components/TrainingStackCalendar";
import { FLAGSHIP_PROGRAM, peso } from "../data";
import { advanceWorkoutDay, resolveDayWorkout } from "../data/programSystem";
import { computeReadinessScore } from "../data/recoveryEngine";
import {
  clearCachedAccountSession,
  createDefaultSorenessMap,
  deleteStackPlanEntryLocal,
  ensureAthleteProfileForAccount,
  flushOfflineSyncQueue,
  getAppPreferences,
  getCachedAccountSession,
  getTodayRecoveryCheckin,
  hydrateFromRemoteAccount,
  listJumpMeasurements,
  listLiftVbtSessions,
  listMediaBlobs,
  listRecoveryCheckins,
  listSprintSessions,
  listStackPlanEntries,
  listWorkoutSessions,
  saveAppPreferences,
  saveCachedAccountSession,
  saveJumpMeasurementLocal,
  saveLiftVbtSessionLocal,
  saveRecoveryCheckinLocal,
  saveSprintSessionLocal,
  saveStackPlanEntryLocal,
  saveWorkoutSessionLocal,
  updateAthleteProfileLocal,
  type AppPreferencesRecord,
  type AthleteProfileLocal,
  type JointZoneId,
  type JumpMeasurementRecord,
  type LiftVbtSessionRecord,
  type LoggedExerciseRecord,
  type MediaBlobRecord,
  type RecoveryCheckinRecord,
  type SprintSessionRecord,
  type StackPlanEntryRecord,
  type WorkoutSessionRecord,
} from "../db/fazoneDb";
import { authGetSession, authPostAction, portalApiCall, type PublicAthleteAccount } from "../lib/api";
import {
  hasInstallPrompt,
  isIosDevice,
  isRunningStandalone,
  subscribeConnectivity,
  subscribeInstallState,
  triggerInstallPrompt,
} from "../lib/pwa";
import type { Route } from "../router";
import Measure from "./Measure";
import ProgressView from "./ProgressView";
import RecoveryView from "./RecoveryView";
import TodayView from "./TodayView";
import WorkoutsView from "./WorkoutsView";

export type AppTab = "today" | "planner" | "workouts" | "analyzer" | "recovery" | "progress";
export type LabSuite = "jump" | "lift" | "sprint";

export default function AppWorkspace({
  account,
  onAccountChange,
  go,
}: {
  account: PublicAthleteAccount | null;
  onAccountChange: (acc: PublicAthleteAccount | null) => void;
  go: (r: Route, q?: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<AppTab>("today");
  const [labSuite, setLabSuite] = useState<LabSuite>("jump");
  const [checkingAccess, setCheckingAccess] = useState(true);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine !== false : true
  );
  const [canInstall, setCanInstall] = useState(() => hasInstallPrompt());
  const [refreshingPayStatus, setRefreshingPayStatus] = useState(false);
  const [refreshPayError, setRefreshPayError] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncingNow, setSyncingNow] = useState(false);

  const [prefs, setPrefs] = useState<AppPreferencesRecord | null>(null);
  const [profile, setProfile] = useState<AthleteProfileLocal | null>(null);
  const [workouts, setWorkouts] = useState<WorkoutSessionRecord[]>([]);
  const [measurements, setMeasurements] = useState<JumpMeasurementRecord[]>([]);
  const [liftSessions, setLiftSessions] = useState<LiftVbtSessionRecord[]>([]);
  const [sprintSessions, setSprintSessions] = useState<SprintSessionRecord[]>([]);
  const [stackPlans, setStackPlans] = useState<StackPlanEntryRecord[]>([]);
  const [recentCheckins, setRecentCheckins] = useState<RecoveryCheckinRecord[]>([]);
  const [todayCheckin, setTodayCheckin] = useState<RecoveryCheckinRecord | null>(null);
  const [mediaBlobs, setMediaBlobs] = useState<MediaBlobRecord[]>([]);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  const [runnerOpen, setRunnerOpen] = useState(false);
  const [runnerWeek, setRunnerWeek] = useState<1 | 2 | 3 | 4>(1);
  const [runnerDay, setRunnerDay] = useState<1 | 2 | 3 | 4 | 5>(1);

  useEffect(() => {
    const unsubConn = subscribeConnectivity((online) => setIsOnline(online));
    const unsubInst = subscribeInstallState(() => setCanInstall(hasInstallPrompt()));
    return () => {
      unsubConn();
      unsubInst();
    };
  }, []);

  const loadLocalWorkspace = useCallback(async (acc: PublicAthleteAccount) => {
    setWorkspaceError(null);
    try {
      const prof = await ensureAthleteProfileForAccount({
        accountId: acc.id,
        fullName: acc.fullName,
        age: acc.age,
        trainingState: acc.trainingState,
      });
      await hydrateFromRemoteAccount(prof.id, acc);

      const [p, w, j, l, sp, st, cList, tCheck, blobs] = await Promise.all([
        getAppPreferences(),
        listWorkoutSessions(prof.id),
        listJumpMeasurements(prof.id),
        listLiftVbtSessions(prof.id),
        listSprintSessions(prof.id),
        listStackPlanEntries(prof.id),
        listRecoveryCheckins(prof.id),
        getTodayRecoveryCheckin(prof.id),
        listMediaBlobs(prof.id),
      ]);

      const unsynced =
        w.filter((x) => x.syncStatus === "pending").length +
        j.filter((x) => x.syncStatus === "pending").length +
        l.filter((x) => x.syncStatus === "pending").length +
        sp.filter((x) => x.syncStatus === "pending").length +
        st.filter((x) => x.syncStatus === "pending").length +
        cList.filter((x) => x.syncStatus === "pending").length;

      setPrefs(p);
      setProfile(prof);
      setRunnerWeek(prof.currentWeek);
      setRunnerDay(prof.currentDay);
      setWorkouts(w);
      setMeasurements(j);
      setLiftSessions(l);
      setSprintSessions(sp);
      setStackPlans(st);
      setRecentCheckins(cList);
      setTodayCheckin(tCheck);
      setMediaBlobs(blobs);
      setPendingSyncCount(unsynced);
    } catch (err) {
      setWorkspaceError(
        err instanceof Error
          ? `Could not initialize offline training storage: ${err.message}`
          : "Could not initialize local training storage on this browser."
      );
    }
  }, []);

  // Verify Account Session Online (authoritative) OR Offline via IndexedDB
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (isOnline) {
          const live = await authGetSession().catch(() => null);
          if (!active) return;
          if (live !== null) {
            if (!live.authenticated || !live.account) {
              await clearCachedAccountSession().catch(() => {});
              if (active) {
                onAccountChange(null);
                setProfile(null);
                setCheckingAccess(false);
              }
              return;
            }
            const changed =
              !account ||
              live.account.id !== account.id ||
              live.account.hasPaidAccess !== account.hasPaidAccess ||
              (live.account.pendingBookingNumber ?? null) !== (account.pendingBookingNumber ?? null) ||
              (live.account.pendingPaymentRef ?? null) !== (account.pendingPaymentRef ?? null) ||
              live.account.updatedAt !== account.updatedAt;
            if (changed) {
              onAccountChange(live.account);
            }
            await saveCachedAccountSession({
              accountId: live.account.id,
              email: live.account.email,
              fullName: live.account.fullName,
              age: live.account.age,
              hasPaidAccess: live.account.hasPaidAccess,
              paidProgramId: live.account.paidProgramId,
              paidAt: live.account.paidAt,
              pendingBookingNumber: live.account.pendingBookingNumber ?? null,
              pendingPaymentRef: live.account.pendingPaymentRef ?? null,
              lastVerifiedAt: new Date().toISOString(),
            });
            if (live.account.hasPaidAccess) {
              await loadLocalWorkspace(live.account);
            } else if (active) {
              setProfile(null);
            }
            if (active) setCheckingAccess(false);
            return;
          }
        }

        if (account) {
          await saveCachedAccountSession({
            accountId: account.id,
            email: account.email,
            fullName: account.fullName,
            age: account.age,
            hasPaidAccess: account.hasPaidAccess,
            paidProgramId: account.paidProgramId,
            paidAt: account.paidAt,
            pendingBookingNumber: account.pendingBookingNumber ?? null,
            pendingPaymentRef: account.pendingPaymentRef ?? null,
            lastVerifiedAt: new Date().toISOString(),
          });
          if (account.hasPaidAccess) {
            await loadLocalWorkspace(account);
          }
          if (active) setCheckingAccess(false);
          return;
        }

        const cached = await getCachedAccountSession();
        if (cached) {
          const hydratedAcc: PublicAthleteAccount = {
            id: cached.accountId,
            email: cached.email,
            fullName: cached.fullName,
            age: cached.age,
            phone: "",
            guardianConsent: false,
            guardianName: "",
            guardianPhone: "",
            consentAcceptedAt: null,
            hasPaidAccess: cached.hasPaidAccess,
            paidProgramId: cached.paidProgramId,
            paidAt: cached.paidAt,
            pendingBookingNumber: cached.pendingBookingNumber,
            pendingPaymentRef: cached.pendingPaymentRef,
            trainingState: {},
            recoveryState: {},
            createdAt: cached.lastVerifiedAt,
            updatedAt: cached.lastVerifiedAt,
          };
          onAccountChange(hydratedAcc);
          if (hydratedAcc.hasPaidAccess) {
            await loadLocalWorkspace(hydratedAcc);
          }
        }
      } finally {
        if (active) setCheckingAccess(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [account, isOnline, loadLocalWorkspace, onAccountChange]);

  const flushSyncWithFeedback = useCallback(
    async (profileId: string, activeAccount: PublicAthleteAccount, reloadAfter = false) => {
      setSyncingNow(true);
      try {
        const res = await flushOfflineSyncQueue(profileId, (payload) =>
          portalApiCall({ action: "sync_offline_state", ...payload })
        );
        if (res.synced) {
          setPendingSyncCount(0);
          setSyncError(null);
          if (reloadAfter && res.count > 0) {
            await loadLocalWorkspace(activeAccount);
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not sync workouts to cloud yet.";
        setSyncError(`${message} Your logs remain safely saved offline.`);
      } finally {
        setSyncingNow(false);
      }
    },
    [loadLocalWorkspace]
  );

  // Auto-flush IndexedDB sync queue whenever signal is available
  useEffect(() => {
    if (!isOnline || !account?.hasPaidAccess || !profile) return;
    void flushSyncWithFeedback(profile.id, account, true);
  }, [isOnline, account, profile, flushSyncWithFeedback]);

  const handleRefreshPaymentStatus = async () => {
    setRefreshingPayStatus(true);
    setRefreshPayError(null);
    try {
      const res = await authGetSession();
      if (!res.authenticated || !res.account) {
        await clearCachedAccountSession().catch(() => {});
        onAccountChange(null);
        return;
      }
      onAccountChange(res.account);
      if (res.account.hasPaidAccess) {
        await loadLocalWorkspace(res.account);
      }
    } catch (err) {
      setRefreshPayError(err instanceof Error ? err.message : "Could not reach server to check status.");
    } finally {
      setRefreshingPayStatus(false);
    }
  };

  const handleSignOut = async () => {
    await clearCachedAccountSession();
    await authPostAction({ action: "logout" }).catch(() => {});
    onAccountChange(null);
    go("login");
  };

  const readiness = useMemo(() => {
    const c = todayCheckin;
    return computeReadinessScore({
      sleepHours: c?.sleepHours ?? 8,
      sleepQuality: c?.sleepQuality ?? 4,
      hydrationLiters: c?.hydrationLiters ?? 2.8,
      sorenessMap: c?.sorenessMap ?? createDefaultSorenessMap(),
    });
  }, [todayCheckin]);

  const activePlan = useMemo(() => {
    if (!profile) return null;
    return resolveDayWorkout({
      tier: profile.tier,
      equipmentTrack: profile.equipmentTrack,
      week: profile.currentWeek,
      day: profile.currentDay,
      sorenessMap: todayCheckin?.sorenessMap ?? {},
      customSwaps: profile.customSwaps,
      recallLevels: profile.recallLevels,
      gameDayActive: prefs?.gameDayActive ?? false,
    });
  }, [profile, todayCheckin, prefs?.gameDayActive]);

  if (checkingAccess) {
    return (
      <div className="flow">
        <div className="flow-inner empty-state">
          <p className="muted">Loading FA Zone App...</p>
        </div>
      </div>
    );
  }

  // Gate 1: Must Sign In
  if (!account) {
    return (
      <div className="flow">
        <div className="flow-inner" style={{ maxWidth: "34rem" }}>
          <div className="gate-card">
            <div className="gate-card__icon">
              <Icon name="lock" size={30} />
            </div>
            <h1 className="gate-card__title">Sign in to open the FA Zone App</h1>
            <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
              Sign in with your athlete account email and password. Paid accounts work online and when signal drops at the court.
            </p>
            <div style={{ display: "grid", gap: "0.65rem", width: "100%", marginTop: "0.5rem" }}>
              <button type="button" className="fa-btn fa-btn--primary fa-btn--block" onClick={() => go("login")}>
                Sign In to Account
              </button>
              <button type="button" className="fa-btn fa-btn--ghost fa-btn--block" onClick={() => go("register")}>
                Create Account
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Gate 2: Must Hold Paid One-Time Access (`hasPaidAccess === true`)
  if (!account.hasPaidAccess) {
    return (
      <div className="flow">
        <div className="flow-inner" style={{ maxWidth: "36rem" }}>
          <div className="gate-card">
            <div className="gate-card__icon is-warn">
              <Icon name="lock" size={30} />
            </div>
            <h1 className="gate-card__title">
              {account.pendingBookingNumber
                ? "Your payment reference is under review"
                : "Unlock the FA Zone Jump System"}
            </h1>
            <span className="inline-status-chip inline-status-chip--warn">
              {account.pendingBookingNumber ? "Payment Pending Verification" : "One-Time Unlock Required"}
            </span>
            <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
              {account.pendingBookingNumber ? (
                <>
                  Ticket <strong style={{ color: "var(--fa-green)", fontFamily: "var(--fa-mono)" }}>{account.pendingBookingNumber}</strong>{" "}
                  (Ref: <strong style={{ fontFamily: "var(--fa-mono)" }}>{account.pendingPaymentRef}</strong>) is waiting for Admin confirmation.
                  Once confirmed, all workouts, Jump &amp; RSI Analyzer, and fueling plans unlock automatically.
                </>
              ) : (
                <>
                  Signed in as <strong>{account.email}</strong>. Your account has not completed the one-time website payment yet. Complete payment to unlock Beginner, Intermediate, and Advanced workouts, Jump Analyzer, and Recovery Fueling.
                </>
              )}
            </p>

            <div className="gate-perks">
              <span><Icon name="check" size={14} /> Beginner, Intermediate &amp; Advanced 4-Wk Tracks</span>
              <span><Icon name="check" size={14} /> Offline Motion Demos + Camera Jump, Lift VBT &amp; Sprint Lab</span>
              <span><Icon name="check" size={14} /> Training Stack Planner + Sleep Cycle &amp; PH Fueling Engine</span>
            </div>

            <div style={{ display: "grid", gap: "0.65rem", width: "100%", marginTop: "0.5rem" }}>
              {refreshPayError && (
                <div className="error-box" role="alert" style={{ textAlign: "left" }}>
                  {refreshPayError}
                </div>
              )}
              {account.pendingBookingNumber ? (
                <button
                  type="button"
                  className="fa-btn fa-btn--primary fa-btn--block"
                  disabled={refreshingPayStatus}
                  onClick={handleRefreshPaymentStatus}
                >
                  <Icon name="refresh" size={16} />
                  {refreshingPayStatus ? "Checking Status..." : "Refresh Unlock Status"}
                </button>
              ) : (
                <button
                  type="button"
                  className="fa-btn fa-btn--primary fa-btn--block fa-btn--large"
                  onClick={() => go("enroll")}
                >
                  Pay One-Time Access ({peso(FLAGSHIP_PROGRAM.price)}) →
                </button>
              )}

              <button
                type="button"
                className="fa-btn fa-btn--ghost fa-btn--block"
                onClick={handleSignOut}
              >
                Sign Out ({account.email})
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (workspaceError || !profile || !activePlan || !todayCheckin || !prefs) {
    return (
      <div className="flow">
        <div className="flow-inner" style={{ maxWidth: "34rem" }}>
          <div className="gate-card">
            <h1 className="gate-card__title">Could not open offline training storage</h1>
            <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
              {workspaceError ||
                "IndexedDB storage may be disabled or full in Private Browsing mode. Free device storage or use a regular browser window."}
            </p>
            <div style={{ display: "grid", gap: "0.65rem", width: "100%", marginTop: "0.5rem" }}>
              <button
                type="button"
                className="fa-btn fa-btn--primary fa-btn--block"
                onClick={() => {
                  if (account) void loadLocalWorkspace(account);
                }}
              >
                <Icon name="refresh" size={16} />
                Retry Loading Workspace
              </button>
              <button type="button" className="fa-btn fa-btn--ghost fa-btn--block" onClick={handleSignOut}>
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const syncAfterWrite = () => {
    setPendingSyncCount((c) => c + 1);
    if (isOnline && account) {
      void flushSyncWithFeedback(profile.id, account, false);
    }
  };

  const openLabSuite = (suite: LabSuite) => {
    setLabSuite(suite);
    setRunnerOpen(false);
    setActiveTab("analyzer");
  };

  const handleUpdateProfile = async (patch: Partial<Omit<AthleteProfileLocal, "id" | "accountId">>) => {
    const updated = await updateAthleteProfileLocal(profile.id, patch);
    if (updated) {
      setProfile(updated);
      syncAfterWrite();
    }
  };

  const handleSaveCheckin = async (patch: {
    sleepHours?: number;
    sleepQuality?: 1 | 2 | 3 | 4 | 5;
    hydrationLiters?: number;
    sorenessMap?: Record<JointZoneId, number>;
    completedHabits?: string[];
  }) => {
    const mergedSoreness = patch.sorenessMap ?? todayCheckin.sorenessMap;
    const sleepHours = patch.sleepHours ?? todayCheckin.sleepHours;
    const sleepQuality = patch.sleepQuality ?? todayCheckin.sleepQuality;
    const hydrationLiters = patch.hydrationLiters ?? todayCheckin.hydrationLiters;
    const completedHabits = patch.completedHabits ?? todayCheckin.completedHabits;

    const nextReadiness = computeReadinessScore({
      sleepHours,
      sleepQuality,
      hydrationLiters,
      sorenessMap: mergedSoreness,
    });

    const saved = await saveRecoveryCheckinLocal({
      profileId: profile.id,
      sleepHours,
      sleepQuality,
      hydrationLiters,
      sorenessMap: mergedSoreness,
      readinessScore: nextReadiness.score,
      tendonStatus: nextReadiness.tendonStatus,
      completedHabits,
    });
    setTodayCheckin(saved);
    setRecentCheckins(await listRecoveryCheckins(profile.id));
    syncAfterWrite();
  };

  const handleCompleteWorkout = async (
    week: 1 | 2 | 3 | 4,
    day: 1 | 2 | 3 | 4 | 5,
    dayTitle: string,
    durationSec: number,
    completedContacts: number,
    exercises: LoggedExerciseRecord[]
  ) => {
    await saveWorkoutSessionLocal({
      id: `ws-${Date.now()}`,
      profileId: profile.id,
      tier: profile.tier,
      equipmentTrack: profile.equipmentTrack,
      week,
      day,
      dayTitle,
      durationSec,
      completedContacts,
      gameDayAdjusted: prefs.gameDayActive,
      exercises,
      completedAt: new Date().toISOString(),
    });

    const adv = advanceWorkoutDay({
      tier: profile.tier,
      currentWeek: week,
      currentDay: day,
      completedDayKeys: profile.completedDayKeys,
    });

    const updatedProf = await updateAthleteProfileLocal(profile.id, {
      completedDayKeys: adv.completedDayKeys,
      currentWeek: adv.nextWeek,
      currentDay: adv.nextDay,
    });
    if (updatedProf) {
      setProfile(updatedProf);
    }
    setWorkouts(await listWorkoutSessions(profile.id));
    syncAfterWrite();
  };

  const handleSaveJumpMeasurement = async (
    entry: Omit<JumpMeasurementRecord, "id" | "syncStatus" | "manilaDate">
  ) => {
    await saveJumpMeasurementLocal({
      id: `jmp-${Date.now()}`,
      ...entry,
    });
    setMeasurements(await listJumpMeasurements(profile.id));
    setMediaBlobs(await listMediaBlobs(profile.id));
    syncAfterWrite();
  };

  const handleSaveLiftSession = async (
    entry: Omit<LiftVbtSessionRecord, "id" | "syncStatus" | "manilaDate">
  ) => {
    await saveLiftVbtSessionLocal({
      id: `lft-${Date.now()}`,
      ...entry,
    });
    setLiftSessions(await listLiftVbtSessions(profile.id));
    syncAfterWrite();
  };

  const handleSaveSprintSession = async (
    entry: Omit<SprintSessionRecord, "id" | "syncStatus" | "manilaDate">
  ) => {
    await saveSprintSessionLocal({
      id: `spr-${Date.now()}`,
      ...entry,
    });
    setSprintSessions(await listSprintSessions(profile.id));
    syncAfterWrite();
  };

  const handleSaveStackPlanEntry = async (
    entry: Omit<StackPlanEntryRecord, "syncStatus" | "manilaDate" | "updatedAt"> & {
      manilaDate?: string;
      updatedAt?: string;
    }
  ) => {
    await saveStackPlanEntryLocal(entry);
    setStackPlans(await listStackPlanEntries(profile.id));
    syncAfterWrite();
  };

  const handleDeleteStackPlanEntry = async (id: string) => {
    await deleteStackPlanEntryLocal(id);
    setStackPlans(await listStackPlanEntries(profile.id));
    syncAfterWrite();
  };

  return (
    <div className="app-workspace">
      <div className="app-workspace__inner">
        {syncError && (
          <div className="error-box" role="status" style={{ marginBottom: "0.9rem", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", flexWrap: "wrap" }}>
            <span>{syncError}</span>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <button
                type="button"
                className="fa-btn fa-btn--ghost fa-btn--small"
                disabled={syncingNow || !isOnline}
                onClick={() => {
                  if (account && profile) void flushSyncWithFeedback(profile.id, account, false);
                }}
              >
                {syncingNow ? "Syncing..." : "Retry Sync"}
              </button>
              <button
                type="button"
                className="fa-btn fa-btn--ghost fa-btn--small"
                onClick={() => setSyncError(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        {activeTab === "today" && (
          <TodayView
            profile={profile}
            plan={activePlan}
            readiness={readiness}
            sorenessMap={todayCheckin.sorenessMap}
            weightUnit={prefs.weightUnit}
            lengthUnit={prefs.lengthUnit}
            gameDayActive={prefs.gameDayActive}
            isOnline={isOnline}
            pendingSyncCount={pendingSyncCount}
            canInstallApp={canInstall}
            isIos={isIosDevice()}
            isStandalone={isRunningStandalone()}
            stackPlans={stackPlans}
            onChangeTier={(tier: AthleteTier) => void handleUpdateProfile({ tier, currentWeek: 1, currentDay: 1 })}
            onChangeTrack={(equipmentTrack: EquipmentTrack) => void handleUpdateProfile({ equipmentTrack })}
            onToggleGameDay={async () => {
              const next = await saveAppPreferences({ gameDayActive: !prefs.gameDayActive });
              setPrefs(next);
            }}
            onToggleWeightUnit={async () => {
              const next = await saveAppPreferences({ weightUnit: prefs.weightUnit === "kg" ? "lb" : "kg" });
              setPrefs(next);
            }}
            onToggleLengthUnit={async () => {
              const next = await saveAppPreferences({ lengthUnit: prefs.lengthUnit === "cm" ? "in" : "cm" });
              setPrefs(next);
            }}
            onUpdateSoreness={(nextMap) => void handleSaveCheckin({ sorenessMap: nextMap })}
            onSwapExercise={(originalId, swapToId) =>
              void handleUpdateProfile({
                customSwaps: { ...profile.customSwaps, [originalId]: swapToId },
              })
            }
            onResetSwaps={() => void handleUpdateProfile({ customSwaps: {} })}
            onStartWorkout={() => {
              setRunnerWeek(profile.currentWeek);
              setRunnerDay(profile.currentDay);
              setRunnerOpen(true);
              setActiveTab("workouts");
            }}
            onOpenAnalyzer={() => openLabSuite("jump")}
            onOpenLabSuite={openLabSuite}
            onOpenPlanner={() => setActiveTab("planner")}
            onToggleStackEntry={(entry) =>
              handleSaveStackPlanEntry({
                ...entry,
                completed: !entry.completed,
                updatedAt: new Date().toISOString(),
              })
            }
            onInstallApp={() => {
              void triggerInstallPrompt();
            }}
          />
        )}

        {activeTab === "planner" && (
          <TrainingStackCalendar
            profileId={profile.id}
            entries={stackPlans}
            weightUnit={prefs.weightUnit}
            onSavePlanEntry={handleSaveStackPlanEntry}
            onDeletePlanEntry={handleDeleteStackPlanEntry}
            onOpenLabSuite={openLabSuite}
          />
        )}

        {activeTab === "workouts" && (
          <WorkoutsView
            profile={profile}
            sorenessMap={todayCheckin.sorenessMap}
            weightUnit={prefs.weightUnit}
            gameDayActive={prefs.gameDayActive}
            activeRunnerOpen={runnerOpen}
            initialWeek={runnerWeek}
            initialDay={runnerDay}
            onChangeTier={(tier) => void handleUpdateProfile({ tier, currentWeek: 1, currentDay: 1 })}
            onSetRecallLevel={(exId, lvl) =>
              void handleUpdateProfile({ recallLevels: { ...profile.recallLevels, [exId]: lvl } })
            }
            onOpenRunner={(wk, dy) => {
              setRunnerWeek(wk);
              setRunnerDay(dy);
              setRunnerOpen(true);
            }}
            onCloseRunner={() => setRunnerOpen(false)}
            onCompleteWorkout={handleCompleteWorkout}
          />
        )}

        {activeTab === "analyzer" && (
          <Measure
            embedded
            profileId={profile.id}
            bodyWeightKg={profile.weightKg}
            lengthUnit={prefs.lengthUnit}
            weightUnit={prefs.weightUnit}
            measurements={measurements}
            liftSessions={liftSessions}
            sprintSessions={sprintSessions}
            initialSuite={labSuite}
            onToggleLengthUnit={async () => {
              const next = await saveAppPreferences({ lengthUnit: prefs.lengthUnit === "cm" ? "in" : "cm" });
              setPrefs(next);
            }}
            onSaveJumpMeasurement={handleSaveJumpMeasurement}
            onSaveLiftSession={handleSaveLiftSession}
            onSaveSprintSession={handleSaveSprintSession}
          />
        )}

        {activeTab === "recovery" && (
          <RecoveryView
            profile={profile}
            todayCheckin={todayCheckin}
            recentCheckins={recentCheckins}
            readiness={readiness}
            onSaveCheckin={handleSaveCheckin}
            onUpdateWakeTime={(wakeTime) => void handleUpdateProfile({ wakeTime })}
          />
        )}

        {activeTab === "progress" && (
          <ProgressView
            account={account}
            profile={profile}
            workouts={workouts}
            measurements={measurements}
            mediaBlobs={mediaBlobs}
            weightUnit={prefs.weightUnit}
            lengthUnit={prefs.lengthUnit}
            liftSessions={liftSessions}
            sprintSessions={sprintSessions}
            stackPlans={stackPlans}
            onUpdateProfile={handleUpdateProfile}
            onToggleWeightUnit={async () => {
              const next = await saveAppPreferences({ weightUnit: prefs.weightUnit === "kg" ? "lb" : "kg" });
              setPrefs(next);
            }}
            onToggleLengthUnit={async () => {
              const next = await saveAppPreferences({ lengthUnit: prefs.lengthUnit === "cm" ? "in" : "cm" });
              setPrefs(next);
            }}
            onOpenMeasure={() => openLabSuite("jump")}
            onOpenLabSuite={openLabSuite}
            onOpenPlanner={() => setActiveTab("planner")}
            onRefreshData={() => loadLocalWorkspace(account)}
            onSignOut={handleSignOut}
          />
        )}
      </div>

      {/* Bottom 6-Tab App Bar */}
      <nav className="app-bottom-nav" aria-label="Training App navigation">
        {(
          [
            { id: "today", label: "Today", icon: "zap" },
            { id: "planner", label: "Stack Plan", icon: "calendar" },
            { id: "workouts", label: "Workouts", icon: "dumbbell" },
            { id: "analyzer", label: "Lab", icon: "jump" },
            { id: "recovery", label: "Recovery", icon: "moon" },
            { id: "progress", label: "Progress", icon: "chart" },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`app-bottom-nav__btn ${active ? "is-active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => {
                setActiveTab(tab.id);
                if (tab.id !== "workouts") setRunnerOpen(false);
              }}
            >
              <Icon name={tab.icon} size={18} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
