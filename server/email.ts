import nodemailer, { type Transporter } from 'nodemailer';

let cachedTransporter: Transporter | null = null;
let loggedMissingSmtpWarning = false;

/**
 * Returns a configured Nodemailer transporter when SMTP environment variables are provided.
 * If SMTP is not configured, returns null so the app continues smoothly using in-app notifications.
 */
function getTransporter(): Transporter | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  if (!host || !user || !pass) {
    if (!loggedMissingSmtpWarning) {
      loggedMissingSmtpWarning = true;
      console.info(
        '[Email] SMTP_HOST/SMTP_USER/SMTP_PASS not configured; email alerts skipped (in-app notifications active).'
      );
    }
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

function getFromAddress(): string {
  return process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || 'no-reply@localmarket.in';
}

interface BookingCreatedEmailParams {
  ownerEmail: string;
  ownerName: string;
  businessName: string;
  customerName: string;
  customerPhone: string;
  preferredDate: string;
  message: string;
}

/**
 * Sends a non-blocking email alert to the shop owner when a new service request is submitted.
 */
export async function sendBookingCreatedEmail(params: BookingCreatedEmailParams): Promise<void> {
  const transporter = getTransporter();
  if (!transporter || !params.ownerEmail) return;

  try {
    await transporter.sendMail({
      from: `"Local Business Market Place" <${getFromAddress()}>`,
      to: params.ownerEmail,
      subject: `New Service Request for ${params.businessName}`,
      text: [
        `Hello ${params.ownerName},`,
        '',
        `You received a new service request on Local Business Market Place for "${params.businessName}".`,
        '',
        `Customer: ${params.customerName}`,
        `Phone: ${params.customerPhone}`,
        `Preferred Date & Time: ${params.preferredDate}`,
        `Message: ${params.message}`,
        '',
        'Sign in to your Owner Portal to accept or manage this request.',
      ].join('\n'),
    });
  } catch (err) {
    console.warn('[Email] Failed to send owner booking alert:', err instanceof Error ? err.message : err);
  }
}

interface BookingStatusEmailParams {
  customerEmail: string;
  customerName: string;
  businessName: string;
  preferredDate: string;
  status: 'Accepted' | 'Completed';
}

/**
 * Sends a non-blocking email alert to the customer when their request is Accepted or Completed.
 */
export async function sendBookingStatusEmail(params: BookingStatusEmailParams): Promise<void> {
  const transporter = getTransporter();
  if (!transporter || !params.customerEmail) return;

  const headline =
    params.status === 'Accepted'
      ? `Good news! "${params.businessName}" accepted your service request for ${params.preferredDate}.`
      : `Your service request with "${params.businessName}" (${params.preferredDate}) has been marked as Completed.`;

  try {
    await transporter.sendMail({
      from: `"Local Business Market Place" <${getFromAddress()}>`,
      to: params.customerEmail,
      subject: `Service Request ${params.status}: ${params.businessName}`,
      text: [
        `Hello ${params.customerName},`,
        '',
        headline,
        '',
        'Sign in to your Customer Portal on Local Business Market Place to view details or leave a review.',
      ].join('\n'),
    });
  } catch (err) {
    console.warn(
      '[Email] Failed to send customer status alert:',
      err instanceof Error ? err.message : err
    );
  }
}
