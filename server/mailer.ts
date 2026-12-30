import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import nodemailer from 'nodemailer';
import type { PortalRegistrationConfirmation } from '../src/types.ts';

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const AADHAAR_REGEX = /^\d{12}$/;
export const UAN_REGEX = /^\d{12}$/;
export const WORK_EMAIL_REGEX =
  /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSafePortalUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // ignore invalid url
  }
  return 'https://localhost';
}

export async function checkEmailDomainMx(
  email: string
): Promise<{ mxVerified: boolean; mxHost?: string }> {
  const parts = email.trim().split('@');
  if (parts.length !== 2) return { mxVerified: false };
  const domain = parts[1].toLowerCase();
  try {
    const mxPromise = dns.resolveMx(domain);
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('DNS MX timeout')), 1500)
    );
    const records = await Promise.race([mxPromise, timeoutPromise]);
    if (Array.isArray(records) && records.length > 0) {
      const sorted = [...records].sort((a, b) => a.priority - b.priority);
      return { mxVerified: true, mxHost: sorted[0].exchange };
    }
    return { mxVerified: false };
  } catch {
    return { mxVerified: false };
  }
}

export async function dispatchPortalRegistrationConfirmation(params: {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  recipientEmail: string;
  companyName: string;
  companyCode: string;
  joiningDate: string;
  designation: string;
  department: string;
  portalUrl: string;
}): Promise<PortalRegistrationConfirmation> {
  const subject = `Welcome to ${params.companyName} — Portal Registration Confirmed (${params.employeeCode})`;
  const sentAt = new Date().toISOString();
  const id = `prc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpFrom =
    process.env.SMTP_FROM?.trim() || smtpUser || `no-reply@${params.companyCode.toLowerCase()}.myhr.local`;

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number.isFinite(smtpPort) ? smtpPort : 587,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      const safePortalUrl = getSafePortalUrl(params.portalUrl);
      const htmlCompanyName = escapeHtml(params.companyName);
      const htmlRecipientEmail = escapeHtml(params.recipientEmail);
      const htmlCompanyCode = escapeHtml(params.companyCode);
      const htmlEmployeeCode = escapeHtml(params.employeeCode);
      const htmlDesignation = escapeHtml(params.designation);
      const htmlDepartment = escapeHtml(params.department);
      const htmlJoiningDate = escapeHtml(params.joiningDate);
      const htmlPortalUrl = escapeHtml(safePortalUrl);

      const info = await transporter.sendMail({
        from: smtpFrom,
        to: params.recipientEmail,
        subject,
        text: [
          `Hello ${params.fullName},`,
          '',
          `Your employee profile has been registered into the ${params.companyName} MyHR Portal.`,
          '',
          `Company Code: ${params.companyCode}`,
          `Employee ID: ${params.employeeCode}`,
          `Work Email: ${params.recipientEmail}`,
          `Designation: ${params.designation} (${params.department})`,
          `Official DOJ: ${params.joiningDate}`,
          `Portal URL: ${safePortalUrl}`,
          '',
          'Please sign in with your Employee ID and the initial password provided by your HR/Admin team.',
        ].join('\n'),
        html: `
          <div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="margin:0 0 8px;color:#0f172a;">Welcome to ${htmlCompanyName}</h2>
            <p style="margin:0 0 16px;color:#475569;font-size:14px;">
              Your work email <strong>${htmlRecipientEmail}</strong> has been verified and registered into the company portal.
            </p>
            <table style="width:100%;border-collapse:collapse;font-size:13px;background:#f8fafc;border-radius:8px;">
              <tr><td style="padding:8px 12px;color:#64748b;">Company Code</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${htmlCompanyCode}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Employee ID</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${htmlEmployeeCode}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Designation</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${htmlDesignation} (${htmlDepartment})</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Actual DOJ</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${htmlJoiningDate}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Portal URL</td><td style="padding:8px 12px;"><a href="${htmlPortalUrl}" style="color:#0d9488;">${htmlPortalUrl}</a></td></tr>
            </table>
          </div>
        `,
      });

      return {
        id,
        employeeId: params.employeeId,
        employeeCode: params.employeeCode,
        fullName: params.fullName,
        recipientEmail: params.recipientEmail,
        companyName: params.companyName,
        companyCode: params.companyCode,
        joiningDate: params.joiningDate,
        subject,
        deliveryMode: 'SMTP',
        status: 'SENT',
        portalUrl: safePortalUrl,
        sentAt,
        messageId: info.messageId,
      };
    } catch {
      console.error('SMTP registration confirmation delivery failed.');
    }
  }

  return {
    id,
    employeeId: params.employeeId,
    employeeCode: params.employeeCode,
    fullName: params.fullName,
    recipientEmail: params.recipientEmail,
    companyName: params.companyName,
    companyCode: params.companyCode,
    joiningDate: params.joiningDate,
    subject,
    deliveryMode: 'PORTAL_CONFIRMATION',
    status: 'CONFIRMED_IN_PORTAL',
    portalUrl: params.portalUrl,
    sentAt,
  };
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

export async function dispatchAdminPasswordResetCode(params: {
  recipientEmail: string;
  fullName: string;
  companyName: string;
  companyCode: string;
  employeeCode: string;
  resetCode: string;
  portalUrl: string;
}): Promise<boolean> {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpFrom =
    process.env.SMTP_FROM?.trim() ||
    smtpUser ||
    `no-reply@${params.companyCode.toLowerCase()}.myhr.local`;

  if (!smtpHost || !smtpUser || !smtpPass) {
    return false;
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: Number.isFinite(smtpPort) ? smtpPort : 587,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    const safePortalUrl = getSafePortalUrl(params.portalUrl);
    const htmlCompanyName = escapeHtml(params.companyName);
    const htmlCompanyCode = escapeHtml(params.companyCode);
    const htmlFullName = escapeHtml(params.fullName);
    const htmlEmployeeCode = escapeHtml(params.employeeCode);
    const htmlResetCode = escapeHtml(params.resetCode);
    const htmlPortalUrl = escapeHtml(safePortalUrl);

    await transporter.sendMail({
      from: smtpFrom,
      to: params.recipientEmail,
      subject: `MyHR Admin Password Reset Code (${params.companyCode})`,
      text: [
        `Hello ${params.fullName},`,
        '',
        `A password reset was requested for the Administrator account (${params.employeeCode}) of ${params.companyName} (${params.companyCode}).`,
        '',
        `Your 6-digit verification code is: ${params.resetCode}`,
        '',
        'This code expires in 10 minutes. If you did not request this reset, you can safely ignore this email.',
        `Portal URL: ${safePortalUrl}`,
      ].join('\n'),
      html: `
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="margin:0 0 8px;color:#0f172a;">Admin Password Reset</h2>
          <p style="margin:0 0 16px;color:#475569;font-size:14px;">
            Hello ${htmlFullName}, a password reset was requested for Administrator ID
            <strong>${htmlEmployeeCode}</strong> in <strong>${htmlCompanyName}</strong> (${htmlCompanyCode}).
          </p>
          <div style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:10px;padding:16px;text-align:center;margin:16px 0;">
            <span style="font-family:monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:#0f766e;">${htmlResetCode}</span>
          </div>
          <p style="margin:0 0 12px;color:#475569;font-size:12px;">
            This verification code expires in <strong>10 minutes</strong>. If you did not request this reset, you can ignore this email.
          </p>
          <p style="margin:0;color:#64748b;font-size:12px;">
            Portal: <a href="${htmlPortalUrl}" style="color:#0d9488;">${htmlPortalUrl}</a>
          </p>
        </div>
      `,
    });
    return true;
  } catch {
    console.error('SMTP admin password reset delivery failed.');
    return false;
  }
}

