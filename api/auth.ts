import { sendAccountResetOtpEmail } from "./_lib/email.js";
import {
  getClientIp,
  readJsonBody,
  sendJson,
  verifySameOriginRequest,
  type ApiRequest,
  type ApiResponse,
} from "./_lib/http.js";
import {
  checkRateLimit,
  cleanText,
  clearAccountSessionCookie,
  createAccountSessionCookieFromEpoch,
  hashPasswordScrypt,
  isValidStrictEmail,
  validateRegisterBody,
  verifyAccountSessionClaims,
  verifyBotGuard,
} from "./_lib/security.js";
import {
  authenticateAthleteAccount,
  createAthleteAccount,
  DatabaseConfigurationError,
  requestAccountPasswordReset,
  verifyAccountSessionAgainstStore,
  verifyAndResetAccountPassword,
} from "./_lib/store.js";

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method === "GET") {
    const claims = verifyAccountSessionClaims(req);
    if (!claims) {
      return sendJson(res, 200, { authenticated: false, account: null });
    }
    try {
      const account = await verifyAccountSessionAgainstStore(claims.accountId, claims.pwEpoch);
      if (!account) {
        res.setHeader("Set-Cookie", clearAccountSessionCookie(req));
        return sendJson(res, 200, { authenticated: false, account: null });
      }
      return sendJson(res, 200, { authenticated: true, account });
    } catch (err) {
      if (err instanceof DatabaseConfigurationError) {
        return sendJson(res, 503, { error: err.message });
      }
      return sendJson(res, 500, { error: "Could not verify active account session." });
    }
  }

  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." });
  }

  const originCheck = verifySameOriginRequest(req);
  if (!originCheck.ok) {
    return sendJson(res, 403, { error: originCheck.error });
  }

  const parsed = await readJsonBody(req);
  if (!parsed.ok) {
    return sendJson(res, 400, { error: parsed.error });
  }

  const body = parsed.data;
  const action = cleanText(body.action, 40) || "me";
  const ip = getClientIp(req);

  try {
    if (action === "logout") {
      res.setHeader("Set-Cookie", clearAccountSessionCookie(req));
      return sendJson(res, 200, { authenticated: false, account: null });
    }

    if (action === "me") {
      const claims = verifyAccountSessionClaims(req);
      if (!claims) {
        return sendJson(res, 200, { authenticated: false, account: null });
      }
      const account = await verifyAccountSessionAgainstStore(claims.accountId, claims.pwEpoch);
      if (!account) {
        res.setHeader("Set-Cookie", clearAccountSessionCookie(req));
        return sendJson(res, 200, { authenticated: false, account: null });
      }
      return sendJson(res, 200, { authenticated: true, account });
    }

    if (action === "register") {
      const rl = checkRateLimit("auth-register", ip, 16, 15 * 60 * 1000);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: `Too many signup attempts. Try again in ${rl.retryAfterSec}s.` });
      }

      const botCheck = await verifyBotGuard(body, req);
      if (!botCheck.ok) {
        return sendJson(res, 403, { error: botCheck.error });
      }

      const validated = validateRegisterBody(body);
      if (!validated.ok) {
        return sendJson(res, 400, { error: validated.error });
      }

      const passwordHash = hashPasswordScrypt(validated.value.password);
      const created = await createAthleteAccount({
        ...validated.value,
        passwordHash,
      });
      if (!created.ok) {
        return sendJson(res, created.status, { error: created.error });
      }

      const cookie = createAccountSessionCookieFromEpoch(created.account.id, created.pwEpoch, req);
      if (!cookie) {
        return sendJson(res, 503, { error: "SESSION_SIGNING_SECRET missing in server environment." });
      }

      res.setHeader("Set-Cookie", cookie);
      return sendJson(res, 201, {
        authenticated: true,
        account: created.account,
      });
    }

    if (action === "login") {
      const rl = checkRateLimit("auth-login", ip, 15, 10 * 60 * 1000);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: `Too many sign-in attempts. Wait ${rl.retryAfterSec}s.` });
      }

      const email = cleanText(body.email, 120).toLowerCase();
      const password = typeof body.password === "string" ? body.password : "";
      if (!isValidStrictEmail(email) || password.length < 1) {
        return sendJson(res, 400, { error: "Enter your account email and password." });
      }

      const authRes = await authenticateAthleteAccount(email, password);
      if (!authRes.ok) {
        return sendJson(res, authRes.status, { error: authRes.error });
      }

      const cookie = createAccountSessionCookieFromEpoch(authRes.account.id, authRes.pwEpoch, req);
      if (!cookie) {
        return sendJson(res, 503, { error: "SESSION_SIGNING_SECRET missing in server environment." });
      }

      res.setHeader("Set-Cookie", cookie);
      return sendJson(res, 200, {
        authenticated: true,
        account: authRes.account,
      });
    }

    if (action === "request_reset") {
      const rl = checkRateLimit("auth-reset-ip", ip, 6, 15 * 60 * 1000);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: `Too many reset requests. Wait ${rl.retryAfterSec}s.` });
      }

      const botCheck = await verifyBotGuard(body, req);
      if (!botCheck.ok) {
        return sendJson(res, 403, { error: botCheck.error });
      }

      const email = cleanText(body.email, 120).toLowerCase();
      if (!isValidStrictEmail(email)) {
        return sendJson(res, 400, { error: "Enter a valid account email address." });
      }

      const issued = await requestAccountPasswordReset(email);
      if (issued.ok) {
        await sendAccountResetOtpEmail({
          fullName: issued.fullName,
          toEmail: issued.email,
          otpCode: issued.otpCode,
          expiresMinutes: issued.expiresMinutes,
        }).catch(() => {});
      }

      // Uniform 200 response prevents account/cooldown enumeration
      return sendJson(res, 200, {
        ok: true,
        message: "If an account matches that email, a 6-digit password reset code was sent.",
      });
    }

    if (action === "reset_password") {
      const rl = checkRateLimit("auth-reset-confirm", ip, 10, 15 * 60 * 1000);
      if (!rl.allowed) {
        return sendJson(res, 429, { error: `Too many attempts. Wait ${rl.retryAfterSec}s.` });
      }

      const email = cleanText(body.email, 120).toLowerCase();
      const otpCode = cleanText(body.otpCode, 12).replace(/\D/g, "");
      const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
      if (!isValidStrictEmail(email) || otpCode.length !== 6) {
        return sendJson(res, 400, { error: "Enter your account email and 6-digit reset code." });
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        return sendJson(res, 400, { error: "New password must be 8 to 128 characters long." });
      }

      const nextHash = hashPasswordScrypt(newPassword);
      const resetRes = await verifyAndResetAccountPassword(email, otpCode, nextHash);
      if (!resetRes.ok) {
        return sendJson(res, resetRes.status, { error: resetRes.error });
      }

      const cookie = createAccountSessionCookieFromEpoch(resetRes.account.id, resetRes.pwEpoch, req);
      if (cookie) {
        res.setHeader("Set-Cookie", cookie);
      }

      return sendJson(res, 200, {
        ok: true,
        authenticated: true,
        account: resetRes.account,
      });
    }

    return sendJson(res, 400, { error: "Unsupported auth action." });
  } catch (err) {
    if (err instanceof DatabaseConfigurationError) {
      return sendJson(res, 503, { error: err.message });
    }
    return sendJson(res, 500, { error: "Account request failed. Try again in a moment." });
  }
}
