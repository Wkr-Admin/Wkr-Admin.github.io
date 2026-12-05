/**
 * WIKARA ADMIN - AUTHENTICATION & ADMIN DATA LAYER
 * File: js/data.js
 */

window.WikaraData = (function () {
  const CFG = window.WIKARA_CONFIG;

  // --- Helper: SHA-256 Hashing ---
  async function hashPassword(plainText) {
    const encoder = new TextEncoder();
    const data = encoder.encode(String(plainText).trim());
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  // --- Helper: Bridge ke Google Apps Script (Siap pakai) ---
  async function callGAS(action, payload = {}) {
    if (!CFG.GAS_WEB_APP_URL) {
      throw new Error("GAS_WEB_APP_URL belum diisi di js/config.js");
    }

    const session = getSession();
    const bodyData = {
      action,
      deviceId: window.getWikaraDeviceId(),
      sessionToken: session ? session.token : null,
      ...payload
    };

    const response = await fetch(CFG.GAS_WEB_APP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8" // Anti CORS preflight GAS
      },
      body: JSON.stringify(bodyData)
    });

    if (!response.ok) {
      throw new Error(`Koneksi server gagal (${response.status})`);
    }

    const result = await response.json();

    // Jika server GAS menyatakan token sesi tidak valid / expired
    if (result.code === "UNAUTHORIZED") {
      logout();
      window.dispatchEvent(new CustomEvent("wikara:session-expired"));
    }

    return result;
  }

  // --- Helper: Rate Limit / Lockout Login ---
  function getLockState() {
    const raw = sessionStorage.getItem(CFG.STORAGE_KEYS.LOGIN_LOCK);
    if (!raw) return { attempts: 0, lockedUntil: 0 };
    try {
      return JSON.parse(raw);
    } catch (_) {
      return { attempts: 0, lockedUntil: 0 };
    }
  }

  function recordFailedAttempt() {
    const state = getLockState();
    state.attempts += 1;
    if (state.attempts >= CFG.AUTH_RULES.MAX_FAILED_ATTEMPTS) {
      state.lockedUntil = Date.now() + CFG.AUTH_RULES.LOCKOUT_SECONDS * 1000;
      state.attempts = 0;
    }
    sessionStorage.setItem(CFG.STORAGE_KEYS.LOGIN_LOCK, JSON.stringify(state));
    return state;
  }

  function clearLockState() {
    sessionStorage.removeItem(CFG.STORAGE_KEYS.LOGIN_LOCK);
  }

  function getRemainingLockSeconds() {
    const state = getLockState();
    if (!state.lockedUntil || Date.now() >= state.lockedUntil) return 0;
    return Math.ceil((state.lockedUntil - Date.now()) / 1000);
  }

  // --- Helper: Seed Tabel 'Admins' Lokal ---
  async function ensureSeedAdmins() {
    const key = CFG.STORAGE_KEYS.ADMINS_DB;
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);

    const defaultHash = await hashPassword("admin123");
    const initialAdmins = [
      {
        adminId: "ADM-001",
        username: "adminwkr",
        passwordHash: defaultHash,
        namaAdmin: "Mick (Owner)",
        role: "Owner",
        statusAkun: "Aktif"
      },
      {
        adminId: "ADM-002",
        username: "kasir1",
        passwordHash: defaultHash,
        namaAdmin: "Kasir Utama",
        role: "Kasir",
        statusAkun: "Aktif"
      }
    ];

    localStorage.setItem(key, JSON.stringify(initialAdmins));
    return initialAdmins;
  }

  // --- 1. Login ---
  async function login(username, password) {
    const waitSec = getRemainingLockSeconds();
    if (waitSec > 0) {
      return {
        ok: false,
        locked: true,
        waitSec,
        message: `Terlalu banyak percobaan gagal. Coba lagi dalam ${waitSec} detik.`
      };
    }

    const cleanUser = String(username || "").trim().toLowerCase();
    const cleanPass = String(password || "").trim();

    if (!cleanUser || !cleanPass) {
      return { ok: false, message: "Username dan password wajib diisi." };
    }

    const inputHash = await hashPassword(cleanPass);

    // Jalur GAS (aktif otomatis saat USE_GAS = true)
    if (CFG.USE_GAS) {
      const res = await callGAS("login", {
        username: cleanUser,
        passwordHash: inputHash
      });

      if (res.status === "success" && res.session) {
        clearLockState();
        sessionStorage.setItem(CFG.STORAGE_KEYS.SESSION, JSON.stringify(res.session));
        return { ok: true, session: res.session };
      }

      const lockInfo = recordFailedAttempt();
      const rem = getRemainingLockSeconds();
      return {
        ok: false,
        locked: rem > 0,
        waitSec: rem,
        message:
          rem > 0
            ? `Terlalu banyak percobaan gagal. Terkunci ${rem} detik.`
            : res.message || "Username atau password tidak cocok."
      };
    }

    // Jalur Lokal (Tahap 1)
    const admins = await ensureSeedAdmins();
    const userRecord = admins.find((a) => a.username.toLowerCase() === cleanUser);

    if (!userRecord) {
      recordFailedAttempt();
      const rem = getRemainingLockSeconds();
      return {
        ok: false,
        locked: rem > 0,
        waitSec: rem,
        message:
          rem > 0
            ? `Terlalu banyak percobaan gagal. Terkunci ${rem} detik.`
            : "Username tidak ditemukan di database."
      };
    }

    if (userRecord.statusAkun !== "Aktif") {
      return { ok: false, message: "Akun ini dinonaktifkan. Hubungi Owner." };
    }

    if (userRecord.passwordHash !== inputHash) {
      recordFailedAttempt();
      const rem = getRemainingLockSeconds();
      return {
        ok: false,
        locked: rem > 0,
        waitSec: rem,
        message:
          rem > 0
            ? `Terlalu banyak percobaan gagal. Terkunci ${rem} detik.`
            : "Password salah. Silakan periksa kembali."
      };
    }

    clearLockState();

    const session = {
      token: `SESS-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
      adminId: userRecord.adminId,
      username: userRecord.username,
      namaAdmin: userRecord.namaAdmin,
      role: userRecord.role,
      deviceId: window.getWikaraDeviceId(),
      loginAt: Date.now(),
      expiresAt: Date.now() + CFG.AUTH_RULES.SESSION_TIMEOUT_MINUTES * 60 * 1000
    };

    sessionStorage.setItem(CFG.STORAGE_KEYS.SESSION, JSON.stringify(session));
    return { ok: true, session };
  }

  // --- 2. Sesi & Logout ---
  function getSession() {
    const raw = sessionStorage.getItem(CFG.STORAGE_KEYS.SESSION);
    if (!raw) return null;

    try {
      const session = JSON.parse(raw);
      if (session.expiresAt && Date.now() > session.expiresAt) {
        logout();
        return null;
      }
      return session;
    } catch (_) {
      logout();
      return null;
    }
  }

  function isAuthenticated() {
    return getSession() !== null;
  }

  function logout() {
    if (CFG.USE_GAS && isAuthenticated()) {
      // Fire-and-forget hapus token sesi di server GAS saat logout
      callGAS("logout").catch(() => {});
    }
    sessionStorage.removeItem(CFG.STORAGE_KEYS.SESSION);
  }

  // --- 3. CRUD Akun Admin ---
  async function getAdmins() {
    if (!isAuthenticated()) throw new Error("Akses ditolak.");

    if (CFG.USE_GAS) {
      const res = await callGAS("getAdmins");
      if (res.status !== "success") throw new Error(res.message || "Gagal memuat admin.");
      return res.data;
    }

    const admins = await ensureSeedAdmins();
    return admins.map(({ passwordHash, ...safe }) => safe);
  }

  async function addAdmin({ namaAdmin, username, password, role }) {
    const session = getSession();
    if (!session) return { ok: false, message: "Sesi berakhir." };

    const cleanName = String(namaAdmin || "").trim();
    const cleanUser = String(username || "").trim().toLowerCase().replace(/\s+/g, "");
    const cleanPass = String(password || "").trim();

    if (!cleanName || !cleanUser || cleanPass.length < 6) {
      return {
        ok: false,
        message: "Nama, username, dan password (minimal 6 karakter) wajib diisi."
      };
    }

    const passwordHash = await hashPassword(cleanPass);

    if (CFG.USE_GAS) {
      const res = await callGAS("addAdmin", {
        namaAdmin: cleanName,
        username: cleanUser,
        passwordHash,
        role: role || "Kasir"
      });
      return { ok: res.status === "success", message: res.message };
    }

    const admins = await ensureSeedAdmins();
    if (admins.some((a) => a.username.toLowerCase() === cleanUser)) {
      return { ok: false, message: "Username sudah terdaftar." };
    }

    admins.push({
      adminId: `ADM-${String(admins.length + 1).padStart(3, "0")}`,
      username: cleanUser,
      passwordHash,
      namaAdmin: cleanName,
      role: role || "Kasir",
      statusAkun: "Aktif"
    });

    localStorage.setItem(CFG.STORAGE_KEYS.ADMINS_DB, JSON.stringify(admins));
    return { ok: true, message: `Akun ${cleanName} berhasil ditambahkan.` };
  }

  async function toggleAdminStatus(adminId) {
    const session = getSession();
    if (!session) return { ok: false, message: "Sesi berakhir." };
    if (session.adminId === adminId) {
      return { ok: false, message: "Tidak dapat menonaktifkan akun yang sedang dipakai." };
    }

    if (CFG.USE_GAS) {
      const res = await callGAS("toggleAdminStatus", { targetAdminId: adminId });
      return { ok: res.status === "success", message: res.message };
    }

    const admins = await ensureSeedAdmins();
    const target = admins.find((a) => a.adminId === adminId);
    if (!target) return { ok: false, message: "Akun tidak ditemukan." };

    target.statusAkun = target.statusAkun === "Aktif" ? "Nonaktif" : "Aktif";
    localStorage.setItem(CFG.STORAGE_KEYS.ADMINS_DB, JSON.stringify(admins));
    return { ok: true, message: `Status ${target.namaAdmin} diubah menjadi ${target.statusAkun}.` };
  }

  async function resetAdminPassword(targetAdminId, newPassword) {
    const session = getSession();
    if (!session) return { ok: false, message: "Sesi berakhir." };
    if (session.role !== "Owner") {
      return { ok: false, message: "Hanya Owner yang dapat mereset password akun lain." };
    }
    if (!newPassword || newPassword.length < 6) {
      return { ok: false, message: "Password baru minimal 6 karakter." };
    }

    const newHash = await hashPassword(newPassword);

    if (CFG.USE_GAS) {
      const res = await callGAS("resetAdminPassword", { targetAdminId, newHash });
      return { ok: res.status === "success", message: res.message };
    }

    const admins = await ensureSeedAdmins();
    const target = admins.find((a) => a.adminId === targetAdminId);
    if (!target) return { ok: false, message: "Akun tidak ditemukan." };

    target.passwordHash = newHash;
    localStorage.setItem(CFG.STORAGE_KEYS.ADMINS_DB, JSON.stringify(admins));
    return { ok: true, message: `Password ${target.namaAdmin} berhasil direset.` };
  }

  async function changeOwnPassword(oldPassword, newPassword) {
    const session = getSession();
    if (!session) return { ok: false, message: "Sesi berakhir." };
    if (!newPassword || newPassword.length < 6) {
      return { ok: false, message: "Password baru minimal 6 karakter." };
    }

    const oldHash = await hashPassword(oldPassword);
    const newHash = await hashPassword(newPassword);

    if (CFG.USE_GAS) {
      const res = await callGAS("changeOwnPassword", { oldHash, newHash });
      return { ok: res.status === "success", message: res.message };
    }

    const admins = await ensureSeedAdmins();
    const me = admins.find((a) => a.adminId === session.adminId);
    if (!me) return { ok: false, message: "Akun tidak ditemukan." };

    if (me.passwordHash !== oldHash) {
      return { ok: false, message: "Password lama tidak cocok." };
    }

    me.passwordHash = newHash;
    localStorage.setItem(CFG.STORAGE_KEYS.ADMINS_DB, JSON.stringify(admins));
    return { ok: true, message: "Password akun Anda berhasil diperbarui." };
  }

  return {
    callGAS,
    login,
    logout,
    getSession,
    isAuthenticated,
    getRemainingLockSeconds,
    getAdmins,
    addAdmin,
    toggleAdminStatus,
    resetAdminPassword,
    changeOwnPassword
  };
})();