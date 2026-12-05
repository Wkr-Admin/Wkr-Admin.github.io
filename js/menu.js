/**
 * WIKARA CAFFE & RESTO – MODUL KELOLA MENU, KATEGORI & ADD-ONS
 */
const WikaraMenuAdmin = {
  state: {
    categories: [],
    menus: [],
    addons: [],
    activeSubTab: "menus", // 'menus' | 'categories' | 'addons'
    filterCategory: "ALL",
    searchQuery: "",
    editingMenu: null,
    selectedImageBase64: null
  },

  async init() {
    await this.fetchCatalog();
    this.render();
  },

  async fetchCatalog() {
    const res = await WikaraData.callGAS("getMenuCatalog", {});
    if (res && res.status === "success") {
      this.state.categories = res.data.categories || [];
      this.state.menus = res.data.menus || [];
      this.state.addons = res.data.addons || [];
    }
  },

  // Kompres foto di browser (max 800px) sebelum dikirim ke Google Drive
  compressImage(file, maxWidth = 800, quality = 0.8) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (e) => {
        const img = new Image();
        img.src = e.target.result;
        img.onload = () => {
          const canvas = document.createElement("canvas");
          let w = img.width;
          let h = img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.onerror = reject;
      };
      reader.onerror = reject;
    });
  },

  async handleImageChange(input) {
    const file = input.files[0];
    if (!file) return;
    const preview = document.getElementById("menu-img-preview");
    try {
      const compressed = await this.compressImage(file);
      this.state.selectedImageBase64 = compressed;
      if (preview) {
        preview.src = compressed;
        preview.style.display = "block";
      }
    } catch (err) {
      alert("Gagal memproses gambar: " + err.message);
    }
  },

  openMenuModal(menuId = null) {
    this.state.selectedImageBase64 = null;
    this.state.editingMenu = menuId
      ? this.state.menus.find(m => m["Menu ID"] === menuId)
      : null;
    this.renderMenuModal();
  },

  closeMenuModal() {
    const modal = document.getElementById("wikara-menu-modal");
    if (modal) modal.remove();
  },

  async submitMenuForm(e) {
    e.preventDefault();
    const btn = document.getElementById("btn-save-menu");
    btn.disabled = true;
    btn.textContent = "Menyimpan & Upload...";

    const checkedAddons = Array.from(document.querySelectorAll("input[name='menu-addon-chk']:checked"))
      .map(el => el.value);

    const payload = {
      menuId: this.state.editingMenu ? this.state.editingMenu["Menu ID"] : "",
      namaMenu: document.getElementById("m-nama").value.trim(),
      categoryId: document.getElementById("m-kategori").value,
      harga: Number(document.getElementById("m-harga").value) || 0,
      stok: Number(document.getElementById("m-stok").value) || 0,
      status: document.getElementById("m-status").value,
      isBestSeller: document.getElementById("m-bestseller").checked ? "Ya" : "Tidak",
      deskripsi: document.getElementById("m-deskripsi").value.trim(),
      addonIds: checkedAddons,
      imageBase64: this.state.selectedImageBase64 || "",
      imageMimeType: "image/jpeg"
    };

    const res = await WikaraData.callGAS("saveMenu", payload);
    btn.disabled = false;
    btn.textContent = "Simpan Menu";

    if (res && res.status === "success") {
      this.closeMenuModal();
      await this.fetchCatalog();
      this.render();
    } else {
      alert(res?.message || "Gagal menyimpan menu.");
    }
  },

  async toggleBestSeller(menuId) {
    const res = await WikaraData.callGAS("toggleBestSeller", { menuId });
    if (res && res.status === "success") {
      await this.fetchCatalog();
      this.render();
    }
  },

  async deleteMenu(menuId, namaMenu) {
    if (!confirm(`Hapus menu "${namaMenu}" beserta fotonya di Google Drive?`)) return;
    const res = await WikaraData.callGAS("deleteMenu", { menuId });
    if (res && res.status === "success") {
      await this.fetchCatalog();
      this.render();
    } else {
      alert(res?.message || "Gagal menghapus menu.");
    }
  },

  async submitCategoryForm(e) {
    e.preventDefault();
    const namaKategori = document.getElementById("cat-nama").value.trim();
    const urutan = Number(document.getElementById("cat-urutan").value) || 1;
    if (!namaKategori) return;

    const res = await WikaraData.callGAS("saveCategory", { namaKategori, urutan });
    if (res && res.status === "success") {
      alert(res.message);
      await this.fetchCatalog();
      this.render();
    } else {
      alert(res?.message || "Gagal menambah kategori.");
    }
  },

  async deleteCategory(categoryId, namaKategori) {
    if (!confirm(`Hapus kategori "${namaKategori}"?`)) return;
    const res = await WikaraData.callGAS("deleteCategory", { categoryId });
    if (res && res.status === "success") {
      await this.fetchCatalog();
      this.render();
    } else {
      alert(res?.message || "Gagal menghapus kategori.");
    }
  },

  async submitAddonForm(e) {
    e.preventDefault();
    const namaAddon = document.getElementById("add-nama").value.trim();
    const hargaTambahan = Number(document.getElementById("add-harga").value) || 0;
    if (!namaAddon) return;

    const res = await WikaraData.callGAS("saveAddon", { namaAddon, hargaTambahan });
    if (res && res.status === "success") {
      await this.fetchCatalog();
      this.render();
    } else {
      alert(res?.message || "Gagal menambah add-on.");
    }
  },

  async deleteAddon(addonId, namaAddon) {
    if (!confirm(`Hapus add-on "${namaAddon}"?`)) return;
    const res = await WikaraData.callGAS("deleteAddon", { addonId });
    if (res && res.status === "success") {
      await this.fetchCatalog();
      this.render();
    }
  },

  // --- RENDER UI ---
  render() {
    const container = document.querySelector('[data-page="menu"]');
    if (!container) return;

    container.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:20px;">
        <div>
          <h2 style="margin:0; color:var(--gold, #d4af37);">Katalog Menu & Add-ons</h2>
          <p style="margin:4px 0 0; font-size:0.85rem; opacity:0.75;">Kelola daftar menu, foto otomatis tersimpan per folder kategori di Google Drive</p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn ${this.state.activeSubTab === 'menus' ? 'btn-primary' : 'btn-outline'}"
            onclick="WikaraMenuAdmin.state.activeSubTab='menus'; WikaraMenuAdmin.render();">Daftar Menu (${this.state.menus.length})</button>
          <button class="btn ${this.state.activeSubTab === 'categories' ? 'btn-primary' : 'btn-outline'}"
            onclick="WikaraMenuAdmin.state.activeSubTab='categories'; WikaraMenuAdmin.render();">Kategori (${this.state.categories.length})</button>
          <button class="btn ${this.state.activeSubTab === 'addons' ? 'btn-primary' : 'btn-outline'}"
            onclick="WikaraMenuAdmin.state.activeSubTab='addons'; WikaraMenuAdmin.render();">Add-ons (${this.state.addons.length})</button>
        </div>
      </div>

      ${this.state.activeSubTab === "menus" ? this.renderMenusTab() : ""}
      ${this.state.activeSubTab === "categories" ? this.renderCategoriesTab() : ""}
      ${this.state.activeSubTab === "addons" ? this.renderAddonsTab() : ""}
    `;
  },

  renderMenusTab() {
    const catMap = {};
    this.state.categories.forEach(c => catMap[c["Category ID"]] = c["Nama Kategori"]);

    const filtered = this.state.menus.filter(m => {
      const matchCat = this.state.filterCategory === "ALL" || m["Category ID"] === this.state.filterCategory;
      const matchSearch = m["Nama Menu"].toLowerCase().includes(this.state.searchQuery.toLowerCase());
      return matchCat && matchSearch;
    });

    return `
      <div class="card" style="padding:16px; margin-bottom:16px;">
        <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
          <input type="text" placeholder="Cari nama menu..." value="${this.state.searchQuery}"
            oninput="WikaraMenuAdmin.state.searchQuery=this.value; WikaraMenuAdmin.render();"
            style="flex:1; min-width:200px; padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:rgba(0,0,0,0.25); color:#fff;">
          <select onchange="WikaraMenuAdmin.state.filterCategory=this.value; WikaraMenuAdmin.render();"
            style="padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#1a1a1a; color:#fff;">
            <option value="ALL" ${this.state.filterCategory === "ALL" ? "selected" : ""}>Semua Kategori</option>
            ${this.state.categories.map(c => `
              <option value="${c["Category ID"]}" ${this.state.filterCategory === c["Category ID"] ? "selected" : ""}>${c["Nama Kategori"]}</option>
            `).join("")}
          </select>
          <button class="btn btn-primary" onclick="WikaraMenuAdmin.openMenuModal()">+ Tambah Menu</button>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(270px, 1fr)); gap:16px;">
        ${filtered.map(m => {
          const isBS = m["Is Best Seller"] === "Ya";
          const imgSrc = m["Gambar URL"] || "https://placehold.co/400x260/1f1f1f/d4af37?text=Wikara+Menu";
          return `
            <div class="card" style="overflow:hidden; display:flex; flex-direction:column; border:1px solid ${isBS ? 'rgba(212,175,55,0.5)' : 'rgba(255,255,255,0.08)'};">
              <div style="position:relative; height:160px; background:#141414;">
                <img src="${imgSrc}" alt="${m["Nama Menu"]}" style="width:100%; height:100%; object-fit:cover;">
                <span style="position:absolute; top:10px; left:10px; background:rgba(0,0,0,0.75); padding:4px 8px; border-radius:6px; font-size:0.75rem;">
                  ${catMap[m["Category ID"]] || "-"}
                </span>
                ${isBS ? `<span style="position:absolute; top:10px; right:10px; background:#d4af37; color:#000; font-weight:700; padding:4px 8px; border-radius:6px; font-size:0.75rem;">★ Best Seller</span>` : ""}
              </div>
              <div style="padding:14px; flex:1; display:flex; flex-direction:column; gap:8px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                  <strong style="font-size:1rem;">${m["Nama Menu"]}</strong>
                  <span style="color:#d4af37; font-weight:700; white-space:nowrap;">Rp ${Number(m["Harga"]).toLocaleString("id-ID")}</span>
                </div>
                <p style="margin:0; font-size:0.8rem; opacity:0.7; line-height:1.4;">${m["Deskripsi"] || "Tidak ada deskripsi."}</p>
                <div style="display:flex; justify-content:space-between; font-size:0.78rem; opacity:0.8; margin-top:auto; padding-top:8px; border-top:1px solid rgba(255,255,255,0.08);">
                  <span>Stok: <b>${m["Stok"]}</b> (${m["Status"]})</span>
                  <span>Terjual: <b>${m["Total Terjual"] || 0}</b></span>
                </div>
                <div style="display:flex; gap:6px; margin-top:6px;">
                  <button class="btn btn-sm btn-outline" style="flex:1;" onclick="WikaraMenuAdmin.openMenuModal('${m["Menu ID"]}')">Edit</button>
                  <button class="btn btn-sm ${isBS ? 'btn-primary' : 'btn-outline'}" title="Toggle Best Seller"
                    onclick="WikaraMenuAdmin.toggleBestSeller('${m["Menu ID"]}')">★</button>
                  <button class="btn btn-sm btn-outline" style="color:#ff6b6b;"
                    onclick="WikaraMenuAdmin.deleteMenu('${m["Menu ID"]}', '${m["Nama Menu"].replace(/'/g, "")}')">Hapus</button>
                </div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  },

  renderCategoriesTab() {
    return `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:16px;">
        <div class="card" style="padding:16px;">
          <h3 style="margin-top:0;">+ Tambah Kategori Baru</h3>
          <p style="font-size:0.8rem; opacity:0.75;">Otomatis membuat sub-folder baru di dalam folder Google Drive <b>Wikara_Menu_Images</b>.</p>
          <form onsubmit="WikaraMenuAdmin.submitCategoryForm(event)" style="display:flex; flex-direction:column; gap:10px;">
            <input id="cat-nama" type="text" placeholder="Nama Kategori (misal: Dimsum)" required
              style="padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:rgba(0,0,0,0.25); color:#fff;">
            <input id="cat-urutan" type="number" placeholder="Urutan Tampil (1, 2, 3...)" value="${this.state.categories.length + 1}"
              style="padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:rgba(0,0,0,0.25); color:#fff;">
            <button type="submit" class="btn btn-primary">Simpan Kategori</button>
          </form>
        </div>

        <div class="card" style="padding:16px;">
          <h3 style="margin-top:0;">Daftar Kategori Aktif</h3>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${this.state.categories.map(c => `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; border-radius:8px; background:rgba(255,255,255,0.04);">
                <div>
                  <strong>${c["Nama Kategori"]}</strong>
                  <div style="font-size:0.75rem; opacity:0.7;">ID: ${c["Category ID"]} • Urutan: ${c["Urutan"]}</div>
                </div>
                <button class="btn btn-sm btn-outline" style="color:#ff6b6b;"
                  onclick="WikaraMenuAdmin.deleteCategory('${c["Category ID"]}', '${c["Nama Kategori"]}')">Hapus</button>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  },

  renderAddonsTab() {
    return `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:16px;">
        <div class="card" style="padding:16px;">
          <h3 style="margin-top:0;">+ Tambah Add-on / Topping</h3>
          <form onsubmit="WikaraMenuAdmin.submitAddonForm(event)" style="display:flex; flex-direction:column; gap:10px;">
            <input id="add-nama" type="text" placeholder="Nama Add-on (misal: Extra Chili Oil)" required
              style="padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:rgba(0,0,0,0.25); color:#fff;">
            <input id="add-harga" type="number" placeholder="Harga Tambahan (0 jika gratis)" min="0" required
              style="padding:10px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:rgba(0,0,0,0.25); color:#fff;">
            <button type="submit" class="btn btn-primary">Simpan Add-on</button>
          </form>
        </div>

        <div class="card" style="padding:16px;">
          <h3 style="margin-top:0;">Daftar Add-ons</h3>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${this.state.addons.map(a => `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; border-radius:8px; background:rgba(255,255,255,0.04);">
                <div>
                  <strong>${a["Nama Addon"]}</strong>
                  <div style="font-size:0.75rem; color:#d4af37;">+ Rp ${Number(a["Harga Tambahan"]).toLocaleString("id-ID")}</div>
                </div>
                <button class="btn btn-sm btn-outline" style="color:#ff6b6b;"
                  onclick="WikaraMenuAdmin.deleteAddon('${a["Addon ID"]}', '${a["Nama Addon"]}')">Hapus</button>
              </div>
            `).join("")}
          </div>
        </div>
      </div>
    `;
  },

  renderMenuModal() {
    this.closeMenuModal();
    const m = this.state.editingMenu;
    const selectedAddons = m ? m.addonIds || [] : [];

    const inputStyle =
      "width:100%; box-sizing:border-box; padding:10px 12px; border-radius:8px; border:1px solid rgba(255,255,255,0.14); background:#0e0e10; color:#f5f5f5; font-size:0.9rem; outline:none;";
    const labelStyle =
      "display:block; font-size:0.78rem; color:#a1a1aa; margin-bottom:5px; font-weight:500;";
    const chkStyle =
      "width:17px !important; height:17px !important; min-width:17px; margin:0; accent-color:#d4af37; cursor:pointer;";

    const modalHtml = `
      <div id="wikara-menu-modal" onclick="if(event.target===this) WikaraMenuAdmin.closeMenuModal()"
        style="position:fixed; inset:0; background:rgba(0,0,0,0.82); backdrop-filter:blur(4px); z-index:9999; display:flex; align-items:center; justify-content:center; padding:16px;">
        <div style="width:100%; max-width:500px; background:#161618; border:1px solid rgba(212,175,55,0.28); border-radius:14px; padding:22px; max-height:88vh; overflow-y:auto; box-shadow:0 20px 50px rgba(0,0,0,0.75); color:#f5f5f5;">
          
          <div style="display:flex; justify-content:space-between; align-items:center; padding-bottom:12px; margin-bottom:16px; border-bottom:1px solid rgba(255,255,255,0.08);">
            <h3 style="margin:0; font-size:1.1rem; color:#d4af37;">${m ? "Edit Menu" : "Tambah Menu Baru"}</h3>
            <button type="button" onclick="WikaraMenuAdmin.closeMenuModal()"
              style="width:32px; height:32px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:#222226; color:#fff; cursor:pointer; font-size:1rem; display:flex; align-items:center; justify-content:center;">✕</button>
          </div>

          <form onsubmit="WikaraMenuAdmin.submitMenuForm(event)" style="display:flex; flex-direction:column; gap:14px;">
            
            <div>
              <label style="${labelStyle}">Foto Menu (Otomatis masuk folder kategori di Google Drive)</label>
              <input type="file" accept="image/*" onchange="WikaraMenuAdmin.handleImageChange(this)"
                style="${inputStyle} padding:8px;">
              <img id="menu-img-preview" src="${m && m["Gambar URL"] ? m["Gambar URL"] : ""}"
                style="margin-top:10px; width:100%; max-height:160px; object-fit:cover; border-radius:8px; border:1px solid rgba(255,255,255,0.1); display:${m && m["Gambar URL"] ? "block" : "none"};">
            </div>

            <div>
              <label style="${labelStyle}">Nama Menu</label>
              <input id="m-nama" type="text" placeholder="Contoh: Dimsum Ayam Udang" value="${m ? m["Nama Menu"] : ""}" required style="${inputStyle}">
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div>
                <label style="${labelStyle}">Kategori</label>
                <select id="m-kategori" required style="${inputStyle}">
                  ${this.state.categories
                    .map(
                      (c) => `
                    <option value="${c["Category ID"]}" ${m && m["Category ID"] === c["Category ID"] ? "selected" : ""}>${c["Nama Kategori"]}</option>
                  `
                    )
                    .join("")}
                </select>
              </div>

              <div>
                <label style="${labelStyle}">Status Ketersediaan</label>
                <select id="m-status" style="${inputStyle}">
                  <option value="Tersedia" ${!m || m["Status"] === "Tersedia" ? "selected" : ""}>Tersedia</option>
                  <option value="Habis" ${m && m["Status"] === "Habis" ? "selected" : ""}>Habis</option>
                </select>
              </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div>
                <label style="${labelStyle}">Harga (Rp)</label>
                <input id="m-harga" type="number" placeholder="22000" value="${m ? m["Harga"] : ""}" min="0" required style="${inputStyle}">
              </div>
              <div>
                <label style="${labelStyle}">Stok</label>
                <input id="m-stok" type="number" placeholder="50" value="${m ? m["Stok"] : 50}" min="0" required style="${inputStyle}">
              </div>
            </div>

            <label style="display:flex; align-items:center; gap:10px; padding:10px 12px; border-radius:8px; background:rgba(212,175,55,0.08); border:1px solid rgba(212,175,55,0.25); cursor:pointer; font-size:0.88rem;">
              <input id="m-bestseller" type="checkbox" style="${chkStyle}" ${m && m["Is Best Seller"] === "Ya" ? "checked" : ""}>
              <span>★ Tandai sebagai <b style="color:#d4af37;">Best Seller</b> (tampil paling atas)</span>
            </label>

            <div>
              <label style="${labelStyle}">Deskripsi Singkat</label>
              <textarea id="m-deskripsi" rows="2" placeholder="Deskripsi menu..." style="${inputStyle} resize:vertical;">${m ? m["Deskripsi"] : ""}</textarea>
            </div>

            <div>
              <label style="${labelStyle}">Pilih Add-ons / Topping yang Tersedia:</label>
              <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(180px, 1fr)); gap:8px;">
                ${this.state.addons
                  .map(
                    (a) => `
                  <label style="display:flex; align-items:center; gap:8px; padding:8px 10px; border-radius:8px; background:#0e0e10; border:1px solid rgba(255,255,255,0.1); font-size:0.82rem; cursor:pointer;">
                    <input type="checkbox" name="menu-addon-chk" value="${a["Addon ID"]}" style="${chkStyle}" ${selectedAddons.includes(a["Addon ID"]) ? "checked" : ""}>
                    <span style="line-height:1.25;">${a["Nama Addon"]}</span>
                  </label>
                `
                  )
                  .join("")}
              </div>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:6px; padding-top:14px; border-top:1px solid rgba(255,255,255,0.08);">
              <button type="button" onclick="WikaraMenuAdmin.closeMenuModal()"
                style="padding:10px 16px; border-radius:8px; border:1px solid rgba(255,255,255,0.15); background:transparent; color:#d4d4d8; cursor:pointer; font-weight:600;">Batal</button>
              <button id="btn-save-menu" type="submit"
                style="padding:10px 18px; border-radius:8px; border:none; background:#d4af37; color:#09090b; cursor:pointer; font-weight:700;">Simpan Menu</button>
            </div>
          </form>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML("beforeend", modalHtml);
  }
};