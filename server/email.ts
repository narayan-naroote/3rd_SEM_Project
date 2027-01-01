import nodemailer, { type Transporter } from 'nodemailer';
import type { EmailDeliveryResult } from '../src/types/marketplace.ts';

let cachedTransporter: Transporter | null = null;
let loggedMissingEmailWarning = false;

/**
 * Returns true if Resend API credentials are configured on the server.
 */
function hasResendConfig(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

/**
 * Returns a configured Nodemailer transporter when SMTP environment variables are provided.
 */
function getTransporter(): Transporter | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  if (!host || !user || !pass) {
    return null;
  }

  if (!cachedTransporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
  }

  return cachedTransporter;
}

function getFromAddress(provider: 'resend' | 'smtp'): string {
  if (provider === 'resend') {
    return (
      process.env.RESEND_FROM?.trim() ||
      process.env.SMTP_FROM?.trim() ||
      'Local Business Market Place <onboarding@resend.dev>'
    );
  }
  const email =
    process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || 'no-reply@localmarket.in';
  return `"Local Business Market Place" <${email}>`;
}

/**
 * Dispatches an email using Resend API (preferred if RESEND_API_KEY is set) or Nodemailer SMTP.
 * NEVER reports "sent" unless the provider explicitly accepts/confirms the email.
 */
async function sendEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailDeliveryResult> {
  const recipient = (params.to || '').trim();
  if (!recipient) {
    return { status: 'failed', provider: 'none', error: 'Recipient email address is missing.' };
  }

  // Option 1: Resend REST API (server-side secret RESEND_API_KEY)
  if (hasResendConfig()) {
    try {
      const apiKey = process.env.RESEND_API_KEY!.trim();
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: getFromAddress('resend'),
          to: [recipient],
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        error?: { message?: string };
      };

      if (!response.ok) {
        const errorMsg =
          body?.message || body?.error?.message || `Resend returned HTTP ${response.status}.`;
        console.warn('[Email:Resend] Delivery failed:', errorMsg);
        return { status: 'failed', provider: 'resend', error: errorMsg };
      }

      return { status: 'sent', provider: 'resend', messageId: body.id };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Resend network error.';
      console.warn('[Email:Resend] Delivery error:', errorMsg);
      return { status: 'failed', provider: 'resend', error: errorMsg };
    }
  }

  // Option 2: Nodemailer SMTP
  const transporter = getTransporter();
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from: getFromAddress('smtp'),
        to: recipient,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });

      const accepted = Array.isArray(info.accepted) && info.accepted.length > 0;
      if (!accepted) {
        return {
          status: 'failed',
          provider: 'smtp',
          error: 'SMTP server did not accept the recipient address.',
        };
      }

      return { status: 'sent', provider: 'smtp', messageId: info.messageId };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'SMTP delivery error.';
      console.warn('[Email:SMTP] Delivery failed:', errorMsg);
      return { status: 'failed', provider: 'smtp', error: errorMsg };
    }
  }

  if (!loggedMissingEmailWarning) {
    loggedMissingEmailWarning = true;
    console.info(
      '[Email] Neither RESEND_API_KEY nor SMTP_HOST/SMTP_USER/SMTP_PASS is configured; external emails skipped (in-app real-time notifications remain active).'
    );
  }
  return {
    status: 'not_configured',
    provider: 'none',
    error: 'Email service is not configured on the server.',
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BookingCreatedEmailParams {
  ownerEmail: string;
  ownerName: string;
  businessName: string;
  customerName: string;
  customerPhone: string;
  preferredDate: string;
  message: string;
  requestId: number;
}

/**
 * Sends a real email notification to the shop owner when a new service request is submitted.
 */
export async function sendBookingCreatedEmail(
  params: BookingCreatedEmailParams
): Promise<EmailDeliveryResult> {
  const subject = `New Customer Request for ${params.businessName} (#REQ-${params.requestId})`;
  const text = [
    `Hello ${params.ownerName},`,
    '',
    `You have received a new customer request for "${params.businessName}".`,
    '',
    `Request ID: #REQ-${params.requestId}`,
    `Customer: ${params.customerName}`,
    `Phone: ${params.customerPhone}`,
    `Preferred Date & Time: ${params.preferredDate}`,
    `Service Details: ${params.message}`,
    '',
    'Sign in to your Owner Portal on Local Business Market Place to accept or reject this request.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 560px;">
      <h2 style="margin: 0 0 12px; color: #1d4ed8;">New Customer Request</h2>
      <p>Hello ${escapeHtml(params.ownerName)},</p>
      <p>You have received a new customer request for <strong>${escapeHtml(params.businessName)}</strong>.</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Request ID:</strong> #REQ-${params.requestId}</p>
        <p style="margin: 4px 0;"><strong>Customer:</strong> ${escapeHtml(params.customerName)}</p>
        <p style="margin: 4px 0;"><strong>Phone:</strong> ${escapeHtml(params.customerPhone)}</p>
        <p style="margin: 4px 0;"><strong>Preferred Slot:</strong> ${escapeHtml(params.preferredDate)}</p>
        <p style="margin: 4px 0;"><strong>Details:</strong> ${escapeHtml(params.message)}</p>
      </div>
      <p>Sign in to your Owner Portal to accept or reject this request.</p>
    </div>
  `;

  return sendEmail({ to: params.ownerEmail, subject, text, html });
}

export interface BookingStatusEmailParams {
  customerEmail: string;
  customerName: string;
  businessName: string;
  preferredDate: string;
  status: 'Accepted' | 'Rejected' | 'Completed';
  requestId: number;
}

/**
 * Sends a real email notification to the customer when their request is Accepted, Rejected, or Completed.
 */
export async function sendBookingStatusEmail(
  params: BookingStatusEmailParams
): Promise<EmailDeliveryResult> {
  const headline =
    params.status === 'Accepted'
      ? `Your request has been accepted by ${params.businessName}.`
      : params.status === 'Rejected'
        ? `Sorry, your request has been rejected by ${params.businessName}.`
        : `Your service request with ${params.businessName} has been marked as completed.`;

  const headingColor =
    params.status === 'Accepted'
      ? '#15803d'
      : params.status === 'Rejected'
        ? '#b91c1c'
        : '#1d4ed8';

  const subject = `Request ${params.status}: ${params.businessName} (#REQ-${params.requestId})`;
  const text = [
    `Hello ${params.customerName},`,
    '',
    headline,
    '',
    `Request ID: #REQ-${params.requestId}`,
    `Shop: ${params.businessName}`,
    `Preferred Date & Time: ${params.preferredDate}`,
    `Status: ${params.status}`,
    '',
    'Sign in to your Customer Portal on Local Business Market Place to view full details.',
  ].join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.5; max-width: 560px;">
      <h2 style="margin: 0 0 12px; color: ${headingColor};">Request ${escapeHtml(params.status)}</h2>
      <p>Hello ${escapeHtml(params.customerName)},</p>
      <p>${escapeHtml(headline)}</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Request ID:</strong> #REQ-${params.requestId}</p>
        <p style="margin: 4px 0;"><strong>Shop:</strong> ${escapeHtml(params.businessName)}</p>
        <p style="margin: 4px 0;"><strong>Preferred Slot:</strong> ${escapeHtml(params.preferredDate)}</p>
        <p style="margin: 4px 0;"><strong>Status:</strong> ${escapeHtml(params.status)}</p>
      </div>
      <p>Sign in to your Customer Portal on Local Business Market Place for full details.</p>
    </div>
  `;

  return sendEmail({ to: params.customerEmail, subject, text, html });
}
