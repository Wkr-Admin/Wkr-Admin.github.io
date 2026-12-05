/**
 * WIKARA ADMIN - UI CONTROLLER & ROUTE GUARD
 * File: js/app.js
 */

(function () {
  const Data = window.WikaraData;

  const PAGE_TITLES = {
    dashboard: "Dashboard",
    "transaksi-baru": "Transaksi Baru",
    riwayat: "Riwayat Transaksi",
    menu: "Kelola Menu",
    laporan: "Laporan Pemasukan",
    pengaturan: "Pengaturan & Akun"
  };

  const loginScreen = document.getElementById("login-screen");
  const adminShell = document.getElementById("admin-shell");
  const loginForm = document.getElementById("login-form");
  const loginError = document.getElementById("login-error");
  const loginBtn = document.getElementById("login-submit-btn");
  const pageTitleEl = document.getElementById("page-title");
  const drawerBackdrop = document.getElementById("mobile-drawer-backdrop");

  let lockTimer = null;

  // --- Helper: Toast Notification ---
  function showToast(message, type = "info") {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className = `toast-item toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add("toast-hide");
      setTimeout(() => toast.remove(), 250);
    }, 3200);
  }

  // --- 1. Route Guard (Proteksi Halaman Ketat) ---
  function enforceAuthGuard(reasonMessage = "") {
    const authed = Data.isAuthenticated();

    if (!authed) {
      adminShell.hidden = true;
      loginScreen.hidden = false;

      if (window.location.hash) {
        history.replaceState(null, "", window.location.pathname);
      }

      if (reasonMessage) {
        loginError.textContent = reasonMessage;
        loginError.hidden = false;
      }

      checkLockoutCountdown();
      return false;
    }

    loginScreen.hidden = true;
    adminShell.hidden = false;
    syncSessionUI();
    return true;
  }

  function syncSessionUI() {
    const session = Data.getSession();
    const deviceId = window.getWikaraDeviceId();

    document.querySelectorAll("[data-device-id]").forEach((el) => {
      el.textContent = deviceId;
    });

    if (!session) return;

    document.querySelectorAll("[data-admin-name]").forEach((el) => {
      el.textContent = session.namaAdmin;
    });
    document.querySelectorAll("[data-admin-role]").forEach((el) => {
      el.textContent = session.role;
    });
    document.querySelectorAll("[data-admin-initial]").forEach((el) => {
      el.textContent = session.namaAdmin.charAt(0).toUpperCase();
    });
  }

  // --- 2. Countdown Kunci Login Jika Gagal 5x ---
  function checkLockoutCountdown() {
    if (lockTimer) clearInterval(lockTimer);

    const updateBtn = () => {
      const rem = Data.getRemainingLockSeconds();
      if (rem > 0) {
        loginBtn.disabled = true;
        loginBtn.textContent = `Terkunci (${rem}d)`;
        loginError.textContent = `Terlalu banyak percobaan gagal. Silakan tunggu ${rem} detik.`;
        loginError.hidden = false;
      } else {
        loginBtn.disabled = false;
        loginBtn.textContent = "Masuk ke Sistem";
        clearInterval(lockTimer);
      }
    };

    if (Data.getRemainingLockSeconds() > 0) {
      updateBtn();
      lockTimer = setInterval(updateBtn, 1000);
    }
  }

  // --- 3. Navigasi Halaman ---
  function navigateTo(route) {
    if (!enforceAuthGuard()) return;

    const targetRoute = PAGE_TITLES[route] ? route : "dashboard";

    document.querySelectorAll("[data-page]").forEach((sec) => {
      sec.hidden = sec.dataset.page !== targetRoute;
    });

    document.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.nav === targetRoute);
    });

    if (pageTitleEl) {
      pageTitleEl.textContent = PAGE_TITLES[targetRoute];
    }

    if (drawerBackdrop) {
      drawerBackdrop.hidden = true;
    }

    if (targetRoute === "dashboard" && typeof WikaraDashboard !== "undefined") {
      WikaraDashboard.init();
    }

    if (targetRoute === "pengaturan") {
      renderAdminTable();
    }

    if (targetRoute === "menu" && typeof WikaraMenuAdmin !== "undefined") {
      WikaraMenuAdmin.init();
    }

    if ((targetRoute === "transaksi-baru" || targetRoute === "pos") && typeof WikaraPOS !== "undefined") {
      WikaraPOS.initPOS();
    }

    if ((targetRoute === "riwayat" || targetRoute === "history") && typeof WikaraPOS !== "undefined") {
      WikaraPOS.initHistory();
    }

    if (targetRoute === "laporan" && typeof WikaraLaporan !== "undefined") {
      WikaraLaporan.init();
    }

    if (window.location.hash !== `#${targetRoute}`) {
      history.replaceState(null, "", `#${targetRoute}`);
    }
  }

  // --- 4. Form Login & Toggle Password ---
  const togglePassBtn = document.getElementById("toggle-password");
  const passInput = document.getElementById("login-password");
  if (togglePassBtn && passInput) {
    togglePassBtn.addEventListener("click", () => {
      const isHidden = passInput.type === "password";
      passInput.type = isHidden ? "text" : "password";
      togglePassBtn.textContent = isHidden ? "Sembunyi" : "Lihat";
    });
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      loginError.hidden = true;
      loginBtn.disabled = true;
      loginBtn.textContent = "Memverifikasi...";

      const username = document.getElementById("login-username").value;
      const password = document.getElementById("login-password").value;

      try {
        const res = await Data.login(username, password);
        if (!res.ok) {
          loginError.textContent = res.message;
          loginError.hidden = false;
          if (res.locked) checkLockoutCountdown();
          return;
        }

        loginForm.reset();
        if (passInput) passInput.type = "password";
        if (togglePassBtn) togglePassBtn.textContent = "Lihat";

        enforceAuthGuard();
        navigateTo("dashboard");
        showToast(`Selamat datang, ${res.session.namaAdmin}`, "success");
      } catch (err) {
        loginError.textContent = err.message || "Gagal terhubung ke server.";
        loginError.hidden = false;
      } finally {
        if (Data.getRemainingLockSeconds() === 0) {
          loginBtn.disabled = false;
          loginBtn.textContent = "Masuk ke Sistem";
        }
      }
    });
  }

  // --- 5. Logout ---
  document.querySelectorAll("[data-action='logout']").forEach((btn) => {
    btn.addEventListener("click", () => {
      Data.logout();
      if (drawerBackdrop) drawerBackdrop.hidden = true;
      enforceAuthGuard();
      showToast("Anda telah logout dari sistem.", "info");
    });
  });

  // --- 6. Mobile Drawer "Lainnya" ---
  const mobileMoreBtn = document.getElementById("mobile-more-btn");
  if (mobileMoreBtn && drawerBackdrop) {
    mobileMoreBtn.addEventListener("click", () => {
      drawerBackdrop.hidden = false;
    });

    drawerBackdrop.addEventListener("click", (e) => {
      if (e.target === drawerBackdrop) {
        drawerBackdrop.hidden = true;
      }
    });
  }

  // --- 7. Manajemen Akun Admin ---
  async function renderAdminTable() {
    const tbody = document.getElementById("admin-accounts-tbody");
    if (!tbody) return;

    const admins = await Data.getAdmins();
    const session = Data.getSession();
    const isOwner = session && session.role === "Owner";

    tbody.innerHTML = admins
      .map((adm) => {
        const isCurrent = session && session.adminId === adm.adminId;
        const badgeCls = adm.statusAkun === "Aktif" ? "badge-active" : "badge-inactive";

        let actionButtons = `<span class="text-muted-sm">Sesi Aktif</span>`;
        if (!isCurrent) {
          actionButtons = `
            <div class="action-group">
              <button type="button" class="btn btn-outline btn-sm" data-toggle-status="${adm.adminId}">
                ${adm.statusAkun === "Aktif" ? "Nonaktifkan" : "Aktifkan"}
              </button>
              ${
                isOwner
                  ? `<button type="button" class="btn btn-outline btn-sm" data-reset-pass="${adm.adminId}" data-reset-name="${adm.namaAdmin}">
                      Reset Pass
                     </button>`
                  : ""
              }
            </div>
          `;
        }

        return `
          <tr>
            <td data-label="Admin ID"><code>${adm.adminId}</code></td>
            <td data-label="Nama">${adm.namaAdmin} ${isCurrent ? "<strong>(Anda)</strong>" : ""}</td>
            <td data-label="Username"><code>${adm.username}</code></td>
            <td data-label="Role">${adm.role}</td>
            <td data-label="Status"><span class="badge ${badgeCls}">${adm.statusAkun}</span></td>
            <td data-label="Aksi">${actionButtons}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-toggle-status]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const res = await Data.toggleAdminStatus(btn.dataset.toggleStatus);
        showToast(res.message, res.ok ? "success" : "danger");
        if (res.ok) renderAdminTable();
      });
    });

    tbody.querySelectorAll("[data-reset-pass]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const targetName = btn.dataset.resetName;
        const newPass = prompt(`Masukkan password baru untuk ${targetName} (min. 6 karakter):`);
        if (newPass === null) return;

        const res = await Data.resetAdminPassword(btn.dataset.resetPass, newPass.trim());
        showToast(res.message, res.ok ? "success" : "danger");
      });
    });
  }

  const addAdminForm = document.getElementById("add-admin-form");
  if (addAdminForm) {
    addAdminForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const res = await Data.addAdmin({
        namaAdmin: document.getElementById("new-admin-name").value,
        username: document.getElementById("new-admin-username").value,
        password: document.getElementById("new-admin-password").value,
        role: document.getElementById("new-admin-role").value
      });
      showToast(res.message, res.ok ? "success" : "danger");
      if (res.ok) {
        addAdminForm.reset();
        renderAdminTable();
      }
    });
  }

  const changePassForm = document.getElementById("change-password-form");
  if (changePassForm) {
    changePassForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const res = await Data.changeOwnPassword(
        document.getElementById("old-password").value,
        document.getElementById("new-password").value
      );
      showToast(res.message, res.ok ? "success" : "danger");
      if (res.ok) changePassForm.reset();
    });
  }

  // --- 8. Listener Navigasi, Hash Protection & Auto-Expire Check ---
  document.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => navigateTo(btn.dataset.nav));
  });

  window.addEventListener("hashchange", () => {
    if (!enforceAuthGuard("Silakan login terlebih dahulu untuk mengakses halaman tersebut.")) return;
    const route = window.location.hash.replace("#", "");
    navigateTo(route || "dashboard");
  });

  window.addEventListener("wikara:session-expired", () => {
    enforceAuthGuard("Sesi login Anda telah berakhir. Silakan login kembali.");
  });

  // Cek masa berlaku sesi setiap 30 detik secara otomatis
  setInterval(() => {
    if (!adminShell.hidden && !Data.isAuthenticated()) {
      enforceAuthGuard("Masa aktif sesi shift telah berakhir. Silakan login ulang.");
    }
  }, 30000);

  document.addEventListener("DOMContentLoaded", () => {
    syncSessionUI();
    const requestedHash = window.location.hash.replace("#", "");

    if (enforceAuthGuard(requestedHash ? "Akses ditolak. Harap login terlebih dahulu." : "")) {
      navigateTo(requestedHash || "dashboard");
    }
  });
})();