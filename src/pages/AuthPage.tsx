import { useEffect, useState } from "react";
import { MAX_ATHLETE_AGE, MIN_ATHLETE_AGE } from "../../shared/catalog";
import { Icon } from "../components/Icons";
import TurnstileWidget from "../components/TurnstileWidget";
import { authPostAction, isValidStrictClientEmail, type PublicAthleteAccount } from "../lib/api";
import { parseHashParams, type Route } from "../router";

function normalizePhDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) return `0${digits.slice(2)}`;
  if (digits.startsWith("9") && digits.length === 10) return `0${digits}`;
  return digits;
}

export default function AuthPage({
  initialMode,
  go,
  onAuthenticated,
  onOpenPrivacyModal,
}: {
  initialMode: "login" | "register";
  go: (r: Route, q?: string) => void;
  onAuthenticated: (account: PublicAthleteAccount) => Promise<void> | void;
  onOpenPrivacyModal: () => void;
}) {
  const params = parseHashParams();
  const nextRoute = params.next === "enroll" ? "enroll" : "app";

  const [mode, setMode] = useState<"login" | "register" | "reset">(initialMode);
  const [formStartedAt] = useState(() => Date.now());
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("19");
  const [phone, setPhone] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [guardianConsent, setGuardianConsent] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);

  // Reset password OTP state
  const [resetRequested, setResetRequested] = useState(false);
  const [resetOtp, setResetOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setNotice(null);
  }, [initialMode]);

  const ageNum = Number(age);
  const needsGuardian = Number.isFinite(ageNum) && ageNum > 0 && ageNum < 18;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!isValidStrictClientEmail(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 1) {
      setError("Enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await authPostAction({
        action: "login",
        email: cleanEmail,
        password,
      });
      if (!res.authenticated || !res.account) {
        throw new Error("Could not verify your account.");
      }
      await onAuthenticated(res.account);
      go(nextRoute);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);

    if (fullName.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidStrictClientEmail(cleanEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (!Number.isInteger(ageNum) || ageNum < MIN_ATHLETE_AGE || ageNum > MAX_ATHLETE_AGE) {
      setError(`Enter a valid age between ${MIN_ATHLETE_AGE} and ${MAX_ATHLETE_AGE}.`);
      return;
    }
    if (phone.trim() && !/^09\d{9}$/.test(normalizePhDigits(phone))) {
      setError("Enter a valid 11-digit Philippine mobile number (for example 0917 482 1190).");
      return;
    }
    if (needsGuardian) {
      if (guardianName.trim().length < 2) {
        setError("Enter Parent or Legal Guardian full name for athletes under 18.");
        return;
      }
      if (!/^09\d{9}$/.test(normalizePhDigits(guardianPhone))) {
        setError("Enter a valid 11-digit Philippine mobile number for Parent or Legal Guardian.");
        return;
      }
      if (!guardianConsent) {
        setError("Athletes under 18 require parent or legal guardian consent.");
        return;
      }
    }
    if (!privacyConsent) {
      setError("Confirm RA 10173 data privacy consent and waiver terms before creating your account.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await authPostAction({
        action: "register",
        email: cleanEmail,
        password,
        fullName: fullName.trim(),
        age: ageNum,
        phone: phone.trim(),
        guardianConsent: needsGuardian ? guardianConsent : false,
        guardianName: needsGuardian ? guardianName.trim() : "",
        guardianPhone: needsGuardian ? guardianPhone.trim() : "",
        privacyConsent: true,
        _hp: honeypot,
        _startedAt: formStartedAt,
        turnstileToken,
      });
      if (!res.authenticated || !res.account) {
        throw new Error("Could not create your account.");
      }
      await onAuthenticated(res.account);
      go(nextRoute);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Account creation failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setNotice(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidStrictClientEmail(cleanEmail)) {
      setError("Enter your registered account email.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authPostAction({
        action: "request_reset",
        email: cleanEmail,
        _hp: honeypot,
        _startedAt: formStartedAt,
        turnstileToken,
      });
      setResetRequested(true);
      setNotice(res.message || "If an account exists for that email, a 6-digit reset code was sent.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset code.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (resetOtp.replace(/\D/g, "").length !== 6) {
      setError("Enter the 6-digit reset code sent to your email.");
      return;
    }
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authPostAction({
        action: "reset_password",
        email: cleanEmail,
        otpCode: resetOtp.replace(/\D/g, ""),
        newPassword,
      });
      if (res.authenticated && res.account) {
        await onAuthenticated(res.account);
        go("app");
      } else {
        setNotice("Password updated. Sign in with your new password.");
        setMode("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password reset failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flow">
      <div className="flow-inner" style={{ maxWidth: "34rem" }}>
        <button type="button" className="flow-back" onClick={() => go("home")}>
          <Icon name="back" size={18} />
          Back to FA Zone website
        </button>

        <div className="auth-card">
          <div className="auth-card__tabs" role="tablist" aria-label="Account sign in or create">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              className={`auth-tab ${mode === "login" ? "is-active" : ""}`}
              onClick={() => {
                setMode("login");
                setError(null);
                setNotice(null);
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              className={`auth-tab ${mode === "register" ? "is-active" : ""}`}
              onClick={() => {
                setMode("register");
                setError(null);
                setNotice(null);
              }}
            >
              Create Account
            </button>
          </div>

          <div className="auth-card__head">
            <h1 className="auth-card__title">
              {mode === "register"
                ? "Create your jump account"
                : mode === "reset"
                  ? "Reset account password"
                  : "Sign in to FA Zone App"}
            </h1>
            <p className="muted" style={{ margin: 0, fontSize: "0.92rem", lineHeight: 1.55 }}>
              {mode === "register"
                ? "Unpaid accounts can check their verification status anytime. Complete the one-time website payment (₱499) to unlock full online and offline training."
                : "Access your paid 3-Tier Jump Workouts, Jump & RSI Analyzer, and Recovery Fueling Plan."}
            </p>
          </div>

          {error && (
            <p className="field-error" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          )}
          {notice && (
            <p
              role="status"
              style={{
                margin: 0,
                padding: "0.75rem 0.9rem",
                borderRadius: "var(--fa-radius-sm)",
                background: "rgba(34, 197, 94, 0.1)",
                border: "1px solid rgba(34, 197, 94, 0.35)",
                color: "var(--fa-green)",
                fontSize: "0.86rem",
              }}
            >
              {notice}
            </p>
          )}

          {mode === "login" && (
            <form onSubmit={handleLoginSubmit} style={{ display: "grid", gap: "0.95rem" }}>
              <div className="field">
                <label htmlFor="auth-login-email">Email Address</label>
                <input
                  id="auth-login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="athlete@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label htmlFor="auth-login-password">Password</label>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setShowPassword((s) => !s)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <input
                  id="auth-login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="fa-btn fa-btn--primary fa-btn--block fa-btn--large"
                disabled={submitting}
              >
                <Icon name="unlock" size={18} />
                {submitting ? "Signing in..." : "Sign In"}
              </button>

              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setMode("reset");
                    setResetRequested(false);
                    setError(null);
                  }}
                >
                  Forgot password?
                </button>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setMode("register")}
                >
                  Need an account? Sign up
                </button>
              </div>
            </form>
          )}

          {mode === "register" && (
            <form onSubmit={handleRegisterSubmit} style={{ display: "grid", gap: "0.95rem" }}>
              <div className="field">
                <label htmlFor="auth-reg-name">Athlete Full Name</label>
                <input
                  id="auth-reg-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Marco Reyes"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>

              <div className="field-row">
                <div className="field">
                  <label htmlFor="auth-reg-age">Age (4-99)</label>
                  <input
                    id="auth-reg-age"
                    type="number"
                    min={MIN_ATHLETE_AGE}
                    max={MAX_ATHLETE_AGE}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="auth-reg-phone">Mobile (PH, optional)</label>
                  <input
                    id="auth-reg-phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="0917 482 1190"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>

              {needsGuardian && (
                <div className="guardian-box">
                  <strong style={{ fontSize: "0.86rem", color: "#fbbf24" }}>
                    Under-18 Parent / Guardian Consent Required
                  </strong>
                  <div className="field-row">
                    <div className="field">
                      <label htmlFor="auth-guard-name">Guardian Full Name</label>
                      <input
                        id="auth-guard-name"
                        type="text"
                        placeholder="Parent or legal guardian"
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="auth-guard-phone">Guardian Mobile</label>
                      <input
                        id="auth-guard-phone"
                        type="tel"
                        placeholder="0917 555 0101"
                        value={guardianPhone}
                        onChange={(e) => setGuardianPhone(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <label className="consent-check">
                    <input
                      type="checkbox"
                      checked={guardianConsent}
                      onChange={(e) => setGuardianConsent(e.target.checked)}
                    />
                    <span>I confirm parent or legal guardian permission for athletic jump training.</span>
                  </label>
                </div>
              )}

              <div className="field">
                <label htmlFor="auth-reg-email">Email Address</label>
                <input
                  id="auth-reg-email"
                  type="email"
                  autoComplete="email"
                  placeholder="athlete@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label htmlFor="auth-reg-password">Password</label>
                  <button
                    type="button"
                    className="link-btn"
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((s) => !s)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                <span id="auth-reg-pass-hint" className="field-hint">At least 8 characters.</span>
                <input
                  id="auth-reg-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  aria-describedby="auth-reg-pass-hint"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <label className="consent-check">
                <input
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                />
                <span>
                  I accept the{" "}
                  <button type="button" className="link-btn" onClick={onOpenPrivacyModal}>
                    RA 10173 Privacy Policy &amp; Athletic Training Waiver
                  </button>
                  .
                </span>
              </label>

              {/* Honeypot */}
              <div style={{ position: "absolute", left: "-9999px", width: "1px", height: "1px", overflow: "hidden" }} aria-hidden="true">
                <label htmlFor="auth-reg-hp">Leave empty</label>
                <input id="auth-reg-hp" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
              </div>

              <TurnstileWidget onToken={setTurnstileToken} />

              <button
                type="submit"
                className="fa-btn fa-btn--primary fa-btn--block fa-btn--large"
                disabled={submitting}
              >
                {submitting ? "Creating account..." : "Create Free Account"}
              </button>
            </form>
          )}

          {mode === "reset" && (
            <form onSubmit={resetRequested ? handleConfirmReset : handleRequestReset} style={{ display: "grid", gap: "0.95rem" }}>
              <div className="field">
                <label htmlFor="auth-reset-email">Account Email Address</label>
                <input
                  id="auth-reset-email"
                  type="email"
                  placeholder="athlete@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {resetRequested && (
                <>
                  <div className="field">
                    <label htmlFor="auth-reset-otp">6-Digit Email Code</label>
                    <input
                      id="auth-reset-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="123456"
                      value={resetOtp}
                      onChange={(e) => setResetOtp(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="auth-reset-pass">New Password</label>
                    <span id="auth-reset-pass-hint" className="field-hint">At least 8 characters.</span>
                    <input
                      id="auth-reset-pass"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      aria-describedby="auth-reset-pass-hint"
                      placeholder="At least 8 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                    />
                  </div>
                </>
              )}

              <TurnstileWidget onToken={setTurnstileToken} />

              <button
                type="submit"
                className="fa-btn fa-btn--primary fa-btn--block"
                disabled={submitting}
              >
                {submitting
                  ? "Processing..."
                  : resetRequested
                    ? "Verify Code & Update Password"
                    : "Send 6-Digit Reset Code"}
              </button>

              <button
                type="button"
                className="link-btn"
                onClick={() => setMode("login")}
              >
                Back to Sign In
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
