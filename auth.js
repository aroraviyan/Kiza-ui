// ==========================================================
// KIZA v13.0.0 — EMERALD EDITION
// Auth, Forgot Password OTP (Registered Emails Only), KIZA Accent & Density Studio,
// Customizable Idle Lock Timer, Active Devices & Login Audit Filters + CSV/PDF Export
// ==========================================================
const SERVER_URL = "https://kiza-brain.onrender.com";
const WS_URL = "wss://kiza-brain.onrender.com/api/ws";
const KIZA_CLIENT_VERSION = "v13.0.0";
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
const OWNER_EMAILS_CLIENT = new Set(["viyanarora@gmail.com"]);

// Preserve raw fetch before wrapping with X-KIZA-Token auto-injector
window.__kizaRawFetch = window.fetch.bind(window);
window.__kizaPageGateToken = window.__kizaPageGateToken || "";

// ==========================================================
// 1. GLOBAL SHARED STATE (USED BY auth.js, studio.js & app.js)
// ==========================================================
let currentUser = "Guest";
let currentDBUser = "guest";
let currentRole = "LOCKED";
let currentRankNum = 5;
let currentSessionId = generateSessionId();
let currentSessionSig = "";
let currentTokenVersion = 1;
let currentHasFaceEmbedding = false;
let currentRequireFaceOnLogin = false;

let isPinLocked = false;
let pinGateMode = "unlock";
let pendingFaceChallengeToken = "";
let lastLoginTimestamp = 0;
let alertIndex = 0;

let ws = null;
let wsConnected = false;
let wsLastPingSent = 0;
let wsPingTimer = null;

let currentNotifFilter = "all";
let cachedOperatives = [];
let cachedThreatLogs = [];
let currentArchiveExportData = [];
let cachedLoginAuditRows = [];

let isCameraActive = false;
let cameraReady = false;
let activeStream = null;
let videoDevices = [];
let audioInputDevices = [];
let preferredCamId = localStorage.getItem('kiza_pref_cam_id') || "";
let preferredMicId = localStorage.getItem('kiza_pref_mic_id') || "";
let currentCamIndex = 0;

let attachedImageBase64 = null;
let attachedImageName = "";
let attachedImageExtractedContext = "";
let attachedFilesQueue = []; // Multi-File Cross-Document Workspace (up to 5 files)
let isScanningAttachment = false;
let attachmentScanPromise = null;
let lastAttachedFileTopic = "";
let lastUploadedDocumentContext = "";

let cachedLat = null;
let cachedLon = null;
let cachedClientCityName = "";
let cachedClientWeatherSummary = "";
let cachedClientGPS = null;
let cachedClientCountryCode = null;
let cachedClientCountryName = null;

let lastUserPromptSent = "";
let isChatActive = false;

// Auth UI mode state
let currentAuthMode = "login"; // "login" | "signup" | "forgot"
let signupOtpCooldownTimer = null;
let forgotOtpCooldownTimer = null;
let pendingSignupPayload = null;
let pendingForgotEmail = "";

// ==========================================================
// 2. SAFE STORAGE, ESCAPING & DEVICE ID HELPERS
// ==========================================================
function safeSetItem(key, val) {
    try { localStorage.setItem(key, val); } catch (e) {}
}

function safeGetJSON(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        return fallback;
    }
}

