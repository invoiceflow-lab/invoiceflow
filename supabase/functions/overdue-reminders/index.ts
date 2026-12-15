// Scheduled daily (see README): marks sent invoices past their due date as
// overdue, emails each affected client a reminder, and purges stale
// rate-limit rows. Authenticated with a shared secret, not a user JWT.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const EMAIL_FROM = Deno.env.get("EMAIL_FROM") ?? "InvoiceFlow <billing@example.com>";
const APP_URL = Deno.env.get("APP_URL") ?? "http://localhost:3000";

function timingSafeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i]! ^ right[i]!;
  return diff === 0;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function money(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

async function sendReminder(to: string, subject: string, text: string, html: string, replyTo?: string | null) {
  if (!RESEND_API_KEY) {
    console.log("[email:dev] would send", { to, subject });
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: EMAIL_FROM, to, subject, text, html, reply_to: replyTo ?? undefined }),
  });
  if (!response.ok) console.error("reminder email failed", response.status);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const auth = request.headers.get("authorization") ?? "";
  const provided = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!CRON_SECRET || !timingSafeEqual(provided, CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  const { data: overdue, error } = await supabase.rpc("mark_overdue_invoices");
  if (error) {
    console.error("mark_overdue_invoices failed", error.message);
    return new Response("Failed", { status: 500 });
  }

  const ids = (overdue ?? []).map((row: { invoice_id: string }) => row.invoice_id);
  let reminded = 0;

  if (ids.length > 0) {
    const { data: invoices } = await supabase
      .from("invoices")
      .select("number, total_cents, amount_paid_cents, currency, due_date, share_token, clients(name, email), workspaces(name, business_email)")
      .in("id", ids);

    for (const invoice of invoices ?? []) {
      const client = invoice.clients as unknown as { name: string; email: string | null } | null;
      const workspace = invoice.workspaces as unknown as { name: string; business_email: string | null } | null;
      if (!client?.email || !workspace) continue;

      const amount = money(invoice.total_cents - invoice.amount_paid_cents, invoice.currency);
      const url = `${APP_URL}/i/${invoice.share_token}`;
      const subject = `Reminder: invoice ${invoice.number} from ${workspace.name} is overdue`;
      const text = `Hi ${client.name},\n\nInvoice ${invoice.number} for ${amount} was due on ${invoice.due_date}.\n\nView and pay: ${url}`;
      const html = `<p>Hi ${escapeHtml(client.name)},</p><p>Invoice ${escapeHtml(invoice.number)} for <strong>${escapeHtml(amount)}</strong> was due on ${escapeHtml(invoice.due_date)}.</p><p><a href="${escapeHtml(url)}">View and pay the invoice</a></p>`;
      await sendReminder(client.email, subject, text, html, workspace.business_email);
      reminded++;
    }
  }

  await supabase.rpc("purge_rate_limits");

  return Response.json({ marked_overdue: ids.length, reminders_sent: reminded });
});
