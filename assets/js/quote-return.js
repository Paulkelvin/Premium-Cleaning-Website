// Brings customers back to where they left off:
//  - /book?quote=<id>        "Continue to booking" link from the quote emails
//  - /quote                  "Welcome back" prompt when a saved quote exists
//  - /pay-booking?booking=<id> "Complete your payment" link from the booking email
(function () {
  const config = window.CLEANCO_CONFIG || {};
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const PHONE = "202-262-6379";

  function functionHeaders() {
    const apiKey = config.supabaseFunctionKey || config.supabaseAnonKey;
    const headers = { "Content-Type": "application/json", apikey: apiKey };
    if (typeof apiKey === "string" && apiKey.startsWith("eyJ")) headers.Authorization = `Bearer ${apiKey}`;
    return headers;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatMoney(value) {
    const amount = Number(value);
    return Number.isFinite(amount) && amount > 0 ? `$${amount.toFixed(2)}` : "";
  }

  function pagePath() {
    return String(window.location.pathname || "").replace(/\.html$/, "").replace(/\/$/, "") || "/";
  }

  // ---------- /book?quote=<id> ----------
  function initResumeFromEmail() {
    if (pagePath() !== "/book") return;
    const params = new URLSearchParams(window.location.search);
    const quoteId = String(params.get("quote") || "").trim();
    if (!quoteId) {
      checkSavedQuoteStillOpen();
      return;
    }

    const cleanUrl = "/book";
    const existing = typeof window.loadQuoteSession === "function" ? window.loadQuoteSession() : null;
    if (existing?.quote_id === quoteId) {
      window.history.replaceState(null, "", cleanUrl);
      return;
    }

    const root = document.documentElement;
    root.classList.add("is-resuming-quote");

    const showProblem = (title, message) => {
      root.classList.remove("is-resuming-quote");
      window.history.replaceState(null, "", cleanUrl);
      const gate = document.getElementById("bookNoQuoteGate");
      if (!gate) return;
      const note = document.createElement("div");
      note.className = "quote-return-note";
      note.setAttribute("role", "status");
      note.innerHTML = `<strong>${escapeHtml(title)}</strong><span>${escapeHtml(message)}</span>`;
      gate.prepend(note);
    };

    if (!UUID_RE.test(quoteId) || !config.supabaseUrl) {
      document.addEventListener("DOMContentLoaded", () =>
        showProblem("We couldn't find that quote.", "Please start a new quote below. It only takes a minute."));
      return;
    }

    fetch(`${config.supabaseUrl}/functions/v1/resume-quote`, {
      method: "POST",
      headers: functionHeaders(),
      body: JSON.stringify({ quote_id: quoteId }),
    })
      .then((response) => response.json().catch(() => ({})).then((data) => ({ response, data })))
      .then(({ response, data }) => {
        if (response.ok && data.status === "ok" && data.quote) {
          const quote = data.quote;
          const sizeMode = quote.bedrooms ? "beds_baths" : quote.square_feet ? "sqft" : "beds_baths";
          // Answers left in this tab from another quote must not replace the
          // emailed quote when the customer taps "Edit quote".
          try { sessionStorage.removeItem("rs_cleaning_quote_draft"); } catch {}
          window.saveQuoteSession({
            full_name: quote.full_name || "",
            email: quote.email || "",
            phone: quote.phone || "",
            service_type: quote.service_type || "",
            property_type: quote.property_type || "",
            bedrooms: quote.bedrooms || "",
            bathrooms: quote.bathrooms || "",
            square_feet: quote.square_feet || "",
            add_ons: quote.add_ons || "",
            frequency: quote.frequency || "",
            preferred_contact: quote.preferred_contact || "",
            consent: true,
            quote_id: quote.id,
            estimated_total: Number(quote.estimated_total) || 0,
            travel_fee: 0,
            size_input_mode: sizeMode,
          });
          window.location.replace(cleanUrl);
          return;
        }
        const status = data.status || "";
        const ready = () => {
          if (status === "booked") {
            showProblem("This quote has already been booked.", `Need to change your booking? Reply to your confirmation email or call us at ${PHONE}.`);
          } else if (status === "expired") {
            showProblem("This quote link has expired.", "Prices can change, so please start a fresh quote below. It only takes a minute.");
          } else {
            showProblem("We couldn't load your saved quote.", `Please start a new quote below, or call us at ${PHONE}.`);
          }
        };
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready);
        else ready();
      })
      .catch(() => {
        const ready = () => showProblem("We couldn't load your saved quote.", `Please check your connection and try again, or call us at ${PHONE}.`);
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready);
        else ready();
      });
  }

  // A quote saved on this device may have been booked elsewhere (another device,
  // or a newer quote). Older saved quotes are re-checked quietly; if the server
  // says it's booked, reuse the email-link flow to show "already booked".
  function checkSavedQuoteStillOpen() {
    const session = typeof window.loadQuoteSession === "function" ? window.loadQuoteSession() : null;
    const quoteId = String(session?.quote_id || "");
    const savedAt = new Date(session?.savedAt || 0).getTime();
    if (!UUID_RE.test(quoteId) || !config.supabaseUrl || Date.now() - savedAt < 60 * 60 * 1000) return;
    fetch(`${config.supabaseUrl}/functions/v1/resume-quote`, {
      method: "POST",
      headers: functionHeaders(),
      body: JSON.stringify({ quote_id: quoteId }),
    })
      .then((response) => response.json().catch(() => ({})))
      .then((data) => {
        if (data.status === "booked" || data.status === "expired") {
          window.clearQuoteSession();
          window.location.replace(`/book?quote=${encodeURIComponent(quoteId)}`);
        }
      })
      .catch(() => {});
  }

  // ---------- /quote: welcome back ----------
  function initWelcomeBack() {
    if (pagePath() !== "/quote") return;
    const session = typeof window.loadQuoteSession === "function" ? window.loadQuoteSession() : null;
    const total = formatMoney(session?.estimated_total);
    if (!session || !total) return;

    const card = document.getElementById("quoteAssistantCard");
    if (!card || document.querySelector(".quote-resume-banner")) return;

    const service = String(session.service_type || "cleaning").trim();
    const banner = document.createElement("div");
    banner.className = "quote-resume-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Your saved quote");
    banner.innerHTML = `
      <div class="quote-resume-copy">
        <strong>Welcome back! Your quote is saved.</strong>
        <span>${escapeHtml(service)} · estimate ${escapeHtml(total)}</span>
      </div>
      <div class="quote-resume-actions">
        <a class="button small" href="/book">Continue to booking</a>
        <button type="button" class="button ghost small" data-quote-resume-dismiss>Start a new quote</button>
      </div>`;
    card.parentNode.insertBefore(banner, card);
    banner.querySelector("[data-quote-resume-dismiss]").addEventListener("click", () => {
      if (typeof window.clearQuoteSession === "function") window.clearQuoteSession();
      // The form below is showing the saved answers; reload for a blank quote.
      window.location.replace("/quote");
    });
  }

  // ---------- /pay-booking?booking=<id> ----------
  function initPayBooking() {
    const root = document.querySelector("[data-pay-booking]");
    if (!root) return;
    const bookingId = String(new URLSearchParams(window.location.search).get("booking") || "").trim();
    const button = root.querySelector("[data-pay-booking-button]");
    const status = root.querySelector("[data-pay-booking-status]");
    const summaryBox = root.querySelector("[data-pay-summary]");
    const serviceEl = root.querySelector("[data-pay-service]");
    const subtotalEl = root.querySelector("[data-pay-subtotal]");
    const tipSelector = root.querySelector("[data-tip-selector]");
    const tipButtons = [...root.querySelectorAll("[data-tip-mode]")];
    const customWrap = root.querySelector("[data-tip-custom-wrap]");
    const customInput = root.querySelector("[data-tip-custom-input]");
    const totalBar = root.querySelector("[data-pay-total-bar]");
    const tipDisplayEl = root.querySelector("[data-pay-tip-display]");
    const grandTotalEl = root.querySelector("[data-pay-grand-total]");

    let baseAmount = 0;
    let tipMode = "none";
    let tipPercent = 0;
    let customTip = 0;
    let isInvoice = false;

    const setStatus = (type, message) => {
      status.hidden = false;
      status.className = `form-state ${type}`;
      status.textContent = message;
    };

    const computeTip = () => {
      if (tipMode === "percent" && tipPercent > 0 && baseAmount > 0) {
        return Math.round(baseAmount * (tipPercent / 100) * 100) / 100;
      }
      if (tipMode === "custom" && Number.isFinite(customTip) && customTip > 0) {
        return Math.round(Math.min(5000, customTip) * 100) / 100;
      }
      return 0;
    };

    const updateTipUi = () => {
      const tip = computeTip();
      if (baseAmount > 0) {
        root.querySelectorAll("[data-tip-preview]").forEach((el) => {
          const pct = Number(el.dataset.tipPreview);
          if (pct > 0) {
            const val = Math.round(baseAmount * (pct / 100) * 100) / 100;
            el.textContent = `($${val.toFixed(2)})`;
          }
        });
        if (totalBar) totalBar.hidden = false;
        if (tipDisplayEl) tipDisplayEl.textContent = `$${tip.toFixed(2)}`;
        if (grandTotalEl) grandTotalEl.textContent = `$${(baseAmount + tip).toFixed(2)}`;
        if (button && !button.disabled) {
          button.textContent = `Pay $${(baseAmount + tip).toFixed(2)} securely`;
        }
      } else if (tip > 0 && tipDisplayEl && totalBar) {
        totalBar.hidden = false;
        tipDisplayEl.textContent = `$${tip.toFixed(2)}`;
        if (grandTotalEl) grandTotalEl.textContent = `Subtotal + $${tip.toFixed(2)} tip`;
      }
    };

    tipButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        tipButtons.forEach((b) => {
          b.classList.remove("is-active");
          b.setAttribute("aria-pressed", "false");
        });
        btn.classList.add("is-active");
        btn.setAttribute("aria-pressed", "true");
        tipMode = btn.dataset.tipMode || "none";
        tipPercent = tipMode === "percent" ? Number(btn.dataset.tipPercent) || 0 : 0;
        if (customWrap) customWrap.hidden = tipMode !== "custom";
        if (tipMode === "custom" && customInput) customInput.focus();
        updateTipUi();
      });
    });

    if (customInput) {
      customInput.addEventListener("input", () => {
        customTip = Math.max(0, Number(customInput.value) || 0);
        updateTipUi();
      });
    }

    const wantedTip = String(new URLSearchParams(window.location.search).get("tip") || "");
    const preset = tipButtons.find((btn) =>
      wantedTip === "custom" ? btn.dataset.tipMode === "custom" : btn.dataset.tipPercent === wantedTip
    );
    if (preset) preset.click();

    if (!UUID_RE.test(bookingId)) {
      button.hidden = true;
      if (tipSelector) tipSelector.hidden = true;
      setStatus("error", `We couldn't find this booking. Please use the button in your booking email, or call us at ${PHONE}.`);
      return;
    }

    // Load non-PII invoice summary so 15% / 20% tips preview exact dollar amounts.
    if (config.supabaseUrl) {
      const apiKey = config.supabaseFunctionKey || config.supabaseAnonKey;
      fetch(`${config.supabaseUrl}/rest/v1/rpc/get_booking_payment_summary`, {
        method: "POST",
        headers: { ...functionHeaders(), apikey: apiKey },
        body: JSON.stringify({ p_booking: bookingId }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((summary) => {
          if (!summary || !summary.found) return;
          if (summary.payment_status === "paid") {
            button.hidden = true;
            if (tipSelector) tipSelector.hidden = true;
            setStatus("success", "Good news: this booking is already paid. There's nothing else to do.");
            return;
          }
          isInvoice = summary.source === "admin";
          baseAmount = Math.max(0, Number(summary.estimated_total) || 0);
          if (summaryBox && baseAmount > 0) {
            summaryBox.hidden = false;
            if (serviceEl) serviceEl.textContent = summary.service_type || "Cleaning service";
            if (subtotalEl) subtotalEl.textContent = `$${baseAmount.toFixed(2)}`;
          }
          updateTipUi();
        })
        .catch(() => {});
    }

    button.addEventListener("click", async () => {
      if (typeof window.createSquareCheckout !== "function") {
        setStatus("error", `Online payment isn't available right now. Please call us at ${PHONE}.`);
        return;
      }
      button.disabled = true;
      setStatus("loading", "Opening secure checkout…");
      try {
        const apiKey = config.supabaseFunctionKey || config.supabaseAnonKey;
        const check = await fetch(`${config.supabaseUrl}/rest/v1/rpc/booking_payment_check`, {
          method: "POST",
          headers: { ...functionHeaders(), apikey: apiKey },
          body: JSON.stringify({ p_booking: bookingId })
        });
        if (!isInvoice && check.ok && (await check.json()) === "slot_taken") {
          button.disabled = false;
          button.hidden = true;
          setStatus("error", `Sorry, the time you picked has since been booked by someone else, so this booking can't be paid. Please book a new time, or call us at ${PHONE} and we'll help.`);
          return;
        }
      } catch {
        // If the check can't run, carry on to checkout as before.
      }
      try {
        const tipOptions = tipMode === "percent"
          ? { tip_percent: tipPercent, tip_amount: computeTip() }
          : tipMode === "custom"
            ? { tip_amount: computeTip() }
            : {};
        const url = await window.createSquareCheckout(bookingId, tipOptions);
        if (typeof window.rsTrack === "function") window.rsTrack("payment_link_opened", {});
        window.location.assign(url);
      } catch (err) {
        const message = String(err?.message || "");
        button.disabled = false;
        updateTipUi();
        if (/already paid/i.test(message)) {
          button.hidden = true;
          if (tipSelector) tipSelector.hidden = true;
          setStatus("success", "Good news: this booking is already paid. There's nothing else to do. We'll confirm your appointment details shortly.");
        } else if (/not set up for online payment/i.test(message)) {
          button.hidden = true;
          if (tipSelector) tipSelector.hidden = true;
          setStatus("success", "This booking is set to pay at your appointment, so there's nothing to pay online.");
        } else if (/not found/i.test(message)) {
          button.hidden = true;
          if (tipSelector) tipSelector.hidden = true;
          setStatus("error", `We couldn't find this booking. Please call us at ${PHONE}.`);
        } else {
          setStatus("error", `We couldn't open checkout right now. Please try again in a moment, or call us at ${PHONE}.`);
        }
      }
    });
  }

  initResumeFromEmail();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      initWelcomeBack();
      initPayBooking();
    });
  } else {
    initWelcomeBack();
    initPayBooking();
  }
})();