function escapeHtml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function generateSessionId() {
    return "sess_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

const CURRENT_DEVICE_ID = (() => {
    let id = localStorage.getItem('kiza_device_id');
    if (!id) {
        id = "dev_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 10);
        safeSetItem('kiza_device_id', id);
    }
    return id;
})();

function getDeviceFriendlyName() {
    const ua = navigator.userAgent || "";
    const os = /Windows/i.test(ua) ? "Windows" : (/Android/i.test(ua) ? "Android" : (/iPhone|iPad/i.test(ua) ? "iOS" : (/Mac/i.test(ua) ? "macOS" : "Linux")));
    const br = /Edg/i.test(ua) ? "Edge" : (/Chrome/i.test(ua) ? "Chrome" : (/Firefox/i.test(ua) ? "Firefox" : (/Safari/i.test(ua) ? "Safari" : "Browser")));
    return `${os} • ${br}`;
}

// Intercept fetch to automatically attach X-KIZA-Token to SERVER_URL calls
window.fetch = async function(input, init = {}) {
    const urlStr = typeof input === "string" ? input : (input?.url || "");
    const nextInit = { ...init };
    if (urlStr.startsWith(SERVER_URL)) {
        const hdrs = new Headers(nextInit.headers || {});
        if (currentSessionSig && !hdrs.has("X-KIZA-Token")) {
            hdrs.set("X-KIZA-Token", currentSessionSig);
        }
        nextInit.headers = hdrs;
    }
    const resp = await window.__kizaRawFetch(input, nextInit);
    if (urlStr.startsWith(SERVER_URL) && resp.status === 401 && currentUser !== "Guest") {
        setTimeout(() => { if (typeof forceLogout === "function") forceLogout(); }, 150);
    }
    return resp;
};

// ==========================================================
// 3. KIZA ACCENT & DENSITY STUDIO (SAVED PER USER)
// ==========================================================
const KIZA_ACCENT_PRESETS = {
    "kiza-emerald": {
        name: "KIZA Emerald",
        accent: "#10b981",
        accent2: "#34d399",
        softGlow: "rgba(16, 185, 129, 0.22)",
        bgDark: "#04110b",
        cardDark: "rgba(7, 25, 17, 0.92)",
        borderDark: "rgba(52, 211, 153, 0.25)"
    },
    "kiza-obsidian": {
        name: "KIZA Midnight Obsidian",
        accent: "#cbd5e1",
        accent2: "#94a3b8",
        softGlow: "rgba(148, 163, 184, 0.18)",
        bgDark: "#06070a",
        cardDark: "rgba(16, 18, 24, 0.94)",
        borderDark: "rgba(148, 163, 184, 0.24)"
    },
    "kiza-solar": {
        name: "KIZA Solar Gold",
        accent: "#f59e0b",
        accent2: "#fbbf24",
        softGlow: "rgba(245, 158, 11, 0.22)",
        bgDark: "#120c04",
        cardDark: "rgba(28, 19, 8, 0.92)",
        borderDark: "rgba(251, 191, 36, 0.26)"
    },
    "kiza-violet": {
        name: "KIZA Cyber Violet",
        accent: "#a855f7",
        accent2: "#c084fc",
        softGlow: "rgba(168, 85, 247, 0.24)",
        bgDark: "#0c0517",
        cardDark: "rgba(22, 11, 40, 0.92)",
        borderDark: "rgba(192, 132, 252, 0.28)"
    }
};

function getSettingsStorageKey(dbUser = currentDBUser) {
    const scope = (dbUser && dbUser !== "guest" && dbUser !== "undefined") ? String(dbUser).toLowerCase() : "default";
    return `kiza_settings_${scope}`;
}

const DEFAULT_USER_SETTINGS = {
    theme: "dark",
    accentPreset: "kiza-emerald",
    density: "comfortable",       // "comfortable" | "compact"
    fontSize: "normal",           // "small" | "normal" | "large"
    voiceDefault: "off",
    showNotifs: "on",
    sfx: "on",
    idleLockMinutes: "15",        // "5" | "15" | "30" | "60" | "off"
    speedMode: "balanced"         // "fast" | "balanced" | "deep"
};

let userSettings = {
    ...DEFAULT_USER_SETTINGS,
    ...safeGetJSON('kiza_settings', {})
};

function loadUserScopedSettings(dbUser = currentDBUser) {
    const scoped = safeGetJSON(getSettingsStorageKey(dbUser), null);
    const base = safeGetJSON('kiza_settings', {});
    userSettings = { ...DEFAULT_USER_SETTINGS, ...base, ...(scoped || {}) };
    if (!KIZA_ACCENT_PRESETS[userSettings.accentPreset]) userSettings.accentPreset = "kiza-emerald";
    applySettings();
}

function persistUserSettings() {
    safeSetItem('kiza_settings', JSON.stringify(userSettings));
    if (currentDBUser && currentDBUser !== "guest") {
        safeSetItem(getSettingsStorageKey(currentDBUser), JSON.stringify(userSettings));
    }
}

function applySettings() {
    const presetKey = KIZA_ACCENT_PRESETS[userSettings.accentPreset] ? userSettings.accentPreset : "kiza-emerald";
    const preset = KIZA_ACCENT_PRESETS[presetKey];
    const isLight = userSettings.theme === "light";
    const root = document.documentElement;

    document.body.classList.toggle("light-mode", isLight);
    document.body.classList.toggle("density-compact", userSettings.density === "compact");
    document.body.setAttribute("data-kiza-accent", presetKey);
    document.body.setAttribute("data-kiza-fontsize", userSettings.fontSize || "normal");

    root.style.setProperty("--accent-primary", preset.accent);
    root.style.setProperty("--accent-secondary", preset.accent2);
    root.style.setProperty("--accent-glow", preset.softGlow);

    if (!isLight) {
        root.style.setProperty("--bg-main", preset.bgDark);
        root.style.setProperty("--card-bg", preset.cardDark);
        root.style.setProperty("--card-border", preset.borderDark);
    } else {
        root.style.removeProperty("--bg-main");
        root.style.removeProperty("--card-bg");
        root.style.removeProperty("--card-border");
    }

    const fontMap = { small: "12.5px", normal: "14px", large: "15.5px" };
    root.style.setProperty("--chat-font-size", fontMap[userSettings.fontSize] || "14px");

    const syncVal = (id, val) => { const el = document.getElementById(id); if (el && val !== undefined) el.value = String(val); };
    syncVal("themeSelect", userSettings.theme);
    syncVal("accentPresetSelect", presetKey);
    syncVal("densitySelect", userSettings.density || "comfortable");
    syncVal("fontSizeSelect", userSettings.fontSize || "normal");
    syncVal("voiceDefaultSelect", userSettings.voiceDefault || "off");
    syncVal("showNotifsSelect", userSettings.showNotifs || "on");
    syncVal("idleLockSelect", userSettings.idleLockMinutes || "15");
    syncVal("speedModeSelect", userSettings.speedMode || "balanced");

    document.querySelectorAll(".accent-swatch-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.getAttribute("data-preset") === presetKey);
    });

    resetIdleAutoLockTimer();
}

function selectKizaAccentPreset(presetKey) {
    if (!KIZA_ACCENT_PRESETS[presetKey]) return;
    userSettings.accentPreset = presetKey;
    persistUserSettings();
    applySettings();
}

function openSettings() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    if (typeof toggleMobileSidebar === "function") toggleMobileSidebar(false);
    applySettings();
    const modal = document.getElementById('settingsModal');
    if (modal) modal.style.display = "flex";
    if (typeof refreshHardwareDeviceDropdowns === "function") refreshHardwareDeviceDropdowns();
    refreshDevicesList();
    syncBiometricSettingsUI();
}

function closeSettings() {
    const modal = document.getElementById('settingsModal');
    if (modal) modal.style.display = "none";
}

function saveSettings() {
    const readVal = (id, fallback) => { const el = document.getElementById(id); return el ? el.value : fallback; };
    userSettings.theme = readVal("themeSelect", userSettings.theme);
    userSettings.accentPreset = readVal("accentPresetSelect", userSettings.accentPreset);
    userSettings.density = readVal("densitySelect", userSettings.density);
    userSettings.fontSize = readVal("fontSizeSelect", userSettings.fontSize);
    userSettings.voiceDefault = readVal("voiceDefaultSelect", userSettings.voiceDefault);
    userSettings.showNotifs = readVal("showNotifsSelect", userSettings.showNotifs);
    userSettings.idleLockMinutes = readVal("idleLockSelect", userSettings.idleLockMinutes);
    persistUserSettings();
    applySettings();
    if (typeof showNotification === "function") {
        const presetLabel = KIZA_ACCENT_PRESETS[userSettings.accentPreset]?.name || "KIZA Emerald";
        const idleTxt = userSettings.idleLockMinutes === 'off' ? 'Off' : `${userSettings.idleLockMinutes}m`;
        showNotification("Preferences Saved", `${presetLabel} • ${userSettings.density} • Idle Lock: ${idleTxt}`, false, { skipStore: true });
    }
}

