(function () {
  const MIN_AMOUNT = 1;

  function initOpenPaymentForm(form) {
    const stateEl = form.querySelector("[data-pay-form-state]");
    const submitBtn = form.querySelector("[data-pay-submit]");
    const amountInput = form.querySelector('[name="amount"]');
    const tipBtns = [...form.querySelectorAll("[data-open-tip-mode]")];
    const customWrap = form.querySelector("[data-open-tip-custom-wrap]");
    const customInput = form.querySelector("[data-open-tip-custom-input]");

    let tipMode = "none";
    let tipPercent = 0;
    let customTip = 0;

    function computeTip(base) {
      if (tipMode === "percent" && tipPercent > 0 && base > 0) {
        return Math.round(base * (tipPercent / 100) * 100) / 100;
      }
      if (tipMode === "custom" && customTip > 0) {
        return Math.round(Math.min(5000, customTip) * 100) / 100;
      }
      return 0;
    }

    function updateButtonLabel() {
      if (!submitBtn || submitBtn.disabled) return;
      const base = Number(amountInput?.value);
      if (Number.isFinite(base) && base >= MIN_AMOUNT) {
        const tip = computeTip(base);
        const total = base + tip;
        submitBtn.innerHTML = tip > 0
          ? `Pay $${total.toFixed(2)} (incl. $${tip.toFixed(2)} tip) <i data-lucide="lock"></i>`
          : `Pay $${total.toFixed(2)} <i data-lucide="lock"></i>`;
      } else {
        submitBtn.innerHTML = 'Pay now <i data-lucide="lock"></i>';
      }
      if (typeof lucide !== "undefined") lucide.createIcons({ root: form });
    }

    tipBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        tipBtns.forEach((b) => {
          b.classList.remove("is-active");
          b.setAttribute("aria-pressed", "false");
        });
        btn.classList.add("is-active");
        btn.setAttribute("aria-pressed", "true");
        tipMode = btn.dataset.openTipMode || "none";
        tipPercent = tipMode === "percent" ? Number(btn.dataset.openTipPercent) || 0 : 0;
        if (customWrap) customWrap.hidden = tipMode !== "custom";
        if (tipMode === "custom" && customInput) customInput.focus();
        updateButtonLabel();
      });
    });

    if (amountInput) amountInput.addEventListener("input", updateButtonLabel);
    if (customInput) {
      customInput.addEventListener("input", () => {
        customTip = Math.max(0, Number(customInput.value) || 0);
        updateButtonLabel();
      });
    }

    function setState(message, type = "") {
      if (!stateEl) return;
      stateEl.textContent = message || "";
      stateEl.className = "form-state pay-now-state";
      if (type) stateEl.classList.add(type);
    }

    function setLoading(loading) {
      if (!submitBtn) return;
      submitBtn.disabled = loading;
      if (loading) {
        submitBtn.innerHTML = "Opening…";
      } else {
        updateButtonLabel();
      }
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      setState("");

      const data = new FormData(form);
      const full_name = String(data.get("full_name") || "").trim();
      const email = String(data.get("email") || "").trim();
      const amount = Number(data.get("amount"));
      const note = String(data.get("note") || "").trim();

      if (!full_name) {
        setState("Enter your name.", "error");
        form.querySelector('[name="full_name"]')?.focus();
        return;
      }
      if (!email) {
        setState("Enter your email.", "error");
        form.querySelector('[name="email"]')?.focus();
        return;
      }
      if (!Number.isFinite(amount) || amount < MIN_AMOUNT) {
        setState("Minimum $1.00.", "error");
        form.querySelector('[name="amount"]')?.focus();
        return;
      }
      if (typeof window.createOpenPayment !== "function") {
        setState("Unavailable — call us.", "error");
        return;
      }

      setLoading(true);
      try {
        const tip_amount = computeTip(amount);
        const payload = { full_name, email, amount, note };
        if (tip_amount > 0) payload.tip_amount = tip_amount;
        if (tipMode === "percent" && tipPercent > 0) payload.tip_percent = tipPercent;

        const checkoutUrl = await window.createOpenPayment(payload);
        window.location.assign(checkoutUrl);
      } catch (err) {
        setState(err?.message || "Could not open checkout.", "error");
        setLoading(false);
      }
    });
  }

  function init() {
    document.querySelectorAll("[data-open-payment-form]").forEach(initOpenPaymentForm);
    if (typeof lucide !== "undefined") lucide.createIcons();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
