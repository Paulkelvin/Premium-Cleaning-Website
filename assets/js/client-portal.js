(() => {
  const cfg = window.CLEANCO_CONFIG || {};
  const SUPABASE_URL = String(cfg.supabaseUrl || "").replace(/\/$/, "");
  const SUPABASE_KEY = String(cfg.supabaseAnonKey || "");
  const HAS_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_KEY);

  const STORAGE = {
    token: "rs_client_token",
    refresh: "rs_client_refresh",
    email: "rs_client_email",
    uid: "rs_client_uid",
    name: "rs_client_name",
    pendingRef: "rs_referral_code"
  };

  const TAB_META = {
    overview: {
      heading: "Overview",
      subheading: "Your bookings, invoices, and rewards in one place"
    },
    bookings: {
      heading: "Bookings & Invoices",
      subheading: "Track upcoming cleans, pay open invoices, or print tax receipts"
    },
    referrals: {
      heading: "Referrals & Points",
      subheading: "Share your personal link and earn credits toward future cleanings"
    },
    messages: {
      heading: "Message Team",
      subheading: "Direct line to Ryann & the RS Cleaning Collective team"
    }
  };

  function safeGet(key) {
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  }

  function safeSet(key, value) {
    try {
      if (value == null || value === "") localStorage.removeItem(key);
      else localStorage.setItem(key, String(value));
    } catch {
      // ignore storage errors
    }
  }

  function clearSession() {
    [STORAGE.token, STORAGE.refresh, STORAGE.email, STORAGE.uid, STORAGE.name].forEach((k) =>
      safeSet(k, "")
    );
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function money(value) {
    const num = Number(value || 0);
    return `$${(Number.isFinite(num) ? num : 0).toFixed(2)}`;
  }

  function formatDate(value) {
    if (!value) return "TBD";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function formatDateTime(value) {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  }

  function generateReferralCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "RS-";
    for (let i = 0; i < 6; i += 1) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function captureUrlReferralCode() {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref && /^[A-Za-z0-9_-]{3,32}$/.test(ref.trim())) {
      safeSet(STORAGE.pendingRef, ref.trim().toUpperCase());
    }
  }

  function isLocalDemo() {
    const host = window.location.hostname;
    if (host !== "127.0.0.1" && host !== "localhost") return false;
    return new URLSearchParams(window.location.search).get("demo") === "1";
  }

  function authHeaders(token) {
    return {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token || safeGet(STORAGE.token)}`,
      "Content-Type": "application/json"
    };
  }

  async function supaFetch(path, options = {}) {
    const res = await fetch(`${SUPABASE_URL}${path}`, {
      ...options,
      headers: {
        ...authHeaders(),
        ...(options.headers || {})
      }
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const msg = json?.msg || json?.message || json?.error_description || json?.error || `Request failed (${res.status})`;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  function refreshIcons() {
    if (typeof window.lucide !== "undefined") {
      window.lucide.createIcons();
    }
  }

  // =========================================================================
  // 1. CLIENT LOGIN / SIGN-UP PAGE (client-login.html)
  // =========================================================================
  function initAuthPage() {
    const form = document.querySelector("[data-client-auth-form]");
    if (!form) return;

    captureUrlReferralCode();

    if (safeGet(STORAGE.token) && safeGet(STORAGE.uid)) {
      window.location.href = "/client-portal";
      return;
    }

    let mode = "signin";
    const tabs = document.querySelectorAll("[data-auth-mode]");
    const signupFields = document.querySelectorAll("[data-signup-only]");
    const submitBtn = document.querySelector("[data-auth-submit]");
    const stateEl = document.querySelector("[data-auth-state]");
    const heading = document.querySelector(".portal-auth-card h1");
    const refInput = form.querySelector('input[name="referral_code"]');
    const savedRef = safeGet(STORAGE.pendingRef);
    if (refInput && savedRef && !refInput.value) {
      refInput.value = savedRef;
    }

    const setMode = (next) => {
      mode = next === "signup" ? "signup" : "signin";
      tabs.forEach((btn) => {
        const active = btn.getAttribute("data-auth-mode") === mode;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      signupFields.forEach((el) => {
        el.hidden = mode !== "signup";
      });
      if (submitBtn) submitBtn.textContent = mode === "signup" ? "Create account" : "Sign in";
      if (heading) heading.textContent = mode === "signup" ? "Create your account" : "Welcome back";
      if (stateEl) {
        stateEl.className = "form-state";
        stateEl.textContent = "";
      }
    };

    tabs.forEach((btn) => {
      btn.addEventListener("click", () => setMode(btn.getAttribute("data-auth-mode")));
    });

    if (new URLSearchParams(window.location.search).get("mode") === "signup" || savedRef) {
      setMode("signup");
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!HAS_SUPABASE) {
        if (stateEl) {
          stateEl.className = "form-state error";
          stateEl.textContent = "Client accounts are not configured yet. Please call 202-262-6379.";
        }
        return;
      }

      const fd = new FormData(form);
      const email = String(fd.get("email") || "").trim().toLowerCase();
      const password = String(fd.get("password") || "");
      const fullName = String(fd.get("full_name") || "").trim();
      const refCode = String(fd.get("referral_code") || "").trim().toUpperCase();

      if (!email || password.length < 6) {
        if (stateEl) {
          stateEl.className = "form-state error";
          stateEl.textContent = "Enter a valid email and a password of at least 6 characters.";
        }
        return;
      }

      if (refCode) safeSet(STORAGE.pendingRef, refCode);
      if (submitBtn) submitBtn.disabled = true;
      if (stateEl) {
        stateEl.className = "form-state";
        stateEl.textContent = mode === "signup" ? "Creating your account…" : "Signing in…";
      }

      try {
        if (mode === "signup") {
          const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
            method: "POST",
            headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
            body: JSON.stringify({
              email,
              password,
              data: {
                full_name: fullName,
                referred_by_code: refCode || null
              }
            })
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data.msg || data.error_description || data.error || "Could not create account.");
          }

          if (data.access_token && data.user?.id) {
            safeSet(STORAGE.token, data.access_token);
            safeSet(STORAGE.refresh, data.refresh_token || "");
            safeSet(STORAGE.email, data.user.email || email);
            safeSet(STORAGE.uid, data.user.id);
            safeSet(STORAGE.name, fullName);
            window.location.href = "/client-portal";
            return;
          }

          if (stateEl) {
            stateEl.className = "form-state success";
            stateEl.textContent = "Account created! Check your email to confirm your address, then sign in.";
          }
          setMode("signin");
        } else {
          const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
            method: "POST",
            headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
            body: JSON.stringify({ email, password })
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.access_token) {
            throw new Error(data.error_description || data.msg || "Invalid email or password.");
          }

          safeSet(STORAGE.token, data.access_token);
          safeSet(STORAGE.refresh, data.refresh_token || "");
          safeSet(STORAGE.email, data.user?.email || email);
          safeSet(STORAGE.uid, data.user?.id || "");
          safeSet(STORAGE.name, data.user?.user_metadata?.full_name || "");
          window.location.href = "/client-portal";
        }
      } catch (err) {
        if (stateEl) {
          stateEl.className = "form-state error";
          stateEl.textContent = err.message || "Authentication failed. Please try again.";
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    refreshIcons();
  }

  // =========================================================================
  // 2. CLIENT PORTAL DASHBOARD (client-portal.html)
  // =========================================================================
  function getDemoPortalData() {
    return {
      profile: {
        user_id: "demo-user",
        email: "rachel.bennett@example.com",
        full_name: "Rachel Bennett",
        referral_code: "RS-7K4M9Q",
        points_balance: 150
      },
      bookings: [
        {
          id: "demo-bk-101",
          full_name: "Rachel Bennett",
          email: "rachel.bennett@example.com",
          service_type: "Deep Cleaning",
          frequency: "Bi-weekly",
          preferred_date: "2027-01-12",
          preferred_time: "09:00 AM",
          address: "4812 Wisconsin Ave NW, Washington, DC",
          estimated_total: 340,
          tip_amount: 51,
          payment_status: "paid",
          status: "confirmed",
          created_at: new Date(Date.now() - 86400000 * 2).toISOString()
        },
        {
          id: "demo-bk-102",
          full_name: "Rachel Bennett",
          email: "rachel.bennett@example.com",
          service_type: "Standard Cleaning",
          frequency: "Bi-weekly",
          preferred_date: "2026-12-20",
          preferred_time: "10:00 AM",
          address: "4812 Wisconsin Ave NW, Washington, DC",
          estimated_total: 225,
          tip_amount: 34,
          payment_status: "paid",
          status: "resolved",
          created_at: new Date(Date.now() - 86400000 * 14).toISOString()
        }
      ],
      points: [
        {
          id: "pt-1",
          points: 100,
          reason: "Referral bonus — Maya Lin completed first clean",
          created_at: new Date(Date.now() - 86400000 * 5).toISOString()
        },
        {
          id: "pt-2",
          points: 50,
          reason: "Loyalty points — Bi-weekly cleaning completed",
          created_at: new Date(Date.now() - 86400000 * 14).toISOString()
        }
      ],
      messages: [
        {
          id: "m-1",
          sender_role: "team",
          sender_name: "Ryann — RS Cleaning Collective",
          body: "Welcome to your RS Cleaning client portal! Message us anytime if you need to reschedule or add special notes for your cleaner.",
          created_at: new Date(Date.now() - 86400000 * 3).toISOString()
        },
        {
          id: "m-2",
          sender_role: "client",
          sender_name: "Rachel Bennett",
          body: "Thanks Ryann! Could Nikki focus on the upstairs guest bath on our Jan 12 visit?",
          created_at: new Date(Date.now() - 3600000 * 4).toISOString()
        }
      ]
    };
  }

  function printTaxInvoice(booking) {
    const base = Number(booking.estimated_total || 0);
    const tip = Number(booking.tip_amount || 0);
    const grandTotal = base + tip;
    const paid = String(booking.payment_status || "").toLowerCase() === "paid";
    const serviceDate = booking.preferred_date || booking.service_date || formatDate(booking.created_at);

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Invoice ${escapeHtml(booking.id || "")} — RS Cleaning Collective</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; max-width: 720px; margin: 40px auto; padding: 0 24px; line-height: 1.5; }
    .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0b1e3d; padding-bottom: 18px; margin-bottom: 24px; }
    h1 { margin: 0; font-size: 1.5rem; color: #0b1e3d; }
    .meta { font-size: 0.9rem; color: #475569; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 0.8rem; font-weight: 700; background: ${paid ? "#ecfdf5" : "#fffbeb"}; color: ${paid ? "#059669" : "#d97706"}; border: 1px solid ${paid ? "#a7f3d0" : "#fde68a"}; }
    table { width: 100%; border-collapse: collapse; margin: 24px 0; }
    th, td { text-align: left; padding: 12px 10px; border-bottom: 1px solid #e2e8f0; }
    th { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .total-row td { font-weight: 800; font-size: 1.05rem; border-top: 2px solid #0b1e3d; border-bottom: 0; }
    .footer { margin-top: 32px; font-size: 0.85rem; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 14px; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="head">
    <div>
      <h1>RS Cleaning Collective</h1>
      <div class="meta">Mechanicsville, MD · (202) 262-6379 · rscleaningcollective.com</div>
    </div>
    <div style="text-align:right;">
      <div class="badge">${paid ? "PAID RECEIPT" : "INVOICE"}</div>
      <div class="meta" style="margin-top:6px;">Ref: ${escapeHtml(String(booking.id || "").slice(0, 8).toUpperCase())}</div>
      <div class="meta">Date: ${escapeHtml(formatDate(booking.created_at))}</div>
    </div>
  </div>

  <p><strong>Billed to:</strong> ${escapeHtml(booking.full_name || booking.email || "Client")}<br>
  <strong>Email:</strong> ${escapeHtml(booking.email || "—")}<br>
  <strong>Service Address:</strong> ${escapeHtml(booking.address || "On file")}<br>
  <strong>Service Date:</strong> ${escapeHtml(serviceDate)} ${booking.preferred_time ? `at ${escapeHtml(booking.preferred_time)}` : ""}</p>

  <table>
    <thead>
      <tr><th>Description</th><th>Frequency</th><th class="num">Amount</th></tr>
    </thead>
    <tbody>
      <tr>
        <td>${escapeHtml(booking.service_type || "Cleaning Service")}</td>
        <td>${escapeHtml(booking.frequency || "One-time")}</td>
        <td class="num">${money(base)}</td>
      </tr>
      ${tip > 0 ? `<tr><td>Cleaner Tip</td><td>—</td><td class="num">${money(tip)}</td></tr>` : ""}
      <tr class="total-row">
        <td colspan="2">Total ${paid ? "Paid" : "Due"}</td>
        <td class="num">${money(grandTotal)}</td>
      </tr>
    </tbody>
  </table>

  <div class="footer">
    Retain this receipt for your personal or business tax records. Questions? Call 202-262-6379.
  </div>
  <p class="no-print" style="margin-top:20px;">
    <button onclick="window.print()" style="padding:10px 18px;background:#0f4fcf;color:#fff;border:0;border-radius:8px;font-weight:600;cursor:pointer;">Print / Save as PDF</button>
  </p>
</body>
</html>`;

    const win = window.open("", "_blank", "width=800,height=760");
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    }
  }

  function renderBookingCard(booking) {
    const paid = String(booking.payment_status || "").toLowerCase() === "paid";
    const total = Number(booking.estimated_total || 0) + Number(booking.tip_amount || 0);
    const serviceDate = booking.preferred_date || booking.service_date || formatDate(booking.created_at);
    const badgeClass = paid ? "portal-badge--paid" : "portal-badge--pending";
    const badgeLabel = paid ? "Paid" : (booking.payment_status || "Pending").replace(/_/g, " ");

    return `
      <article class="portal-booking-card">
        <div class="portal-booking-meta">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h3>${escapeHtml(booking.service_type || "Cleaning Service")}</h3>
            <span class="portal-badge ${badgeClass}">${escapeHtml(badgeLabel)}</span>
          </div>
          <p>${escapeHtml(serviceDate)}${booking.preferred_time ? ` · ${escapeHtml(booking.preferred_time)}` : ""} · ${escapeHtml(booking.frequency || "One-time")}</p>
          ${booking.address ? `<p style="margin-top:2px;">${escapeHtml(booking.address)}</p>` : ""}
        </div>
        <div class="portal-booking-actions">
          <strong class="portal-money" style="font-size:1.05rem;margin-right:6px;">${money(total)}</strong>
          ${!paid && booking.square_checkout_url ? `<a class="portal-btn portal-btn--primary" href="${escapeHtml(booking.square_checkout_url)}">Pay now</a>` : ""}
          <button type="button" class="portal-btn portal-btn--ghost" data-print-invoice="${escapeHtml(booking.id)}">
            <i data-lucide="printer"></i> Tax invoice
          </button>
          <button type="button" class="portal-btn portal-btn--ghost" data-ask-reschedule="${escapeHtml(booking.id)}">
            <i data-lucide="calendar"></i> Reschedule
          </button>
        </div>
      </article>
    `;
  }

  async function initPortalDashboard() {
    if (!document.querySelector("[data-client-portal]")) return;

    const demo = isLocalDemo();
    const token = safeGet(STORAGE.token);
    const uid = safeGet(STORAGE.uid);
    const email = safeGet(STORAGE.email);

    if (!demo && (!token || !uid)) {
      clearSession();
      window.location.href = "/client-login";
      return;
    }

    let state = {
      profile: null,
      bookings: [],
      points: [],
      messages: []
    };

    const switchTab = (tabName) => {
      const key = TAB_META[tabName] ? tabName : "overview";
      document.querySelectorAll("[data-portal-tab]").forEach((el) => {
        el.classList.toggle("active", el.getAttribute("data-portal-tab") === key);
      });
      document.querySelectorAll("[data-portal-panel]").forEach((panel) => {
        panel.hidden = panel.getAttribute("data-portal-panel") !== key;
      });
      const h = document.querySelector("[data-portal-heading]");
      const sub = document.querySelector("[data-portal-subheading]");
      if (h) h.textContent = TAB_META[key].heading;
      if (sub) sub.textContent = TAB_META[key].subheading;
    };

    document.querySelectorAll("[data-portal-tab]").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        switchTab(link.getAttribute("data-portal-tab"));
        link.blur();
      });
    });

    document.querySelectorAll("[data-jump-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.getAttribute("data-jump-tab")));
    });

    document.querySelector("[data-portal-logout]")?.addEventListener("click", () => {
      clearSession();
      window.location.href = "/client-login";
    });

    function renderPortal() {
      const { profile, bookings, points, messages } = state;
      const userEmailEl = document.querySelector("[data-portal-user-email]");
      if (userEmailEl) userEmailEl.textContent = profile?.email || email || "Client";

      const todayIso = new Date().toISOString().slice(0, 10);
      const upcoming = bookings.filter((b) => {
        const d = String(b.preferred_date || b.service_date || "");
        return d && d >= todayIso && String(b.status || "").toLowerCase() !== "cancelled";
      }).length;

      const paidTotal = bookings
        .filter((b) => String(b.payment_status || "").toLowerCase() === "paid")
        .reduce((sum, b) => sum + Number(b.estimated_total || 0) + Number(b.tip_amount || 0), 0);

      const pts = Number(profile?.points_balance || 0);
      const setKpi = (key, val) => {
        const el = document.querySelector(`[data-kpi="${key}"]`);
        if (el) el.textContent = val;
      };
      setKpi("upcoming", String(upcoming));
      setKpi("total-bookings", String(bookings.length));
      setKpi("points", `${pts} pts`);
      setKpi("points-inline", `${pts} pts`);
      setKpi("paid-total", money(paidTotal));

      const countBadge = document.querySelector('[data-portal-count="bookings"]');
      if (countBadge) countBadge.textContent = String(bookings.length);

      const emptyBookings = `<p style="color:var(--dash-muted);margin:0;">No bookings found yet for ${escapeHtml(profile?.email || email)}. <a href="/quote" style="color:var(--dash-royal);font-weight:600;">Request your first quote →</a></p>`;
      const overviewList = document.querySelector("[data-portal-overview-bookings]");
      const allList = document.querySelector("[data-portal-all-bookings]");
      if (overviewList) {
        overviewList.innerHTML = bookings.length ? bookings.slice(0, 3).map(renderBookingCard).join("") : emptyBookings;
      }
      if (allList) {
        allList.innerHTML = bookings.length ? bookings.map(renderBookingCard).join("") : emptyBookings;
      }

      const refInput = document.querySelector("[data-referral-link-input]");
      if (refInput && profile?.referral_code) {
        const origin = cfg.siteUrl || window.location.origin;
        refInput.value = `${String(origin).replace(/\/$/, "")}/quote?ref=${encodeURIComponent(profile.referral_code)}`;
      }

      const pointsEl = document.querySelector("[data-portal-points-list]");
      if (pointsEl) {
        if (!points.length) {
          pointsEl.innerHTML = `<p style="color:var(--dash-muted);margin:0;">No points activity yet. Share your link above to earn your first reward!</p>`;
        } else {
          pointsEl.innerHTML = points
            .map((row) => {
              const positive = Number(row.points || 0) >= 0;
              return `
                <div class="portal-booking-card" style="padding:14px 16px;">
                  <div>
                    <strong style="display:block;font-size:0.92rem;">${escapeHtml(row.reason || "Reward activity")}</strong>
                    <span style="font-size:0.8rem;color:var(--dash-muted);">${escapeHtml(formatDate(row.created_at))}</span>
                  </div>
                  <strong class="portal-money" style="color:${positive ? "var(--dash-emerald)" : "var(--dash-rose)"};">
                    ${positive ? "+" : ""}${Number(row.points || 0)} pts
                  </strong>
                </div>`;
            })
            .join("");
        }
      }

      const msgEl = document.querySelector("[data-portal-messages]");
      if (msgEl) {
        if (!messages.length) {
          msgEl.innerHTML = `<p style="color:var(--dash-muted);margin:0;">No messages yet. Say hello or send us any special instructions for your next clean.</p>`;
        } else {
          msgEl.innerHTML = messages
            .map((m) => {
              const isClient = m.sender_role === "client";
              return `
                <div class="portal-msg ${isClient ? "portal-msg--client" : "portal-msg--team"}">
                  <div>${escapeHtml(m.body)}</div>
                  <small>${escapeHtml(m.sender_name || (isClient ? "You" : "RS Cleaning Team"))} · ${escapeHtml(formatDateTime(m.created_at))}</small>
                </div>`;
            })
            .join("");
          msgEl.scrollTop = msgEl.scrollHeight;
        }
      }

      refreshIcons();
    }

    // Delegated clicks for Print Tax Invoice & Reschedule
    document.addEventListener("click", (event) => {
      const printBtn = event.target.closest("[data-print-invoice]");
      if (printBtn) {
        const id = printBtn.getAttribute("data-print-invoice");
        const bk = state.bookings.find((b) => String(b.id) === String(id));
        if (bk) printTaxInvoice(bk);
        return;
      }

      const reschedBtn = event.target.closest("[data-ask-reschedule]");
      if (reschedBtn) {
        const id = reschedBtn.getAttribute("data-ask-reschedule");
        const bk = state.bookings.find((b) => String(b.id) === String(id));
        switchTab("messages");
        const input = document.querySelector('[data-portal-message-form] input[name="body"]');
        if (input && bk) {
          const d = bk.preferred_date || bk.service_date || "";
          input.value = `Hi team, I'd like to reschedule my ${bk.service_type || "cleaning"}${d ? ` on ${d}` : ""} to `;
          input.focus();
        }
      }
    });

    // Copy referral link
    document.querySelector("[data-copy-referral-link]")?.addEventListener("click", async () => {
      const input = document.querySelector("[data-referral-link-input]");
      const status = document.querySelector("[data-copy-referral-status]");
      if (!input?.value) return;
      try {
        await navigator.clipboard.writeText(input.value);
        if (status) status.textContent = "Referral link copied! Share it via text or email.";
      } catch {
        input.select();
        document.execCommand("copy");
        if (status) status.textContent = "Referral link copied!";
      }
    });

    // Send message to team
    const msgForm = document.querySelector("[data-portal-message-form]");
    msgForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = msgForm.querySelector('input[name="body"]');
      const body = String(input?.value || "").trim();
      if (!body) return;

      if (demo) {
        state.messages.push({
          id: `demo-m-${Date.now()}`,
          sender_role: "client",
          sender_name: state.profile?.full_name || "You",
          body,
          created_at: new Date().toISOString()
        });
        input.value = "";
        renderPortal();
        return;
      }

      const btn = msgForm.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        const inserted = await supaFetch("/rest/v1/client_messages", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({
            user_id: uid,
            sender_role: "client",
            sender_name: state.profile?.full_name || email,
            body
          })
        });
        if (Array.isArray(inserted) && inserted[0]) {
          state.messages.push(inserted[0]);
        } else {
          state.messages.push({
            sender_role: "client",
            sender_name: state.profile?.full_name || email,
            body,
            created_at: new Date().toISOString()
          });
        }
        input.value = "";
        renderPortal();
      } catch (err) {
        window.alert(err.message || "Could not send message. Please try again.");
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Load data
    if (demo) {
      state = getDemoPortalData();
      renderPortal();
      return;
    }

    try {
      let profiles = await supaFetch(`/rest/v1/client_profiles?user_id=eq.${encodeURIComponent(uid)}&select=*`);
      let profile = Array.isArray(profiles) && profiles[0] ? profiles[0] : null;

      if (!profile) {
        const created = await supaFetch("/rest/v1/client_profiles", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({
            user_id: uid,
            email,
            full_name: safeGet(STORAGE.name) || null,
            referral_code: generateReferralCode(),
            referred_by_code: safeGet(STORAGE.pendingRef) || null,
            points_balance: 0
          })
        });
        profile = Array.isArray(created) ? created[0] : null;
      }

      const [bookings, points, messages] = await Promise.all([
        supaFetch("/rest/v1/bookings?order=created_at.desc&select=*").catch(() => []),
        supaFetch(`/rest/v1/points_ledger?user_id=eq.${encodeURIComponent(uid)}&order=created_at.desc&select=*`).catch(() => []),
        supaFetch(`/rest/v1/client_messages?user_id=eq.${encodeURIComponent(uid)}&order=created_at.asc&select=*`).catch(() => [])
      ]);

      state = {
        profile: profile || { email, referral_code: generateReferralCode(), points_balance: 0 },
        bookings: Array.isArray(bookings) ? bookings : [],
        points: Array.isArray(points) ? points : [],
        messages: Array.isArray(messages) ? messages : []
      };
      renderPortal();
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        clearSession();
        window.location.href = "/client-login";
        return;
      }
      console.error("Client portal load error:", err);
      const overviewList = document.querySelector("[data-portal-overview-bookings]");
      if (overviewList) {
        overviewList.innerHTML = `<p style="color:var(--dash-rose);">Could not load your account right now (${escapeHtml(err.message)}). Please refresh or call 202-262-6379.</p>`;
      }
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initAuthPage();
    initPortalDashboard();
  });
})();