// ==========================================================
// 4. CUSTOMIZABLE IDLE AUTO-LOCK TIMER (5m / 15m / 30m / 60m / OFF)
// ==========================================================
let idleAutoLockTimer = null;

function resetIdleAutoLockTimer() {
    if (idleAutoLockTimer) {
        clearTimeout(idleAutoLockTimer);
        idleAutoLockTimer = null;
    }
    if (!currentUser || currentUser === "Guest" || isPinLocked) return;
    const rawMin = String(userSettings.idleLockMinutes || "15").toLowerCase();
    if (rawMin === "off" || rawMin === "0") return;
    const mins = Math.max(1, parseInt(rawMin, 10) || 15);
    idleAutoLockTimer = setTimeout(() => {
        if (currentUser && currentUser !== "Guest" && !isPinLocked) {
            openPinGate("unlock", `🔒 Auto-locked after ${mins} min of inactivity. Enter Backup PIN to resume.`);
        }
    }, mins * 60 * 1000);
}

["mousemove", "keydown", "mousedown", "touchstart"].forEach((evName) => {
    window.addEventListener(evName, () => resetIdleAutoLockTimer(), { passive: true });
});

// ==========================================================
// 5. IDENTITY, ROLE & STORAGE KEY HELPERS
// ==========================================================
function isMasterOwnerUser(name) {
    const low = String(name || "").trim().toLowerCase();
    return low === "viyan_arora_owner" || OWNER_EMAILS_CLIENT.has(low);
}

function resolveDBUser(name) {
    const low = String(name || "").trim().toLowerCase();
    if (!low) return "guest";
    if (isMasterOwnerUser(low)) return "viyan_arora_owner";
    return low.replace(" (master owner)", "").replace(" (owner)", "").trim();
}

function cleanDisplayNameOnly(name) {
    return String(name || "User").replace(/\s*\((?:MASTER\s+OWNER|OWNER|ADMIN|MODERATOR|MOD|USER)\)\s*/gi, "").trim() || "User";
}

function computeRankNumber(roleStr, userHint = "") {
    if (isMasterOwnerUser(userHint)) return 1;
    const r = String(roleStr || "USER").toUpperCase();
    if (r.includes("MASTER")) return isMasterOwnerUser(userHint) ? 1 : 5;
    if (r.includes("OWNER")) return 2;
    if (r.includes("MOD")) return 3;
    if (r.includes("ADMIN")) return 4;
    return 5;
}

function formatCleanRole(roleStr, userHint = "") {
    if (isMasterOwnerUser(userHint)) return "MASTER OWNER";
    const r = String(roleStr || "USER").toUpperCase().split("/")[0].trim();
    if (r.includes("MASTER")) return "USER";
    if (r === "OPERATIVE") return "USER";
    return r || "USER";
}

function getSessionSigStorageKey(dbUser) { return `kiza_sig_${String(dbUser || "guest").toLowerCase()}`; }
function getTokenVerStorageKey(dbUser) { return `kiza_tokver_${String(dbUser || "guest").toLowerCase()}`; }

function applyRoleUI(roleStr) {
    currentRole = formatCleanRole(roleStr, currentDBUser);
    currentRankNum = computeRankNumber(currentRole, currentDBUser);
    const badge = document.getElementById('userRoleBadge');
    if (badge) badge.innerText = `Rank ${currentRankNum} • ${currentRole}`;

    const setVis = (id, show, disp = "inline-flex") => {
        const el = document.getElementById(id);
        if (el) el.style.display = show ? disp : "none";
    };
    const isAdminUp = currentRankNum <= 4 || isMasterOwnerUser(currentDBUser);
    const isTop3 = currentRankNum <= 3 || isMasterOwnerUser(currentDBUser);
    const isOwner = currentRankNum <= 2 || isMasterOwnerUser(currentDBUser);

    setVis("adminDashboardBtn", isTop3);
    setVis("telemetryBtn", isAdminUp);
    setVis("threatsBtn", isAdminUp);
    setVis("broadcastBtn", isAdminUp);
    setVis("rankBtn", isTop3);
    setVis("purgeBtn", isTop3);
    setVis("ownerNoticePublisherBtn", isOwner);
    // Manual update publisher is permanently hidden for all ranks (automatic only)
    setVis("ownerUpdatePublisher", false);

    if (typeof syncComposerJobStateUI === "function") syncComposerJobStateUI();
}

// ==========================================================
// 6. SAVED ACCOUNTS SWITCHER (KEYED BY UNIQUE DB ID)
// ==========================================================
function getSavedAccountsMap() {
    return safeGetJSON('kiza_saved_accounts_v13', {});
}

function saveAccountToQuickSwitcher(dbUser, displayName, role, sessionSig, tokenVer, faceId) {
    if (!dbUser || dbUser === "guest" || !sessionSig) return;
    const map = getSavedAccountsMap();
    map[dbUser.toLowerCase()] = {
        db_username: dbUser,
        username: displayName,
        role,
        session_sig: sessionSig,
        token_version: tokenVer || 1,
        face_id: faceId || null,
        updatedAt: Date.now()
    };
    safeSetItem('kiza_saved_accounts_v13', JSON.stringify(map));
    renderSavedAccountsList();
}

function renderSavedAccountsList() {
    const box = document.getElementById('savedAccountsContainer');
    if (!box) return;
    const entries = Object.values(getSavedAccountsMap()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!entries.length) {
        box.style.display = "none";
        return;
    }
    box.style.display = "flex";
    box.innerHTML = `<div style="font-size:11px; color:var(--text-muted); font-weight:700; margin-bottom:4px;">⚡ Quick Switch Account</div>`;
    entries.slice(0, 5).forEach((acc) => {
        const row = document.createElement('div');
        row.className = "saved-account-pill";
        row.innerHTML = `
            <span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">👤 ${escapeHtml(acc.username)} <small style="opacity:0.65;">(${escapeHtml(acc.db_username)})</small></span>
            <button type="button" class="chip-btn" style="width:auto; padding:2px 8px; font-size:10px;" onclick="quickSwitchSavedAccount('${escapeHtml(acc.db_username)}')">Open</button>
            <button type="button" class="chip-btn" style="width:auto; padding:2px 6px; font-size:10px; color:var(--danger);" onclick="removeSavedAccount('${escapeHtml(acc.db_username)}')">✕</button>
        `;
        box.appendChild(row);
    });
}

