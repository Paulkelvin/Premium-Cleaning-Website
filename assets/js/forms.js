const config = window.CLEANCO_CONFIG || {};
const hasSupabase = Boolean(config.supabaseUrl && config.supabaseAnonKey);

const TABLE_COLUMNS = {
  contact_submissions: [
    "full_name", "email", "phone", "inquiry_type", "message",
    "preferred_contact_method", "consent"
  ],
  quote_requests: [
    "full_name", "email", "phone", "service_type", "property_type",
    "bedrooms", "bathrooms", "square_feet", "add_ons", "message",
    "frequency", "preferred_contact", "estimated_total", "referral_code_used", "consent"
  ],
  bookings: [
    "full_name", "email", "phone", "service_type", "property_type",
    "bedrooms", "bathrooms", "square_feet", "add_ons", "frequency",
    "preferred_date", "preferred_time", "address", "message",
    "estimated_total", "service_area_name", "travel_fee",
    "payment_method", "quote_id", "pricing_locked", "referral_code_used", "consent"
  ]
};

function finalizeBookingPayload(body) {
  delete body.payment_status;
  delete body.square_order_id;
  delete body.square_checkout_url;
  delete body.square_payment_id;
  body.payment_method = body.payment_method === "pay_online" ? "pay_online" : "pay_at_service";
  return body;
}

function sanitizePayload(table, payload) {
  const allowed = TABLE_COLUMNS[table] || Object.keys(payload);
  const clean = {};
  allowed.forEach((key) => {
    if (payload[key] !== undefined && payload[key] !== "") {
      clean[key] = payload[key];
    }
  });
  return clean;
}

function mapSubmissionError(error) {
  const raw = String(error?.message || error || "");
  if (raw.includes("slot_taken")) {
    return "Sorry, that time was just booked by someone else. Please pick another date or time.";
  }
  if (raw.includes("date_unavailable")) {
    return "That date can't be booked online. Please pick a date from tomorrow onwards.";
  }
  if (raw.includes("too_many_bookings")) {
    return "You already have 3 upcoming bookings with us. Please call 202-262-6379 and we'll add more for you.";
  }
  if (raw.toLowerCase().includes("service area")) {
    return "Please confirm your service area before checkout. If unsure, continue and we'll apply the outside-area review fee.";
  }
  if (raw.includes("row-level security") || raw.includes("RLS") || raw.includes("42501")) {
    return "We could not save your booking. If paying online, confirm your service area on the quote page (or pick Pay at service). Otherwise call or email us.";
  }
  if (raw.includes("Invalid API key")) {
    return "Our form service is being updated. Please try again shortly or contact us directly.";
  }
  if (raw.includes("Failed to fetch") || raw.includes("NetworkError")) {
    return "Network error — check your connection and try again.";
  }
  return "Something went wrong sending your message. Please try again or contact us directly.";
}

function getSupabaseRestHeaders() {
  const apiKey = config.supabaseFunctionKey || config.supabaseAnonKey;
  const headers = {
    apikey: apiKey,
    "Content-Type": "application/json",
    Prefer: "return=minimal"
  };
  if (typeof apiKey === "string" && apiKey.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

// Persist ?ref=RS-XXXXXX referral code across pages for quote & booking attribution (#14)
(function captureReferralParam() {
  try {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref && /^[A-Za-z0-9_-]{3,32}$/.test(ref.trim())) {
      localStorage.setItem("rs_referral_code", ref.trim().toUpperCase());
    }
  } catch {
    // ignore storage errors
  }
})();

async function supabaseInsert(table, payload) {
  const enriched = { ...payload };
  if ((table === "quote_requests" || table === "bookings") && !enriched.referral_code_used) {
    try {
      const savedRef = localStorage.getItem("rs_referral_code");
      if (savedRef) enriched.referral_code_used = savedRef;
    } catch {
      // ignore storage errors
    }
  }
  const body = sanitizePayload(table, enriched);
  const rowId = crypto.randomUUID();
  body.id = rowId;

  if (table === "bookings") {
    finalizeBookingPayload(body);
    if (body.consent != null) body.consent = Boolean(body.consent);
    if (body.pricing_locked != null) body.pricing_locked = Boolean(body.pricing_locked);
  }

  if (!hasSupabase) {
    const key = `cleanco_${table}`;
    const items = JSON.parse(localStorage.getItem(key) || "[]");
    const row = {
      id: rowId,
      status: "new",
      created_at: new Date().toISOString(),
      ...body
    };
    items.unshift(row);
    localStorage.setItem(key, JSON.stringify(items));
    return { ok: true, demo: true, id: rowId };
  }

  const doInsert = () => fetch(`${config.supabaseUrl}/rest/v1/${table}`, {
    method: "POST",
    headers: getSupabaseRestHeaders(),
    body: JSON.stringify(body)
  });

  // A single retry for transient failures (dropped connection, momentary
  // 5xx) — validation-type failures (4xx) are deterministic for this
  // payload, so retrying those would just delay showing the real error.
  let response;
  try {
    response = await doInsert();
    if (!response.ok && response.status >= 500) throw new Error(`HTTP ${response.status}`);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 600));
    try {
      response = await doInsert();
    } catch (retryErr) {
      throw new Error(retryErr?.message || "Failed to fetch");
    }
  }

  if (!response.ok) {
    const message = await response.text();
    // If the first attempt's request actually reached the database before
    // its response was lost (the scenario this retry exists for), the
    // retry's insert of the same row id fails as a duplicate key — that
    // means the data was saved, so treat it as success rather than an error.
    if (response.status === 409 || /duplicate key|already exists/i.test(message)) {
      return { ok: true, id: rowId };
    }
    throw new Error(message || "Submission failed");
  }
  return { ok: true, id: rowId };
}

