(() => {
  const app = window.voucherDemoApp;
  if (!app) {
    return;
  }

  const {
    serverPayload,
    subtotal,
    els,
    state,
    clone,
    formatCurrency,
    formatPromoValue,
    renderCart,
    renderLogs,
    addLog,
    discountLabel,
    computeDiscount,
    setViewMode,
  } = app;


  const fallbackUnsafePromos = [
    { code: "DISC100", type: "fixed", amount: 100000, audience: "Semua user", note: "Penggunaan tidak dihitung, jadi bisa dipakai terus-menerus" },
    { code: "MEGA20", type: "percent", amount: 20, audience: "Semua user", note: "Bisa di-stack tanpa batas" },
    { code: "VIPFLASH", type: "fixed", amount: 250000, audience: "Harusnya VIP, tapi tidak dicek", note: "Eligibility tidak ditegakkan" },
  ];

  const initialUnsafePromos = Array.isArray(serverPayload.unsafePromos)
    ? clone(serverPayload.unsafePromos)
    : fallbackUnsafePromos;

  // INI ADALAH BAGIAN TIDAK AMAN.
  // Fungsi : membangun state checkout tanpa mekanisme pencatatan usage voucher.
  function buildUnsafeState() {
    return {
      promos: clone(initialUnsafePromos),
      applied: [],
      total: subtotal,
      user: "guest-01",
      logs: [
        "Panel ini sengaja rentan: penggunaan voucher tidak dihitung, promo tidak punya batas usage, tidak ada validasi eligibility, dan stacking diizinkan.",
      ],
    };
  }

  function renderUnsafePromos() {
    els.unsafePromoList.innerHTML = "";

    state.unsafe.promos.forEach((promo) => {
      const item = document.createElement("div");
      item.className = "promo-item";
      item.innerHTML = `
      <strong>${promo.code}</strong>
      <p>${promo.note}</p>
      <div class="promo-meta">
        <span class="mini-pill">Diskon ${formatPromoValue(promo)}</span>
        <span class="mini-pill">Audience: ${promo.audience || "Siapa pun"}</span>
        <span class="mini-pill">Stacking: diizinkan</span>
      </div>
    `;
      els.unsafePromoList.appendChild(item);
    });
  }

  function renderUnsafeSummary() {
    els.unsafeAppliedPromos.textContent = state.unsafe.applied.length
      ? state.unsafe.applied.map((entry) => `${entry.code} (${entry.label})`).join(", ")
      : "Belum ada";

    els.unsafeTotal.textContent = formatCurrency(state.unsafe.total);
    els.unsafeTotal.classList.toggle("negative-total", state.unsafe.total < 0);
  }

  function findUnsafePromo(code) {
    const normalized = code.trim().toUpperCase();
    return state.unsafe.promos.find((promo) => promo.code.toUpperCase() === normalized);
  }
//TIDAK ADA PENGECEKAN JADI PROMO BISA DIULANG
  function applyUnsafePromo(code, user, sourceLabel = "manual") {
    const promo = findUnsafePromo(code);
    if (!promo) {
      addLog("unsafe", `User ${user} mencoba kode ${code || "-"}, tetapi sistem hanya menolak karena kode tidak ditemukan.`);
      return;
    }

    const discountAmount = computeDiscount(state.unsafe.total, promo);
    state.unsafe.total -= discountAmount;
    state.unsafe.user = user;
    state.unsafe.applied.push({
      code: promo.code,
      label: discountLabel(promo, discountAmount),
    });

    addLog(
      "unsafe",
      `Promo ${promo.code} dipasang oleh ${user} lewat ${sourceLabel}. Tidak ada cek eligibility, max usage, atau stacking. Total jadi ${formatCurrency(state.unsafe.total)}.`
    );

    renderUnsafeSummary();
  }

  function resetUnsafeOrder() {
    state.unsafe.applied = [];
    state.unsafe.total = subtotal;
    renderUnsafeSummary();
    addLog("unsafe", "Order tidak aman di-reset. Inventory promo tetap dibiarkan apa adanya.");
  }

  function completeUnsafeOrder() {
    if (!state.unsafe.applied.length) {
      addLog(
        "unsafe",
        "Order tidak aman diselesaikan tanpa voucher. Sistem tetap tidak memiliki pencatatan usage atau state checkout yang ketat."
      );
      return;
    }

    const completedCodes = state.unsafe.applied.map((entry) => entry.code).join(", ");
    const completedTotal = state.unsafe.total;

    state.unsafe.applied = [];
    state.unsafe.total = subtotal;
    renderUnsafeSummary();
    addLog(
      "unsafe",
      `Order tidak aman selesai dengan promo ${completedCodes}. Total checkout ${formatCurrency(completedTotal)}. Penggunaan voucher tidak dihitung, jadi kode yang sama masih bisa di-apply terus-menerus pada order berikutnya.`
    );
  }

  function renderUnsafe() {
    renderCart("unsafe");
    renderUnsafePromos();
    renderUnsafeSummary();
    renderLogs("unsafe");
  }

  state.unsafe = buildUnsafeState();

  Object.assign(app, {
    buildUnsafeState,
    renderUnsafePromos,
    renderUnsafeSummary,
    findUnsafePromo,
    applyUnsafePromo,
    resetUnsafeOrder,
    completeUnsafeOrder,
    renderUnsafe,
  });

  document.querySelector("#unsafe-create-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = (form.get("code") || "").toString().trim().toUpperCase() || `PROMO${state.unsafe.promos.length + 1}`;
    const promo = {
      code,
      type: (form.get("type") || "fixed").toString(),
      amount: Number(form.get("amount") || 0),
      audience: (form.get("audience") || "").toString().trim() || "Siapa pun",
      note: "Dibuat tanpa pemeriksaan admin dan tanpa validasi domain",
    };

    state.unsafe.promos.unshift(promo);
    renderUnsafePromos();
    addLog("unsafe", `Promo ${promo.code} ditambahkan tanpa login admin. Duplicate code, expiry, dan max usage tidak dicek.`);
    event.currentTarget.reset();
  });

  document.querySelector("#unsafe-checkout-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const user = (form.get("user") || "guest-01").toString();
    const code = (form.get("code") || "").toString();
    applyUnsafePromo(code, user, "form checkout");
  });

  // INI ADALAH BAGIAN TIDAK AMAN.
  // Fungsi : mensimulasikan abuse: kode yang sama dicoba berulang kali lewat loop
  // dan sistem tetap mengizinkannya karena tidak ada pembatasan usage.
  document.querySelector("#unsafe-abuse").addEventListener("click", () => {
    const form = document.querySelector("#unsafe-checkout-form");
    const user = form.elements.user.value;
    const code = form.elements.code.value.trim() || "DISC100";

    for (let i = 1; i <= 3; i += 1) {
      applyUnsafePromo(code, user, `simulasi abuse ke-${i}`);
    }
  });

  document.querySelector("#unsafe-complete-order").addEventListener("click", () => {
    completeUnsafeOrder();
  });

  document.querySelector("#unsafe-reset-order").addEventListener("click", () => {
    resetUnsafeOrder();
  });

  document.querySelector("#unsafe-reset-all").addEventListener("click", () => {
    state.unsafe = buildUnsafeState();
    renderUnsafe();
    setViewMode("unsafe");
  });

  app.markReady("unsafe");
})();