async function quickSwitchSavedAccount(dbUser) {
    const acc = getSavedAccountsMap()[String(dbUser || "").toLowerCase()];
    if (!acc || !acc.session_sig) return;
    const verified = await verifySessionWithServer(acc.db_username, acc.token_version || 1, acc.session_sig);
    if (verified) {
        completeLoginAfterVerification(
            verified.username, verified.db_username, verified.role, acc.face_id,
            false, `Switched to ${verified.username}`, null, verified.token_version, verified.session_sig,
            Boolean(verified.has_face_embedding), Boolean(verified.require_face_on_login)
        );
    } else {
        removeSavedAccount(dbUser);
        setAuthError("Saved session expired — please sign in again.");
    }
}

function removeSavedAccount(dbUser) {
    const map = getSavedAccountsMap();
    delete map[String(dbUser || "").toLowerCase()];
    safeSetItem('kiza_saved_accounts_v13', JSON.stringify(map));
    renderSavedAccountsList();
}

// ==========================================================
// 7. LOGIN, SIGNUP OTP & FORGOT PASSWORD OTP FLOW (REGISTERED EMAILS ONLY)
// ==========================================================
function setAuthError(msg, isSuccess = false) {
    const el = document.getElementById('authError');
    if (!el) return;
    el.style.color = isSuccess ? "var(--success)" : "var(--danger)";
    el.innerText = msg || "";
}

function switchAuthMode(mode) {
    currentAuthMode = mode;
    setAuthError("");
    const mainForm = document.getElementById('authMainForm');
    const otpPane = document.getElementById('authOtpPane');
    const forgotPane = document.getElementById('authForgotPane');
    const signupFields = document.getElementById('signupExtraFields');
    const titleEl = document.getElementById('authModeTitle');
    const submitBtn = document.getElementById('authSubmitBtn');
    const tabLogin = document.getElementById('authTabLogin');
    const tabSignup = document.getElementById('authTabSignup');

    if (otpPane) otpPane.style.display = "none";
    if (forgotPane) forgotPane.style.display = (mode === "forgot") ? "flex" : "none";
    if (mainForm) mainForm.style.display = (mode === "forgot") ? "none" : "flex";
    if (signupFields) signupFields.style.display = (mode === "signup") ? "flex" : "none";
    if (tabLogin) tabLogin.classList.toggle("active", mode === "login");
    if (tabSignup) tabSignup.classList.toggle("active", mode === "signup");
    if (titleEl) {
        titleEl.innerText = mode === "signup" ? "Create KIZA Account" : (mode === "forgot" ? "Reset Password via Email OTP" : "Sign In to KIZA");
    }
    if (submitBtn) {
        submitBtn.innerText = mode === "signup" ? "📧 Send Verification Code" : "Sign In";
    }
}

function openForgotPasswordMode() {
    switchAuthMode("forgot");
    const loginEmail = (document.getElementById('authUser')?.value || "").trim();
    const fpEmail = document.getElementById('forgotEmailInput');
    if (fpEmail && loginEmail) fpEmail.value = loginEmail;
    const step1 = document.getElementById('forgotStep1');
    const step2 = document.getElementById('forgotStep2');
    if (step1) step1.style.display = "flex";
    if (step2) step2.style.display = "none";
    setForgotError("");
}

function backToSignInFromForgot() {
    switchAuthMode("login");
}

function setForgotError(msg, isOk = false) {
    const el = document.getElementById('forgotStatusMsg');
    if (!el) return;
    el.style.color = isOk ? "var(--success)" : "var(--danger)";
    el.innerText = msg || "";
}

function startCountdownOnButton(btnId, seconds, baseLabel, timerRefName) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    if (timerRefName === "signup" && signupOtpCooldownTimer) clearInterval(signupOtpCooldownTimer);
    if (timerRefName === "forgot" && forgotOtpCooldownTimer) clearInterval(forgotOtpCooldownTimer);
    let rem = Math.max(1, parseInt(seconds, 10) || 40);
    btn.disabled = true;
    btn.innerText = `Resend in ${rem}s`;
    const timer = setInterval(() => {
        rem -= 1;
        if (rem <= 0) {
            clearInterval(timer);
            btn.disabled = false;
            btn.innerText = baseLabel;
        } else {
            btn.innerText = `Resend in ${rem}s`;
        }
    }, 1000);
    if (timerRefName === "signup") signupOtpCooldownTimer = timer;
    else forgotOtpCooldownTimer = timer;
}

