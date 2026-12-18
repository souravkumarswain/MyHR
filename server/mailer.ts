import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import nodemailer from 'nodemailer';
import type { PortalRegistrationConfirmation } from '../src/types.ts';

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const AADHAAR_REGEX = /^\d{12}$/;
export const UAN_REGEX = /^\d{12}$/;
export const WORK_EMAIL_REGEX =
  /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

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
          `Portal URL: ${params.portalUrl}`,
          '',
          'Please sign in with your Employee ID and the initial password provided by your HR/Admin team.',
        ].join('\n'),
        html: `
          <div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="margin:0 0 8px;color:#0f172a;">Welcome to ${params.companyName}</h2>
            <p style="margin:0 0 16px;color:#475569;font-size:14px;">
              Your work email <strong>${params.recipientEmail}</strong> has been verified and registered into the company portal.
            </p>
            <table style="width:100%;border-collapse:collapse;font-size:13px;background:#f8fafc;border-radius:8px;">
              <tr><td style="padding:8px 12px;color:#64748b;">Company Code</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${params.companyCode}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Employee ID</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${params.employeeCode}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Designation</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${params.designation} (${params.department})</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Actual DOJ</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${params.joiningDate}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Portal URL</td><td style="padding:8px 12px;"><a href="${params.portalUrl}" style="color:#0d9488;">${params.portalUrl}</a></td></tr>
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
        portalUrl: params.portalUrl,
        sentAt,
        messageId: info.messageId,
      };
    } catch (err) {
      console.error('SMTP registration confirmation error:', err);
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
