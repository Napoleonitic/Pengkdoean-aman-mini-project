(() => {
  const app = window.voucherDemoApp;
  if (!app) {
    return;
  }

  const {
    serverPayload,
    ADMIN_PIN,
    subtotal,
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
    addLog,
    discountLabel,
    computeDiscount,
    setViewMode,
  } = app;

  // INI ADALAH BAGIAN AMAN.
  // Fungsi : menyiapkan domain primitive VoucherUsage melalui kombinasi
  // maxUsage dan usageCount agar voucher tidak bisa dipakai melebihi batas.
  const fallbackSafePromos = [
    {
      code: "DISC100",
      type: "fixed",
      amount: 100000,
      minPurchase: 500000,
      maxUsage: 1,
      usageCount: 0,
      eligibleUsers: ["user-baru"],
      expiresAt: nextMonth.toISOString().slice(0, 10),
      note: "VoucherUsage membatasi satu kali pemakaian",
    },
    {
      code: "VIP20",
      type: "percent",
      amount: 20,
      minPurchase: 750000,
      maxUsage: 1,
      usageCount: 0,
      eligibleUsers: ["vip-01"],
      expiresAt: nextMonth.toISOString().slice(0, 10),
      note: "Hanya user VIP yang eligible",
    },
  ];

  const initialSafePromos = Array.isArray(serverPayload.safePromos)
    ? clone(serverPayload.safePromos)
    : fallbackSafePromos;

//CHECKPOINT 1
  const VoucherState = {
    UNUSED: "UNUSED",
    VALIDATED: "VALIDATED",
    APPLIED: "APPLIED",
    COMPLETED: "COMPLETED",
    REJECTED: "REJECTED",
  };

 //CHECKPOINT 2
  function buildSafeState() {
    return {
      promos: clone(initialSafePromos).map((promo) => ({
        ...promo,
        usedBy: [],
      })),
      applied: [],
      total: subtotal,
      user: "guest-01",
      sessionState: VoucherState.UNUSED,
      logs: [
        "Panel aman mengikuti laporan: VoucherUsage, validasi membership, no stacking, dan state machine UNUSED -> VALIDATED -> APPLIED -> COMPLETED dengan REJECTED sebagai terminal state.",
      ],
    };
  }
//CHECKPOINT USAGE
  function renderSafePromos() {
    els.safePromoList.innerHTML = "";

    state.safe.promos.forEach((promo) => {
      const eligibility = promo.eligibleUsers.includes("all")
        ? "Semua user"
        : promo.eligibleUsers.join(", ");

      const item = document.createElement("div");
      item.className = "promo-item";
      item.innerHTML = `
      <strong>${promo.code}</strong>
      <p>${promo.note}</p>
      <div class="promo-meta">
        <span class="mini-pill">Diskon ${formatPromoValue(promo)}</span>
        <span class="mini-pill">Min belanja ${formatCurrency(promo.minPurchase)}</span>
        <span class="mini-pill">Eligible: ${eligibility}</span>
        <span class="mini-pill">Voucher usage: ${formatVoucherUsage(promo)}</span>
        <span class="mini-pill">Expired: ${promo.expiresAt}</span>
        <span class="mini-pill">Stacking: ditolak</span>
      </div>
    `;
      els.safePromoList.appendChild(item);
    });
  }

  function renderSafeSummary() {
    els.safeAppliedPromos.textContent = state.safe.applied.length
      ? state.safe.applied.map((entry) => `${entry.code} (${entry.label})`).join(", ")
      : "Belum ada";

    els.safeTotal.textContent = formatCurrency(state.safe.total);
    els.safeSessionState.textContent = state.safe.sessionState;
  }

  function findSafePromo(code) {
    const normalized = code.trim().toUpperCase();
    return state.safe.promos.find((promo) => promo.code.toUpperCase() === normalized);
  }

  function resetSafeSession() {
    state.safe.applied = [];
    state.safe.total = subtotal;
    state.safe.sessionState = VoucherState.UNUSED;
    renderSafeSummary();
    addLog("safe", "Session voucher di-reset ke UNUSED. Inventory promo aman tetap dipertahankan.");
  }

  function startFreshSafeSession(reason) {
    state.safe.applied = [];
    state.safe.total = subtotal;
    state.safe.sessionState = VoucherState.UNUSED;
    renderSafeSummary();
    addLog("safe", reason);
  }

  function moveSafeState(nextState, reason) {
    state.safe.sessionState = nextState;
    renderSafeSummary();
    addLog("safe", `${nextState}: ${reason}`);
  }
//CHECKPOINT PENGECEKAN KONDISI
  function validateSafePromo(promo, user) {
    if (state.safe.sessionState === VoucherState.REJECTED) {
      return { ok: false, reason: "State REJECTED adalah terminal state. Session harus di-reset sebelum dipakai lagi." };
    }

    if (state.safe.sessionState !== VoucherState.UNUSED) {
      return { ok: false, reason: "State saat ini bukan UNUSED. Satu session hanya boleh melalui urutan yang valid." };
    }

    if (!promo) {
      return { ok: false, reason: "Kode promo tidak ditemukan." };
    }

    if (!promo.eligibleUsers.includes("all") && !promo.eligibleUsers.includes(user)) {
      return { ok: false, reason: `User ${user} tidak termasuk eligible user untuk promo ${promo.code}.` };
    }

    if (promo.usedBy.includes(user)) {
      return { ok: false, reason: `User ${user} sudah pernah memakai promo ${promo.code}.` };
    }

    if (promo.usageCount >= promo.maxUsage) {
      return { ok: false, reason: `VoucherUsage menolak increment karena promo ${promo.code} sudah mencapai maxUsage.` };
    }

    if (state.safe.applied.length > 0) {
      return { ok: false, reason: "Voucher stacking ditolak. Hanya satu promo untuk satu transaksi." };
    }

    if (subtotal < promo.minPurchase) {
      return { ok: false, reason: `Subtotal belum memenuhi minimum belanja ${formatCurrency(promo.minPurchase)}.` };
    }

    const today = new Date().toISOString().slice(0, 10);
    if (promo.expiresAt < today) {
      return { ok: false, reason: `Promo ${promo.code} sudah kedaluwarsa pada ${promo.expiresAt}.` };
    }

    return { ok: true };
  }

//CHECKPOINT VALIDASI PROMO
  function applySafePromo(code, user) {
    const promo = findSafePromo(code);
    const verdict = validateSafePromo(promo, user);

    if (!verdict.ok) {
      state.safe.sessionState = VoucherState.REJECTED;
      renderSafeSummary();
      addLog("safe", `REJECTED: ${verdict.reason}`);
      return;
    }

    moveSafeState(VoucherState.VALIDATED, `TL-1 terpenuhi. User ${user} lolos validasi untuk promo ${promo.code}.`);

    const discountAmount = computeDiscount(state.safe.total, promo);
    state.safe.total -= discountAmount;
    state.safe.user = user;
    state.safe.applied = [
      {
        code: promo.code,
        label: discountLabel(promo, discountAmount),
      },
    ];

    moveSafeState(VoucherState.APPLIED, `Promo ${promo.code} diterapkan sekali dengan potongan ${formatCurrency(discountAmount)}. TL-2 dijaga oleh VoucherUsage. Total jadi ${formatCurrency(state.safe.total)}.`);
    renderSafeSummary();
  }

  // INI ADALAH BAGIAN AMAN.
  // Fungsi : menyelesaikan order hanya dari state APPLIED, lalu mencatat
  // penggunaan voucher, membersihkan promo terpasang, dan mengembalikan total ke subtotal awal.
  function completeSafeOrder() {
    if (state.safe.sessionState === VoucherState.REJECTED) {
      addLog("safe", "Order tidak bisa diselesaikan karena session sudah REJECTED. Reset session diperlukan.");
      return;
    }

    if (state.safe.sessionState === VoucherState.UNUSED) {
      moveSafeState(VoucherState.COMPLETED, "Order selesai tanpa voucher. Jalur voucher tidak dipakai.");
      return;
    }

    if (state.safe.sessionState !== VoucherState.APPLIED) {
      addLog("safe", "Order belum bisa diselesaikan karena promo belum berada pada state APPLIED.");
      return;
    }

    const appliedPromo = state.safe.applied[0];
    const completedTotal = state.safe.total;
    const promo = state.safe.promos.find((entry) => entry.code === appliedPromo.code);
    if (!promo) {
      state.safe.sessionState = VoucherState.REJECTED;
      renderSafeSummary();
      addLog("safe", "REJECTED: Entitas promo tidak ditemukan saat finalisasi order.");
      return;
    }
    //SAFE CODE
    promo.usageCount += 1;
    promo.usedBy.push(state.safe.user);
    state.safe.applied = [];
    state.safe.total = subtotal;
    moveSafeState(
      VoucherState.COMPLETED,
      `TL-4 terpenuhi. Order selesai dengan total checkout ${formatCurrency(completedTotal)} dan promo ${promo.code} dicatat untuk ${state.safe.user}, voucher usage sekarang ${formatVoucherUsage(promo)}. Session kembali ke subtotal ${formatCurrency(subtotal)}.`
    );
    renderSafePromos();
  }

  function renderSafe() {
    renderCart("safe");
    renderSafePromos();
    renderSafeSummary();
    renderLogs("safe");
  }

  function seedSafeExpiryInput() {
    const input = document.querySelector('#safe-create-form input[name="expiresAt"]');
    input.value = defaultSafeExpiry;
  }

  state.safe = buildSafeState();

  Object.assign(app, {
    VoucherState,
    buildSafeState,
    renderSafePromos,
    renderSafeSummary,
    findSafePromo,
    resetSafeSession,
    startFreshSafeSession,
    moveSafeState,
    validateSafePromo,
    applySafePromo,
    completeSafeOrder,
    renderSafe,
    seedSafeExpiryInput,
  });

  // INI ADALAH BAGIAN AMAN.
  // Fungsi : menjaga trust boundary admin saat membuat promo baru dan memvalidasi
  // format kode, nilai diskon, max usage, serta expiry sejak objek dibuat.
  document.querySelector("#safe-create-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const role = (form.get("role") || "").toString();
    const pin = (form.get("pin") || "").toString();
    const code = (form.get("code") || "").toString().trim().toUpperCase();
    const type = (form.get("type") || "fixed").toString();
    const amount = Number(form.get("amount") || 0);
    const minPurchase = Number(form.get("minPurchase") || 0);
    const maxUsage = Number(form.get("maxUsage") || 0);
    const eligibleUser = (form.get("eligibleUser") || "all").toString();
    const expiresAt = (form.get("expiresAt") || "").toString();

    if (role !== "admin" || pin !== ADMIN_PIN) {
      addLog("safe", "REJECTED: Penambahan promo ditolak karena trust boundary admin tidak terpenuhi.");
      return;
    }

    if (!/^[A-Z0-9]{4,12}$/.test(code)) {
      addLog("safe", "REJECTED: Format kode promo harus uppercase alfanumerik 4-12 karakter.");
      return;
    }

    if (state.safe.promos.some((promo) => promo.code === code)) {
      addLog("safe", `REJECTED: Kode promo ${code} sudah ada sehingga duplicate code tidak diizinkan.`);
      return;
    }

    if (amount <= 0 || (type === "percent" && amount > 90)) {
      addLog("safe", "REJECTED: Nilai promo tidak valid. Potongan harus positif dan persen tidak boleh berlebihan.");
      return;
    }

    if (!Number.isInteger(maxUsage) || maxUsage < 1) {
      addLog("safe", "REJECTED: maxUsage harus bilangan bulat minimal 1.");
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    if (!expiresAt || expiresAt <= today) {
      addLog("safe", "REJECTED: Tanggal kedaluwarsa harus di masa depan.");
      return;
    }

    const promo = {
      code,
      type,
      amount,
      minPurchase: Math.max(0, minPurchase),
      maxUsage,
      usageCount: 0,
      eligibleUsers: [eligibleUser],
      expiresAt,
      usedBy: [],
      note: "Promo baru lolos validasi admin, format, usage, dan expiry",
    };

    state.safe.promos.unshift(promo);
    renderSafePromos();
    addLog("safe", `Promo ${promo.code} berhasil dibuat lewat jalur admin. Domain rule langsung dicatat sejak objek dibuat.`);
    event.currentTarget.reset();
    seedSafeExpiryInput();
  });

  document.querySelector("#safe-checkout-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const user = (form.get("user") || "guest-01").toString();
    const code = (form.get("code") || "").toString();

    if (state.safe.sessionState === VoucherState.REJECTED || state.safe.sessionState === VoucherState.COMPLETED) {
      startFreshSafeSession(
        `Session baru dibuat karena transaksi sebelumnya berakhir di ${state.safe.sessionState}. Terminal state tetap dihormati, lalu sistem memulai session baru untuk percobaan berikutnya.`
      );
    }

    if (state.safe.sessionState === VoucherState.APPLIED) {
      addLog("safe", "Session saat ini sudah APPLIED. Selesaikan order atau reset session sebelum memulai validasi baru.");
      return;
    }

    applySafePromo(code, user);
  });

  document.querySelector("#safe-complete-order").addEventListener("click", () => {
    completeSafeOrder();
  });

  document.querySelector("#safe-reset-session").addEventListener("click", () => {
    resetSafeSession();
  });

  document.querySelector("#safe-reset-all").addEventListener("click", () => {
    state.safe = buildSafeState();
    renderSafe();
    seedSafeExpiryInput();
    setViewMode("safe");
  });

  app.markReady("safe");
})();