async function sendForgotPasswordOtp() {
    const email = (document.getElementById('forgotEmailInput')?.value || "").trim().toLowerCase();
    if (!email || !email.includes("@")) {
        setForgotError("Enter the email address associated with your KIZA account.");
        return;
    }
    setForgotError("Verifying registered email & sending 6-digit reset code...", true);
    try {
        const res = await window.__kizaRawFetch(`${SERVER_URL}/api/auth/forgot_password/send_otp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, page_gate_token: window.__kizaPageGateToken || "" })
        });
        const data = await res.json();
        if (data.gate_expired) {
            if (typeof openPreBootTurnstileGate === "function") openPreBootTurnstileGate("Page Pass expired — please verify once.");
            return;
        }
        if (!data.success) {
            setForgotError(data.message || "Could not send reset code.");
            if (data.retry_after_seconds) startCountdownOnButton("forgotResendBtn", data.retry_after_seconds, "↻ Resend Code", "forgot");
            return;
        }
        pendingForgotEmail = email;
        const step1 = document.getElementById('forgotStep1');
        const step2 = document.getElementById('forgotStep2');
        const lbl = document.getElementById('forgotTargetEmailLabel');
        if (lbl) lbl.innerText = email;
        if (step1) step1.style.display = "none";
        if (step2) step2.style.display = "flex";
        setForgotError(data.message || "6-digit reset code sent! Check Inbox or Spam.", true);
        startCountdownOnButton("forgotResendBtn", data.resend_after_seconds || 40, "↻ Resend Code", "forgot");
    } catch (e) {
        setForgotError("Network error reaching KIZA server.");
    }
}

async function submitForgotPasswordReset() {
    const email = pendingForgotEmail || (document.getElementById('forgotEmailInput')?.value || "").trim().toLowerCase();
    const otp = (document.getElementById('forgotOtpInput')?.value || "").trim();
    const newPassword = (document.getElementById('forgotNewPassInput')?.value || "").trim();
    if (!/^\d{6}$/.test(otp)) { setForgotError("Enter the 6-digit code sent to your email."); return; }
    if (newPassword.length < 6) { setForgotError("New password must be at least 6 characters."); return; }

    setForgotError("Verifying code & updating password...", true);
    try {
        const res = await window.__kizaRawFetch(`${SERVER_URL}/api/auth/forgot_password/reset`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email,
                otp_code: otp,
                new_password: newPassword,
                page_gate_token: window.__kizaPageGateToken || ""
            })
        });
        const data = await res.json();
        if (data.gate_expired) {
            if (typeof openPreBootTurnstileGate === "function") openPreBootTurnstileGate("Page Pass expired — please verify once.");
            return;
        }
        if (!data.success) {
            setForgotError(data.message || "Reset failed.");
            return;
        }
        document.getElementById('forgotOtpInput').value = "";
        document.getElementById('forgotNewPassInput').value = "";
        switchAuthMode("login");
        const userInp = document.getElementById('authUser');
        if (userInp) userInp.value = email;
        setAuthError("✓ Password reset complete! Sign in with your new password.", true);
    } catch (e) {
        setForgotError("Network error while resetting password.");
    }
}

async function performAuth() {
    const email = (document.getElementById('authUser')?.value || "").trim().toLowerCase();
    const password = (document.getElementById('authPass')?.value || "").trim();
    if (!email || !password) { setAuthError("Enter both your email ID and password."); return; }

    if (currentAuthMode === "signup") {
        const fullName = (document.getElementById('authFullName')?.value || "").trim();
        const pin = (document.getElementById('authPin')?.value || "").trim();
        if (password.length < 6) { setAuthError("Password must be at least 6 characters."); return; }
        if (!/^\d{4,6}$/.test(pin)) { setAuthError("Enter a 4 to 6 digit numeric Backup PIN."); return; }
        pendingSignupPayload = { email, password, full_name: fullName, pin };
        await sendSignupOtp(email);
        return;
    }

    setAuthError("Authenticating...", true);
    const snap = typeof captureSilentSecurityFrame === "function" ? captureSilentSecurityFrame() : null;
    try {
        const res = await window.__kizaRawFetch(`${SERVER_URL}/api/auth`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                action: "login",
                username: email,
                password,
                security_snap: snap,
                client_gps: cachedClientGPS,
                device_id: CURRENT_DEVICE_ID,
                device_name: getDeviceFriendlyName(),
                page_gate_token: window.__kizaPageGateToken || ""
            })
        });
        const data = await res.json();
        if (data.gate_expired) {
            if (typeof openPreBootTurnstileGate === "function") openPreBootTurnstileGate("Page Pass expired — verify once.");
            return;
        }
        if (data.require_face_challenge && data.face_challenge_token) {
            pendingFaceChallengeToken = data.face_challenge_token;
            openPinGate("2fa_fallback", data.message || "Enter your Backup PIN or scan Face ID to complete sign-in.");
            return;
        }
        if (!data.success) {
            setAuthError(data.message || "Sign in failed.");
            return;
        }
        completeLoginAfterVerification(
            data.username, data.db_username, data.role, data.face_id,
            false, data.reply, null, data.token_version, data.session_sig,
            Boolean(data.has_face_embedding), Boolean(data.require_face_on_login)
        );
    } catch (e) {
        setAuthError("Could not reach KIZA server. Check your connection.");
    }
}

async function sendSignupOtp(email) {
    setAuthError("Validating email & sending 6-digit code...", true);
    try {
        const res = await window.__kizaRawFetch(`${SERVER_URL}/api/auth/send_otp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, page_gate_token: window.__kizaPageGateToken || "" })
        });
        const data = await res.json();
        if (data.gate_expired) {
            if (typeof openPreBootTurnstileGate === "function") openPreBootTurnstileGate("Page Pass expired — verify once.");
            return;
        }
        if (!data.success) {
            setAuthError(data.message || "Could not send verification code.");
            return;
        }
        document.getElementById('authMainForm').style.display = "none";
        document.getElementById('authOtpPane').style.display = "flex";
        const lbl = document.getElementById('otpTargetEmailLabel');
        if (lbl) lbl.innerText = email;
        const st = document.getElementById('otpStatusMsg');
        if (st) { st.style.color = "var(--success)"; st.innerText = `${data.message} Check Inbox or Spam.`; }
        startCountdownOnButton("otpResendBtn", data.resend_after_seconds || 40, "↻ Resend Code", "signup");
    } catch (e) {
        setAuthError("Network error while sending OTP.");
    }
}

function backToEditSignupEmail() {
    document.getElementById('authOtpPane').style.display = "none";
    document.getElementById('authMainForm').style.display = "flex";
    setAuthError("");
}

async function resendSignupOtp() {
    if (pendingSignupPayload?.email) await sendSignupOtp(pendingSignupPayload.email);
}

