import "server-only";
import axios from "axios";
import { serverEnv } from "@/lib/env";

// Transactional email via the Resend HTTP API. Without RESEND_API_KEY (local
// development) messages are logged instead of sent.
export type EmailMessage = {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
};

export async function sendEmail(message: EmailMessage): Promise<{ sent: boolean }> {
  const env = serverEnv();
  if (!env.RESEND_API_KEY) {
    console.info("[email:dev] would send", { to: message.to, subject: message.subject, text: message.text });
    return { sent: false };
  }

  try {
    await axios.post(
      "https://api.resend.com/emails",
      {
        from: env.EMAIL_FROM,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        reply_to: message.replyTo,
      },
      {
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
        timeout: 10_000,
      },
    );
    return { sent: true };
  } catch (error) {
    // Email is best-effort; callers decide whether a failure matters.
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    console.error("email send failed", { status, subject: message.subject });
    return { sent: false };
  }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Minimal, client-safe layout. All interpolated values must be escaped.
function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f6f7f9;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;padding:32px">
<tr><td><h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>${bodyHtml}
<p style="font-size:12px;color:#6b7280;margin-top:32px">Sent by InvoiceFlow</p></td></tr></table></td></tr></table></body></html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="background:#4f46e5;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">${escapeHtml(label)}</a></p>`;
}

export function invitationEmail(params: { workspaceName: string; inviterEmail: string; role: string; url: string }): Omit<EmailMessage, "to"> {
  const { workspaceName, inviterEmail, role, url } = params;
  return {
    subject: `You've been invited to ${workspaceName} on InvoiceFlow`,
    html: layout(
      `Join ${workspaceName}`,
      `<p>${escapeHtml(inviterEmail)} invited you to join <strong>${escapeHtml(workspaceName)}</strong> as ${escapeHtml(role)}.</p>${button(url, "Accept invitation")}<p style="font-size:13px;color:#6b7280">This invitation expires in 7 days. If you were not expecting it, you can ignore this email.</p>`,
    ),
    text: `${inviterEmail} invited you to join ${workspaceName} as ${role}.\n\nAccept: ${url}\n\nThis invitation expires in 7 days.`,
  };
}

export function invoiceSentEmail(params: {
  workspaceName: string;
  clientName: string;
  invoiceNumber: string;
  amount: string;
  dueDate: string;
  url: string;
}): Omit<EmailMessage, "to"> {
  const { workspaceName, clientName, invoiceNumber, amount, dueDate, url } = params;
  return {
    subject: `Invoice ${invoiceNumber} from ${workspaceName}`,
    html: layout(
      `Invoice ${invoiceNumber}`,
      `<p>Hi ${escapeHtml(clientName)},</p><p>${escapeHtml(workspaceName)} sent you an invoice for <strong>${escapeHtml(amount)}</strong>, due ${escapeHtml(dueDate)}.</p>${button(url, "View and pay invoice")}`,
    ),
    text: `Hi ${clientName},\n\n${workspaceName} sent you invoice ${invoiceNumber} for ${amount}, due ${dueDate}.\n\nView and pay: ${url}`,
  };
}

export function paymentReceivedEmail(params: { invoiceNumber: string; clientName: string; amount: string; url: string }): Omit<EmailMessage, "to"> {
  const { invoiceNumber, clientName, amount, url } = params;
  return {
    subject: `Payment received for ${invoiceNumber}`,
    html: layout(
      "Payment received",
      `<p>${escapeHtml(clientName)} paid <strong>${escapeHtml(amount)}</strong> for invoice ${escapeHtml(invoiceNumber)}.</p>${button(url, "Open invoice")}`,
    ),
    text: `${clientName} paid ${amount} for invoice ${invoiceNumber}.\n\n${url}`,
  };
}
