const WikaraLaporan = {
  allTransactions: [],
  filteredTransactions: [],
  isLoading: false,

  async init() {
    const presetEl = document.getElementById("laporan-preset");
    this.applyPreset(presetEl ? presetEl.value : "7days", false);
    await this.refresh();
  },

  pick(obj, keys, fallback = "") {
    if (!obj || typeof obj !== "object") return fallback;
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") return obj[k];
    }
    return fallback;
  },

  async refresh() {
    if (this.isLoading) return;
    this.isLoading = true;

    const tbody = document.getElementById("lap-daily-tbody");
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:28px; color:#8e8e98;">Menyinkronkan data dari Google Sheets...</td></tr>`;
    }

    try {
      // Selalu tarik langsung dari Google Sheets agar 100% sinkron dengan data Selesai & Direfund
      if (typeof WikaraData !== "undefined" && typeof WikaraData.callGAS === "function") {
        const res = await WikaraData.callGAS("getTransactions", {});
        this.allTransactions = res && res.status === "success" ? (res.data || []) : [];
      } else if (typeof WikaraPOS !== "undefined" && Array.isArray(WikaraPOS.state?.transactions)) {
        this.allTransactions = WikaraPOS.state.transactions.filter((t) => !t.isLocalOnly);
      }
    } catch (err) {
      console.error("Gagal memuat data laporan:", err);
    } finally {
      this.isLoading = false;
      this.render();
    }
  },

  formatRupiah(angka) {
    return "Rp " + (Number(angka) || 0).toLocaleString("id-ID");
  },

  toLocalDateStr(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  },

  applyPreset(preset, shouldRender = true) {
    const customBox = document.getElementById("laporan-custom-range");
    const startInput = document.getElementById("laporan-start-date");
    const endInput = document.getElementById("laporan-end-date");
    if (!startInput || !endInput) return;

    const now = new Date();
    const todayStr = this.toLocalDateStr(now);

    if (preset === "custom") {
      if (customBox) {
        customBox.hidden = false;
        customBox.style.display = "flex";
      }
      if (!startInput.value) startInput.value = todayStr;
      if (!endInput.value) endInput.value = todayStr;
    } else {
      if (customBox) {
        customBox.hidden = true;
        customBox.style.display = "none";
      }
      if (preset === "today") {
        startInput.value = todayStr;
        endInput.value = todayStr;
      } else if (preset === "7days") {
        const past = new Date(now);
        past.setDate(now.getDate() - 6);
        startInput.value = this.toLocalDateStr(past);
        endInput.value = todayStr;
      } else if (preset === "month") {
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
        startInput.value = this.toLocalDateStr(firstDay);
        endInput.value = todayStr;
      } else if (preset === "all") {
        startInput.value = "";
        endInput.value = "";
      }
    }

    if (shouldRender) this.render();
  },

  parseTrxDate(trx) {
    const raw = this.pick(
      trx,
      ["Tanggal Waktu", "tanggalWaktu", "tanggal", "Tanggal", "createdAt", "timestamp"],
      ""
    );
    if (!raw) return "";

    if (raw instanceof Date && !isNaN(raw.getTime())) {
      return this.toLocalDateStr(raw);
    }

    const str = String(raw).trim();
    const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
    }

    const idMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (idMatch) {
      return `${idMatch[3]}-${idMatch[2].padStart(2, "0")}-${idMatch[1].padStart(2, "0")}`;
    }

    const d = new Date(str);
    if (!isNaN(d.getTime())) return this.toLocalDateStr(d);
    return "";
  },

  render() {
    const startDate = document.getElementById("laporan-start-date")?.value || "";
    const endDate = document.getElementById("laporan-end-date")?.value || "";

    const inRange = this.allTransactions.filter((t) => {
      const tDate = this.parseTrxDate(t);
      if (!tDate) return !startDate && !endDate;
      if (startDate && tDate < startDate) return false;
      if (endDate && tDate > endDate) return false;
      return true;
    });

    // Hanya transaksi Lunas dan Selesai (bukan Direfund / Dibatalkan / Diproses) yang dihitung ke pemasukan
    const validPaidTrx = inRange.filter((t) => {
      const stBayar = String(this.pick(t, ["Status Pembayaran", "statusPembayaran"], "")).trim().toLowerCase();
      const stOrder = String(this.pick(t, ["Status Pesanan", "statusPesanan"], "")).trim().toLowerCase();
      return stBayar === "lunas" && stOrder === "selesai";
    });

    const excludedCount = inRange.length - validPaidTrx.length;
    this.filteredTransactions = validPaidTrx;

    let totalOmzet = 0;
    let totalDiskon = 0;
    let totalItems = 0;
    const paymentMap = {};
    const tipeMap = {};
    const menuMap = {};
    const dailyMap = {};

    validPaidTrx.forEach((t) => {
      const grandTotal = Number(this.pick(t, ["Total Bayar", "totalBayar", "grandTotal"], 0));
      const diskon = Number(this.pick(t, ["Diskon", "diskon"], 0));
      const metode = String(this.pick(t, ["Metode Bayar", "metodeBayar"], "Cash"));
      const tipe = String(this.pick(t, ["Tipe Pesanan", "tipePesanan"], "Dine-in"));
      const dateKey = this.parseTrxDate(t) || "Tanpa Tanggal";

      totalOmzet += grandTotal;
      totalDiskon += diskon;

      if (!paymentMap[metode]) paymentMap[metode] = { count: 0, total: 0 };
      paymentMap[metode].count += 1;
      paymentMap[metode].total += grandTotal;

      tipeMap[tipe] = (tipeMap[tipe] || 0) + 1;

      if (!dailyMap[dateKey]) {
        dailyMap[dateKey] = { count: 0, tunai: 0, nonTunai: 0, diskon: 0, total: 0 };
      }
      dailyMap[dateKey].count += 1;
      dailyMap[dateKey].diskon += diskon;
      dailyMap[dateKey].total += grandTotal;

      const mLower = metode.toLowerCase();
      if (mLower.includes("cash") || (mLower.includes("tunai") && !mLower.includes("non"))) {
        dailyMap[dateKey].tunai += grandTotal;
      } else {
        dailyMap[dateKey].nonTunai += grandTotal;
      }

      const items = Array.isArray(t.items) ? t.items : [];
      items.forEach((it) => {
        const qty = Number(this.pick(it, ["Qty", "qty"], 1));
        const sub = Number(this.pick(it, ["Total Item", "totalItem", "subtotal"], 0));
        const nama = String(this.pick(it, ["Nama Menu", "namaMenu"], "Menu"));
        totalItems += qty;

        if (!menuMap[nama]) menuMap[nama] = { qty: 0, omzet: 0 };
        menuMap[nama].qty += qty;
        menuMap[nama].omzet += sub;
      });
    });

    const avgOrder = validPaidTrx.length ? Math.round(totalOmzet / validPaidTrx.length) : 0;
    const topTipeEntry = Object.entries(tipeMap).sort((a, b) => b[1] - a[1])[0];

    document.getElementById("lap-total-omzet").textContent = this.formatRupiah(totalOmzet);
    document.getElementById("lap-total-diskon").textContent = `Diskon: ${this.formatRupiah(totalDiskon)}`;
    document.getElementById("lap-total-trx").textContent = `${validPaidTrx.length} Trx`;
    document.getElementById("lap-trx-batal").textContent = `${excludedCount} direfund / non-selesai`;
    document.getElementById("lap-avg-order").textContent = this.formatRupiah(avgOrder);
    document.getElementById("lap-total-items").textContent = `${totalItems} Porsi`;
    document.getElementById("lap-top-channel").textContent = topTipeEntry
      ? `Dominan: ${topTipeEntry[0]} (${topTipeEntry[1]}x)`
      : "Dominan: -";

    const rangeLabel = document.getElementById("lap-range-label");
    if (rangeLabel) {
      rangeLabel.textContent = startDate && endDate ? `${startDate} s/d ${endDate}` : "Semua Periode";
    }

    this.renderPaymentBreakdown(paymentMap, totalOmzet);
    this.renderTopMenus(menuMap);
    this.renderDailyTable(dailyMap);
  },

  renderPaymentBreakdown(paymentMap, totalOmzet) {
    const container = document.getElementById("lap-payment-breakdown");
    const entries = Object.entries(paymentMap).sort((a, b) => b[1].total - a[1].total);

    if (!entries.length) {
      container.innerHTML = `<p style="margin:0; font-size:0.85rem; color:#71717a;">Belum ada transaksi selesai pada periode ini.</p>`;
      return;
    }

    container.innerHTML = entries
      .map(([metode, data]) => {
        const pct = totalOmzet > 0 ? Math.round((data.total / totalOmzet) * 100) : 0;
        return `
          <div>
            <div style="display:flex; justify-content:space-between; font-size:0.85rem; margin-bottom:6px;">
              <span style="color:#e4e4e7;"><strong>${metode}</strong> <span style="color:#71717a;">(${data.count} trx)</span></span>
              <span style="color:#f4f4f5;"><strong>${this.formatRupiah(data.total)}</strong> <span style="color:#a1a1aa;">(${pct}%)</span></span>
            </div>
            <div style="width:100%; height:8px; background:#222226; border-radius:99px; overflow:hidden;">
              <div style="height:100%; width:${pct}%; background:linear-gradient(90deg, #d97706, #f59e0b); border-radius:99px;"></div>
            </div>
          </div>
        `;
      })
      .join("");
  },

  renderTopMenus(menuMap) {
    const container = document.getElementById("lap-top-menus");
    const top5 = Object.entries(menuMap)
      .sort((a, b) => b[1].qty - a[1].qty)
      .slice(0, 5);

    if (!top5.length) {
      container.innerHTML = `<p style="margin:0; font-size:0.85rem; color:#71717a;">Belum ada data penjualan menu.</p>`;
      return;
    }

    container.innerHTML = top5
      .map(
        ([nama, data], idx) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px; background:#19191d; border:1px solid #242429; border-radius:10px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="width:24px; height:24px; border-radius:7px; background:#f59e0b22; color:#fbbf24; border:1px solid #f59e0b44; display:inline-flex; align-items:center; justify-content:center; font-size:0.75rem; font-weight:700;">${idx + 1}</span>
            <div>
              <div style="font-size:0.88rem; font-weight:600; color:#f4f4f5;">${nama}</div>
              <small style="color:#8e8e98; font-size:0.76rem;">${data.qty} terjual</small>
            </div>
          </div>
          <strong style="font-size:0.88rem; color:#34d399;">${this.formatRupiah(data.omzet)}</strong>
        </div>
      `
      )
      .join("");
  },

  renderDailyTable(dailyMap) {
    const tbody = document.getElementById("lap-daily-tbody");
    const rows = Object.entries(dailyMap).sort((a, b) => b[0].localeCompare(a[0]));

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:28px; color:#71717a;">Tidak ada transaksi selesai pada rentang tanggal ini.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map(
        ([tanggal, d]) => `
        <tr style="border-bottom:1px solid #222226;">
          <td style="padding:13px 18px; color:#f4f4f5;"><strong>${tanggal}</strong></td>
          <td style="padding:13px 18px; color:#d4d4d8;">${d.count} Trx</td>
          <td style="padding:13px 18px; color:#d4d4d8;">${this.formatRupiah(d.tunai)}</td>
          <td style="padding:13px 18px; color:#d4d4d8;">${this.formatRupiah(d.nonTunai)}</td>
          <td style="padding:13px 18px; color:#f87171;">-${this.formatRupiah(d.diskon)}</td>
          <td style="padding:13px 18px; text-align:right; color:#34d399;"><strong>${this.formatRupiah(d.total)}</strong></td>
        </tr>
      `
      )
      .join("");
  },

  exportCSV() {
    if (!this.filteredTransactions.length) {
      alert("Tidak ada data selesai untuk di-export pada periode ini.");
      return;
    }

    const headers = [
      "Transaction ID",
      "Kode Struk",
      "Tanggal Waktu",
      "Pelanggan",
      "Tipe",
      "Meja",
      "Metode Bayar",
      "Diskon",
      "Total Bayar",
      "Kasir",
      "Sumber Order"
    ];

    const escapeCSV = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

    const lines = [
      headers.join(","),
      ...this.filteredTransactions.map((t) =>
        [
          escapeCSV(t["Transaction ID"]),
          escapeCSV(t["Kode Struk"]),
          escapeCSV(t["Tanggal Waktu"]),
          escapeCSV(t["Nama Pelanggan"]),
          escapeCSV(t["Tipe Pesanan"]),
          escapeCSV(t["Nomor Meja"]),
          escapeCSV(t["Metode Bayar"]),
          Number(t["Diskon"] || 0),
          Number(t["Total Bayar"] || 0),
          escapeCSV(t["Kasir"] || "-"),
          escapeCSV(t["Sumber Order"] || "-")
        ].join(",")
      )
    ];

    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan_Wikara_${this.toLocalDateStr(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
};