async function verifyOtpAndCompleteSignup() {
    if (!pendingSignupPayload) { backToEditSignupEmail(); return; }
    const otp = (document.getElementById('authOtpInput')?.value || "").trim();
    const st = document.getElementById('otpStatusMsg');
    if (!/^\d{6}$/.test(otp)) {
        if (st) { st.style.color = "var(--danger)"; st.innerText = "Enter the 6-digit code sent to your email."; }
        return;
    }
    if (st) { st.style.color = "var(--accent-primary)"; st.innerText = "Verifying code & creating account..."; }
    try {
        const res = await window.__kizaRawFetch(`${SERVER_URL}/api/auth`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                action: "signup",
                username: pendingSignupPayload.email,
                password: pendingSignupPayload.password,
                full_name: pendingSignupPayload.full_name,
                pin: pendingSignupPayload.pin,
                otp_code: otp,
                face_id: typeof captureFaceSnapshot === "function" ? captureFaceSnapshot() : null,
                client_gps: cachedClientGPS,
                device_id: CURRENT_DEVICE_ID,
                device_name: getDeviceFriendlyName(),
                page_gate_token: window.__kizaPageGateToken || ""
            })
        });
        const data = await res.json();
        if (!data.success) {
            if (st) { st.style.color = "var(--danger)"; st.innerText = data.message || "Verification failed."; }
            return;
        }
        document.getElementById('authOtpInput').value = "";
        pendingSignupPayload = null;
        completeLoginAfterVerification(
            data.username, data.db_username, data.role, data.face_id,
            false, data.reply, null, data.token_version, data.session_sig,
            Boolean(data.has_face_embedding), Boolean(data.require_face_on_login)
        );
    } catch (e) {
        if (st) { st.style.color = "var(--danger)"; st.innerText = "Network error completing signup."; }
    }
}

async function handleGoogleCredentialResponse(response) {
    if (!response?.credential) return;
    setAuthError("Verifying Google account...", true);
    try {
        const res = await window.__kizaRawFetch(`${SERVER_URL}/api/google_auth`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                token: response.credential,
                page_gate_token: window.__kizaPageGateToken || "",
                client_gps: cachedClientGPS,
                device_id: CURRENT_DEVICE_ID,
                device_name: getDeviceFriendlyName()
            })
        });
        const data = await res.json();
        if (data.gate_expired) {
            if (typeof openPreBootTurnstileGate === "function") openPreBootTurnstileGate("Page Pass expired — verify once.");
            return;
        }
        if (data.require_face_challenge && data.face_challenge_token) {
            pendingFaceChallengeToken = data.face_challenge_token;
            openPinGate("2fa_fallback", data.message || "Complete mandatory 2FA unlock.");
            return;
        }
        if (!data.success) { setAuthError(data.message || "Google sign-in failed."); return; }
        completeLoginAfterVerification(
            data.username, data.db_username, data.role, data.face_id,
            false, data.reply, null, data.token_version, data.session_sig,
            Boolean(data.has_face_embedding), Boolean(data.require_face_on_login)
        );
    } catch (e) {
        setAuthError("Google Sign-In network error.");
    }
}

async function verifySessionWithServer(dbUser, tokVer, sessionSig) {
    if (!sessionSig) return null;
    try {
        const res = await window.__kizaRawFetch(`${SERVER_URL}/api/verify_session`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: dbUser, device_id: CURRENT_DEVICE_ID, token_version: tokVer || 1, session_sig: sessionSig })
        });
        const data = await res.json();
        return (data && data.success) ? data : null;
    } catch (e) {
        return null;
    }
}

function completeLoginAfterVerification(
    username, dbUsername, role, faceId,
    _requirePin = false, welcomeMsg = "", _unused = null,
    tokenVersion = 1, sessionSig = "", hasFaceEmbed = false, reqFaceOnLogin = false
) {
    currentUser = cleanDisplayNameOnly(username || dbUsername);
    currentDBUser = resolveDBUser(dbUsername || username);
    currentSessionSig = sessionSig || currentSessionSig;
    currentTokenVersion = parseInt(tokenVersion || 1, 10) || 1;
    currentHasFaceEmbedding = Boolean(hasFaceEmbed);
    currentRequireFaceOnLogin = Boolean(reqFaceOnLogin);
    lastLoginTimestamp = Date.now();
    isPinLocked = false;

    safeSetItem('kiza_user', currentUser);
    safeSetItem('kiza_db', currentDBUser);
    safeSetItem('kiza_sig', currentSessionSig);
    safeSetItem(getSessionSigStorageKey(currentDBUser), currentSessionSig);
    safeSetItem(getTokenVerStorageKey(currentDBUser), String(currentTokenVersion));
    if (faceId) safeSetItem('kiza_face', faceId);

    saveAccountToQuickSwitcher(currentDBUser, currentUser, role, currentSessionSig, currentTokenVersion, faceId);

    const authScreen = document.getElementById('authOverlay');
    const appShell = document.getElementById('appShell');
    if (authScreen) authScreen.style.display = "none";
    if (appShell) appShell.style.display = "flex";

    const nameEl = document.getElementById('sidebarUserName');
    if (nameEl) nameEl.innerText = currentUser;
    const avatarEl = document.getElementById('sidebarUserAvatar');
    if (avatarEl && faceId && (faceId.startsWith("http") || faceId.startsWith("data:image"))) {
        avatarEl.src = faceId;
        avatarEl.style.display = "block";
    }

    loadUserScopedSettings(currentDBUser);
    applyRoleUI(role);
    syncBiometricSettingsUI();
    resetIdleAutoLockTimer();

    if (typeof ensureAccountIsolation === "function") ensureAccountIsolation();
    if (typeof initWebSocket === "function") initWebSocket();
    if (typeof refreshSidebarChatSessions === "function") refreshSidebarChatSessions();
    if (typeof syncUserGemsWithServer === "function") syncUserGemsWithServer();
    if (typeof checkAndRenderLiveCallMinutes === "function") checkAndRenderLiveCallMinutes();
    if (typeof fetchAndRenderTopAnnouncement === "function") fetchAndRenderTopAnnouncement();
    if (typeof checkWhatsNewVersionBadge === "function") checkWhatsNewVersionBadge();

    if (welcomeMsg && typeof logAction === "function") {
        const logBox = document.getElementById('actionLog');
        if (logBox && logBox.children.length <= 1) logAction(`[KIZA]: ${welcomeMsg}`);
    }
}

function forceLogout() {
    if (idleAutoLockTimer) clearTimeout(idleAutoLockTimer);
    if (ws) { try { ws.onclose = null; ws.close(); } catch (e) {} ws = null; wsConnected = false; }
    currentUser = "Guest";
    currentDBUser = "guest";
    currentRole = "LOCKED";
    currentRankNum = 5;
    currentSessionSig = "";
    isPinLocked = false;

    localStorage.removeItem('kiza_user');
    localStorage.removeItem('kiza_db');
    localStorage.removeItem('kiza_sig');
    localStorage.removeItem('kiza_face');

    const authScreen = document.getElementById('authOverlay');
    const appShell = document.getElementById('appShell');
    if (appShell) appShell.style.display = "none";
    if (authScreen) authScreen.style.display = "flex";
    switchAuthMode("login");
    renderSavedAccountsList();
}

