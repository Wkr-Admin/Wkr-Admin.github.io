/**
 * WIKARA CAFFE & RESTO – MODUL TRANSAKSI KASIR (POS) & RIWAYAT PESANAN
 * File: js/pos.js
 */
const WikaraPOS = {
  LOCAL_QUEUE_KEY: "wikara_pos_local_orders_v1",

  state: {
    categories: [],
    menus: [],
    addons: [],
    cart: [],
    transactions: [],
    filterCategory: "ALL",
    searchQuery: "",
    // Form Checkout Kasir
    namaPelanggan: "",
    tipePesanan: "Dine-in",
    nomorMeja: "",
    metodeBayar: "Cash",
    diskon: 0,
    uangDiterima: 0,
    catatanOrder: "",
    // Filter Riwayat
    historyFilterStatus: "ALL",
    historySearch: ""
  },

  // ==========================================================================
  // HELPER ANTREAN LOKAL (UNTUK PESANAN DIPROSES & DIBATALKAN SEBELUM KE GSHEET)
  // ==========================================================================
  getLocalOrders() {
    try {
      const raw = localStorage.getItem(this.LOCAL_QUEUE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  },

  saveLocalOrders(list) {
    try {
      localStorage.setItem(this.LOCAL_QUEUE_KEY, JSON.stringify(list));
    } catch (e) {
      console.error("Gagal menyimpan antrean lokal:", e);
    }
  },

  getReservedStockMap() {
    const map = {};
    this.getLocalOrders()
      .filter((o) => o["Status Pesanan"] === "Diproses")
      .forEach((o) => {
        (o.items || []).forEach((it) => {
          const mid = it.menuId || it["Menu ID"];
          const qty = Number(it.qty || it["Qty"]) || 0;
          map[mid] = (map[mid] || 0) + qty;
        });
      });
    return map;
  },

  getEffectiveStock(menu) {
    const baseStock = Number(menu["Stok"]) || 0;
    const reserved = this.getReservedStockMap()[menu["Menu ID"]] || 0;
    return Math.max(0, baseStock - reserved);
  },

  formatNowJakarta() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  },

  // ==========================================================================
  // 1. INISIALISASI HALAMAN KASIR (TRANSAKSI BARU)
  // ==========================================================================
  async initPOS() {
    const container = document.querySelector('[data-page="transaksi-baru"], [data-page="pos"]');
    if (container) {
      container.innerHTML = `<div style="padding:24px; text-align:center; opacity:0.8;">Memuat katalog kasir...</div>`;
    }
    try {
      const res = await WikaraData.callGAS("getMenuCatalog", {});
      if (res && res.status === "success") {
        this.state.categories = res.data.categories || [];
        this.state.menus = res.data.menus || [];
        this.state.addons = res.data.addons || [];
      }
    } catch (err) {
      console.error("Gagal memuat katalog POS:", err);
    }
    this.renderPOS();
  },

  // ==========================================================================
  // 2. LOGIKA KERANJANG & ADD-ONS
  // ==========================================================================
  openAddItemModal(menuId) {
    const menu = this.state.menus.find((m) => m["Menu ID"] === menuId);
    if (!menu) return;
    const effectiveStock = this.getEffectiveStock(menu);
    if (menu["Status"] === "Habis" || effectiveStock <= 0) {
      alert("Maaf, stok menu ini sedang habis (atau sedang dipesan di antrean aktif).");
      return;
    }

    const availableAddonIds = Array.isArray(menu.addonIds) ? menu.addonIds : [];
    const menuAddons = this.state.addons.filter((a) =>
      availableAddonIds.includes(a["Addon ID"])
    );

    const existingModal = document.getElementById("wikara-pos-item-modal");
    if (existingModal) existingModal.remove();

    const chkStyle =
      "width:17px !important; height:17px !important; min-width:17px; margin:0; accent-color:#d4af37; cursor:pointer;";

    const modalHtml = `
      <div id="wikara-pos-item-modal" onclick="if(event.target===this) this.remove()"
        style="position:fixed; inset:0; background:rgba(0,0,0,0.82); backdrop-filter:blur(4px); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;">
        <div style="width:100%; max-width:440px; background:#161618; border:1px solid rgba(212,175,55,0.3); border-radius:14px; padding:20px; color:#f5f5f5; box-shadow:0 20px 50px rgba(0,0,0,0.8);">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; padding-bottom:12px; border-bottom:1px solid rgba(255,255,255,0.08);">
            <div>
              <h3 style="margin:0; color:#d4af37; font-size:1.05rem;">${menu["Nama Menu"]}</h3>
              <div style="font-size:0.85rem; opacity:0.8; margin-top:2px;">Rp ${Number(menu["Harga"]).toLocaleString("id-ID")} • Stok Tersedia: ${effectiveStock}</div>
            </div>
            <button type="button" onclick="document.getElementById('wikara-pos-item-modal').remove()"
              style="width:30px; height:30px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#222226; color:#fff; cursor:pointer;">✕</button>
          </div>

          <div style="margin-top:14px; display:flex; flex-direction:column; gap:14px;">
            <div>
              <label style="display:block; font-size:0.78rem; color:#a1a1aa; margin-bottom:6px;">Jumlah (Qty)</label>
              <input id="pos-item-qty" type="number" value="1" min="1" max="${effectiveStock}"
                style="width:100%; box-sizing:border-box; padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#0e0e10; color:#fff; font-size:0.95rem;">
            </div>

            ${
              menuAddons.length > 0
                ? `
              <div>
                <label style="display:block; font-size:0.78rem; color:#a1a1aa; margin-bottom:6px;">Pilih Add-ons / Topping (Opsional)</label>
                <div style="display:flex; flex-direction:column; gap:6px; max-height:170px; overflow-y:auto;">
                  ${menuAddons
                    .map(
                      (a) => `
                    <label style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; border-radius:8px; background:#0e0e10; border:1px solid rgba(255,255,255,0.1); cursor:pointer; font-size:0.84rem;">
                      <span style="display:flex; align-items:center; gap:8px;">
                        <input type="checkbox" name="pos-addon-opt" value="${a["Addon ID"]}" data-name="${a["Nama Addon"]}" data-price="${a["Harga Tambahan"]}" style="${chkStyle}">
                        <span>${a["Nama Addon"]}</span>
                      </span>
                      <span style="color:#d4af37; font-weight:600;">+Rp ${Number(a["Harga Tambahan"]).toLocaleString("id-ID")}</span>
                    </label>
                  `
                    )
                    .join("")}
                </div>
              </div>
            `
                : ""
            }

            <div>
              <label style="display:block; font-size:0.78rem; color:#a1a1aa; margin-bottom:6px;">Catatan Item (Opsional)</label>
              <input id="pos-item-note" type="text" placeholder="Contoh: Pedas sedang, es terpisah..."
                style="width:100%; box-sizing:border-box; padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#0e0e10; color:#fff; font-size:0.88rem;">
            </div>

            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:4px;">
              <button type="button" onclick="document.getElementById('wikara-pos-item-modal').remove()"
                style="padding:9px 14px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:transparent; color:#d4d4d8; cursor:pointer;">Batal</button>
              <button type="button" onclick="WikaraPOS.confirmAddItem('${menu["Menu ID"]}')"
                style="padding:9px 16px; border-radius:8px; border:none; background:#d4af37; color:#09090b; font-weight:700; cursor:pointer;">+ Masuk Keranjang</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.insertAdjacentHTML("beforeend", modalHtml);
  },

  confirmAddItem(menuId) {
    const menu = this.state.menus.find((m) => m["Menu ID"] === menuId);
    if (!menu) return;

    const maxStock = this.getEffectiveStock(menu);
    const qty = Math.max(1, Number(document.getElementById("pos-item-qty").value) || 1);
    const catatan = document.getElementById("pos-item-note").value.trim();

    const selectedAddons = Array.from(
      document.querySelectorAll("input[name='pos-addon-opt']:checked")
    ).map((el) => ({
      addonId: el.value,
      namaAddon: el.dataset.name,
      harga: Number(el.dataset.price) || 0
    }));

    const alreadyInCart = this.state.cart
      .filter((c) => c.menuId === menuId)
      .reduce((sum, c) => sum + c.qty, 0);

    if (alreadyInCart + qty > maxStock) {
      alert(`Stok tidak cukup. Tersisa ${maxStock} (sudah ada ${alreadyInCart} di keranjang).`);
      return;
    }

    const addonKey = selectedAddons
      .map((a) => a.addonId)
      .sort()
      .join(",");
    const existingIndex = this.state.cart.findIndex(
      (c) => c.menuId === menuId && c.addonKey === addonKey && c.catatan === catatan
    );

    if (existingIndex >= 0) {
      this.state.cart[existingIndex].qty += qty;
    } else {
      this.state.cart.push({
        menuId,
        namaMenu: menu["Nama Menu"],
        hargaSatuan: Number(menu["Harga"]) || 0,
        qty,
        addons: selectedAddons,
        addonKey,
        catatan
      });
    }

    const modal = document.getElementById("wikara-pos-item-modal");
    if (modal) modal.remove();
    this.renderPOS();
  },

  updateCartQty(index, delta) {
    const item = this.state.cart[index];
    if (!item) return;
    const menu = this.state.menus.find((m) => m["Menu ID"] === item.menuId);
    const maxStock = menu ? this.getEffectiveStock(menu) : 999;

    const nextQty = item.qty + delta;
    if (nextQty <= 0) {
      this.state.cart.splice(index, 1);
    } else {
      const otherQty = this.state.cart
        .filter((c, i) => c.menuId === item.menuId && i !== index)
        .reduce((s, c) => s + c.qty, 0);
      if (otherQty + nextQty > maxStock) {
        alert(`Maksimal stok tersedia: ${maxStock}`);
        return;
      }
      item.qty = nextQty;
    }
    this.renderPOS();
  },

  getCartTotals() {
    let subtotal = 0;
    this.state.cart.forEach((item) => {
      const addonSum = item.addons.reduce((s, a) => s + a.harga, 0);
      subtotal += (item.hargaSatuan + addonSum) * item.qty;
    });
    const diskon = Math.min(subtotal, Math.max(0, Number(this.state.diskon) || 0));
    const totalBayar = Math.max(0, subtotal - diskon);
    const uangDiterima =
      this.state.metodeBayar === "Cash"
        ? Number(this.state.uangDiterima) || 0
        : totalBayar;
    const kembalian =
      this.state.metodeBayar === "Cash" ? Math.max(0, uangDiterima - totalBayar) : 0;

    return { subtotal, diskon, totalBayar, uangDiterima, kembalian };
  },

  // ==========================================================================
  // SUBMIT CHECKOUT -> MASUK ANTREAN LOKAL 'DIPROSES' (BELUM KE GSHEET)
  // ==========================================================================
  async submitCheckout() {
    if (this.state.cart.length === 0) {
      alert("Keranjang pesanan masih kosong.");
      return;
    }

    const totals = this.getCartTotals();
    if (this.state.metodeBayar === "Cash" && totals.uangDiterima < totals.totalBayar) {
      alert("Nominal uang diterima kurang dari Total Bayar!");
      return;
    }

    const currentSession = WikaraData.getSession();
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const dateStamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    const randCode = Math.random().toString(36).substring(2, 6).toUpperCase();
    const trxId = `TRX-${dateStamp}-${randCode}`;
    const receiptCode = `WKR-${dateStamp.slice(2)}-${randCode}`;
    const timeStamp = this.formatNowJakarta();

    const preparedItems = this.state.cart.map((item) => {
      const addonSum = item.addons.reduce((s, a) => s + (Number(a.harga) || 0), 0);
      const totalItem = (item.hargaSatuan + addonSum) * item.qty;
      return {
        menuId: item.menuId,
        "Menu ID": item.menuId,
        namaMenu: item.namaMenu,
        "Nama Menu": item.namaMenu,
        qty: item.qty,
        Qty: item.qty,
        hargaSatuan: item.hargaSatuan,
        "Harga Satuan": item.hargaSatuan,
        addons: item.addons,
        totalItem,
        "Total Item": totalItem,
        catatan: item.catatan || "",
        "Catatan Item": item.catatan || ""
      };
    });

    const newLocalOrder = {
      isLocalOnly: true,
      transactionId: trxId,
      "Transaction ID": trxId,
      tanggalWaktu: timeStamp,
      "Tanggal Waktu": timeStamp,
      kodeStruk: receiptCode,
      "Kode Struk": receiptCode,
      namaPelanggan: this.state.namaPelanggan.trim() || "Pelanggan Umum",
      "Nama Pelanggan": this.state.namaPelanggan.trim() || "Pelanggan Umum",
      tipePesanan: this.state.tipePesanan,
      "Tipe Pesanan": this.state.tipePesanan,
      nomorMeja: this.state.nomorMeja.trim() || "-",
      "Nomor Meja": this.state.nomorMeja.trim() || "-",
      subtotal: totals.subtotal,
      Subtotal: totals.subtotal,
      diskon: totals.diskon,
      Diskon: totals.diskon,
      totalBayar: totals.totalBayar,
      "Total Bayar": totals.totalBayar,
      metodeBayar: this.state.metodeBayar,
      "Metode Bayar": this.state.metodeBayar,
      uangDiterima: totals.uangDiterima,
      "Uang Diterima": totals.uangDiterima,
      kembalian: totals.kembalian,
      Kembalian: totals.kembalian,
      statusPembayaran: "Lunas",
      "Status Pembayaran": "Lunas",
      statusPesanan: "Diproses",
      "Status Pesanan": "Diproses",
      kasir: currentSession ? currentSession.namaAdmin : "Kasir Admin",
      Kasir: currentSession ? currentSession.namaAdmin : "Kasir Admin",
      sumberOrder: "POS Admin",
      "Sumber Order": "POS Admin",
      catatan: this.state.catatanOrder.trim(),
      Catatan: this.state.catatanOrder.trim(),
      items: preparedItems
    };

    // Simpan ke antrean lokal (belum dikirim ke Google Sheets sampai pesanan Selesai)
    const localList = this.getLocalOrders();
    localList.unshift(newLocalOrder);
    this.saveLocalOrders(localList);

    // Reset keranjang & form
    this.state.cart = [];
    this.state.namaPelanggan = "";
    this.state.nomorMeja = "";
    this.state.diskon = 0;
    this.state.uangDiterima = 0;
    this.state.catatanOrder = "";

    // Tampilkan Struk Digital (autoUploadDrive = false karena belum Selesai)
    this.showReceiptModal(newLocalOrder, false);
    this.renderPOS();
  },

  // ==========================================================================
  // 3. RENDER UI HALAMAN KASIR (POS)
  // ==========================================================================
  renderPOS() {
    const container = document.querySelector('[data-page="transaksi-baru"], [data-page="pos"]');
    if (!container) return;

    const catMap = {};
    this.state.categories.forEach((c) => (catMap[c["Category ID"]] = c["Nama Kategori"]));

    const filteredMenus = this.state.menus.filter((m) => {
      const matchCat =
        this.state.filterCategory === "ALL" || m["Category ID"] === this.state.filterCategory;
      const matchSearch = String(m["Nama Menu"])
        .toLowerCase()
        .includes(this.state.searchQuery.toLowerCase());
      return matchCat && matchSearch;
    });

    const totals = this.getCartTotals();
    const inputStyle =
      "width:100%; box-sizing:border-box; padding:9px 11px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:#0e0e10; color:#f5f5f5; font-size:0.86rem;";

    container.innerHTML = `
      <div style="display:grid; grid-template-columns:minmax(0, 1.45fr) minmax(320px, 1fr); gap:18px; align-items:start;">
        
        <!-- KOLOM KIRI: KATALOG MENU -->
        <div>
          <div style="background:#161618; border:1px solid rgba(255,255,255,0.08); border-radius:12px; padding:14px; margin-bottom:14px;">
            <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
              <input type="text" placeholder="Cari menu di kasir..." value="${this.state.searchQuery}"
                oninput="WikaraPOS.state.searchQuery=this.value; WikaraPOS.renderPOS();"
                style="${inputStyle} flex:1; min-width:180px;">
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" onclick="WikaraPOS.state.filterCategory='ALL'; WikaraPOS.renderPOS();"
                style="padding:6px 12px; border-radius:20px; border:1px solid ${this.state.filterCategory === "ALL" ? "#d4af37" : "rgba(255,255,255,0.14)"}; background:${this.state.filterCategory === "ALL" ? "#d4af37" : "transparent"}; color:${this.state.filterCategory === "ALL" ? "#09090b" : "#e4e4e7"}; font-size:0.8rem; font-weight:600; cursor:pointer;">Semua</button>
              ${this.state.categories
                .map(
                  (c) => `
                <button type="button" onclick="WikaraPOS.state.filterCategory='${c["Category ID"]}'; WikaraPOS.renderPOS();"
                  style="padding:6px 12px; border-radius:20px; border:1px solid ${this.state.filterCategory === c["Category ID"] ? "#d4af37" : "rgba(255,255,255,0.14)"}; background:${this.state.filterCategory === c["Category ID"] ? "#d4af37" : "transparent"}; color:${this.state.filterCategory === c["Category ID"] ? "#09090b" : "#e4e4e7"}; font-size:0.8rem; font-weight:600; cursor:pointer;">${c["Nama Kategori"]}</button>
              `
                )
                .join("")}
            </div>
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(185px, 1fr)); gap:12px;">
            ${filteredMenus
              .map((m) => {
                const effectiveStock = this.getEffectiveStock(m);
                const isOut = m["Status"] === "Habis" || effectiveStock <= 0;
                const imgSrc =
                  m["Gambar URL"] || "https://placehold.co/320x200/1f1f1f/d4af37?text=Wikara";
                return `
                <div onclick="${isOut ? "" : `WikaraPOS.openAddItemModal('${m["Menu ID"]}')`}"
                  style="background:#161618; border:1px solid rgba(255,255,255,0.08); border-radius:12px; overflow:hidden; cursor:${isOut ? "not-allowed" : "pointer"}; opacity:${isOut ? "0.48" : "1"}; transition:transform 0.15s;">
                  <div style="position:relative; height:115px; background:#0e0e10;">
                    <img src="${imgSrc}" alt="${m["Nama Menu"]}" style="width:100%; height:100%; object-fit:cover;">
                    ${isOut ? `<span style="position:absolute; inset:0; background:rgba(0,0,0,0.65); display:flex; align-items:center; justify-content:center; color:#ff6b6b; font-weight:700; font-size:0.85rem;">HABIS</span>` : ""}
                  </div>
                  <div style="padding:10px;">
                    <div style="font-size:0.72rem; opacity:0.65;">${catMap[m["Category ID"]] || "-"} • Stok ${effectiveStock}</div>
                    <div style="font-weight:600; font-size:0.9rem; margin:3px 0; line-height:1.25;">${m["Nama Menu"]}</div>
                    <div style="color:#d4af37; font-weight:700; font-size:0.88rem;">Rp ${Number(m["Harga"]).toLocaleString("id-ID")}</div>
                  </div>
                </div>
              `;
              })
              .join("")}
          </div>
        </div>

        <!-- KOLOM KANAN: KERANJANG & PEMBAYARAN -->
        <div style="background:#161618; border:1px solid rgba(212,175,55,0.25); border-radius:14px; padding:16px; position:sticky; top:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom:10px; border-bottom:1px solid rgba(255,255,255,0.08);">
            <h3 style="margin:0; color:#d4af37; font-size:1rem;">Nota Pesanan Baru</h3>
            ${
              this.state.cart.length > 0
                ? `<button type="button" onclick="WikaraPOS.state.cart=[]; WikaraPOS.renderPOS();" style="background:none; border:none; color:#ff6b6b; font-size:0.78rem; cursor:pointer;">Kosongkan</button>`
                : ""
            }
          </div>

          <!-- Info Pelanggan & Meja -->
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:12px;">
            <input type="text" placeholder="Nama Pelanggan" value="${this.state.namaPelanggan}"
              oninput="WikaraPOS.state.namaPelanggan=this.value" style="${inputStyle}">
            <div style="display:flex; gap:6px;">
              <select onchange="WikaraPOS.state.tipePesanan=this.value; WikaraPOS.renderPOS();" style="${inputStyle}">
                <option value="Dine-in" ${this.state.tipePesanan === "Dine-in" ? "selected" : ""}>Dine-in</option>
                <option value="Takeaway" ${this.state.tipePesanan === "Takeaway" ? "selected" : ""}>Takeaway</option>
              </select>
              ${
                this.state.tipePesanan === "Dine-in"
                  ? `<input type="text" placeholder="Meja" value="${this.state.nomorMeja}" oninput="WikaraPOS.state.nomorMeja=this.value" style="${inputStyle} width:72px;">`
                  : ""
              }
            </div>
          </div>

          <!-- Daftar Item Keranjang -->
          <div style="margin:12px 0; max-height:240px; overflow-y:auto; display:flex; flex-direction:column; gap:8px; padding-right:2px;">
            ${
              this.state.cart.length === 0
                ? `<div style="padding:24px 12px; text-align:center; font-size:0.84rem; opacity:0.6; border:1px dashed rgba(255,255,255,0.12); border-radius:10px;">Klik menu di sebelah kiri untuk menambahkan ke pesanan</div>`
                : this.state.cart
                    .map((item, idx) => {
                      const addonTotal = item.addons.reduce((s, a) => s + a.harga, 0);
                      const lineTotal = (item.hargaSatuan + addonTotal) * item.qty;
                      return `
                      <div style="padding:9px 10px; border-radius:9px; background:#0e0e10; border:1px solid rgba(255,255,255,0.08);">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                          <div>
                            <div style="font-weight:600; font-size:0.86rem;">${item.namaMenu}</div>
                            ${
                              item.addons.length > 0
                                ? `<div style="font-size:0.74rem; color:#d4af37;">+ ${item.addons.map((a) => a.namaAddon).join(", ")}</div>`
                                : ""
                            }
                            ${
                              item.catatan
                                ? `<div style="font-size:0.73rem; opacity:0.65; font-style:italic;">"${item.catatan}"</div>`
                                : ""
                            }
                          </div>
                          <div style="font-weight:700; font-size:0.85rem; white-space:nowrap;">Rp ${lineTotal.toLocaleString("id-ID")}</div>
                        </div>
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px;">
                          <span style="font-size:0.75rem; opacity:0.7;">@ Rp ${(item.hargaSatuan + addonTotal).toLocaleString("id-ID")}</span>
                          <div style="display:flex; align-items:center; gap:8px;">
                            <button type="button" onclick="WikaraPOS.updateCartQty(${idx}, -1)"
                              style="width:24px; height:24px; border-radius:6px; border:1px solid rgba(255,255,255,0.18); background:#1c1c1f; color:#fff; cursor:pointer;">-</button>
                            <span style="font-weight:700; font-size:0.85rem; min-width:16px; text-align:center;">${item.qty}</span>
                            <button type="button" onclick="WikaraPOS.updateCartQty(${idx}, 1)"
                              style="width:24px; height:24px; border-radius:6px; border:1px solid rgba(255,255,255,0.18); background:#1c1c1f; color:#fff; cursor:pointer;">+</button>
                          </div>
                        </div>
                      </div>
                    `;
                    })
                    .join("")
            }
          </div>

          <!-- Ringkasan Harga & Pembayaran -->
          <div style="border-top:1px solid rgba(255,255,255,0.1); padding-top:10px; display:flex; flex-direction:column; gap:8px; font-size:0.85rem;">
            <div style="display:flex; justify-content:space-between;">
              <span style="opacity:0.75;">Subtotal</span>
              <span>Rp ${totals.subtotal.toLocaleString("id-ID")}</span>
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
              <span style="opacity:0.75;">Diskon (Rp)</span>
              <input type="number" min="0" value="${this.state.diskon || ""}" placeholder="0"
                onchange="WikaraPOS.state.diskon=Number(this.value)||0; WikaraPOS.renderPOS();"
                style="${inputStyle} width:125px; text-align:right; padding:6px 8px;">
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; font-size:1.05rem; font-weight:700; color:#d4af37; padding:6px 0; border-top:1px dashed rgba(255,255,255,0.12);">
              <span>Total Bayar</span>
              <span>Rp ${totals.totalBayar.toLocaleString("id-ID")}</span>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
              <select onchange="WikaraPOS.state.metodeBayar=this.value; WikaraPOS.renderPOS();" style="${inputStyle}">
                <option value="Cash" ${this.state.metodeBayar === "Cash" ? "selected" : ""}>Cash (Tunai)</option>
                <option value="QRIS" ${this.state.metodeBayar === "QRIS" ? "selected" : ""}>QRIS</option>
                <option value="Transfer" ${this.state.metodeBayar === "Transfer" ? "selected" : ""}>Transfer Bank</option>
              </select>

              ${
                this.state.metodeBayar === "Cash"
                  ? `<input type="number" min="0" placeholder="Uang Diterima" value="${this.state.uangDiterima || ""}"
                      oninput="WikaraPOS.state.uangDiterima=Number(this.value)||0; document.getElementById('pos-kembalian-val').textContent='Rp ' + Math.max(0, WikaraPOS.state.uangDiterima - ${totals.totalBayar}).toLocaleString('id-ID');"
                      style="${inputStyle} text-align:right;">`
                  : `<div style="display:flex; align-items:center; justify-content:center; border-radius:8px; background:rgba(212,175,55,0.1); color:#d4af37; font-size:0.8rem; font-weight:600;">Pas Rp ${totals.totalBayar.toLocaleString("id-ID")}</div>`
              }
            </div>

            ${
              this.state.metodeBayar === "Cash"
                ? `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; border-radius:8px; background:#0e0e10;">
                <span style="opacity:0.75;">Kembalian</span>
                <strong id="pos-kembalian-val" style="color:#4ade80;">Rp ${totals.kembalian.toLocaleString("id-ID")}</strong>
              </div>
            `
                : ""
            }

            <input type="text" placeholder="Catatan pesanan (opsional)..." value="${this.state.catatanOrder}"
              oninput="WikaraPOS.state.catatanOrder=this.value" style="${inputStyle}">

            <button id="btn-pos-checkout" type="button" onclick="WikaraPOS.submitCheckout()"
              style="width:100%; padding:12px; margin-top:4px; border-radius:10px; border:none; background:#d4af37; color:#09090b; font-weight:700; font-size:0.95rem; cursor:pointer;">
              Proses Pesanan
            </button>
          </div>
        </div>
      </div>
    `;
  },

  // ==========================================================================
  // 4. MODAL STRUK DIGITAL, AUTO-SAVE JPG KE DRIVE & OPSIONAL PRINT
  // ==========================================================================
  generateReceiptJpgDataUrl(trx) {
    const items = trx.items || [];
    const width = 560;
    let dynamicHeight = 420;
    items.forEach((it) => {
      dynamicHeight += 42;
      if (it.addons && it.addons.length > 0) dynamicHeight += 24;
      if (it.catatan || it["Catatan Item"]) dynamicHeight += 22;
    });

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = dynamicHeight;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, dynamicHeight);
    ctx.fillStyle = "#111111";

    let y = 44;
    const padX = 32;
    const rightX = width - padX;

    const drawDashedLine = () => {
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = "#555555";
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();
      ctx.restore();
      y += 22;
    };

    ctx.textAlign = "center";
    ctx.font = "bold 22px 'Courier New', monospace";
    ctx.fillText("WIKARA CAFFE & RESTO", width / 2, y);
    y += 24;
    ctx.font = "14px 'Courier New', monospace";
    ctx.fillStyle = "#444444";
    ctx.fillText("Struk Resmi Transaksi", width / 2, y);
    y += 20;
    ctx.fillStyle = "#111111";
    drawDashedLine();

    ctx.textAlign = "left";
    ctx.font = "14px 'Courier New', monospace";
    const kode = trx.kodeStruk || trx["Kode Struk"] || "-";
    const waktu = trx.tanggalWaktu || trx["Tanggal Waktu"] || "-";
    const pelanggan = trx.namaPelanggan || trx["Nama Pelanggan"] || "Umum";
    const tipe = trx.tipePesanan || trx["Tipe Pesanan"] || "Dine-in";
    const meja = trx.nomorMeja || trx["Nomor Meja"] || "-";
    const kasir = trx.kasir || trx["Kasir"] || "-";

    ctx.fillText(`No. Struk : ${kode}`, padX, y); y += 22;
    ctx.fillText(`Waktu     : ${waktu}`, padX, y); y += 22;
    ctx.fillText(`Pelanggan : ${pelanggan} (${tipe}${meja !== "-" ? ` - Meja ${meja}` : ""})`, padX, y); y += 22;
    ctx.fillText(`Kasir     : ${kasir}`, padX, y); y += 18;
    drawDashedLine();

    items.forEach((it) => {
      const nama = it.namaMenu || it["Nama Menu"];
      const qty = it.qty || it["Qty"];
      const total = Number(it.totalItem || it["Total Item"]);
      const addons = it.addons || [];
      const note = it.catatan || it["Catatan Item"] || "";

      ctx.textAlign = "left";
      ctx.font = "bold 15px 'Courier New', monospace";
      ctx.fillText(`${qty}x ${nama}`, padX, y);

      ctx.textAlign = "right";
      ctx.fillText(`Rp ${total.toLocaleString("id-ID")}`, rightX, y);
      y += 22;

      if (addons.length > 0) {
        ctx.textAlign = "left";
        ctx.font = "13px 'Courier New', monospace";
        ctx.fillStyle = "#444444";
        ctx.fillText(`   + ${addons.map((a) => a.namaAddon).join(", ")}`, padX, y);
        ctx.fillStyle = "#111111";
        y += 20;
      }
      if (note) {
        ctx.textAlign = "left";
        ctx.font = "italic 13px 'Courier New', monospace";
        ctx.fillStyle = "#555555";
        ctx.fillText(`   (${note})`, padX, y);
        ctx.fillStyle = "#111111";
        y += 20;
      }
      y += 8;
    });

    drawDashedLine();

    const drawRow = (label, val, isBold = false) => {
      ctx.font = isBold ? "bold 17px 'Courier New', monospace" : "14px 'Courier New', monospace";
      ctx.textAlign = "left";
      ctx.fillText(label, padX, y);
      ctx.textAlign = "right";
      ctx.fillText(val, rightX, y);
      y += isBold ? 26 : 22;
    };

    const subtotal = Number(trx.subtotal ?? trx["Subtotal"]);
    const diskon = Number(trx.diskon ?? trx["Diskon"]) || 0;
    const totalBayar = Number(trx.totalBayar ?? trx["Total Bayar"]);
    const metode = trx.metodeBayar || trx["Metode Bayar"];
    const diterima = Number(trx.uangDiterima ?? trx["Uang Diterima"]);
    const kembalian = Number(trx.kembalian ?? trx["Kembalian"]);

    drawRow("Subtotal", `Rp ${subtotal.toLocaleString("id-ID")}`);
    if (diskon > 0) drawRow("Diskon", `-Rp ${diskon.toLocaleString("id-ID")}`);
    drawRow("TOTAL BAYAR", `Rp ${totalBayar.toLocaleString("id-ID")}`, true);
    drawRow(`Bayar (${metode})`, `Rp ${diterima.toLocaleString("id-ID")}`);
    drawRow("Kembalian", `Rp ${kembalian.toLocaleString("id-ID")}`);

    y += 6;
    drawDashedLine();

    ctx.textAlign = "center";
    ctx.font = "13px 'Courier New', monospace";
    ctx.fillStyle = "#444444";
    ctx.fillText("Terima kasih telah berkunjung ke", width / 2, y);
    y += 20;
    ctx.font = "bold 14px 'Courier New', monospace";
    ctx.fillStyle = "#111111";
    ctx.fillText("Wikara Caffe & Resto", width / 2, y);

    return canvas.toDataURL("image/jpeg", 0.92);
  },

  async uploadReceiptToDrive(trx, jpgDataUrl) {
    const statusEl = document.getElementById("receipt-drive-status");
    try {
      const res = await WikaraData.callGAS("saveReceiptImage", {
        transactionId: trx.transactionId || trx["Transaction ID"],
        kodeStruk: trx.kodeStruk || trx["Kode Struk"],
        imageBase64: jpgDataUrl
      });
      if (statusEl) {
        if (res && res.status === "success") {
          trx["Struk JPG URL"] = res.receiptUrl;
          statusEl.innerHTML = `✓ Tersimpan otomatis di Google Drive (<a href="${res.receiptUrl}" target="_blank" style="color:#16a34a; font-weight:700;">Buka JPG</a>)`;
        } else {
          statusEl.textContent = "⚠ Gagal backup JPG ke Drive.";
        }
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = "⚠ Backup JPG Drive tertunda.";
    }
  },

  showReceiptModal(trx, autoUploadDrive = false) {
    const existing = document.getElementById("wikara-receipt-modal");
    if (existing) existing.remove();

    const jpgDataUrl = this.generateReceiptJpgDataUrl(trx);
    const kodeStruk = trx.kodeStruk || trx["Kode Struk"] || "Struk-Wikara";
    const existingDriveUrl = trx["Struk JPG URL"] || "";
    const isLocalPending = Boolean(trx.isLocalOnly);

    const modalHtml = `
      <div id="wikara-receipt-modal" onclick="if(event.target===this) this.remove()"
        style="position:fixed; inset:0; background:rgba(0,0,0,0.85); backdrop-filter:blur(4px); z-index:10000; display:flex; align-items:center; justify-content:center; padding:16px;">
        <div style="width:100%; max-width:400px; background:#161618; border:1px solid rgba(212,175,55,0.3); border-radius:14px; padding:18px; color:#f5f5f5; box-shadow:0 20px 50px rgba(0,0,0,0.85);">
          
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <strong style="color:#4ade80; font-size:0.95rem;">${isLocalPending ? "✓ Pesanan Masuk Antrean (Diproses)" : "✓ Transaksi Selesai"}</strong>
            <button type="button" onclick="document.getElementById('wikara-receipt-modal').remove()"
              style="width:30px; height:30px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#222226; color:#fff; cursor:pointer;">✕</button>
          </div>

          <div id="receipt-drive-status" style="font-size:0.78rem; padding:7px 10px; border-radius:8px; background:rgba(255,255,255,0.05); margin-bottom:12px; text-align:center;">
            ${
              existingDriveUrl
                ? `✓ Arsip Struk JPG tersedia di Drive (<a href="${existingDriveUrl}" target="_blank" style="color:#4ade80; font-weight:700;">Buka JPG</a>)`
                : isLocalPending
                  ? `⏳ Pesanan sedang diproses. Struk akan terarsip ke Drive & Pemasukan setelah pesanan Selesai.`
                  : autoUploadDrive
                    ? `⏳ Menyimpan arsip struk JPG ke Google Drive...`
                    : `Pratinjau Struk Digital`
            }
          </div>

          <div style="max-height:55vh; overflow-y:auto; border-radius:10px; border:1px solid rgba(255,255,255,0.12); background:#fff; padding:4px;">
            <img id="wikara-receipt-jpg-img" src="${jpgDataUrl}" alt="Struk ${kodeStruk}" style="width:100%; display:block; border-radius:6px;">
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr auto; gap:8px; margin-top:14px;">
            <button type="button" onclick="WikaraPOS.printReceiptJpg()"
              style="padding:10px 12px; border-radius:8px; border:none; background:#d4af37; color:#09090b; font-weight:700; font-size:0.84rem; cursor:pointer;">🖨 Cetak Struk</button>
            <a href="${jpgDataUrl}" download="${kodeStruk}.jpg"
              style="display:flex; align-items:center; justify-content:center; padding:10px 12px; border-radius:8px; border:1px solid rgba(212,175,55,0.4); background:rgba(212,175,55,0.12); color:#d4af37; font-weight:600; font-size:0.84rem; text-decoration:none;">⬇ Simpan JPG</a>
            <button type="button" onclick="document.getElementById('wikara-receipt-modal').remove()"
              style="padding:10px 14px; border-radius:8px; border:1px solid rgba(255,255,255,0.18); background:transparent; color:#e4e4e7; font-weight:600; font-size:0.84rem; cursor:pointer;">Tutup</button>
          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML("beforeend", modalHtml);

    if (autoUploadDrive && !existingDriveUrl && !isLocalPending) {
      this.uploadReceiptToDrive(trx, jpgDataUrl);
    }
  },

  printReceiptJpg() {
    const imgEl = document.getElementById("wikara-receipt-jpg-img");
    if (!imgEl) return;
    const win = window.open("", "_blank", "width=400,height=650");
    win.document.write(`
      <html><head><title>Cetak Struk Wikara</title>
      <style>body{margin:0;padding:10px;text-align:center;}img{max-width:300px;width:100%;}</style>
      </head><body><img src="${imgEl.src}" onload="window.print();window.close();"></body></html>
    `);
    win.document.close();
  },

  // ==========================================================================
  // 5. HALAMAN RIWAYAT TRANSAKSI: SELESAIKAN, BATALKAN (DIPROSES), & REFUND (SELESAI)
  // ==========================================================================
  async initHistory() {
    const container = document.querySelector('[data-page="riwayat"], [data-page="history"]');
    if (container) {
      container.innerHTML = `<div style="padding:24px; text-align:center; opacity:0.8;">Memuat riwayat transaksi...</div>`;
    }
    try {
      const res = await WikaraData.callGAS("getTransactions", {});
      const remoteList = res && res.status === "success" ? (res.data || []) : [];
      const localList = this.getLocalOrders();
      // Gabungkan antrean lokal (Diproses / Dibatalkan) di bagian atas + data dari GSheet
      this.state.transactions = [...localList, ...remoteList];
    } catch (err) {
      console.error("Gagal memuat riwayat transaksi:", err);
      this.state.transactions = this.getLocalOrders();
    }
    this.renderHistory();
  },

  // Batalkan pesanan lokal saat masih Diproses (tetap di riwayat dengan status merah Dibatalkan, tidak masuk GSheet)
  cancelLocalOrder(transactionId) {
    if (!confirm("Batalkan pesanan ini? Pesanan tidak akan masuk ke laporan pemasukan maupun Google Sheets.")) {
      return;
    }
    const localList = this.getLocalOrders();
    const idx = localList.findIndex((o) => (o["Transaction ID"] || o.transactionId) === transactionId);
    if (idx === -1) return;

    localList[idx].statusPembayaran = "Dibatalkan";
    localList[idx]["Status Pembayaran"] = "Dibatalkan";
    localList[idx].statusPesanan = "Dibatalkan";
    localList[idx]["Status Pesanan"] = "Dibatalkan";
    this.saveLocalOrders(localList);

    this.initPOS();
    this.initHistory();
  },

  // Selesaikan pesanan lokal -> kirim ke Google Sheets, archive struk ke Drive, & sync Laporan
  async completeLocalOrder(transactionId, btnEl) {
    const localList = this.getLocalOrders();
    const idx = localList.findIndex((o) => (o["Transaction ID"] || o.transactionId) === transactionId);
    if (idx === -1) return;

    const order = localList[idx];
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "Menyimpan ke GSheet...";
    }

    try {
      const payload = {
        transactionId: order["Transaction ID"],
        kodeStruk: order["Kode Struk"],
        tanggalWaktu: order["Tanggal Waktu"],
        namaPelanggan: order["Nama Pelanggan"],
        tipePesanan: order["Tipe Pesanan"],
        nomorMeja: order["Nomor Meja"],
        metodeBayar: order["Metode Bayar"],
        diskon: order["Diskon"],
        uangDiterima: order["Uang Diterima"],
        kasir: order["Kasir"],
        sumberOrder: order["Sumber Order"],
        statusPembayaran: "Lunas",
        statusPesanan: "Selesai",
        catatan: order["Catatan"],
        items: (order.items || []).map((it) => ({
          menuId: it["Menu ID"] || it.menuId,
          namaMenu: it["Nama Menu"] || it.namaMenu,
          qty: it["Qty"] || it.qty,
          hargaSatuan: it["Harga Satuan"] || it.hargaSatuan,
          addons: it.addons || [],
          catatan: it["Catatan Item"] || it.catatan || ""
        }))
      };

      const res = await WikaraData.callGAS("createTransaction", payload);
      if (res && res.status === "success") {
        // Hapus dari antrean lokal karena sudah resmi tersimpan di GSheet
        localList.splice(idx, 1);
        this.saveLocalOrders(localList);

        // Arsipkan struk JPG ke Google Drive secara otomatis
        const savedTrx = res.transaction || order;
        savedTrx.isLocalOnly = false;
        const jpgDataUrl = this.generateReceiptJpgDataUrl(savedTrx);
        WikaraData.callGAS("saveReceiptImage", {
          transactionId: savedTrx["Transaction ID"],
          kodeStruk: savedTrx["Kode Struk"],
          imageBase64: jpgDataUrl
        }).catch(() => {});

        await this.initPOS();
        await this.initHistory();
        if (typeof WikaraLaporan !== "undefined") {
          await WikaraLaporan.refresh();
        }
      } else {
        alert(res?.message || "Gagal menyelesaikan pesanan ke server.");
      }
    } catch (err) {
      alert("Terjadi kesalahan server: " + err.message);
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = "Selesaikan Pesanan";
      }
    }
  },

  // Refund pesanan yang sudah Selesai (update status GSheet & Riwayat jadi Direfund merah + kurangi Pemasukan)
  async refundOrder(transactionId, btnEl) {
    if (!confirm("Yakin ingin melakukan REFUND pada transaksi ini? Status akan berubah menjadi Direfund (merah) dan nominal otomatis dihapus dari Laporan Pemasukan.")) {
      return;
    }
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "Memproses Refund...";
    }
    try {
      const res = await WikaraData.callGAS("updateTransactionStatus", {
        transactionId,
        statusPembayaran: "Direfund",
        statusPesanan: "Direfund"
      });
      if (res && res.status === "success") {
        await this.initPOS();
        await this.initHistory();
        if (typeof WikaraLaporan !== "undefined") {
          await WikaraLaporan.refresh();
        }
      } else {
        alert(res?.message || "Gagal memproses refund.");
      }
    } catch (err) {
      alert("Terjadi kesalahan server: " + err.message);
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = "Refund";
      }
    }
  },

  async updateOrderStatus(transactionId, updates) {
    const res = await WikaraData.callGAS("updateTransactionStatus", {
      transactionId,
      ...updates
    });
    if (res && res.status === "success") {
      await this.initHistory();
      if (typeof WikaraLaporan !== "undefined") {
        await WikaraLaporan.refresh();
      }
    } else {
      alert(res?.message || "Gagal memperbarui status.");
    }
  },

  renderHistory() {
    const container = document.querySelector('[data-page="riwayat"], [data-page="history"]');
    if (!container) return;

    const filtered = this.state.transactions.filter((t) => {
      const matchStatus =
        this.state.historyFilterStatus === "ALL" ||
        t["Status Pesanan"] === this.state.historyFilterStatus ||
        t["Status Pembayaran"] === this.state.historyFilterStatus;
      const q = this.state.historySearch.toLowerCase();
      const matchSearch =
        String(t["Kode Struk"]).toLowerCase().includes(q) ||
        String(t["Nama Pelanggan"]).toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:16px;">
        <div>
          <h2 style="margin:0; color:#d4af37;">Riwayat & Antrean Transaksi</h2>
          <p style="margin:4px 0 0; font-size:0.84rem; opacity:0.75;">Pesanan Diproses bertahan di antrean lokal sebelum Selesai masuk ke Google Sheets & Pemasukan</p>
        </div>
        <button type="button" onclick="WikaraPOS.initHistory()"
          style="padding:8px 14px; border-radius:8px; border:1px solid rgba(212,175,55,0.4); background:rgba(212,175,55,0.1); color:#d4af37; font-weight:600; cursor:pointer;">↻ Refresh Data</button>
      </div>

      <div style="background:#161618; border:1px solid rgba(255,255,255,0.08); border-radius:12px; padding:14px; margin-bottom:16px; display:flex; gap:10px; flex-wrap:wrap;">
        <input type="text" placeholder="Cari kode struk atau nama pelanggan..." value="${this.state.historySearch}"
          oninput="WikaraPOS.state.historySearch=this.value; WikaraPOS.renderHistory();"
          style="flex:1; min-width:200px; padding:9px 12px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:#0e0e10; color:#fff;">
        <select onchange="WikaraPOS.state.historyFilterStatus=this.value; WikaraPOS.renderHistory();"
          style="padding:9px 12px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:#0e0e10; color:#fff;">
          <option value="ALL" ${this.state.historyFilterStatus === "ALL" ? "selected" : ""}>Semua Status</option>
          <option value="Diproses" ${this.state.historyFilterStatus === "Diproses" ? "selected" : ""}>Sedang Diproses</option>
          <option value="Selesai" ${this.state.historyFilterStatus === "Selesai" ? "selected" : ""}>Selesai</option>
          <option value="Dibatalkan" ${this.state.historyFilterStatus === "Dibatalkan" ? "selected" : ""}>Dibatalkan</option>
          <option value="Direfund" ${this.state.historyFilterStatus === "Direfund" ? "selected" : ""}>Direfund</option>
        </select>
      </div>

      <div style="display:flex; flex-direction:column; gap:12px;">
        ${
          filtered.length === 0
            ? `<div style="padding:30px; text-align:center; background:#161618; border-radius:12px; opacity:0.7;">Belum ada data transaksi yang sesuai filter.</div>`
            : filtered
                .map((t) => {
                  const payStatus = String(t["Status Pembayaran"] || "");
                  const orderStatus = String(t["Status Pesanan"] || "");
                  const isCanceled = orderStatus === "Dibatalkan" || payStatus === "Dibatalkan";
                  const isRefunded = orderStatus === "Direfund" || payStatus === "Direfund";
                  const isPaid = payStatus === "Lunas";
                  const isDone = orderStatus === "Selesai";
                  const isProcessing = orderStatus === "Diproses" && !isCanceled && !isRefunded;

                  const payBadgeBg = isCanceled || isRefunded
                    ? "rgba(239,68,68,0.16)"
                    : isPaid
                      ? "rgba(74,222,128,0.15)"
                      : "rgba(250,204,21,0.15)";
                  const payBadgeColor = isCanceled || isRefunded
                    ? "#f87171"
                    : isPaid
                      ? "#4ade80"
                      : "#facc15";

                  const orderBadgeBg = isCanceled || isRefunded
                    ? "rgba(239,68,68,0.16)"
                    : isDone
                      ? "rgba(96,165,250,0.15)"
                      : "rgba(212,175,55,0.15)";
                  const orderBadgeColor = isCanceled || isRefunded
                    ? "#f87171"
                    : isDone
                      ? "#60a5fa"
                      : "#d4af37";

                  return `
                  <div style="background:#161618; border:1px solid ${isCanceled || isRefunded ? "rgba(239,68,68,0.32)" : "rgba(255,255,255,0.08)"}; border-radius:12px; padding:16px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; padding-bottom:10px; border-bottom:1px solid rgba(255,255,255,0.07);">
                      <div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                          <strong style="color:#d4af37; font-size:0.98rem;">${t["Kode Struk"]}</strong>
                          <span style="padding:3px 9px; border-radius:6px; font-size:0.74rem; font-weight:700; background:${payBadgeBg}; color:${payBadgeColor};">${payStatus}</span>
                          <span style="padding:3px 9px; border-radius:6px; font-size:0.74rem; font-weight:700; background:${orderBadgeBg}; color:${orderBadgeColor};">${orderStatus}</span>
                          <span style="font-size:0.75rem; opacity:0.65;">• ${t["Sumber Order"]} ${t.isLocalOnly ? "(Antrean Lokal)" : "(GSheet)"}</span>
                        </div>
                        <div style="font-size:0.84rem; margin-top:4px;">
                          <b>${t["Nama Pelanggan"]}</b> • ${t["Tipe Pesanan"]}${t["Nomor Meja"] && t["Nomor Meja"] !== "-" ? ` (Meja ${t["Nomor Meja"]})` : ""} • <span style="opacity:0.7;">${t["Tanggal Waktu"]}</span>
                        </div>
                      </div>
                      <div style="text-align:right;">
                        <div style="font-size:1.05rem; font-weight:700; color:${isCanceled || isRefunded ? "#f87171" : "#d4af37"}; ${isCanceled || isRefunded ? "text-decoration:line-through;" : ""}">Rp ${Number(t["Total Bayar"]).toLocaleString("id-ID")}</div>
                        <div style="font-size:0.76rem; opacity:0.7;">Metode: ${t["Metode Bayar"]} • Kasir: ${t["Kasir"]}</div>
                      </div>
                    </div>

                    <div style="margin:10px 0; font-size:0.83rem; display:flex; flex-direction:column; gap:4px;">
                      ${(t.items || [])
                        .map(
                          (it) => `
                        <div style="display:flex; justify-content:space-between;">
                          <span>${it["Qty"]}x ${it["Nama Menu"]} ${it.addons && it.addons.length ? `<span style="color:#d4af37; font-size:0.76rem;">(+${it.addons.map((a) => a.namaAddon).join(", ")})</span>` : ""}</span>
                          <span style="opacity:0.85;">Rp ${Number(it["Total Item"]).toLocaleString("id-ID")}</span>
                        </div>
                      `
                        )
                        .join("")}
                    </div>

                    <div style="display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap; margin-top:10px; padding-top:10px; border-top:1px solid rgba(255,255,255,0.07);">
                      <button type="button" onclick='WikaraPOS.showReceiptModal(${JSON.stringify(t).replace(/'/g, "&#39;")}, false)'
                        style="padding:7px 12px; border-radius:8px; border:1px solid rgba(255,255,255,0.16); background:transparent; color:#e4e4e7; font-size:0.8rem; cursor:pointer;">Lihat Struk</button>
                      
                      ${
                        isProcessing && t.isLocalOnly
                          ? `
                        <button type="button" onclick="WikaraPOS.cancelLocalOrder('${t["Transaction ID"]}')"
                          style="padding:7px 12px; border-radius:8px; border:1px solid rgba(239,68,68,0.45); background:rgba(239,68,68,0.15); color:#f87171; font-weight:700; font-size:0.8rem; cursor:pointer;">✕ Batalkan Pesanan</button>
                        <button type="button" onclick="WikaraPOS.completeLocalOrder('${t["Transaction ID"]}', this)"
                          style="padding:7px 13px; border-radius:8px; border:none; background:#d4af37; color:#09090b; font-weight:700; font-size:0.8rem; cursor:pointer;">✓ Selesaikan Pesanan</button>
                      `
                          : ""
                      }

                      ${
                        isProcessing && !t.isLocalOnly
                          ? `
                        <button type="button" onclick="WikaraPOS.updateOrderStatus('${t["Transaction ID"]}', { statusPembayaran: 'Dibatalkan', statusPesanan: 'Dibatalkan' })"
                          style="padding:7px 12px; border-radius:8px; border:1px solid rgba(239,68,68,0.45); background:rgba(239,68,68,0.15); color:#f87171; font-weight:700; font-size:0.8rem; cursor:pointer;">✕ Batalkan Pesanan</button>
                        <button type="button" onclick="WikaraPOS.updateOrderStatus('${t["Transaction ID"]}', { statusPembayaran: 'Lunas', statusPesanan: 'Selesai' })"
                          style="padding:7px 13px; border-radius:8px; border:none; background:#d4af37; color:#09090b; font-weight:700; font-size:0.8rem; cursor:pointer;">✓ Selesaikan Pesanan</button>
                      `
                          : ""
                      }

                      ${
                        isDone && !isRefunded && !isCanceled
                          ? `
                        <button type="button" onclick="WikaraPOS.refundOrder('${t["Transaction ID"]}', this)"
                          style="padding:7px 13px; border-radius:8px; border:1px solid rgba(239,68,68,0.5); background:#dc2626; color:#ffffff; font-weight:700; font-size:0.8rem; cursor:pointer;">↺ Refund</button>
                      `
                          : ""
                      }
                    </div>
                  </div>
                `;
                })
                .join("")
        }
      </div>
    `;
  }
};