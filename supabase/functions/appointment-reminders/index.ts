// Automated upcoming appointment reminders (#7).
// Sends one friendly email reminder 24 hours before a scheduled cleaning
// (America/New_York date). Protected by x-notify-secret (same as quote-reminders).
import {
  getWebhookSecret,
  serviceRoleClient,
} from "../_shared/notification-send.ts";
import { isGmailConfigured, sendGmailEmail } from "../_shared/gmail.ts";
import {
  CONTACT_PHONE,
  buildEmailShell,
  escapeHtml,
  formatDate,
  formatMoney,
} from "../_shared/notification-templates.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BATCH_LIMIT = 50;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function tomorrowEasternIsoDate() {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(tomorrow);
  return parts; // YYYY-MM-DD
}

function buildAppointmentReminderEmail(booking: Record<string, unknown>) {
  const name = escapeHtml(String(booking.full_name || "there"));
  const dateLabel = formatDate(booking.preferred_date);
  return {
    subject: `Reminder: Your cleaning is tomorrow (${dateLabel}) — RS Cleaning Collective`,
    html: buildEmailShell({
      eyebrow: "Appointment Reminder",
      title: "We'll see you tomorrow!",
      introHtml: `<p style="margin:0;line-height:1.5;">Hi ${name},</p><p style="margin:14px 0 0;line-height:1.5;">This is a friendly reminder about your upcoming cleaning with RS Cleaning Collective tomorrow.</p>`,
      rows: [
        ["Service", booking.service_type],
        ["Date", dateLabel],
        ["Arrival window", booking.preferred_time],
        ["Address", booking.address],
        ["Estimate", formatMoney(booking.estimated_total)],
      ],
      footerHtml: `<p style="margin:24px 0 0;font-size:13px;color:#64748b;line-height:1.5;">Need to share access notes or reschedule? Reply directly to this email or call us at ${CONTACT_PHONE}.</p>`,
    }),
  };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const client = serviceRoleClient();
    const expectedSecret = await getWebhookSecret(client);
    const providedSecret = req.headers.get("x-notify-secret")?.trim() || "";
    if (!expectedSecret || providedSecret !== expectedSecret) {
      return json({ error: "Unauthorized" }, 401);
    }

    if (!(await isGmailConfigured())) {
      return json({ ok: true, skipped: true, reason: "gmail_not_configured" });
    }

    const targetDate = tomorrowEasternIsoDate();
    const { data: bookings, error } = await client
      .from("bookings")
      .select("id, full_name, email, service_type, preferred_date, preferred_time, address, estimated_total, status")
      .eq("preferred_date", targetDate)
      .is("appointment_reminder_sent_at", null)
      .eq("source", "website")
      .or("payment_method.neq.pay_online,payment_status.eq.paid")
      .not("status", "in", "(cancelled,canceled,completed)")
      .limit(BATCH_LIMIT);

    if (error) throw new Error(error.message);

    const sent: string[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];

    for (const booking of bookings || []) {
      const email = String(booking.email || "").trim().toLowerCase();
      if (!EMAIL_RE.test(email)) {
        skipped.push({ id: booking.id, reason: "invalid_email" });
        continue;
      }

      const { data: claimed } = await client
        .from("bookings")
        .update({ appointment_reminder_sent_at: new Date().toISOString() })
        .eq("id", booking.id)
        .is("appointment_reminder_sent_at", null)
        .select("id");

      if (!claimed?.length) continue;

      try {
        const content = buildAppointmentReminderEmail(booking);
        await sendGmailEmail({ to: email, subject: content.subject, html: content.html });
        sent.push(booking.id);
      } catch (err) {
        console.warn("appointment-reminders: send failed", booking.id, err instanceof Error ? err.message : err);
        await client.from("bookings").update({ appointment_reminder_sent_at: null }).eq("id", booking.id);
        skipped.push({ id: booking.id, reason: "send_failed" });
      }
    }

    return json({ ok: true, target_date: targetDate, checked: (bookings || []).length, sent: sent.length, skipped });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Appointment reminder run failed";
    console.error("appointment-reminders:", message);
    return json({ error: message }, 500);
  }
});