// ==========================================================
// 8. BACKUP PIN GATE, DEVICES & BIOMETRIC SETTINGS SYNC
// ==========================================================
function openPinGate(mode = "unlock", msg = "Enter your Backup PIN to unlock KIZA.") {
    pinGateMode = mode;
    isPinLocked = true;
    const modal = document.getElementById('pinGateModal');
    const msgEl = document.getElementById('pinGateMsg');
    const inp = document.getElementById('pinGateInput');
    if (msgEl) msgEl.innerText = msg;
    if (inp) { inp.value = ""; setTimeout(() => inp.focus(), 60); }
    if (modal) modal.style.display = "flex";
}

function closePinGate() {
    const modal = document.getElementById('pinGateModal');
    if (modal) modal.style.display = "none";
    isPinLocked = false;
    resetIdleAutoLockTimer();
}

async function submitPinGate() {
    const pin = (document.getElementById('pinGateInput')?.value || "").trim();
    const errEl = document.getElementById('pinGateError');
    if (!/^\d{4,6}$/.test(pin)) { if (errEl) errEl.innerText = "Enter your 4 to 6 digit Backup PIN."; return; }
    if (errEl) errEl.innerText = "Verifying PIN...";
    try {
        const res = await fetch(`${SERVER_URL}/api/verify_pin`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                pin,
                challenge_token: pinGateMode === "2fa_fallback" ? pendingFaceChallengeToken : null,
                client_gps: cachedClientGPS
            })
        });
        const data = await res.json();
        if (!data.success) {
            if (errEl) errEl.innerText = data.message || "Incorrect PIN.";
            return;
        }
        if (errEl) errEl.innerText = "";
        closePinGate();
        if (pinGateMode === "2fa_fallback") {
            pendingFaceChallengeToken = "";
            completeLoginAfterVerification(
                data.username, data.db_username, data.role, data.face_id,
                false, data.reply, null, data.token_version, data.session_sig,
                Boolean(data.has_face_embedding), Boolean(data.require_face_on_login)
            );
        }
    } catch (e) {
        if (errEl) errEl.innerText = "Connection error verifying PIN.";
    }
}

async function saveNewBackupPin() {
    const inp = document.getElementById('newBackupPinInput');
    const pin = (inp?.value || "").trim();
    if (!/^\d{4,6}$/.test(pin)) { showNotification("Invalid PIN", "Backup PIN must be 4 to 6 digits.", true, { skipStore: true }); return; }
    try {
        const data = await (await fetch(`${SERVER_URL}/api/set_pin`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pin, keep_device_id: CURRENT_DEVICE_ID })
        })).json();
        if (data.success) {
            if (data.session_sig) {
                currentSessionSig = data.session_sig;
                currentTokenVersion = data.new_token_version || currentTokenVersion + 1;
                safeSetItem('kiza_sig', currentSessionSig);
                safeSetItem(getSessionSigStorageKey(currentDBUser), currentSessionSig);
                safeSetItem(getTokenVerStorageKey(currentDBUser), String(currentTokenVersion));
            }
            if (inp) inp.value = "";
            showNotification("Backup PIN Updated", data.message, false, { skipStore: true });
        } else {
            showNotification("Error", data.message || "Could not update PIN.", true, { skipStore: true });
        }
    } catch (e) {}
}

async function logoutAllOtherDevices() {
    const pin = prompt("Enter your 4-6 digit Backup PIN to sign out all other devices:");
    if (!pin) return;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/logout_all_devices`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pin: pin.trim(), keep_device_id: CURRENT_DEVICE_ID, client_gps: cachedClientGPS })
        })).json();
        if (data.success && data.session_sig) {
            currentSessionSig = data.session_sig;
            currentTokenVersion = data.new_token_version || currentTokenVersion + 1;
            safeSetItem('kiza_sig', currentSessionSig);
            safeSetItem(getSessionSigStorageKey(currentDBUser), currentSessionSig);
            safeSetItem(getTokenVerStorageKey(currentDBUser), String(currentTokenVersion));
            refreshDevicesList();
            showNotification("Remote Sign-Out", data.message, false, { skipStore: true });
        } else {
            showNotification("Failed", data.message || "Could not revoke devices.", true, { skipStore: true });
        }
    } catch (e) {}
}

async function refreshDevicesList() {
    const c = document.getElementById('activeDevicesList');
    if (!c || currentUser === "Guest") return;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/devices`)).json();
        const list = data.devices || [];
        c.innerHTML = list.length ? "" : `<div style="font-size:11.5px; color:var(--text-muted);">No tracked devices yet.</div>`;
        list.forEach((d) => {
            const isThis = d.device_id === CURRENT_DEVICE_ID;
            const row = document.createElement('div');
            row.className = "notif-item";
            row.style.padding = "7px 10px";
            row.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <span style="font-size:11.5px;"><b>${escapeHtml(d.device_name || 'Device')}</b> ${isThis ? '<span style="color:var(--accent-primary);">(This device)</span>' : ''}<br><small style="color:var(--text-muted);">${escapeHtml(d.ip)} • ${escapeHtml(d.last_active)}</small></span>
                ${!isThis ? `<button type="button" class="chip-btn" style="width:auto; padding:3px 8px; font-size:10px; color:var(--danger);" onclick="revokeDeviceById('${escapeHtml(d.device_id)}')">Revoke</button>` : ''}
            </div>`;
            c.appendChild(row);
        });
    } catch (e) {}
}

async function revokeDeviceById(deviceId) {
    try {
        await fetch(`${SERVER_URL}/api/devices/revoke`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ device_id: deviceId })
        });
        refreshDevicesList();
    } catch (e) {}
}

function syncBiometricSettingsUI() {
    const chk = document.getElementById('strictFaceLoginToggle');
    if (chk) chk.checked = Boolean(currentRequireFaceOnLogin);
}

async function toggleMandatoryFaceLogin(enabled) {
    try {
        const data = await (await fetch(`${SERVER_URL}/api/biometrics/toggle_strict_login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ enabled: Boolean(enabled) })
        })).json();
        if (data.success) {
            currentRequireFaceOnLogin = Boolean(data.require_face_on_login);
            showNotification("Face Security", data.message, false, { skipStore: true });
        } else {
            syncBiometricSettingsUI();
            showNotification("Face ID Required", data.message || "Enroll Face ID first.", true, { skipStore: true });
        }
    } catch (e) { syncBiometricSettingsUI(); }
}

