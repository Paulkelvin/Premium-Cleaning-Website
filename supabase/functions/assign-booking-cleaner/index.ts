// #15 Team job assignment + automatic email notification to the assigned cleaner.
import { requireAdmin, serviceRoleClient } from "../_shared/admin-auth.ts";
import { isGmailConfigured, sendGmailEmail } from "../_shared/gmail.ts";
import {
  buildEmailShell,
  escapeHtml,
  formatDate,
} from "../_shared/notification-templates.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function buildCleanerAssignmentEmail(cleanerName: string, booking: Record<string, unknown>) {
  const safeCleaner = escapeHtml(cleanerName);
  const dateLabel = formatDate(booking.preferred_date);
  return {
    subject: `New Job Assigned: ${String(booking.service_type || "Cleaning")} on ${dateLabel} — RS Cleaning Collective`,
    html: buildEmailShell({
      eyebrow: "Job Assignment",
      title: `You've been assigned a cleaning`,
      introHtml: `<p style="margin:0;line-height:1.5;">Hi ${safeCleaner},</p><p style="margin:14px 0 0;line-height:1.5;">Here are the job details for your assigned appointment:</p>`,
      rows: [
        ["Client", booking.full_name],
        ["Client phone", booking.phone],
        ["Service", booking.service_type],
        ["Frequency", booking.frequency],
        ["Date", dateLabel],
        ["Arrival window", booking.preferred_time],
        ["Address", booking.address],
        ["Service area", booking.service_area_name],
        ["Bedrooms / Baths", [booking.bedrooms && `${booking.bedrooms} bed`, booking.bathrooms && `${booking.bathrooms} bath`].filter(Boolean).join(" · ")],
        ["Square feet", booking.square_feet],
        ["Add-ons", booking.add_ons],
        ["Access / client notes", booking.message],
        ["Admin notes", booking.admin_notes],
      ],
      footerHtml: `<p style="margin:24px 0 0;font-size:13px;color:#64748b;line-height:1.5;">Questions about this job? Reply to this email or reach out to Ryann directly.</p>`,
    }),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    await requireAdmin(req);
    const body = await req.json();
    const bookingId = String(body?.booking_id || "").trim();
    const cleanerName = String(body?.cleaner_name || "").trim();
    let cleanerEmail = String(body?.cleaner_email || "").trim().toLowerCase();
    let cleanerPhone = String(body?.cleaner_phone || "").trim();

    if (!bookingId) throw new Error("booking_id is required");

    const client = serviceRoleClient();

    if (cleanerName) {
      const { data: member } = await client
        .from("team_members")
        .select("email, phone")
        .eq("name", cleanerName)
        .maybeSingle();
      if (!member) throw new Error("Unknown team member");
      cleanerEmail ||= String(member.email || "").trim().toLowerCase();
      cleanerPhone ||= String(member.phone || "").trim();
      if (!EMAIL_RE.test(cleanerEmail)) throw new Error("A valid email is required to assign this job");
      if (cleanerPhone.replace(/\D/g, "").length < 10) throw new Error("A phone number is required to assign this job");

      const { error: memberError } = await client
        .from("team_members")
        .update({ email: cleanerEmail, phone: cleanerPhone })
        .eq("name", cleanerName);
      if (memberError) throw new Error(memberError.message);
    }

    const { data: booking, error: fetchError } = await client
      .from("bookings")
      .select(
        "id, full_name, phone, service_type, frequency, preferred_date, preferred_time, address, service_area_name, bedrooms, bathrooms, square_feet, add_ons, message, admin_notes"
      )
      .eq("id", bookingId)
      .single();

    if (fetchError || !booking) throw new Error("Booking not found");

    const updatePayload: Record<string, string | null> = {
      assigned_cleaner: cleanerName || null,
      assigned_cleaner_email: cleanerName ? cleanerEmail : null,
      assigned_cleaner_phone: cleanerName ? cleanerPhone : null,
      assigned_notified_at: null,
    };

    const { error: updateError } = await client
      .from("bookings")
      .update(updatePayload)
      .eq("id", bookingId);
    if (updateError) throw new Error(updateError.message);

    let notified = false;
    let notifyNote = "";

    if (cleanerName) {
      try {
        if (!(await isGmailConfigured())) throw new Error("Gmail is not configured");
        const emailContent = buildCleanerAssignmentEmail(cleanerName, booking);
        await sendGmailEmail({ to: cleanerEmail, subject: emailContent.subject, html: emailContent.html });
        notified = true;
        await client.from("bookings").update({ assigned_notified_at: new Date().toISOString() }).eq("id", bookingId);
      } catch (err) {
        console.warn("assign-booking-cleaner: email failed", err instanceof Error ? err.message : err);
        notifyNote = `The job email could not be sent. Please call or text ${cleanerName} on ${cleanerPhone}.`;
      }
    }

    return json({
      ok: true,
      booking_id: bookingId,
      assigned_cleaner: updatePayload.assigned_cleaner,
      notified,
      note: notifyNote || undefined,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not assign cleaner";
    return json({ error: message }, 400);
  }
});
