import * as tls from "node:tls";
import { findCatalogProgram } from "../../shared/catalog.js";
import type { BookingRecord, InquiryRecord } from "./store.js";

export interface EmailDeliveryConfig {
  configured: boolean;
  provider: "smtp" | "resend" | "none";
  canDeliverToCustomers: boolean;
  fromAddress: string;
  coachAlertEmail: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  resendApiKey: string;
}

export function getEmailDeliveryConfig(): EmailDeliveryConfig {
  const smtpUser = (process.env.SMTP_USER || process.env.GMAIL_USER || "").trim();
  const smtpPass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || "").trim();
  const smtpHost = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const parsedPort = Number(process.env.SMTP_PORT || "465");
  const smtpPort = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 465;

  const resendApiKey = (process.env.RESEND_API_KEY || "").trim();
  const mailFrom = (process.env.MAIL_FROM || "").trim();
  const coachAlertEmail = (process.env.COACH_ALERT_EMAIL || smtpUser || "").trim();

  if (smtpUser && smtpPass) {
    return {
      configured: true,
      provider: "smtp",
      canDeliverToCustomers: true,
      fromAddress: mailFrom || smtpUser,
      coachAlertEmail,
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPass,
      resendApiKey: "",
    };
  }

  if (resendApiKey) {
    const resolvedFrom = mailFrom || "FA Zone <onboarding@resend.dev>";
    const isResendSandbox = resolvedFrom.toLowerCase().includes("@resend.dev");
    return {
      configured: true,
      provider: "resend",
      canDeliverToCustomers: !isResendSandbox,
      fromAddress: resolvedFrom,
      coachAlertEmail,
      smtpHost: "",
      smtpPort: 465,
      smtpUser: "",
      smtpPass: "",
      resendApiKey,
    };
  }

  return {
    configured: false,
    provider: "none",
    canDeliverToCustomers: false,
    fromAddress: "",
    coachAlertEmail,
    smtpHost: "",
    smtpPort: 465,
    smtpUser: "",
    smtpPass: "",
    resendApiKey: "",
  };
}

export function sanitizeHeaderField(val: string): string {
  return val.replace(/[\r\n\0]+/g, " ").trim();
}

