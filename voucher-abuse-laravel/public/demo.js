(() => {
  if (window.voucherDemoApp) {
    return;
  }

  const serverPayload = window.voucherDemoData ?? {};

  // INI ADALAH BAGIAN BERSAMA.
  // Fungsi : menyimpan helper dan state global yang dipakai bersama oleh
  // panel aman dan panel tidak aman.
  const fallbackCartItems = [
    { name: "Mechanical Keyboard", price: 450000, note: "Item utama pada simulasi checkout" },
    { name: "Gaming Headset", price: 350000, note: "Tetap sama di kedua skenario" },
    { name: "Wireless Mouse", price: 200000, note: "Subtotal dibuat pas Rp1.000.000" },
  ];

  const cartItems = Array.isArray(serverPayload.cartItems)
    ? clone(serverPayload.cartItems)
    : fallbackCartItems;

  const ADMIN_PIN = serverPayload.adminPin ?? "SAFEADMIN";

  const subtotal = cartItems.reduce((sum, item) => sum + item.price, 0);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextMonth = new Date();
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  const defaultSafeExpiry = serverPayload.defaults?.safeExpiresAt ?? tomorrow.toISOString().slice(0, 10);

  const state = {
    unsafe: null,
    safe: null,
    viewMode: "unsafe",
  };

  const readiness = {
    unsafe: false,
    safe: false,
    initialized: false,
  };

  const els = {
    pageShell: document.querySelector("#page-shell"),
    toggleUnsafe: document.querySelector("#toggle-unsafe"),
    toggleSafe: document.querySelector("#toggle-safe"),
    unsafePanel: document.querySelector("#unsafe-panel"),
    safePanel: document.querySelector("#safe-panel"),
    unsafeSpotCard: document.querySelector("#unsafe-spot-card"),
    safeSpotCard: document.querySelector("#safe-spot-card"),
    unsafePromoList: document.querySelector("#unsafe-promo-list"),
    unsafeCartLines: document.querySelector("#unsafe-cart-lines"),
    unsafeAppliedPromos: document.querySelector("#unsafe-applied-promos"),
    unsafeTotal: document.querySelector("#unsafe-total"),
    unsafeLog: document.querySelector("#unsafe-log"),
    safePromoList: document.querySelector("#safe-promo-list"),
    safeCartLines: document.querySelector("#safe-cart-lines"),
    safeAppliedPromos: document.querySelector("#safe-applied-promos"),
    safeTotal: document.querySelector("#safe-total"),
    safeLog: document.querySelector("#safe-log"),
    safeSessionState: document.querySelector("#safe-session-state"),
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function formatCurrency(amount) {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount);
  }

  function formatPromoValue(promo) {
    return promo.type === "percent"
      ? `${promo.amount}%`
      : formatCurrency(Number(promo.amount || 0));
  }

  function formatVoucherUsage(promo) {
    return `${promo.usageCount}/${promo.maxUsage}`;
  }

  function renderCart(target) {
    const element = target === "unsafe" ? els.unsafeCartLines : els.safeCartLines;
    if (!element) {
      return;
    }

    element.innerHTML = "";

    cartItems.forEach((item) => {
      const row = document.createElement("div");
      row.className = "cart-line";
      row.innerHTML = `
      <div>
        <strong>${item.name}</strong>
        <small>${item.note}</small>
      </div>
      <strong>${formatCurrency(item.price)}</strong>
    `;
      element.appendChild(row);
    });

    const subtotalRow = document.createElement("div");
    subtotalRow.className = "cart-line";
    subtotalRow.innerHTML = `
    <div>
      <strong>Subtotal order</strong>
      <small>Dipertahankan sama agar perbandingan adil</small>
    </div>
    <strong>${formatCurrency(subtotal)}</strong>
  `;
    element.appendChild(subtotalRow);
  }

  function renderLogs(target) {
    const source = target === "unsafe" ? state.unsafe?.logs : state.safe?.logs;
    const element = target === "unsafe" ? els.unsafeLog : els.safeLog;
    if (!element || !source) {
      return;
    }

    element.innerHTML = "";

    if (!source.length) {
      const empty = document.createElement("li");
      empty.className = "log-empty";
      empty.textContent = "Belum ada aktivitas.";
      element.appendChild(empty);
      return;
    }

    source.slice().reverse().forEach((message, index) => {
      const item = document.createElement("li");
      item.className = "log-item";
      item.innerHTML = `<strong>#${source.length - index}</strong>${message}`;
      element.appendChild(item);
    });
  }

  function setViewMode(mode) {
    const resolvedMode = mode === "safe" ? "safe" : "unsafe";
    state.viewMode = resolvedMode;

    const unsafeActive = resolvedMode === "unsafe";
    const safeActive = resolvedMode === "safe";

    els.pageShell.dataset.mode = resolvedMode;

    els.unsafePanel.hidden = !unsafeActive;
    els.safePanel.hidden = !safeActive;
    els.unsafePanel.classList.toggle("is-hidden", !unsafeActive);
    els.safePanel.classList.toggle("is-hidden", !safeActive);

    els.toggleUnsafe.classList.toggle("is-active", unsafeActive);
    els.toggleSafe.classList.toggle("is-active", safeActive);
    els.toggleUnsafe.setAttribute("aria-pressed", String(unsafeActive));
    els.toggleSafe.setAttribute("aria-pressed", String(safeActive));

    els.unsafeSpotCard.classList.toggle("is-focus", unsafeActive);
    els.unsafeSpotCard.classList.toggle("is-hidden", !unsafeActive);
    els.safeSpotCard.classList.toggle("is-focus", safeActive);
    els.safeSpotCard.classList.toggle("is-hidden", !safeActive);
  }

  function addLog(target, message) {
    const bucket = target === "unsafe" ? state.unsafe?.logs : state.safe?.logs;
    if (!bucket) {
      return;
    }

    bucket.push(message);
    if (bucket.length > 10) {
      bucket.shift();
    }

    renderLogs(target);
  }

  function discountLabel(promo, discountAmount) {
    return `${formatPromoValue(promo)} -> potong ${formatCurrency(discountAmount)}`;
  }

  function computeDiscount(currentTotal, promo) {
    if (promo.type === "percent") {
      return Math.round((currentTotal * promo.amount) / 100);
    }
    return Number(promo.amount || 0);
  }

  function initializeDemo() {
    if (readiness.initialized || !readiness.unsafe || !readiness.safe) {
      return;
    }

    readiness.initialized = true;

    els.toggleUnsafe.addEventListener("click", () => {
      setViewMode("unsafe");
    });

    els.toggleSafe.addEventListener("click", () => {
      setViewMode("safe");
    });

    app.renderUnsafe();
    app.renderSafe();
    app.seedSafeExpiryInput();
    setViewMode(state.viewMode);
  }

  const app = {
    serverPayload,
    cartItems,
    ADMIN_PIN,
    subtotal,
    tomorrow,
    nextMonth,
    defaultSafeExpiry,
    els,
    state,
    clone,
    formatCurrency,
    formatPromoValue,
    formatVoucherUsage,
    renderCart,
    renderLogs,
    setViewMode,
    addLog,
    discountLabel,
    computeDiscount,
    markReady(section) {
      readiness[section] = true;
      initializeDemo();
    },
  };

  window.voucherDemoApp = app;
})();
