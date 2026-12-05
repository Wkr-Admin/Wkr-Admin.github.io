/**
 * WIKARA CAFFE & RESTO – MODUL DASHBOARD UTAMA REAL-TIME
 * File: js/dashboard.js
 */
const WikaraDashboard = {
  isLoading: false,

  formatRupiah(num) {
    return "Rp " + (Number(num) || 0).toLocaleString("id-ID");
  },

  getTodayStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  },

  extractDateStr(raw) {
    if (!raw) return "";
    if (raw instanceof Date && !isNaN(raw.getTime())) {
      const y = raw.getFullYear();
      const m = String(raw.getMonth() + 1).padStart(2, "0");
      const d = String(raw.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
    const str = String(raw).trim();
    const iso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
    return "";
  },

  async init() {
    await this.refresh();
  },

  async refresh() {
    if (this.isLoading) return;
    this.isLoading = true;

    try {
      const [trxRes, menuRes] = await Promise.all([
        WikaraData.callGAS("getTransactions", {}),
        WikaraData.callGAS("getMenuCatalog", {})
      ]);

      const remoteTrx = trxRes && trxRes.status === "success" ? (trxRes.data || []) : [];
      const localOrders =
        typeof WikaraPOS !== "undefined" && typeof WikaraPOS.getLocalOrders === "function"
          ? WikaraPOS.getLocalOrders()
          : [];
      const menus = menuRes && menuRes.status === "success" ? (menuRes.data?.menus || []) : [];

      this.renderStats(remoteTrx, localOrders, menus);
    } catch (err) {
      console.error("Gagal memuat data dashboard:", err);
    } finally {
      this.isLoading = false;
    }
  },

  renderStats(remoteTrx, localOrders, menus) {
    const todayStr = this.getTodayStr();

    // 1. Hitung Omzet Selesai (Hari Ini & Keseluruhan)
    const completedTrx = remoteTrx.filter((t) => {
      const stBayar = String(t["Status Pembayaran"] || "").trim().toLowerCase();
      const stOrder = String(t["Status Pesanan"] || "").trim().toLowerCase();
      return stBayar === "lunas" && stOrder === "selesai";
    });

    const todayCompleted = completedTrx.filter(
      (t) => this.extractDateStr(t["Tanggal Waktu"]) === todayStr
    );

    const omzetToday = todayCompleted.reduce((s, t) => s + (Number(t["Total Bayar"]) || 0), 0);
    const omzetAll = completedTrx.reduce((s, t) => s + (Number(t["Total Bayar"]) || 0), 0);

    // 2. Hitung Antrean Pesanan Aktif (Diproses di lokal + remote)
    const activeLocal = localOrders.filter((o) => o["Status Pesanan"] === "Diproses");
    const activeRemote = remoteTrx.filter((t) => t["Status Pesanan"] === "Diproses");
    const allActiveQueue = [...activeLocal, ...activeRemote];

    // 3. Hitung Stok Menipis / Habis (memperhitungkan stok ter-reserve antrean lokal)
    const reservedMap =
      typeof WikaraPOS !== "undefined" && typeof WikaraPOS.getReservedStockMap === "function"
        ? WikaraPOS.getReservedStockMap()
        : {};

    const lowStockMenus = menus
      .map((m) => {
        const rawStock = Number(m["Stok"]) || 0;
        const reserved = reservedMap[m["Menu ID"]] || 0;
        const effectiveStock = Math.max(0, rawStock - reserved);
        return { ...m, effectiveStock };
      })
      .filter((m) => m["Status"] === "Habis" || m.effectiveStock <= 5)
      .sort((a, b) => a.effectiveStock - b.effectiveStock);

    // Update 4 Kartu KPI
    const elOmzetToday = document.getElementById("dash-omzet-today");
    const elOmzetSub = document.getElementById("dash-omzet-sub");
    const elOmzetAll = document.getElementById("dash-omzet-all");
    const elTrxAllSub = document.getElementById("dash-trx-all-sub");
    const elActiveOrders = document.getElementById("dash-active-orders");
    const elActiveSub = document.getElementById("dash-active-sub");
    const elLowStock = document.getElementById("dash-low-stock");
    const elStockSub = document.getElementById("dash-stock-sub");

    if (elOmzetToday) elOmzetToday.textContent = this.formatRupiah(omzetToday);
    if (elOmzetSub) elOmzetSub.textContent = `${todayCompleted.length} transaksi selesai hari ini`;
    if (elOmzetAll) elOmzetAll.textContent = this.formatRupiah(omzetAll);
    if (elTrxAllSub) elTrxAllSub.textContent = `${completedTrx.length} transaksi lunas & selesai`;
    if (elActiveOrders) elActiveOrders.textContent = String(allActiveQueue.length);
    if (elActiveSub) {
      elActiveSub.textContent =
        allActiveQueue.length > 0
          ? `${allActiveQueue.length} pesanan sedang diproses`
          : "Tidak ada antrean tertunda";
    }
    if (elLowStock) elLowStock.textContent = `${lowStockMenus.length} Menu`;
    if (elStockSub) {
      const outCount = lowStockMenus.filter((m) => m.effectiveStock === 0).length;
      elStockSub.textContent = `${outCount} habis • ${lowStockMenus.length - outCount} stok menipis`;
    }

    // Render Daftar Antrean Pesanan Diproses
    const queueEl = document.getElementById("dash-queue-list");
    if (queueEl) {
      if (allActiveQueue.length === 0) {
        queueEl.innerHTML = `<div style="padding:16px; border-radius:10px; background:rgba(255,255,255,0.03); text-align:center; font-size:0.84rem; opacity:0.7;">Semua pesanan sudah selesai.</div>`;
      } else {
        queueEl.innerHTML = allActiveQueue
          .slice(0, 5)
          .map((q) => {
            const itemSummary = (q.items || [])
              .map((it) => `${it["Qty"] || it.qty}x ${it["Nama Menu"] || it.namaMenu}`)
              .join(", ");
            return `
              <div style="padding:11px 13px; border-radius:10px; background:rgba(255,255,255,0.03); border:1px solid rgba(212,175,55,0.22); display:flex; justify-content:space-between; align-items:center; gap:10px;">
                <div style="min-width:0;">
                  <div style="font-weight:700; font-size:0.88rem; color:#d4af37;">${q["Kode Struk"]} • ${q["Nama Pelanggan"]}</div>
                  <div style="font-size:0.78rem; opacity:0.75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${itemSummary || "-"}</div>
                </div>
                <strong style="font-size:0.86rem; white-space:nowrap;">${this.formatRupiah(q["Total Bayar"])}</strong>
              </div>
            `;
          })
          .join("");
      }
    }

    // Render Daftar Peringatan Stok Menipis / Habis
    const stockEl = document.getElementById("dash-stock-list");
    if (stockEl) {
      if (lowStockMenus.length === 0) {
        stockEl.innerHTML = `<div style="padding:16px; border-radius:10px; background:rgba(255,255,255,0.03); text-align:center; font-size:0.84rem; opacity:0.7;">Seluruh stok menu dalam kondisi aman (&gt; 5 porsi).</div>`;
      } else {
        stockEl.innerHTML = lowStockMenus
          .slice(0, 5)
          .map((m) => {
            const isOut = m.effectiveStock === 0;
            return `
              <div style="padding:10px 13px; border-radius:10px; background:rgba(255,255,255,0.03); border:1px solid ${isOut ? "rgba(239,68,68,0.35)" : "rgba(250,204,21,0.25)"}; display:flex; justify-content:space-between; align-items:center; gap:10px;">
                <span style="font-size:0.86rem; font-weight:600;">${m["Nama Menu"]}</span>
                <span style="padding:3px 9px; border-radius:6px; font-size:0.75rem; font-weight:700; background:${isOut ? "rgba(239,68,68,0.16)" : "rgba(250,204,21,0.16)"}; color:${isOut ? "#f87171" : "#facc15"};">
                  ${isOut ? "HABIS" : `Sisa ${m.effectiveStock}`}
                </span>
              </div>
            `;
          })
          .join("");
      }
    }

    // Render 5 Transaksi Selesai Terbaru
    const recentTbody = document.getElementById("dash-recent-tbody");
    if (recentTbody) {
      if (completedTrx.length === 0) {
        recentTbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:20px; opacity:0.7;">Belum ada transaksi selesai.</td></tr>`;
      } else {
        recentTbody.innerHTML = completedTrx
          .slice(0, 5)
          .map(
            (t) => `
            <tr>
              <td data-label="Kode Struk"><code>${t["Kode Struk"]}</code></td>
              <td data-label="Waktu">${t["Tanggal Waktu"]}</td>
              <td data-label="Pelanggan">${t["Nama Pelanggan"]}</td>
              <td data-label="Metode">${t["Metode Bayar"]}</td>
              <td data-label="Total"><strong>${this.formatRupiah(t["Total Bayar"])}</strong></td>
              <td data-label="Status"><span class="badge badge-active">Selesai</span></td>
            </tr>
          `
          )
          .join("");
      }
    }
  }
};