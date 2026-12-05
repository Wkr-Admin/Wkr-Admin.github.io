/**
 * WIKARA ADMIN - SYSTEM CONFIGURATION
 * File: js/config.js
 */

window.WIKARA_CONFIG = {
  APP_NAME: "Wikara Caffe & Resto",
  VERSION: "1.1.0-auth",

  // Saklar Google Apps Script (tetap false dulu, ubah true saat GAS sudah siap)
  USE_GAS: true,
  GAS_WEB_APP_URL: "https://script.google.com/macros/s/AKfycbyU25DDZRmHKr6EKn3myC2Wgay8poxJ974gMbab2b5c68_0dNyzHZkkRJVzrOH3IPM/exec",

  STORAGE_KEYS: {
    SESSION: "wkr_admin_session_v1",       // sessionStorage (terhapus saat tab/browser ditutup)
    DEVICE_ID: "wkr_device_uuid_v1",       // localStorage (permanen per device untuk rule 1 draft)
    ADMINS_DB: "wkr_admins_local_v1",      // Simulasi tabel 'Admins' di Google Sheets
    LOGIN_LOCK: "wkr_login_lock_v1"        // Proteksi percobaan login gagal beruntun
  },

  AUTH_RULES: {
    SESSION_TIMEOUT_MINUTES: 480, // 8 jam (1 shift penuh)
    MAX_FAILED_ATTEMPTS: 5,       // Maksimal salah password beruntun
    LOCKOUT_SECONDS: 30           // Durasi kunci sementara (detik)
  }
};

window.getWikaraDeviceId = function () {
  const key = window.WIKARA_CONFIG.STORAGE_KEYS.DEVICE_ID;
  let deviceId = localStorage.getItem(key);

  if (!deviceId) {
    const uid =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID().split("-")[0].toUpperCase()
        : Math.random().toString(36).substring(2, 10).toUpperCase();
    deviceId = `DEV-${uid}`;
    localStorage.setItem(key, deviceId);
  }

  return deviceId;
};