export function extractEmailAddress(fromOrRecipient: string): string {
  const clean = sanitizeHeaderField(fromOrRecipient);
  const angle = /<([^<>]+)>/.exec(clean);
  return (angle?.[1] || clean).trim();
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function encodeSmtpDataBody(rawMime: string): string {
  const normalized = rawMime.replace(/\r?\n/g, "\r\n");
  return normalized
    .split("\r\n")
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");
}

async function sendViaSmtpTls(
  cfg: EmailDeliveryConfig,
  params: { to: string; subject: string; text: string; html: string }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const toAddr = extractEmailAddress(params.to);
  const fromAddr = extractEmailAddress(cfg.fromAddress);
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(toAddr) || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(fromAddr)) {
    return { ok: false, error: "Invalid email header address." };
  }

  const boundary = `faz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const fromHeader = cfg.fromAddress.includes("<")
    ? sanitizeHeaderField(cfg.fromAddress)
    : `FA Zone North Caloocan <${fromAddr}>`;

  const mimeMessage = [
    `From: ${fromHeader}`,
    `To: <${toAddr}>`,
    `Subject: ${sanitizeHeaderField(params.subject)}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ``,
    `--${boundary}`,
    `Content-Type: text/plain; charset=UTF-8`,
    `Content-Transfer-Encoding: 8bit`,
    ``,
    params.text,
    ``,
    `--${boundary}`,
    `Content-Type: text/html; charset=UTF-8`,
    `Content-Transfer-Encoding: 8bit`,
    ``,
    params.html,
    ``,
    `--${boundary}--`,
  ].join("\r\n");

  const encodedData = encodeSmtpDataBody(mimeMessage);

  return new Promise((resolve) => {
    let settled = false;
    let buffer = "";
    let step:
      | "greeting"
      | "ehlo"
      | "auth"
      | "mail_from"
      | "rcpt_to"
      | "data"
      | "body"
      | "quit" = "greeting";

    const finish = (result: { ok: true } | { ok: false; error: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    const socket = tls.connect(
      {
        host: cfg.smtpHost,
        port: cfg.smtpPort,
        servername: cfg.smtpHost,
        rejectUnauthorized: true,
      },
      () => {
        // Connected; wait for 220 server greeting
      }
    );

    socket.setTimeout(10000);
    socket.on("timeout", () => finish({ ok: false, error: "SMTP connection timed out." }));
    socket.on("error", (err) => finish({ ok: false, error: `SMTP TLS error: ${err.message}` }));

    const processLines = () => {
      while (buffer.includes("\r\n")) {
        const idx = buffer.indexOf("\r\n");
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        if (line.length < 3) continue;
        // Multi-line SMTP responses have '-' at index 3 (e.g. "250-..."); keep reading until final line
        if (line.length >= 4 && line[3] === "-") continue;

        const code = Number(line.slice(0, 3));
        if (step === "greeting") {
          if (code !== 220) return finish({ ok: false, error: `SMTP greeting failed: ${line}` });
          step = "ehlo";
          socket.write("EHLO fazone.local\r\n");
        } else if (step === "ehlo") {
          if (code !== 250) return finish({ ok: false, error: `SMTP EHLO failed: ${line}` });
          step = "auth";
          const authToken = Buffer.from(`\0${cfg.smtpUser}\0${cfg.smtpPass}`, "utf8").toString("base64");
          socket.write(`AUTH PLAIN ${authToken}\r\n`);
        } else if (step === "auth") {
          if (code !== 235) return finish({ ok: false, error: `SMTP AUTH failed: ${line}` });
          step = "mail_from";
          socket.write(`MAIL FROM:<${fromAddr}>\r\n`);
        } else if (step === "mail_from") {
          if (code !== 250) return finish({ ok: false, error: `SMTP MAIL FROM failed: ${line}` });
          step = "rcpt_to";
          socket.write(`RCPT TO:<${toAddr}>\r\n`);
        } else if (step === "rcpt_to") {
          if (code !== 250 && code !== 251) return finish({ ok: false, error: `SMTP RCPT TO failed: ${line}` });
          step = "data";
          socket.write("DATA\r\n");
        } else if (step === "data") {
          if (code !== 354) return finish({ ok: false, error: `SMTP DATA failed: ${line}` });
          step = "body";
          socket.write(`${encodedData}\r\n.\r\n`);
        } else if (step === "body") {
          if (code !== 250) return finish({ ok: false, error: `SMTP body rejected: ${line}` });
          step = "quit";
          socket.write("QUIT\r\n");
          return finish({ ok: true });
        }
      }
    };

    socket.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      processLines();
    });
  });
}

async function sendViaResend(
  cfg: EmailDeliveryConfig,
  params: { to: string; subject: string; text: string; html: string }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: cfg.fromAddress,
      to: [sanitizeHeaderField(params.to)],
      subject: sanitizeHeaderField(params.subject),
      text: params.text,
      html: params.html,
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    return { ok: false, error: `Resend HTTP ${resp.status}: ${errText.slice(0, 180)}` };
  }
  return { ok: true };
}

export async function sendEmailMessage(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ delivered: boolean; provider: string; error?: string }> {
  const cfg = getEmailDeliveryConfig();
  if (!cfg.configured) {
    return { delivered: false, provider: "none", error: "Email delivery not configured." };
  }
  const toAddr = extractEmailAddress(params.to);
  if (!toAddr) {
    return { delivered: false, provider: cfg.provider, error: "Empty recipient address." };
  }

  try {
    const res =
      cfg.provider === "smtp"
        ? await sendViaSmtpTls(cfg, params)
        : await sendViaResend(cfg, params);
    if (!res.ok) {
      return { delivered: false, provider: cfg.provider, error: res.error };
    }
    return { delivered: true, provider: cfg.provider };
  } catch (err) {
    return {
      delivered: false,
      provider: cfg.provider,
      error: err instanceof Error ? err.message : "Email send failed.",
    };
  }
}