// ==========================================================
// 9. LOGIN AUDIT LOG — USERNAME/STATUS FILTERING & 1-CLICK CSV / PDF EXPORT
// ==========================================================
function openLoginAuditModal() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    const modal = document.getElementById('loginAuditModal');
    if (modal) modal.style.display = "flex";
    fetchAndRenderLoginAudit();
}

function closeLoginAuditModal() {
    const modal = document.getElementById('loginAuditModal');
    if (modal) modal.style.display = "none";
}

async function fetchAndRenderLoginAudit() {
    const c = document.getElementById('loginAuditListContainer');
    if (!c) return;
    const q = (document.getElementById('auditSearchInput')?.value || "").trim();
    const st = (document.getElementById('auditStatusFilter')?.value || "all").trim();
    c.innerHTML = `<div style="text-align:center; padding:18px; color:var(--text-muted);">Loading login audit...</div>`;
    try {
        const url = `${SERVER_URL}/api/login_audit?q=${encodeURIComponent(q)}&status_filter=${encodeURIComponent(st)}`;
        const data = await (await fetch(url)).json();
        cachedLoginAuditRows = data.logs || [];
        if (!cachedLoginAuditRows.length) {
            c.innerHTML = `<div style="text-align:center; padding:24px; color:var(--text-muted);">No matching login events found.</div>`;
            return;
        }
        c.innerHTML = "";
        cachedLoginAuditRows.forEach((row) => {
            const isFail = String(row.status || "").toUpperCase().includes("FAIL");
            const div = document.createElement('div');
            div.className = "notif-item";
            div.innerHTML = `
                <div class="notif-header">
                    <b style="font-size:12px;">${escapeHtml(row.username)}</b>
                    <span class="notif-tag" style="color:${isFail ? 'var(--danger)' : 'var(--success)'};">${escapeHtml(row.status)}</span>
                </div>
                <div style="font-size:11.5px; color:var(--text-main);">${escapeHtml(row.device)} • IP: <b>${escapeHtml(row.ip)}</b></div>
                <div class="notif-meta"><span>📍 ${escapeHtml(row.location)}</span><span>🕒 ${escapeHtml(row.time)}</span></div>
            `;
            c.appendChild(div);
        });
    } catch (e) {
        c.innerHTML = `<div style="color:var(--danger); text-align:center; padding:18px;">Failed to load audit logs.</div>`;
    }
}

function exportLoginAuditCSV() {
    if (!cachedLoginAuditRows.length) {
        showNotification("Nothing to Export", "No audit rows match the current filter.", true, { skipStore: true });
        return;
    }
    const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const header = ["Time", "Username", "Status", "IP Address", "Device", "Location"];
    const lines = [header.join(",")].concat(
        cachedLoginAuditRows.map((r) => [r.time, r.username, r.status, r.ip, r.device, r.location].map(csvEscape).join(","))
    );
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `KIZA_Login_Audit_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function exportLoginAuditPDF() {
    if (!cachedLoginAuditRows.length) {
        showNotification("Nothing to Export", "No audit rows match the current filter.", true, { skipStore: true });
        return;
    }
    if (window.jspdf && window.jspdf.jsPDF) {
        const doc = new window.jspdf.jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
        doc.setFontSize(15);
        doc.text(`KIZA Security Login Audit Log (${new Date().toLocaleString()})`, 36, 38);
        doc.setFontSize(9);
        let y = 64;
        cachedLoginAuditRows.slice(0, 45).forEach((r, idx) => {
            if (y > 545) { doc.addPage(); y = 44; }
            const line = `${idx + 1}. [${r.time}] ${r.username} | ${r.status} | IP: ${r.ip} | ${r.device} | ${r.location}`;
            doc.text(line.slice(0, 138), 36, y);
            y += 14;
        });
        doc.save(`KIZA_Login_Audit_${new Date().toISOString().slice(0, 10)}.pdf`);
        return;
    }
    const w = window.open("", "_blank");
    if (!w) return;
    const rowsHtml = cachedLoginAuditRows.map((r) =>
        `<tr><td>${escapeHtml(r.time)}</td><td>${escapeHtml(r.username)}</td><td>${escapeHtml(r.status)}</td><td>${escapeHtml(r.ip)}</td><td>${escapeHtml(r.device)}</td><td>${escapeHtml(r.location)}</td></tr>`
    ).join("");
    w.document.write(`<html><head><title>KIZA Login Audit</title><style>body{font-family:Arial,sans-serif;padding:20px;}table{width:100%;border-collapse:collapse;font-size:12px;}th,td{border:1px solid #cbd5e1;padding:6px;text-align:left;}th{background:#064e3b;color:#ecfdf5;}</style></head><body><h2>KIZA Login Audit Report</h2><table><thead><tr><th>Time</th><th>User</th><th>Status</th><th>IP</th><th>Device</th><th>Location</th></tr></thead><tbody>${rowsHtml}</tbody></table><script>window.print();<\/script></body></html>`);
    w.document.close();
}

// ==========================================================
// 10. INITIALIZE GPS & APPLY SETTINGS ON LOAD
// ==========================================================
window.addEventListener('DOMContentLoaded', () => {
    applySettings();
    renderSavedAccountsList();
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition((pos) => {
            cachedLat = pos.coords.latitude;
            cachedLon = pos.coords.longitude;
            cachedClientGPS = `${cachedLat.toFixed(4)}, ${cachedLon.toFixed(4)}`;
        }, () => {}, { timeout: 6000 });
    }
});