function formPayload(form) {
  const data = new FormData(form);
  const payload = Object.fromEntries(data.entries());

  const addOnsCheckboxes = form.querySelectorAll('input[name="add_ons[]"]:checked');
  if (addOnsCheckboxes.length > 0) {
    payload.add_ons = Array.from(addOnsCheckboxes).map((cb) => cb.value).join(", ");
    delete payload["add_ons[]"];
  }

  return payload;
}

function showState(form, type, message) {
  const state = form.querySelector("[data-form-state]");
  if (!state) return;
  const baseClass = state.classList.contains("contact-form-feedback")
    ? "form-state contact-form-feedback"
    : "form-state";
  state.className = type ? `${baseClass} ${type}` : baseClass;
  state.textContent = message || "";
  if (message) {
    state.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function showContactFeedback(form, type, message) {
  showState(form, type, message);
  if (form.getAttribute("data-table") !== "contact_submissions") return;
  if (typeof window.showAppToast === "function" && (type === "success" || type === "error")) {
    window.showAppToast(message, type);
  }
}

const QUOTE_SESSION_KEY = "rs_cleaning_quote_session";
// Saved quotes survive closing the tab so visitors can come back and book
// later on the same device. They expire after QUOTE_SESSION_DAYS.
const QUOTE_SESSION_DAYS = 14;

function saveQuoteSession(data) {
  const value = JSON.stringify({
    ...data,
    savedAt: new Date().toISOString()
  });
  try {
    localStorage.setItem(QUOTE_SESSION_KEY, value);
  } catch (err) {
    try {
      sessionStorage.setItem(QUOTE_SESSION_KEY, value);
    } catch {
      console.warn("Could not save quote session", err);
    }
  }
}

function readStoredQuote(storage) {
  try {
    const raw = storage.getItem(QUOTE_SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    const savedAt = new Date(data?.savedAt || 0).getTime();
    if (!savedAt || Date.now() - savedAt > QUOTE_SESSION_DAYS * 24 * 60 * 60 * 1000) {
      storage.removeItem(QUOTE_SESSION_KEY);
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

function loadQuoteSession() {
  try {
    return readStoredQuote(localStorage) || readStoredQuote(sessionStorage);
  } catch {
    return null;
  }
}

function clearQuoteSession() {
  try {
    localStorage.removeItem(QUOTE_SESSION_KEY);
  } catch {}
  try {
    sessionStorage.removeItem(QUOTE_SESSION_KEY);
    // Answers kept while filling in the quote form (see quote-assistant.js).
    sessionStorage.removeItem("rs_cleaning_quote_draft");
  } catch {}
}

window.mapSubmissionError = mapSubmissionError;
window.supabaseInsert = supabaseInsert;
window.buildFormPayload = formPayload;
window.sanitizePayloadForTable = sanitizePayload;
window.saveQuoteSession = saveQuoteSession;
window.loadQuoteSession = loadQuoteSession;
window.clearQuoteSession = clearQuoteSession;

document.querySelectorAll("[data-lead-form]").forEach((form) => {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const table = form.getAttribute("data-table");
    const submit = form.querySelector("button[type='submit']");
    const honeypot = form.querySelector("[name='company_website']");
    if (honeypot?.value) {
      showContactFeedback(form, "success", "Thanks. Your request was received and our team will follow up shortly.");
      return;
    }

    if (typeof window.clearFieldErrors === "function") window.clearFieldErrors(form);
    const firstName = form.querySelector("#contactFirstName");
    const lastName = form.querySelector("#contactLastName");
    const email = form.querySelector('input[name="email"]');
    const phone = form.querySelector('input[name="phone"]');
    const message = form.querySelector('textarea[name="message"]');
    const consent = form.querySelector('input[name="consent"]');

    const fail = (field, text) => {
      if (typeof window.markFieldInvalid === "function") window.markFieldInvalid(field);
      if (typeof window.showAppToast === "function") window.showAppToast(text, "error");
      if (typeof window.scrollFieldIntoView === "function") window.scrollFieldIntoView(field);
      showContactFeedback(form, "error", text);
      field?.focus?.({ preventScroll: true });
      return false;
    };

    if (!firstName?.value.trim()) return fail(firstName, "Please enter your first name.");
    if (!lastName?.value.trim()) return fail(lastName, "Please enter your last name.");
    if (!email?.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(email.value.trim())) {
      return fail(email, "Please enter a valid email address.");
    }
    if (!phone?.value.trim() || phone.value.replace(/\D/g, "").length < 10) {
      return fail(phone, "Please enter a complete phone number.");
    }
    if (!message?.value.trim()) return fail(message, "Please enter a message so we know how to help.");
    if (!consent?.checked) return fail(consent, "Please agree to the privacy policy before sending.");

    submit.disabled = true;
    showContactFeedback(form, "loading", "Sending your message…");

    try {
      const payload = formPayload(form);
      payload.consent = Boolean(form.querySelector("[name='consent']")?.checked);
      await supabaseInsert(table, payload);
      if (typeof window.rsTrack === "function") window.rsTrack("contact_submitted", { form: table });
      form.reset();
      showContactFeedback(
        form,
        "success",
        "Message sent! We'll follow up by email or phone, usually within one business day."
      );
    } catch (error) {
      console.error(error);
      showContactFeedback(form, "error", mapSubmissionError(error));
    } finally {
      submit.disabled = false;
    }
  });
});