function getAppOrigin(): string {
  const configured = process.env.APP_BASE_URL?.trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\/[^/]+$/i.test(configured)) return configured;
  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//i, "")}`;
  return "https://fazone-web.vercel.app";
}

function renderEmailShell(title: string, bodyHtml: string): string {
  return `
<div style="background:#0c0d0c;color:#f4f4f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:24px;max-width:600px;margin:0 auto;border:1px solid #222522;border-radius:12px;">
  <div style="font-size:12px;letter-spacing:0.1em;text-transform:uppercase;color:#22c55e;font-weight:700;margin-bottom:8px;">FA Zone · Thunderbird, North Caloocan</div>
  <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#ffffff;">${escapeHtml(title)}</h1>
  <div style="font-size:14px;line-height:1.6;color:#d4d4d0;">${bodyHtml}</div>
  <p style="margin:24px 0 0;font-size:12px;color:#8a8d89;border-top:1px solid #222522;padding-top:14px;">
    FA Zone Athletic Performance Facility · Thunderbird, North Caloocan, Metro Manila
  </p>
</div>`.trim();
}

export async function sendBookingCreatedEmails(booking: BookingRecord): Promise<void> {
  const cfg = getEmailDeliveryConfig();
  if (!cfg.configured) return;

  const portalUrl = `${getAppOrigin()}/#/app`;
  const prog = findCatalogProgram(booking.programId);
  const scheduleLine =
    prog?.mode === "DIGITAL_PROGRAM" ? "Online & Offline App Access (All 3 Tiers)" : `${booking.date} at ${booking.time}`;

  if (cfg.canDeliverToCustomers && booking.email) {
    const subject = `FA Zone Booking Received: ${booking.bookingNumber}`;
    const text = [
      `Hi ${booking.athleteName},`,
      ``,
      `Your FA Zone reservation is logged and waiting for coach payment verification.`,
      `Booking Code: ${booking.bookingNumber}`,
      `Program: ${booking.programName}`,
      `Schedule: ${scheduleLine}`,
      `Amount: PHP ${booking.totalAmountPhp}`,
      `Payment Method: ${booking.paymentMethod.toUpperCase()}`,
      `Reference: ${booking.paymentReference}`,
      ``,
      `Save your booking code to check status and unlock your Athlete Portal at: ${portalUrl}`,
    ].join("\n");

    const html = renderEmailShell(
      `Reservation Logged (${booking.bookingNumber})`,
      `<p>Hi <strong>${escapeHtml(booking.athleteName)}</strong>,</p>
       <p>We received your transfer details and reserved your spot while our coaches verify your reference.</p>
       <ul style="padding-left:18px;color:#f4f4f2;">
         <li><strong>Booking Code:</strong> <span style="font-family:monospace;color:#22c55e;">${escapeHtml(booking.bookingNumber)}</span></li>
         <li><strong>Program:</strong> ${escapeHtml(booking.programName)}</li>
         <li><strong>Schedule:</strong> ${escapeHtml(scheduleLine)}</li>
         <li><strong>Amount:</strong> ₱${booking.totalAmountPhp} (${escapeHtml(booking.paymentMethod.toUpperCase())})</li>
         <li><strong>Reference:</strong> ${escapeHtml(booking.paymentReference)}</li>
       </ul>
       <p>Open <a href="${portalUrl}" style="color:#22c55e;">FA Zone Training App</a> and sign in with your account once coaches confirm your transfer.</p>`
    );

    await sendEmailMessage({ to: booking.email, subject, text, html }).catch(() => {});
  }

  if (cfg.coachAlertEmail) {
    const subject = `[FA Zone Alert] New Booking ${booking.bookingNumber} · ${booking.programName}`;
    const text = [
      `New FA Zone booking received:`,
      `Code: ${booking.bookingNumber}`,
      `Client: ${booking.athleteName} (Age ${booking.age})`,
      `Phone: ${booking.phone} · Email: ${booking.email}`,
      `Program: ${booking.programName}`,
      `Schedule: ${scheduleLine}`,
      `Amount: PHP ${booking.totalAmountPhp} via ${booking.paymentMethod.toUpperCase()}`,
      `Reference: ${booking.paymentReference}`,
      booking.age < 18 && booking.guardianName
        ? `Guardian: ${booking.guardianName} (${booking.guardianPhone})`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const html = renderEmailShell(
      `New Booking: ${booking.bookingNumber}`,
      `<p><strong>Client:</strong> ${escapeHtml(booking.athleteName)} (Age ${booking.age})</p>
       <p><strong>Program:</strong> ${escapeHtml(booking.programName)}<br/>
       <strong>Schedule:</strong> ${escapeHtml(scheduleLine)}<br/>
       <strong>Amount:</strong> ₱${booking.totalAmountPhp} (${escapeHtml(booking.paymentMethod.toUpperCase())})<br/>
       <strong>Ref:</strong> ${escapeHtml(booking.paymentReference)}<br/>
       <strong>Contact:</strong> ${escapeHtml(booking.phone)} · ${escapeHtml(booking.email)}</p>
       <p>Review in <a href="${getAppOrigin()}/#/admin" style="color:#22c55e;">Coach Admin Console</a>.</p>`
    );

    await sendEmailMessage({ to: cfg.coachAlertEmail, subject, text, html }).catch(() => {});
  }
}

export async function sendBookingPaidEmail(booking: BookingRecord): Promise<void> {
  const cfg = getEmailDeliveryConfig();
  if (!cfg.configured || !cfg.canDeliverToCustomers || !booking.email) return;

  const portalUrl = `${getAppOrigin()}/#/app`;
  const prog = findCatalogProgram(booking.programId);
  const scheduleLine =
    prog?.mode === "DIGITAL_PROGRAM" ? "Unlocked Forever (Beginner, Intermediate & Advanced)" : `${booking.date} at ${booking.time}`;

  const subject = `Payment Confirmed! FA Zone App Unlocked (${booking.bookingNumber})`;
  const text = [
    `Hi ${booking.athleteName},`,
    ``,
    `Your payment is verified and your FA Zone Jump Performance System account access is now UNLOCKED.`,
    `Booking Code: ${booking.bookingNumber}`,
    `Program: ${booking.programName}`,
    `Access: ${scheduleLine}`,
    ``,
    `Sign in with your account email and password at ${portalUrl} to start workouts offline or online.`,
  ].join("\n");

  const html = renderEmailShell(
    `App Unlocked (${booking.bookingNumber})`,
    `<p>Hi <strong>${escapeHtml(booking.athleteName)}</strong>,</p>
     <p>Coaches verified your payment. Your account now unlocks Beginner, Intermediate, and Advanced jump workouts, Offline Motion Demos, Camera Jump &amp; RSI Analyzer, and Recovery Fueling.</p>
     <ul style="padding-left:18px;color:#f4f4f2;">
       <li><strong>Booking Code:</strong> <span style="font-family:monospace;color:#22c55e;">${escapeHtml(booking.bookingNumber)}</span></li>
       <li><strong>Program:</strong> ${escapeHtml(booking.programName)}</li>
       <li><strong>Access:</strong> ${escapeHtml(scheduleLine)}</li>
     </ul>
     <p><a href="${portalUrl}" style="display:inline-block;padding:10px 16px;background:#22c55e;color:#05130a;font-weight:700;text-decoration:none;border-radius:6px;">Open FA Zone App</a></p>`
  );

  await sendEmailMessage({ to: booking.email, subject, text, html }).catch(() => {});
}

export async function sendAccountResetOtpEmail(params: {
  fullName: string;
  toEmail: string;
  otpCode: string;
  expiresMinutes: number;
}): Promise<{ delivered: boolean; error?: string }> {
  const subject = `FA Zone Password Reset Code: ${params.otpCode}`;
  const text = [
    `Hi ${params.fullName},`,
    ``,
    `Use this 6-digit verification code to reset your FA Zone account password: ${params.otpCode}`,
    ``,
    `This code expires in ${params.expiresMinutes} minutes and can only be used once.`,
  ].join("\n");

  const html = renderEmailShell(
    `Password Reset Code`,
    `<p>Hi <strong>${escapeHtml(params.fullName)}</strong>,</p>
     <p>Enter this 6-digit code to reset your FA Zone account password:</p>
     <div style="margin:16px 0;padding:14px 18px;background:#161816;border:1px solid #22c55e;border-radius:8px;font-family:monospace;font-size:28px;font-weight:700;letter-spacing:0.25em;color:#22c55e;text-align:center;">
       ${escapeHtml(params.otpCode)}
     </div>
     <p style="font-size:13px;color:#8a8d89;">Expires in ${params.expiresMinutes} minutes. Ignore this email if you did not request a password reset.</p>`
  );

  const res = await sendEmailMessage({ to: params.toEmail, subject, text, html });
  return res.delivered ? { delivered: true } : { delivered: false, error: res.error };
}

export async function sendPortalOtpEmail(params: {
  bookingNumber: string;
  athleteName: string;
  toEmail: string;
  otpCode: string;
  expiresMinutes: number;
}): Promise<{ delivered: boolean; error?: string }> {
  const subject = `FA Zone Portal Verification Code: ${params.otpCode}`;
  const text = [
    `Hi ${params.athleteName},`,
    ``,
    `Your one-time Athlete Portal sign-in code for booking ${params.bookingNumber} is: ${params.otpCode}`,
    ``,
    `This code expires in ${params.expiresMinutes} minutes and works once. Do not share this code.`,
  ].join("\n");

  const html = renderEmailShell(
    `Your FA Zone Verification Code`,
    `<p>Hi <strong>${escapeHtml(params.athleteName)}</strong>,</p>
     <p>Enter this 6-digit code to open your Athlete Portal for booking <strong>${escapeHtml(params.bookingNumber)}</strong>:</p>
     <div style="margin:16px 0;padding:14px 18px;background:#161816;border:1px solid #22c55e;border-radius:8px;font-family:monospace;font-size:28px;font-weight:700;letter-spacing:0.25em;color:#22c55e;text-align:center;">
       ${escapeHtml(params.otpCode)}
     </div>
     <p style="font-size:13px;color:#8a8d89;">Expires in ${params.expiresMinutes} minutes. Ignore this email if you did not request Portal login.</p>`
  );

  const res = await sendEmailMessage({ to: params.toEmail, subject, text, html });
  return res.delivered ? { delivered: true } : { delivered: false, error: res.error };
}

export async function sendInquiryAlertEmail(inquiry: InquiryRecord): Promise<void> {
  const cfg = getEmailDeliveryConfig();
  if (!cfg.configured || !cfg.coachAlertEmail) return;

  const subject = `[FA Zone Inquiry] ${inquiry.interest} · ${inquiry.name}`;
  const text = [
    `New FA Zone training inquiry:`,
    `Name: ${inquiry.name} (Age ${inquiry.age})`,
    `Email: ${inquiry.email} · Phone: ${inquiry.phone || "-"}`,
    `Channel: ${inquiry.sourceChannel} ${inquiry.socialHandle}`,
    `Interest: ${inquiry.interest}`,
    `Message: ${inquiry.message}`,
  ].join("\n");

  const html = renderEmailShell(
    `New Coach Inquiry from ${inquiry.name}`,
    `<p><strong>Interest:</strong> ${escapeHtml(inquiry.interest)}<br/>
     <strong>Age:</strong> ${escapeHtml(inquiry.age)} · <strong>Channel:</strong> ${escapeHtml(inquiry.sourceChannel)} ${escapeHtml(inquiry.socialHandle)}<br/>
     <strong>Contact:</strong> ${escapeHtml(inquiry.email)} · ${escapeHtml(inquiry.phone || "-")}</p>
     <p style="padding:12px;background:#161816;border-radius:6px;border:1px solid #222522;color:#f4f4f2;">${escapeHtml(inquiry.message)}</p>`
  );

  await sendEmailMessage({ to: cfg.coachAlertEmail, subject, text, html }).catch(() => {});
}
