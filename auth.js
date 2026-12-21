// ==========================================================
// KIZA v13.0.5 — AUTH, PRE-BOOT TURNSTILE PASS, EMAIL/RESET OTP,
// 3D ANTI-SPOOF FACE 2FA, PER-ACCOUNT ACCENT/DENSITY, IDLE LOCK & AUDIT EXPORT
// (Matched 1:1 to your original KIZA HTML IDs)
// ==========================================================
const SERVER_URL = "https://kiza-brain.onrender.com";
const WS_URL = "wss://kiza-brain.onrender.com/api/ws";
const KIZA_CLIENT_VERSION = "v13.0.0";
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

let currentUser = "Guest";
let currentDBUser = "guest";
let currentRole = "LOCKED";
let currentRankNum = 5;
let currentTokenVersion = 1;
let currentSessionSig = "";
let lastLoginTimestamp = 0;
let authMode = "login";
let alertIndex = 0;
let isChatActive = false;
let activeChatAbortController = null;
let lastUserPromptSent = "";

let ws = null;
let wsConnected = false;
let wsPingTimer = null;
let wsLastPingSent = 0;

let cameraReady = false;
let isCameraActive = true;
let videoDevices = [];
let audioInputDevices = [];
let currentCamIndex = 0;
let activeStream = null;
let preferredCamId = localStorage.getItem('kiza_pref_cam_id') || "";
let preferredMicId = localStorage.getItem('kiza_pref_mic_id') || "";

let cachedOperatives = [];
let cachedThreatLogs = [];
let cachedLoginAuditLogs = [];
let currentArchiveExportData = [];
let currentSessionId = generateSessionId();
let currentNotifFilter = "all";
let lastLockdownSignature = "";

let pinGateMode = "setup";
let isPinLocked = false;
let pendingLoginData = null;
let activeFaceChallengeToken = "";
let idleLockTimer = null;

// Pre-Boot Turnstile Page Pass & OTP Cooldowns
window.__kizaPageGateToken = sessionStorage.getItem("kiza_page_gate_token") || "";
let turnstileWidgetId = null;
let signupOtpPending = null;
let signupOtpCooldownTimer = null;
let forgotOtpCooldownTimer = null;

// ==========================================================
// SAFE STORAGE & XSS ESCAPE HELPERS
// ==========================================================
function escapeHtml(str) {
    return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function safeGetJSON(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        return fallback;
    }
}

function safeSetItem(key, value) {
    try {
        localStorage.setItem(key, value);
    } catch (quotaErr) {
        try {
            let profs = safeGetJSON('kiza_profiles', []);
            profs.forEach(p => { p.face_id = null; });
            localStorage.setItem('kiza_profiles', JSON.stringify(profs));
            localStorage.setItem(key, value);
        } catch (e2) {}
    }
}

const DEFAULT_USER_SETTINGS = {
    theme: 'dark',
    accentPreset: 'kiza-emerald',
    density: 'comfortable',
    fontSize: 'normal',
    idleLockMinutes: '15',
    speedMode: 'balanced',
    voiceDefault: 'off',
    showNotifs: 'on',
    sfx: 'on'
};

let storedProfiles = safeGetJSON('kiza_profiles', []);
let userSettings = { ...DEFAULT_USER_SETTINGS, ...safeGetJSON('kiza_settings', {}) };

function generateSessionId() {
    return 'sess_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now();
}

function isMasterOwnerUser(nameStr) {
    if (!nameStr) return false;
    const low = String(nameStr).toLowerCase().trim();
    return low === "viyan_arora_owner" || low === "viyanarora@gmail.com" || currentRole === "MASTER OWNER";
}

function cleanDisplayNameOnly(nameStr) {
    if (!nameStr) return "User";
    return String(nameStr)
        .replace(/\s*\((master owner|owner|admin|mod|moderator|user|operative|you)\)/gi, '')
        .trim();
}

function formatCleanRole(roleStr, usernameHint = "") {
    const lowHint = String(usernameHint || "").toLowerCase().trim();
    const isRealMaster = (lowHint === "viyan_arora_owner" || lowHint === "viyanarora@gmail.com");
    const r = String(roleStr || "USER").toUpperCase().split("/")[0].trim();
    if (isRealMaster || r === "MASTER OWNER") return "MASTER OWNER";
    if (r.includes("OWNER")) return "OWNER";
    if (r.includes("MOD")) return "MODERATOR";
    if (r.includes("ADMIN")) return "ADMIN";
    if (r.includes("LOCKED")) return "LOCKED";
    return "USER";
}

function computeRankNumber(roleStr, usernameHint = "") {
    const cleanR = formatCleanRole(roleStr, usernameHint);
    if (cleanR === "MASTER OWNER") return 1;
    if (cleanR === "OWNER") return 2;
    if (cleanR === "MODERATOR") return 3;
    if (cleanR === "ADMIN") return 4;
    return 5;
}

function resolveDBUser(nameStr) {
    if (!nameStr || nameStr === "undefined") return "guest";
    let d = String(nameStr).toLowerCase().trim();
    if (d === "viyan_arora_owner" || d === "viyanarora@gmail.com") return "viyan_arora_owner";
    return d.replace(/\s*\((master owner|owner|admin|mod|moderator|user|you)\)/gi, "").trim();
}

function getSettingsStorageKey(dbUser = currentDBUser) {
    const safeKey = (dbUser && dbUser !== "undefined" && dbUser !== "guest") ? dbUser.toLowerCase() : "default";
    return `kiza_settings_${safeKey}`;
}

function getTokenVerStorageKey(dbUser = currentDBUser) {
    const safeKey = (dbUser && dbUser !== "undefined") ? dbUser : resolveDBUser(currentUser);
    return `kiza_tok_ver_${safeKey}`;
}

function getSessionSigStorageKey(dbUser = currentDBUser) {
    const safeKey = (dbUser && dbUser !== "undefined") ? dbUser : resolveDBUser(currentUser);
    return `kiza_sig_${safeKey}`;
}

function getLocalHasPinKey(dbUser = currentDBUser) {
    const safeKey = (dbUser && dbUser !== "undefined") ? dbUser : resolveDBUser(currentUser);
    return `kiza_has_pin_${safeKey}`;
}

function getOrCreateBrowserDeviceId() {
    let devId = localStorage.getItem('kiza_device_id');
    if (!devId) {
        devId = 'dev_' + Math.random().toString(36).substr(2, 10) + '_' + Date.now().toString(36);
        safeSetItem('kiza_device_id', devId);
    }
    return devId;
}

function getFriendlyDeviceName() {
    const ua = navigator.userAgent || "";
    let os = "Desktop OS";
    if (/Windows/i.test(ua)) os = "Windows PC";
    else if (/Android/i.test(ua)) os = "Android Device";
    else if (/iPhone|iPad|iPod/i.test(ua)) os = "iOS Device";
    else if (/Mac/i.test(ua)) os = "Mac";
    else if (/Linux/i.test(ua)) os = "Linux";

    let browser = "Browser";
    if (/Edg\//i.test(ua)) browser = "Edge";
    else if (/Chrome\//i.test(ua)) browser = "Chrome";
    else if (/Firefox\//i.test(ua)) browser = "Firefox";
    else if (/Safari\//i.test(ua)) browser = "Safari";

    return `${os} • ${browser}`;
}

const CURRENT_DEVICE_ID = getOrCreateBrowserDeviceId();

// ==========================================================
// CUSTOMIZABLE IDLE AUTO-LOCK (5 / 15 / 30 / 60 MIN OR OFF)
// ==========================================================
function resetIdleLockTimer() {
    clearTimeout(idleLockTimer);
    if (currentUser === "Guest" || isPinLocked) return;
    const setting = String(userSettings.idleLockMinutes || "15");
    if (setting === "off") return;
    const mins = Math.max(1, parseInt(setting, 10) || 15);
    idleLockTimer = setTimeout(() => {
        if (currentUser !== "Guest" && !isPinLocked) {
            openPinGate("verify", `🔒 Auto-locked after ${mins} minutes of inactivity. Enter your Backup PIN to resume:`);
        }
    }, mins * 60 * 1000);
}
["mousedown", "keydown", "touchstart"].forEach(ev => {
    window.addEventListener(ev, resetIdleLockTimer, { passive: true });
});

// ==========================================================
// AUTO-ATTACH SIGNED X-KIZA-TOKEN TO ALL SERVER REQUESTS
// ==========================================================
(function installSecureFetchInterceptor() {
    const origFetch = window.fetch.bind(window);
    window.__kizaRawFetch = origFetch;
    window.fetch = async (input, init = {}) => {
        const url = typeof input === "string" ? input : (input && input.url) || "";
        if (url.startsWith(SERVER_URL)) {
            const tok = currentSessionSig || localStorage.getItem("kiza_sig") || "";
            const headers = new Headers(init.headers || {});
            if (tok && !headers.has("X-KIZA-Token")) {
                headers.set("X-KIZA-Token", tok);
            }
            init = { ...init, headers };
        }
        const res = await origFetch(input, init);
        const isPublicRoute = /\/api\/(gate\/verify|auth|google_auth|verify_session|biometrics\/login|biometrics\/verify_challenge|verify_pin|updates|announcements\/active|share\/)|\/health/.test(url);
        if (url.startsWith(SERVER_URL) && res.status === 401 && !isPublicRoute && typeof forceLogout === "function") {
            forceLogout();
        }
        return res;
    };
})();

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 25000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(timer);
        if (!res.ok) {
            const raw = await res.text().catch(() => "");
            throw new Error(`HTTP ${res.status}${raw ? ": " + raw.slice(0, 90) : ""}`);
        }
        return await res.json();
    } catch (err) {
        clearTimeout(timer);
        if (err.name === "AbortError") {
            throw new Error("Request timed out (25s) — Render is waking up. Wait 10s and try again.");
        }
        throw err;
    }
}

// ==========================================================
// PRE-BOOT TURNSTILE GATE (60-MIN TAB PAGE PASS) + WI-FI BOOT SCREEN
// ==========================================================
function setBootStepState(stepId, stateClass, labelText) {
    const row = document.getElementById(stepId);
    if (!row) return;
    row.classList.remove("ok", "warn", "err");
    if (stateClass) row.classList.add(stateClass);
    const st = row.querySelector(".boot-step-state");
    if (st) st.innerHTML = labelText;
}

function setBootProgress(pct, statusMsg = "") {
    const fill = document.getElementById("bootProgressFill");
    if (fill) fill.style.width = `${Math.min(100, Math.max(5, pct))}%`;
    const st = document.getElementById("bootStatusText");
    if (st && statusMsg) st.innerText = statusMsg;
}

function dismissKizaBootScreen() {
    const scr = document.getElementById("kizaBootScreen");
    if (scr) scr.classList.add("boot-hidden");
}

function reopenTurnstileGateForExpiredPass(reasonMsg = "") {
    window.__kizaPageGateToken = "";
    sessionStorage.removeItem("kiza_page_gate_token");
    sessionStorage.removeItem("kiza_page_gate_exp");
    const scr = document.getElementById("kizaBootScreen");
    const prePane = document.getElementById("kizaPreBootPane");
    const loadPane = document.getElementById("kizaBootLoaderPane");
    const statusEl = document.getElementById("preBootStatus");
    if (scr) scr.classList.remove("boot-hidden");
    if (prePane) prePane.style.display = "flex";
    if (loadPane) loadPane.style.display = "none";
    if (statusEl && reasonMsg) statusEl.innerText = reasonMsg;
    retryPreBootTurnstileGate();
}

function retryPreBootTurnstileGate() {
    const box = document.getElementById("kizaTurnstileBox");
    const errPane = document.getElementById("preBootWifiError");
    const statusEl = document.getElementById("preBootStatus");
    if (errPane) errPane.style.display = "none";
    if (statusEl) { statusEl.style.color = "#34d399"; statusEl.innerText = "Loading Cloudflare security check..."; }
    if (!box) return;

    const sitekey = box.dataset.sitekey || "0x4AAAAAAGf44ty6rwzRXcuA";
    let attempts = 0;

    const mountWidget = () => {
        if (typeof window.turnstile === "undefined") {
            if (attempts++ < 14) {
                setTimeout(mountWidget, 400);
            } else {
                if (errPane) errPane.style.display = "flex";
                if (statusEl) statusEl.innerText = "Turnstile could not load.";
            }
            return;
        }
        box.innerHTML = "";
        try {
            if (turnstileWidgetId !== null) window.turnstile.remove(turnstileWidgetId);
        } catch (e) {}
        turnstileWidgetId = window.turnstile.render("#kizaTurnstileBox", {
            sitekey,
            theme: "dark",
            callback: async (token) => {
                if (statusEl) statusEl.innerText = "Issuing 60-minute Page Pass...";
                try {
                    const res = await window.__kizaRawFetch(`${SERVER_URL}/api/gate/verify`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ turnstile_token: token })
                    });
                    const data = await res.json();
                    if (data.success && data.page_gate_token) {
                        window.__kizaPageGateToken = data.page_gate_token;
                        const ttlMs = ((data.expires_in_seconds || 3600) - 120) * 1000;
                        sessionStorage.setItem("kiza_page_gate_token", data.page_gate_token);
                        sessionStorage.setItem("kiza_page_gate_exp", String(Date.now() + Math.max(60000, ttlMs)));
                        await runKizaStartupBootSequence();
                    } else {
                        if (errPane) errPane.style.display = "flex";
                        const errMsg = document.getElementById("preBootErrMsg");
                        if (errMsg) errMsg.innerText = data.message || "Turnstile verification failed.";
                    }
                } catch (err) {
                    if (errPane) errPane.style.display = "flex";
                    const errMsg = document.getElementById("preBootErrMsg");
                    if (errMsg) errMsg.innerText = "Cannot reach KIZA server. Check your connection and tap Retry.";
                }
            },
            "error-callback": () => {
                if (errPane) errPane.style.display = "flex";
            }
        });
    };
    mountWidget();
}

async function runKizaStartupBootSequence(prefetchedHealth = null) {
    const prePane = document.getElementById("kizaPreBootPane");
    const loadPane = document.getElementById("kizaBootLoaderPane");
    const errBox = document.getElementById("bootErrorBox");
    const wifiBadge = document.getElementById("bootWifiBadge");
    if (prePane) prePane.style.display = "none";
    if (loadPane) loadPane.style.display = "flex";
    if (errBox) errBox.style.display = "none";

    setBootProgress(20, "Checking Wi-Fi & server health...");
    const t0 = performance.now();

    const savedUser = localStorage.getItem('kiza_user');
    const savedDB = localStorage.getItem('kiza_db');
    const savedFace = localStorage.getItem('kiza_face');
    const safeDB = (savedDB && savedDB !== "undefined") ? savedDB : resolveDBUser(savedUser || "");
    const savedSig = localStorage.getItem('kiza_sig') || localStorage.getItem(getSessionSigStorageKey(safeDB));
    const savedTokVer = parseInt(localStorage.getItem(getTokenVerStorageKey(safeDB)) || "1", 10) || 1;

    // Parallel Boot: health + session verification at the same time
    const healthPromise = prefetchedHealth
        ? Promise.resolve(prefetchedHealth)
        : window.__kizaRawFetch(`${SERVER_URL}/health`).then(r => r.json()).catch(() => null);
    const verifyPromise = (savedUser && savedSig)
        ? verifySessionWithServer(savedUser, savedTokVer, savedSig)
        : Promise.resolve(null);

    const [healthData, verified] = await Promise.all([healthPromise, verifyPromise]);
    const rtt = Math.max(10, Math.round(performance.now() - t0));

    if (navigator.onLine) {
        setBootStepState("bootStepWifi", rtt > 1800 ? "warn" : "ok", `${rtt} ms`);
        if (wifiBadge) wifiBadge.innerText = rtt > 1800 ? `📶 Slow Wi-Fi (${rtt}ms)` : `📶 Strong Connection (${rtt}ms)`;
    } else {
        setBootStepState("bootStepWifi", "err", "Offline");
    }

    setBootProgress(55, "Syncing KIZA Brain & features...");
    if (healthData) {
        setBootStepState("bootStepServer", "ok", healthData.version_tag || KIZA_CLIENT_VERSION);
        if (typeof checkWhatsNewVersionBadge === "function") {
            checkWhatsNewVersionBadge(healthData.version_tag || KIZA_CLIENT_VERSION);
        }
        if (healthData.announcement && typeof renderTopNoticeBar === "function") {
            renderTopNoticeBar(healthData.announcement);
        }
    } else {
        setBootStepState("bootStepServer", "warn", "Waking / Offline");
    }

    setBootProgress(82, "Starting Studio, Voice & Offline Vault...");
    setBootStepState("bootStepEngines", "ok", "Ready");

    if (verified) {
        setBootStepState("bootStepSecurity", "ok", "Verified");
        setBootProgress(100, "Welcome back!");
        completeLoginAfterVerification(
            verified.username,
            verified.db_username,
            verified.role,
            savedFace,
            false,
            "",
            null,
            verified.token_version,
            verified.session_sig,
            Boolean(verified.has_face_embedding),
            Boolean(verified.require_face_on_login)
        );
        setTimeout(dismissKizaBootScreen, 180);
    } else {
        setBootStepState("bootStepSecurity", "ok", "Sign-In Ready");
        setBootProgress(100, "Ready to Sign In");
        if (savedUser) forceLogout();
        setTimeout(dismissKizaBootScreen, 220);
    }
}

async function initKizaPreBootFlow() {
    // Public share link bypasses boot screen and auth completely
    const params = new URLSearchParams(window.location.search);
    if (params.get("share")) {
        dismissKizaBootScreen();
        if (typeof openSharedChatPublicView === "function") {
            await openSharedChatPublicView(params.get("share"));
        }
        return;
    }

    const cachedPass = sessionStorage.getItem("kiza_page_gate_token") || "";
    const cachedExp = parseInt(sessionStorage.getItem("kiza_page_gate_exp") || "0", 10);
    const hasValidPass = Boolean(cachedPass && cachedExp > Date.now());
    if (hasValidPass) window.__kizaPageGateToken = cachedPass;

    // Fast path: if already signed in OR has valid 60-min tab Page Pass -> instant boot!
    const savedSig = localStorage.getItem("kiza_sig");
    if (hasValidPass || savedSig) {
        await runKizaStartupBootSequence();
        return;
    }

    // Check if Turnstile is configured on Render before blocking on Stage 0
    const healthData = await window.__kizaRawFetch(`${SERVER_URL}/health`).then(r => r.json()).catch(() => null);
    if (healthData && healthData.turnstile_configured === false) {
        await runKizaStartupBootSequence(healthData);
        return;
    }
    retryPreBootTurnstileGate();
}

// ==========================================================
// LIVE GPS, COUNTRY CODE & REAL-TIME WEATHER TELEMETRY
// ==========================================================
let cachedClientGPS = null;
let cachedLat = null;
let cachedLon = null;
let cachedClientCityName = "";
let cachedClientCountryCode = "";
let cachedClientCountryName = "";
let cachedClientWeatherSummary = "";

async function updateLiveLocationAndWeatherFromCoords(lat, lon) {
    cachedLat = lat;
    cachedLon = lon;
    cachedClientGPS = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

    try {
        const geoRes = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
        if (geoRes.ok) {
            const geoData = await geoRes.json();
            const town = geoData.locality || geoData.city || "";
            const dist = geoData.principalSubdivision || "";
            const country = geoData.countryName || "";
            if (geoData.countryCode) cachedClientCountryCode = String(geoData.countryCode).toUpperCase().slice(0, 2);
            if (country) cachedClientCountryName = country;
            cachedClientCityName = [town, dist, country].filter(Boolean).join(", ");
        }
    } catch (e) {}

    try {
        const wRes = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,surface_pressure&timezone=auto`);
        if (wRes.ok) {
            const wData = await wRes.json();
            if (wData && wData.current) {
                const c = wData.current;
                cachedClientWeatherSummary = `Temperature: ${c.temperature_2m}°C (Feels like ${c.apparent_temperature}°C), Humidity: ${c.relative_humidity_2m}%, Wind: ${c.wind_speed_10m} km/h, Pressure: ${c.surface_pressure} hPa`;
            }
        }
    } catch (e) {}

    if (cachedClientCityName) {
        cachedClientGPS = `${lat.toFixed(4)}, ${lon.toFixed(4)} (${cachedClientCityName})`;
    }
}

function refreshClientGPS() {
    if ("geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(
            (pos) => updateLiveLocationAndWeatherFromCoords(pos.coords.latitude, pos.coords.longitude),
            () => {},
            { enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 }
        );
    }
}
refreshClientGPS();

// ==========================================================
// STRICT 128-D NEURAL BIOMETRICS + 3D ANTI-PHOTO LIVENESS
// ==========================================================
let faceModelsLoaded = false;
const FACE_MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/";

async function ensureFaceApiModelsLoaded() {
    if (faceModelsLoaded) return true;
    if (typeof faceapi === "undefined") {
        showNotification("Biometrics Loading", "Neural Face Engine is still loading. Wait 3 seconds and try again.", true, { skipStore: true });
        return false;
    }
    await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(FACE_MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(FACE_MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(FACE_MODEL_URL)
    ]);
    faceModelsLoaded = true;
    return true;
}

function ptDist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function computeEyeAspectRatio(landmarks) {
    const calcEye = (pts) => (ptDist(pts[1], pts[5]) + ptDist(pts[2], pts[4])) / (2.0 * (ptDist(pts[0], pts[3]) || 1));
    return (calcEye(landmarks.getLeftEye()) + calcEye(landmarks.getRightEye())) / 2.0;
}
function compute3DYawRatio(landmarks) {
    const jaw = landmarks.getJawOutline(), nose = landmarks.getNose()[3];
    const dL = Math.max(1, nose.x - jaw[1].x), dR = Math.max(1, jaw[15].x - nose.x);
    return (dL - dR) / (dL + dR);
}

function showAuthFacePreview(show, promptText = "") {
    const box = document.getElementById("authFaceScannerBox");
    const vid = document.getElementById("authFacePreview");
    const txt = document.getElementById("authFacePromptText");
    if (!box) return;
    if (show && activeStream && document.getElementById("authModal")?.style.display !== "none") {
        if (vid && vid.srcObject !== activeStream) vid.srcObject = activeStream;
        if (txt && promptText) txt.textContent = promptText;
        box.style.display = "flex";
    } else {
        box.style.display = "none";
    }
}

async function captureStrictFaceDescriptorWithLiveness(statusCallback = () => {}) {
    if (!cameraReady || !activeStream) {
        isCameraActive = true;
        await initCamera();
        await new Promise(r => setTimeout(r, 700));
    }
    if (!cameraReady || !activeStream) throw new Error("Camera is offline or permission denied.");

    const challengeCue = Math.random() < 0.5
        ? "🧬 BLINK clearly OR turn your head slightly LEFT..."
        : "🧬 BLINK clearly OR turn your head slightly RIGHT...";

    showAuthFacePreview(true, "🧬 Loading 128-D neural face engine...");
    statusCallback("🧬 Loading 128-D neural face engine...");

    try {
        const ok = await ensureFaceApiModelsLoaded();
        if (!ok) throw new Error("Face recognition model unavailable.");
        const video = document.getElementById("webcamVideo");
        const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.60 });

        showAuthFacePreview(true, challengeCue);
        statusCallback(challengeCue);

        const samples = [];
        for (let i = 0; i < 10; i++) {
            const det = await faceapi.detectSingleFace(video, opts).withFaceLandmarks().withFaceDescriptor();
            if (det) {
                samples.push({
                    descriptor: det.descriptor,
                    ear: computeEyeAspectRatio(det.landmarks),
                    yaw: compute3DYawRatio(det.landmarks),
                    nose: det.landmarks.getNose()[3]
                });
            }
            const rem = Math.max(1, Math.ceil((10 - i) * 0.24));
            showAuthFacePreview(true, `${challengeCue} (${rem}s)`);
            await new Promise(r => setTimeout(r, 230));
        }

        if (samples.length < 4) throw new Error("Face not clearly visible. Move into brighter lighting.");

        const first = samples[0], last = samples[samples.length - 1];
        let maxSelfDist = 0;
        for (const s of samples) {
            const d = faceapi.euclideanDistance(first.descriptor, s.descriptor);
            if (d > maxSelfDist) maxSelfDist = d;
        }
        if (maxSelfDist > 0.44) throw new Error("Face changed during scan. Keep only your own face in frame.");

        const ears = samples.map(s => s.ear);
        const minEar = Math.min(...ears), maxEar = Math.max(...ears);
        const blinkDetected = ((maxEar - minEar) >= 0.058) || (maxEar >= 0.24 && minEar <= 0.205);
        const yaws = samples.map(s => s.yaw);
        const yawShift = Number((Math.max(...yaws) - Math.min(...yaws)).toFixed(3));
        const headDelta = Number(Math.hypot(last.nose.x - first.nose.x, last.nose.y - first.nose.y).toFixed(2));

        if (!blinkDetected && yawShift < 0.085) {
            throw new Error("🛡️ Anti-Photo Check failed: Blink once OR turn your head left/right.");
        }

        return {
            embedding: Array.from(last.descriptor),
            blinkDetected, yawShift, livenessDelta: headDelta,
            snapshot: captureSilentSecurityFrame()
        };
    } finally {
        showAuthFacePreview(false);
    }
}

function syncStrictFaceToggleUI(hasEmbed, isEnabled) {
    const chk = document.getElementById("requireFaceLoginToggle");
    if (!chk) return;
    chk.checked = Boolean(isEnabled);
    chk.disabled = !hasEmbed;
}

async function toggleRequireFaceOnLogin(enabled) {
    const chk = document.getElementById("requireFaceLoginToggle");
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/biometrics/toggle_strict_login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ enabled: Boolean(enabled) })
        }, 15000);
        if (!data.success) {
            if (chk) chk.checked = !enabled;
            showNotification("Face ID Required", data.message || "Could not update setting.", true);
            return;
        }
        syncStrictFaceToggleUI(true, data.require_face_on_login);
        showNotification("Security Updated", data.message, false, { skipStore: true });
    } catch (e) {
        if (chk) chk.checked = !enabled;
        showNotification("Error", e.message, true, { skipStore: true });
    }
}

function updateRotatedSessionToken(newTokVer, newSig) {
    if (newTokVer) {
        currentTokenVersion = Number(newTokVer);
        safeSetItem(getTokenVerStorageKey(currentDBUser), String(currentTokenVersion));
    }
    if (newSig) {
        currentSessionSig = newSig;
        safeSetItem('kiza_sig', currentSessionSig);
        safeSetItem(getSessionSigStorageKey(currentDBUser), currentSessionSig);
        saveCurrentProfileToStorage(currentUser, currentDBUser, currentRole, localStorage.getItem('kiza_face'), currentSessionSig);
    }
    lastLoginTimestamp = Date.now();
    if (typeof initWebSocket === "function") initWebSocket();
}

async function runMandatoryFaceLoginChallenge(challengeToken, displayUser) {
    activeFaceChallengeToken = challengeToken;
    const errBox = document.getElementById("authError");
    const openBackupPinFallback = (reasonMsg) => {
        pendingLoginData = { username: displayUser, challengeToken };
        document.getElementById("authModal").style.display = "none";
        openPinGate("verify", `⚠️ ${reasonMsg} Enter your Backup PIN to finish signing in as ${displayUser}:`);
    };

    try {
        errBox.style.color = "var(--accent-primary)";
        errBox.innerText = `🧬 Mandatory 3D Face Scan required for ${displayUser}...`;
        const scan = await captureStrictFaceDescriptorWithLiveness((msg) => { errBox.innerText = msg; });
        errBox.innerText = "Verifying 2FA Face Scan with KIZA Server...";
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/biometrics/verify_challenge`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                challenge_token: challengeToken,
                embedding: scan.embedding,
                liveness_delta: scan.livenessDelta,
                blink_detected: scan.blinkDetected,
                yaw_shift: scan.yawShift,
                device_id: CURRENT_DEVICE_ID,
                device_name: getFriendlyDeviceName(),
                client_gps: cachedClientGPS
            })
        }, 25000);
        if (!data.success) {
            if (data.is_lockdown) { errBox.style.color = "var(--danger)"; errBox.innerText = data.message; return; }
            showNotification("Face ID Mismatch", "Switching to Backup PIN verification.", true, { skipStore: true });
            openBackupPinFallback(data.message || "Face ID didn't match.");
            return;
        }
        activeFaceChallengeToken = "";
        errBox.innerText = "";
        completeLoginAfterVerification(
            cleanDisplayNameOnly(data.username), data.db_username, data.role, data.face_id || scan.snapshot,
            true, data.reply, null, data.token_version || 1, data.session_sig, true, true
        );
    } catch (e) {
        showNotification("Face Scan Unavailable", "Switching to Backup PIN verification.", true, { skipStore: true });
        openBackupPinFallback(e.message || "Face Scan could not complete.");
    }
}

async function loginWithStrictFaceID() {
    const errBox = document.getElementById("authError");
    const faceBtn = document.getElementById("strictFaceLoginBtn");
    const username = document.getElementById("authUser").value.trim();
    if (!username) {
        errBox.style.color = "var(--danger)";
        errBox.innerText = "Type your Email ID first, then tap Unlock with 3D Face ID.";
        return;
    }
    if (faceBtn) { faceBtn.disabled = true; faceBtn.innerText = "🧬 Scanning 3D Face..."; }
    try {
        errBox.style.color = "var(--accent-primary)";
        const scan = await captureStrictFaceDescriptorWithLiveness((msg) => { errBox.innerText = msg; });
        errBox.innerText = "Verifying 128-D vector with KIZA Server...";
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/biometrics/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username, embedding: scan.embedding, liveness_delta: scan.livenessDelta,
                blink_detected: scan.blinkDetected, yaw_shift: scan.yawShift,
                device_id: CURRENT_DEVICE_ID, device_name: getFriendlyDeviceName(), client_gps: cachedClientGPS
            })
        }, 25000);
        if (!data.success) {
            errBox.style.color = "var(--danger)";
            errBox.innerText = data.message || "Strict Face ID rejected.";
            showNotification("Biometrics Rejected", data.message || "Identity mismatch.", true);
            return;
        }
        errBox.innerText = "";
        completeLoginAfterVerification(
            cleanDisplayNameOnly(data.username), data.db_username, data.role, data.face_id || scan.snapshot,
            true, data.reply, null, data.token_version || 1, data.session_sig,
            Boolean(data.has_face_embedding), Boolean(data.require_face_on_login)
        );
    } catch (e) {
        errBox.style.color = "var(--danger)";
        errBox.innerText = e.message || "Biometric scan failed.";
    } finally {
        if (faceBtn) { faceBtn.disabled = false; faceBtn.innerText = "🧬 Unlock with 3D Face ID"; }
    }
}

async function updateFaceID() {
    if (currentUser === "Guest" || isPinLocked) return;
    try {
        showNotification("3D Face Enrollment", "Look at your camera and BLINK or turn your head slightly...", false, { skipStore: true });
        const scan = await captureStrictFaceDescriptorWithLiveness((msg) => {
            document.getElementById("uiStatus").innerText = msg;
        });
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/biometrics/enroll`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                embedding: scan.embedding, face_id: scan.snapshot, keep_device_id: CURRENT_DEVICE_ID,
                blink_detected: scan.blinkDetected, yaw_shift: scan.yawShift, liveness_delta: scan.livenessDelta
            })
        }, 25000);
        document.getElementById("uiStatus").innerText = `${cleanDisplayNameOnly(currentUser)} • Rank ${currentRankNum}`;
        if (data.success) {
            updateRotatedSessionToken(data.new_token_version, data.session_sig);
            syncStrictFaceToggleUI(true, Boolean(data.require_face_on_login));
            if (scan.snapshot) {
                document.getElementById("savedFaceImg").src = scan.snapshot;
                document.getElementById("savedFaceImg").style.display = "block";
                safeSetItem("kiza_face", scan.snapshot);
                saveCurrentProfileToStorage(currentUser, currentDBUser, currentRole, scan.snapshot, currentSessionSig);
            }
            showNotification("Strict Face ID Enrolled", data.message, false, { skipStore: true });
        } else {
            showNotification("Enrollment Failed", data.message || "Could not save biometrics.", true);
        }
    } catch (e) {
        document.getElementById("uiStatus").innerText = `${cleanDisplayNameOnly(currentUser)} • Rank ${currentRankNum}`;
        showNotification("Biometric Error", e.message, true, { skipStore: true });
    }
}

// ==========================================================
// DEVICES, FILTERED LOGIN AUDIT + 1-CLICK CSV/PDF EXPORT & REMOTE LOGOUT
// ==========================================================
async function registerCurrentDeviceOnServer() {
    if (currentUser === "Guest") return;
    try {
        await fetch(`${SERVER_URL}/api/devices/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ device_id: CURRENT_DEVICE_ID, device_name: getFriendlyDeviceName(), client_gps: cachedClientGPS })
        });
    } catch (e) {}
}

async function fetchAndRenderActiveDevices() {
    const container = document.getElementById('activeDevicesListContainer');
    if (!container) return;
    container.innerHTML = `<div style="text-align:center; padding:6px;">Loading active devices...</div>`;
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/devices`, {}, 15000);
        container.innerHTML = "";
        const devs = data.devices || [];
        if (devs.length === 0) {
            container.innerHTML = `<div class="profile-list-item"><span>💻 ${escapeHtml(getFriendlyDeviceName())} (This Device)</span><span style="color:var(--success); font-weight:700;">Active</span></div>`;
            return;
        }
        devs.forEach(d => {
            const isThisDev = d.device_id === CURRENT_DEVICE_ID;
            const div = document.createElement('div');
            div.className = "profile-list-item";
            div.innerHTML = `
                <div>
                    <div style="font-weight:700;">💻 ${escapeHtml(d.device_name)} ${isThisDev ? '<span style="color:var(--success);">(This Device)</span>' : ''}</div>
                    <div style="font-size:10.5px; color:var(--text-muted);">IP: ${escapeHtml(d.ip)} • Active: ${escapeHtml(d.last_active)}</div>
                </div>
                ${!isThisDev ? `<button type="button" class="chip-btn" style="width:auto; padding:4px 10px; font-size:10.5px; color:var(--danger);" onclick="revokeSingleDeviceSession('${escapeHtml(d.device_id)}')">Sign Out</button>` : ''}
            `;
            container.appendChild(div);
        });
    } catch (e) {
        container.innerHTML = `<div class="profile-list-item"><span>💻 ${escapeHtml(getFriendlyDeviceName())}</span></div>`;
    }
}

async function fetchAndRenderLoginAudit() {
    const container = document.getElementById('loginAuditListContainer');
    if (!container) return;
    const q = (document.getElementById('auditSearchInput')?.value || "").trim();
    const statusFilter = document.getElementById('auditStatusFilter')?.value || "all";
    container.innerHTML = `<div style="text-align:center; padding:6px;">Loading login audit...</div>`;
    try {
        const url = `${SERVER_URL}/api/login_audit?q=${encodeURIComponent(q)}&status_filter=${encodeURIComponent(statusFilter)}`;
        const data = await fetchJsonWithTimeout(url, {}, 15000);
        container.innerHTML = "";
        cachedLoginAuditLogs = data.logs || [];
        if (!cachedLoginAuditLogs.length) {
            container.innerHTML = `<div style="color:var(--text-muted); text-align:center; padding:6px;">No matching sign-in records.</div>`;
            return;
        }
        cachedLoginAuditLogs.forEach(l => {
            const isFailed = String(l.status || "").toUpperCase().includes("FAIL");
            const div = document.createElement('div');
            div.className = "notif-item";
            div.style.padding = "7px 10px";
            div.innerHTML = `
                <div style="display:flex; justify-content:space-between; gap:6px;">
                    <span style="font-weight:700; color:${isFailed ? 'var(--danger)' : 'var(--success)'};">${isFailed ? '⚠️' : '✓'} ${escapeHtml(l.status)} • ${escapeHtml(l.username)}</span>
                    <span style="font-size:10px; color:var(--text-muted); white-space:nowrap;">${escapeHtml(l.time)}</span>
                </div>
                <div style="font-size:10.5px; color:var(--text-muted);">💻 ${escapeHtml(l.device)} • 🌐 ${escapeHtml(l.ip)} • 📍 ${escapeHtml(l.location)}</div>
            `;
            container.appendChild(div);
        });
    } catch (e) {
        container.innerHTML = `<div style="color:var(--text-muted); text-align:center;">Audit offline.</div>`;
    }
}

function exportLoginAuditCSV() {
    if (!cachedLoginAuditLogs.length) {
        showNotification("No Logs", "No audit rows to export.", true, { skipStore: true });
        return;
    }
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["Time", "Username", "Status", "Device", "IP", "Location"].join(",")];
    cachedLoginAuditLogs.forEach(l => lines.push([l.time, l.username, l.status, l.device, l.ip, l.location].map(esc).join(",")));
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `KIZA_Login_Audit_${Date.now()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function exportLoginAuditPDF() {
    if (!cachedLoginAuditLogs.length) {
        showNotification("No Logs", "No audit rows to export.", true, { skipStore: true });
        return;
    }
    if (window.jspdf && window.jspdf.jsPDF) {
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF({ unit: "pt", format: "a4" });
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(15);
        pdf.text("KIZA Security Login Audit Report", 40, 44);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(9.5);
        pdf.text(`Generated: ${new Date().toLocaleString()} • Entries: ${cachedLoginAuditLogs.length}`, 40, 62);
        let y = 88;
        cachedLoginAuditLogs.slice(0, 60).forEach((l) => {
            if (y > 780) { pdf.addPage(); y = 48; }
            pdf.setFont("helvetica", "bold");
            pdf.text(`[${l.time}] ${l.status} — ${l.username}`, 40, y);
            y += 13;
            pdf.setFont("helvetica", "normal");
            pdf.text(`Device: ${l.device} | IP: ${l.ip} | ${String(l.location || "").slice(0, 58)}`, 40, y);
            y += 18;
        });
        pdf.save(`KIZA_Login_Audit_${Date.now()}.pdf`);
    } else {
        exportLoginAuditCSV();
    }
}

async function revokeSingleDeviceSession(targetDevId) {
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/devices/revoke`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ device_id: targetDevId })
        }, 15000);
        if (data.success) {
            showNotification("Device Signed Out", "Session revoked!", false, { skipStore: true });
            await fetchAndRenderActiveDevices();
        }
    } catch (e) {}
}

async function logoutOtherDevicesViaFaceID() {
    try {
        showNotification("3D Face Check", "Look at camera and blink or turn your head slightly...", false, { skipStore: true });
        const scan = await captureStrictFaceDescriptorWithLiveness((msg) => {
            document.getElementById('uiStatus').innerText = msg;
        });
        document.getElementById('uiStatus').innerText = `${cleanDisplayNameOnly(currentUser)} • Rank ${currentRankNum}`;
        await executeRemoteLogoutRequest({
            embedding: scan.embedding, liveness_delta: scan.livenessDelta, blink_detected: scan.blinkDetected,
            yaw_shift: scan.yawShift, security_snap: scan.snapshot, keep_device_id: CURRENT_DEVICE_ID, client_gps: cachedClientGPS
        });
    } catch (e) {
        showNotification("Face ID Failed", e.message || "Use your Backup PIN below.", true, { skipStore: true });
    }
}

async function logoutOtherDevicesViaPin() {
    const pinVal = document.getElementById('remoteLogoutPinInput').value.trim();
    if (!/^\d{4,6}$/.test(pinVal)) {
        showNotification("Backup PIN Required", "Enter your 4 to 6 digit Backup PIN.", true, { skipStore: true });
        return;
    }
    await executeRemoteLogoutRequest({
        pin: pinVal, security_snap: captureSilentSecurityFrame(), keep_device_id: CURRENT_DEVICE_ID, client_gps: cachedClientGPS
    });
}

async function executeRemoteLogoutRequest(payloadObj) {
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/logout_all_devices`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payloadObj)
        }, 20000);
        if (data.success) {
            document.getElementById('remoteLogoutPinInput').value = "";
            updateRotatedSessionToken(data.new_token_version, data.session_sig);
            showNotification("Signed Out Other Devices", data.message, false, { skipStore: true });
            await fetchAndRenderActiveDevices();
        } else {
            showNotification("Verification Failed", data.message || "Failed.", true);
        }
    } catch (e) {
        showNotification("Error", e.message, true, { skipStore: true });
    }
}

// ==========================================================
// PIN GATE (BACKUP PIN FALLBACK + IDLE UNLOCK + PIN ROTATION)
// ==========================================================
function openPinGate(mode, customReason = "") {
    pinGateMode = mode;
    isPinLocked = true;
    document.getElementById('pinGateInput').value = "";
    document.getElementById('pinGateError').innerText = "";
    document.getElementById('pinGateTitle').innerText = mode === "setup" ? "🔢 Set Backup Security PIN" : "🔑 Security Backup PIN Challenge";
    document.getElementById('pinGateSubtitle').innerText = customReason || (mode === "setup" ? "Set a 4 to 6 digit Backup PIN (older sessions on other devices will automatically sign out)." : "Enter your 4 to 6 digit Backup PIN to verify your identity.");
    document.getElementById('pinGateSubmitBtn').innerText = mode === "setup" ? "Save Backup PIN" : "Verify PIN & Unlock";
    document.getElementById('pinGateModal').style.display = "flex";
    setTimeout(() => document.getElementById('pinGateInput').focus(), 100);
}

function closePinGate() {
    isPinLocked = false;
    document.getElementById('pinGateModal').style.display = "none";
    resetIdleLockTimer();
}

async function submitPinGate() {
    const pinVal = document.getElementById('pinGateInput').value.trim();
    const errEl = document.getElementById('pinGateError');
    if (!/^\d{4,6}$/.test(pinVal)) { errEl.innerText = "PIN must be 4 to 6 digits."; return; }
    errEl.style.color = "var(--accent-primary)";
    errEl.innerText = pinGateMode === "setup" ? "Saving PIN..." : "Verifying PIN...";

    if (pinGateMode === "setup") {
        try {
            let data = await fetchJsonWithTimeout(`${SERVER_URL}/api/set_pin`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ pin: pinVal, keep_device_id: CURRENT_DEVICE_ID })
            }, 20000);
            if (!data.success) { errEl.style.color = "var(--danger)"; errEl.innerText = data.message || "Failed."; return; }
            safeSetItem(getLocalHasPinKey(currentDBUser), "true");
            updateRotatedSessionToken(data.new_token_version, data.session_sig);
            closePinGate();
            showNotification("Backup PIN Updated", data.message || "Backup PIN saved & older sessions revoked.", false, { skipStore: true });
        } catch (e) {
            errEl.style.color = "var(--danger)"; errEl.innerText = e.message || "Network error.";
        }
    } else {
        try {
            const challengeTok = activeFaceChallengeToken || (pendingLoginData && pendingLoginData.challengeToken) || null;
            const targetU = pendingLoginData ? pendingLoginData.username : currentUser;
            let data = await fetchJsonWithTimeout(`${SERVER_URL}/api/verify_pin`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    username: targetU, pin: pinVal, challenge_token: challengeTok,
                    security_snap: captureSilentSecurityFrame(), client_gps: cachedClientGPS
                })
            }, 20000);
            if (!data.success) {
                errEl.style.color = "var(--danger)";
                errEl.innerText = data.message || "Invalid Backup PIN.";
                if (data.is_lockdown) { activeFaceChallengeToken = ""; pendingLoginData = null; }
                return;
            }
            activeFaceChallengeToken = "";
            closePinGate();
            if (pendingLoginData) {
                pendingLoginData = null;
                completeLoginAfterVerification(
                    cleanDisplayNameOnly(data.username), data.db_username, data.role, data.face_id,
                    true, data.reply || "Backup PIN verified.", null, data.token_version || 1, data.session_sig,
                    Boolean(data.has_face_embedding), Boolean(data.require_face_on_login)
                );
            }
        } catch (e) {
            errEl.style.color = "var(--danger)"; errEl.innerText = e.message || "Network error verifying PIN.";
        }
    }
}

// ==========================================================
// 4-TAB SETTINGS PANEL, PER-ACCOUNT ACCENT STUDIO & SAVED ACCOUNTS
// ==========================================================
function loadUserSettingsForAccount(dbUser = currentDBUser) {
    const perAcct = safeGetJSON(getSettingsStorageKey(dbUser), null);
    const base = safeGetJSON('kiza_settings', {});
    userSettings = { ...DEFAULT_USER_SETTINGS, ...base, ...(perAcct || {}) };
    applySettings();
}

function selectKizaAccentPreset(presetName) {
    userSettings.accentPreset = presetName || "kiza-emerald";
    saveSettings();
}

function switchSettingsTab(tabName) {
    const map = { general: 'General', security: 'Security', activity: 'Activity', accounts: 'Accounts' };
    Object.entries(map).forEach(([k, suffix]) => {
        const btn = document.getElementById(`setTab${suffix}`);
        const pane = document.getElementById(`setPane${suffix}`);
        if (btn) btn.classList.toggle('active', k === tabName);
        if (pane) pane.style.display = (k === tabName) ? 'flex' : 'none';
    });
    if (tabName === 'activity') {
        fetchAndRenderActiveDevices();
        fetchAndRenderLoginAudit();
    } else if (tabName === 'accounts') {
        renderProfileList();
    }
}

function applySettings() {
    const quickBtn = document.getElementById('quickThemeBtn');
    const sfxBtn = document.getElementById('sfxToggleBtn');
    const isDark = userSettings.theme === 'dark';
    const preset = userSettings.accentPreset || 'kiza-emerald';
    const density = userSettings.density || 'comfortable';
    const fontSz = userSettings.fontSize || 'normal';

    document.body.classList.toggle('dark-mode', isDark);
    document.body.setAttribute('data-kiza-accent', preset);
    document.body.classList.toggle('density-compact', density === 'compact');

    const fsMap = { small: '12px', normal: '13.5px', large: '15.5px' };
    document.documentElement.style.setProperty('--chat-font-size', fsMap[fontSz] || '13.5px');

    document.querySelectorAll('.accent-swatch-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.preset === preset);
    });

    const themeSel = document.getElementById('themeSelect');
    if (themeSel) themeSel.value = isDark ? 'dark' : 'light';
    const densSel = document.getElementById('densitySelect');
    if (densSel) densSel.value = density;
    const fsSel = document.getElementById('fontSizeSelect');
    if (fsSel) fsSel.value = fontSz;
    const idleSel = document.getElementById('idleLockSelect');
    if (idleSel) idleSel.value = String(userSettings.idleLockMinutes || '15');
    const vd = document.getElementById('voiceDefaultSelect');
    if (vd) vd.value = userSettings.voiceDefault || 'off';
    const nt = document.getElementById('notifToggleSelect');
    if (nt) nt.value = userSettings.showNotifs || 'on';

    if (quickBtn) quickBtn.innerText = isDark ? "☀️ Light" : "🌙 Dark";
    if (typeof sfxEnabled !== "undefined") sfxEnabled = (userSettings.sfx !== 'off');
    if (sfxBtn) sfxBtn.innerText = (userSettings.sfx !== 'off') ? "🎛️ SFX" : "🔇 Mute";
    if (typeof setSpeedMode === "function") setSpeedMode(userSettings.speedMode || "balanced", true);
    resetIdleLockTimer();
}

function saveSettings() {
    const themeSel = document.getElementById('themeSelect');
    const densSel = document.getElementById('densitySelect');
    const fsSel = document.getElementById('fontSizeSelect');
    const idleSel = document.getElementById('idleLockSelect');
    const vd = document.getElementById('voiceDefaultSelect');
    const nt = document.getElementById('notifToggleSelect');
    if (themeSel) userSettings.theme = themeSel.value;
    if (densSel) userSettings.density = densSel.value;
    if (fsSel) userSettings.fontSize = fsSel.value;
    if (idleSel) userSettings.idleLockMinutes = idleSel.value;
    if (vd) userSettings.voiceDefault = vd.value;
    if (nt) userSettings.showNotifs = nt.value;

    safeSetItem('kiza_settings', JSON.stringify(userSettings));
    if (currentDBUser && currentDBUser !== "guest") {
        safeSetItem(getSettingsStorageKey(currentDBUser), JSON.stringify(userSettings));
    }
    applySettings();
}

function toggleQuickTheme() {
    const sel = document.getElementById('themeSelect');
    if (sel) sel.value = userSettings.theme === 'dark' ? 'light' : 'dark';
    saveSettings();
}

function openSettings() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    if (typeof toggleMobileSidebar === "function") toggleMobileSidebar(false);
    document.getElementById('settingsModal').style.display = "flex";
    applySettings();
    switchSettingsTab('general');
    if (typeof refreshHardwareDeviceDropdowns === "function") refreshHardwareDeviceDropdowns();
}

function closeSettings() { document.getElementById('settingsModal').style.display = "none"; }

function renderProfileList() {
    const list = document.getElementById('profileListContainer');
    if (!list) return;
    list.innerHTML = "";
    if (!storedProfiles.length) {
        list.innerHTML = "<div style='font-size:12px; text-align:center; color:var(--text-muted);'>No saved accounts.</div>";
        return;
    }
    storedProfiles.forEach((prof, idx) => {
        let div = document.createElement('div');
        div.className = "profile-list-item";
        let isCurrent = (prof.username === currentUser);
        div.innerHTML = `
            <span style="font-weight:700; font-size:12.5px;">${escapeHtml(cleanDisplayNameOnly(prof.username))} ${isCurrent ? "<span style='color:var(--success); font-size:11px;'>(Active)</span>" : ""}</span>
            <div style="display:flex; gap:6px;">
                ${!isCurrent ? `<button class="chip-btn" style="padding:4px 11px; width:auto;" onclick="switchToProfile(${idx})">Switch</button>` : ''}
                <button class="chip-btn" style="color:var(--danger); padding:4px 10px; width:auto;" onclick="removeProfile(${idx})">✕</button>
            </div>
        `;
        list.appendChild(div);
    });
}

function saveCurrentProfileToStorage(username, db_username, role, face_id, sessionSig = null) {
    let safeDB = db_username || resolveDBUser(username);
    let existing = storedProfiles.find(p => p.username === username);
    if (existing) {
        existing.role = role; existing.db_username = safeDB;
        if (face_id) existing.face_id = face_id;
        if (sessionSig) existing.session_sig = sessionSig;
    } else {
        storedProfiles.push({ username, db_username: safeDB, role, face_id, session_sig: sessionSig || currentSessionSig });
    }
    safeSetItem('kiza_profiles', JSON.stringify(storedProfiles));
}

function removeProfile(idx) {
    let prof = storedProfiles[idx];
    storedProfiles.splice(idx, 1);
    safeSetItem('kiza_profiles', JSON.stringify(storedProfiles));
    if (prof && prof.username === currentUser) logoutUser();
    else renderProfileList();
}

async function switchToProfile(idx) {
    let prof = storedProfiles[idx];
    closeSettings();
    if (!prof || !prof.session_sig) {
        addIdentity();
        if (prof) document.getElementById('authUser').value = prof.db_username || prof.username;
        showNotification("Sign In Required", "Verify password or 3D Face ID to switch accounts.", false, { skipStore: true });
        return;
    }
    const safeDB = prof.db_username || resolveDBUser(prof.username);
    const savedTokVer = parseInt(localStorage.getItem(getTokenVerStorageKey(safeDB)) || "1", 10) || 1;
    const verified = await verifySessionWithServer(prof.username, savedTokVer, prof.session_sig);
    if (!verified) {
        addIdentity();
        document.getElementById('authUser').value = prof.db_username || prof.username;
        showNotification("Session Expired", "Enter password or 3D Face ID to re-verify.", true, { skipStore: true });
        return;
    }
    completeLoginAfterVerification(verified.username, verified.db_username, verified.role, prof.face_id, false, "", null, verified.token_version, verified.session_sig, Boolean(verified.has_face_embedding), Boolean(verified.require_face_on_login));
}

function addIdentity() {
    closeSettings();
    backToAuthMainPane();
    document.getElementById('authModal').style.display = "flex";
    document.getElementById('cancelAuthBtn').style.display = "inline-block";
    document.getElementById('authUser').value = "";
    document.getElementById('authPass').value = "";
}

function cancelAddIdentity() {
    document.getElementById('authModal').style.display = "none";
    document.getElementById('cancelAuthBtn').style.display = "none";
}

function switchAuthMode(mode) {
    authMode = mode;
    document.getElementById('loginTab')?.classList.toggle('active', mode === 'login');
    document.getElementById('signupTab')?.classList.toggle('active', mode === 'signup');
    const pinWrap = document.getElementById('signupPinContainer');
    if (pinWrap) pinWrap.style.display = mode === 'signup' ? 'flex' : 'none';
    const subBtn = document.getElementById('authSubmitBtn');
    if (subBtn) subBtn.innerText = mode === 'signup' ? "Send Verification Code →" : "Sign In";
    const err = document.getElementById('authError');
    if (err) err.innerText = "";
}

function backToAuthMainPane() {
    document.getElementById('authMainPane').style.display = "flex";
    document.getElementById('authOtpScreen').style.display = "none";
    document.getElementById('authForgotScreen').style.display = "none";
    const err = document.getElementById('authError');
    if (err) err.innerText = "";
}

// ==========================================================
// SIGNUP EMAIL OTP & FORGOT PASSWORD OTP (REGISTERED EMAILS ONLY)
// ==========================================================
function startResendCooldown(btnId, seconds = 40, timerSlot = "signup") {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    if (timerSlot === "signup" && signupOtpCooldownTimer) clearInterval(signupOtpCooldownTimer);
    if (timerSlot === "forgot" && forgotOtpCooldownTimer) clearInterval(forgotOtpCooldownTimer);
    let rem = Math.max(1, parseInt(seconds, 10) || 40);
    btn.disabled = true;
    btn.innerText = `🔄 Resend (${rem}s)`;
    const id = setInterval(() => {
        rem -= 1;
        if (rem <= 0) {
            clearInterval(id);
            btn.disabled = false;
            btn.innerText = "🔄 Resend Code";
        } else {
            btn.innerText = `🔄 Resend (${rem}s)`;
        }
    }, 1000);
    if (timerSlot === "signup") signupOtpCooldownTimer = id;
    else forgotOtpCooldownTimer = id;
}

async function sendGmailOtpCode(isResend = false) {
    const email = (signupOtpPending?.email || document.getElementById('authUser').value || "").trim().toLowerCase();
    const statusEl = document.getElementById(isResend ? 'otpScreenStatus' : 'authError');
    if (!email) return false;
    if (statusEl) { statusEl.style.color = "var(--accent-primary)"; statusEl.innerText = "Sending 6-digit verification code..."; }

    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/auth/send_otp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, page_gate_token: window.__kizaPageGateToken || "" })
        }, 25000);

        if (data.gate_expired) { reopenTurnstileGateForExpiredPass(data.message); return false; }
        if (!data.success) {
            if (statusEl) { statusEl.style.color = "var(--danger)"; statusEl.innerText = data.message || "Could not send code."; }
            if (data.retry_after_seconds) startResendCooldown("sendOtpBtn", data.retry_after_seconds, "signup");
            return false;
        }
        document.getElementById('authMainPane').style.display = "none";
        document.getElementById('authForgotScreen').style.display = "none";
        document.getElementById('authOtpScreen').style.display = "flex";
        document.getElementById('otpTargetEmailDisplay').innerText = email;
        document.getElementById('authOtpInput').value = "";
        const otpSt = document.getElementById('otpScreenStatus');
        if (otpSt) { otpSt.style.color = "var(--accent-primary)"; otpSt.innerText = data.message || "Code sent! Check Inbox or Spam."; }
        startResendCooldown("sendOtpBtn", data.resend_after_seconds || 40, "signup");
        setTimeout(() => document.getElementById('authOtpInput')?.focus(), 100);
        return true;
    } catch (err) {
        if (statusEl) { statusEl.style.color = "var(--danger)"; statusEl.innerText = err.message; }
        return false;
    }
}

async function verifyOtpAndCompleteSignup() {
    if (!signupOtpPending) { backToAuthMainPane(); return; }
    const code = (document.getElementById('authOtpInput')?.value || "").trim();
    const st = document.getElementById('otpScreenStatus');
    const btn = document.getElementById('verifyOtpConfirmBtn');
    if (!/^\d{6}$/.test(code)) {
        if (st) { st.style.color = "var(--danger)"; st.innerText = "Enter the 6-digit numeric code."; }
        return;
    }
    if (st) { st.style.color = "var(--accent-primary)"; st.innerText = "Verifying code & creating account..."; }
    if (btn) btn.disabled = true;

    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/auth`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username: signupOtpPending.email,
                password: signupOtpPending.password,
                action: "signup",
                full_name: signupOtpPending.fullName,
                otp_code: code,
                pin: signupOtpPending.pin,
                face_id: signupOtpPending.faceData,
                security_snap: signupOtpPending.silentSnap,
                client_gps: cachedClientGPS,
                device_id: CURRENT_DEVICE_ID,
                device_name: getFriendlyDeviceName(),
                page_gate_token: window.__kizaPageGateToken || ""
            })
        }, 25000);

        if (data.gate_expired) { reopenTurnstileGateForExpiredPass(data.message); return; }
        if (!data.success) {
            if (st) { st.style.color = "var(--danger)"; st.innerText = data.message || "Verification failed."; }
            return;
        }
        signupOtpPending = null;
        backToAuthMainPane();
        document.getElementById('authPin').value = "";
        await finalizeLogin(
            cleanDisplayNameOnly(data.username), data.db_username || resolveDBUser(data.username), data.role,
            data.face_id, true, data.reply, data.audio_base64, data.token_version || 1,
            false, data.session_sig || "", Boolean(data.has_face_embedding), Boolean(data.require_face_on_login)
        );
    } catch (err) {
        if (st) { st.style.color = "var(--danger)"; st.innerText = err.message; }
    } finally {
        if (btn) btn.disabled = false;
    }
}

function openForgotPasswordMode() {
    document.getElementById('authMainPane').style.display = "none";
    document.getElementById('authOtpScreen').style.display = "none";
    document.getElementById('authForgotScreen').style.display = "flex";
    document.getElementById('forgotStep1').style.display = "flex";
    document.getElementById('forgotStep2').style.display = "none";
    document.getElementById('forgotStatusMsg').innerText = "";
    const curEmail = (document.getElementById('authUser')?.value || "").trim();
    if (curEmail) document.getElementById('forgotEmailInput').value = curEmail;
    setTimeout(() => document.getElementById('forgotEmailInput')?.focus(), 80);
}

async function sendForgotPasswordOtp() {
    const email = (document.getElementById('forgotEmailInput')?.value || "").trim().toLowerCase();
    const st = document.getElementById('forgotStatusMsg');
    if (!email || !email.includes("@")) {
        if (st) { st.style.color = "var(--danger)"; st.innerText = "Enter your registered email address."; }
        return;
    }
    if (st) { st.style.color = "var(--accent-primary)"; st.innerText = "Checking registered email & sending reset code..."; }
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/auth/forgot_password/send_otp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, page_gate_token: window.__kizaPageGateToken || "" })
        }, 25000);
        if (data.gate_expired) { reopenTurnstileGateForExpiredPass(data.message); return; }
        if (!data.success) {
            if (st) { st.style.color = "var(--danger)"; st.innerText = data.message || "Could not send reset code."; }
            if (data.retry_after_seconds) startResendCooldown("forgotResendBtn", data.retry_after_seconds, "forgot");
            return;
        }
        document.getElementById('forgotStep1').style.display = "none";
        document.getElementById('forgotStep2').style.display = "flex";
        document.getElementById('forgotTargetEmailLabel').innerText = email;
        if (st) { st.style.color = "var(--success)"; st.innerText = data.message || "Reset code sent!"; }
        startResendCooldown("forgotResendBtn", data.resend_after_seconds || 40, "forgot");
        setTimeout(() => document.getElementById('forgotOtpInput')?.focus(), 80);
    } catch (err) {
        if (st) { st.style.color = "var(--danger)"; st.innerText = err.message; }
    }
}

async function submitForgotPasswordReset() {
    const email = (document.getElementById('forgotEmailInput')?.value || "").trim().toLowerCase();
    const otp_code = (document.getElementById('forgotOtpInput')?.value || "").trim();
    const new_password = (document.getElementById('forgotNewPassInput')?.value || "").trim();
    const st = document.getElementById('forgotStatusMsg');
    if (!/^\d{6}$/.test(otp_code)) {
        if (st) { st.style.color = "var(--danger)"; st.innerText = "Enter the 6-digit reset code."; }
        return;
    }
    if (new_password.length < 6) {
        if (st) { st.style.color = "var(--danger)"; st.innerText = "New password must be at least 6 characters."; }
        return;
    }
    if (st) { st.style.color = "var(--accent-primary)"; st.innerText = "Resetting password..."; }
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/auth/forgot_password/reset`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, otp_code, new_password, page_gate_token: window.__kizaPageGateToken || "" })
        }, 25000);
        if (data.gate_expired) { reopenTurnstileGateForExpiredPass(data.message); return; }
        if (!data.success) {
            if (st) { st.style.color = "var(--danger)"; st.innerText = data.message || "Reset failed."; }
            return;
        }
        backToAuthMainPane();
        switchAuthMode("login");
        document.getElementById('authUser').value = email;
        document.getElementById('authPass').value = "";
        const err = document.getElementById('authError');
        if (err) { err.style.color = "var(--success)"; err.innerText = data.message || "Password reset! Sign in now."; }
    } catch (err) {
        if (st) { st.style.color = "var(--danger)"; st.innerText = err.message; }
    }
}

// ==========================================================
// ROLE UI, LOGIN COMPLETION & AUTH ENDPOINTS
// ==========================================================
function applyRoleUI(roleStr) {
    currentRole = formatCleanRole(roleStr, currentDBUser);
    currentRankNum = computeRankNumber(currentRole, currentDBUser);
    safeSetItem('kiza_role', currentRole);
    saveCurrentProfileToStorage(currentUser, currentDBUser, currentRole, localStorage.getItem('kiza_face'), currentSessionSig);
    document.getElementById('roleVal').innerText = `Rank ${currentRankNum} • ${currentRole}`;
    if (currentRankNum <= 4) {
        document.getElementById('masterCmds').style.display = "flex";
        document.querySelectorAll('.owner-only').forEach(el => el.style.display = currentRankNum <= 2 ? "inline-flex" : "none");
        document.querySelectorAll('.top3-only').forEach(el => el.style.display = currentRankNum <= 3 ? "inline-flex" : "none");
    } else {
        document.getElementById('masterCmds').style.display = "none";
    }
}

function completeLoginAfterVerification(username, db_username, role, face_id, playGreeting = true, replyMsg = "", audioBase64 = null, tokenVersion = 1, sessionSig = "", hasFaceEmbed = false, reqFaceOnLogin = false) {
    lastLoginTimestamp = Date.now();
    currentUser = username || "Guest";
    currentDBUser = (db_username && db_username !== "undefined") ? db_username : resolveDBUser(currentUser);
    currentTokenVersion = tokenVersion || 1;
    currentSessionSig = sessionSig || "";
    currentSessionId = generateSessionId();

    const savedIdx = parseInt(localStorage.getItem(getAlertIdxStorageKey(currentDBUser)) || "0", 10);
    alertIndex = isNaN(savedIdx) ? 0 : savedIdx;

    safeSetItem('kiza_user', currentUser);
    safeSetItem('kiza_db', currentDBUser);
    safeSetItem('kiza_sig', currentSessionSig);
    safeSetItem(getSessionSigStorageKey(currentDBUser), currentSessionSig);
    safeSetItem(getTokenVerStorageKey(currentDBUser), String(currentTokenVersion));
    if (face_id) safeSetItem('kiza_face', face_id);

    loadUserSettingsForAccount(currentDBUser);
    applyRoleUI(role);
    syncStrictFaceToggleUI(hasFaceEmbed, reqFaceOnLogin);
    document.getElementById('authModal').style.display = "none";
    document.getElementById('authError').innerText = "";
    showAuthFacePreview(false);
    closePinGate();

    const cleanName = cleanDisplayNameOnly(currentUser);
    document.getElementById('idVal').innerText = cleanName;
    const savedFace = face_id || localStorage.getItem('kiza_face');
    const faceImg = document.getElementById('savedFaceImg');
    if (savedFace) { faceImg.src = savedFace; faceImg.style.display = "block"; } else faceImg.style.display = "none";

    document.getElementById('uiStatus').innerText = `${cleanName} • Rank ${currentRankNum}`;
    updateUnreadBadges();
    registerCurrentDeviceOnServer();
    refreshSidebarChatSessions();
    renderPinnedMessagesSidebar();
    renderCustomGemsBar();
    syncUserGemsWithServer();
    loadUserProfileAndMemory();
    if (typeof fetchAndRenderTopAnnouncement === "function") fetchAndRenderTopAnnouncement();

    if (playGreeting && replyMsg) {
        showNotification("Welcome", replyMsg, false, { skipStore: true });
        if (audioBase64) playKizaAudio(audioBase64, replyMsg);
    }
    document.getElementById('actionLog').innerHTML = '<div>> <b>[KIZA]:</b> Hi! Ask me in English, Hindi, or Punjabi—for live news with clickable sources, photorealistic HD pictures &amp; videos, presentations, Word, Excel, PDFs, or working web apps. Attach up to 5 files right here in chat!</div>';
    checkAndRenderLiveCallMinutes();
    initWebSocket();
    resetIdleLockTimer();
}

async function finalizeLogin(username, db_username, role, face_id, playGreeting = true, replyMsg = "", audioBase64 = null, tokenVersion = 1, requirePinChallenge = false, sessionSig = "", hasFaceEmbed = false, reqFaceOnLogin = false) {
    if (requirePinChallenge) {
        pendingLoginData = { username, db_username, role, face_id, playGreeting, replyMsg, audioBase64, tokenVersion, sessionSig };
        document.getElementById('authModal').style.display = "none";
        openPinGate("verify", "🔑 New browser or unrecognized IP detected! Enter your 4 to 6 digit Backup PIN:");
        return;
    }
    completeLoginAfterVerification(username, db_username, role, face_id, playGreeting, replyMsg, audioBase64, tokenVersion, sessionSig, hasFaceEmbed, reqFaceOnLogin);
}

async function verifySessionWithServer(username, tokenVersion, sessionSig) {
    if (!sessionSig) return null;
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/verify_session`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username, device_id: CURRENT_DEVICE_ID, token_version: Number(tokenVersion) || 1, session_sig: sessionSig })
        }, 18000);
        return (data && data.success) ? data : null;
    } catch (e) {
        return null;
    }
}

function forceLogout() {
    clearTimeout(idleLockTimer);
    activeFaceChallengeToken = "";
    pendingLoginData = null;
    closePinGate();
    showAuthFacePreview(false);
    localStorage.removeItem('kiza_user');
    localStorage.removeItem('kiza_db');
    localStorage.removeItem('kiza_role');
    localStorage.removeItem('kiza_face');
    localStorage.removeItem('kiza_sig');
    currentUser = "Guest";
    currentDBUser = "guest";
    currentRankNum = 5;
    currentSessionSig = "";
    document.getElementById('idVal').innerText = "Guest";
    document.getElementById('roleVal').innerText = "Signed Out";
    document.getElementById('uiStatus').innerText = "Ready";
    if (typeof updateUnreadBadges === "function") updateUnreadBadges();
    if (ws) { try { ws.onclose = null; ws.close(); } catch (e) {} ws = null; wsConnected = false; }
    backToAuthMainPane();
    document.getElementById('authModal').style.display = "flex";
    document.getElementById('cancelAuthBtn').style.display = "none";
    document.getElementById('masterCmds').style.display = "none";
    closeSettings();
}

function logoutUser() {
    forceLogout();
    document.getElementById('authUser').value = "";
    document.getElementById('authPass').value = "";
    document.getElementById('authError').innerText = "";
}

async function handleGoogleLogin(response) {
    const errBox = document.getElementById('authError');
    errBox.style.color = "var(--accent-primary)";
    errBox.innerText = "Verifying Google Sign-In with KIZA Brain...";
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/google_auth`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                token: response.credential,
                page_gate_token: window.__kizaPageGateToken || "",
                client_gps: cachedClientGPS,
                device_id: CURRENT_DEVICE_ID,
                device_name: getFriendlyDeviceName()
            })
        }, 25000);
        if (data.gate_expired) { reopenTurnstileGateForExpiredPass(data.message); return; }
        if (!data.success) {
            errBox.style.color = "var(--danger)";
            errBox.innerText = data.message || "Google Sign-In failed.";
            showNotification("Access Denied", data.message || "Access Denied", true);
            return;
        }
        if (data.require_face_challenge && data.face_challenge_token) {
            await runMandatoryFaceLoginChallenge(data.face_challenge_token, data.username);
            return;
        }
        await finalizeLogin(
            cleanDisplayNameOnly(data.username), data.db_username, data.role, data.face_id,
            true, data.reply, data.audio_base64, data.token_version || 1,
            Boolean(data.require_pin_challenge), data.session_sig || "",
            Boolean(data.has_face_embedding), Boolean(data.require_face_on_login)
        );
    } catch (err) {
        errBox.style.color = "var(--danger)";
        errBox.innerText = `Google Sign-In Error: ${err.message}`;
    }
}

async function performAuth() {
    const errBox = document.getElementById('authError');
    const submitBtn = document.getElementById('authSubmitBtn');
    const username = document.getElementById('authUser').value.trim().toLowerCase();
    const password = document.getElementById('authPass').value.trim();
    const fullName = (document.getElementById('authFullName')?.value || "").trim();
    const pinInput = document.getElementById('authPin').value.trim();

    if (!username || !password) {
        errBox.style.color = "var(--danger)";
        errBox.innerText = "Please enter both Email ID and Password.";
        return;
    }

    const faceData = captureFaceSnapshot();
    const silentSecuritySnap = captureSilentSecurityFrame();

    // SIGNUP: Automatically validate & send 6-digit Email OTP first
    if (authMode === "signup") {
        if (password.length < 6) {
            errBox.style.color = "var(--danger)";
            errBox.innerText = "Password must be at least 6 characters.";
            return;
        }
        if (!/^\d{4,6}$/.test(pinInput)) {
            errBox.style.color = "var(--danger)";
            errBox.innerText = "Please enter a 4 to 6 digit numeric Backup PIN.";
            return;
        }
        signupOtpPending = { email: username, password, fullName, pin: pinInput, faceData, silentSnap: silentSecuritySnap };
        if (submitBtn) { submitBtn.disabled = true; submitBtn.innerText = "Sending Code..."; }
        await sendGmailOtpCode(false);
        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerText = "Send Verification Code →"; }
        return;
    }

    // SIGN IN
    errBox.style.color = "var(--accent-primary)";
    errBox.innerText = "Verifying credentials...";
    if (submitBtn) { submitBtn.disabled = true; submitBtn.innerText = "Signing in..."; }

    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/auth`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username, password, action: "login", face_id: faceData, security_snap: silentSecuritySnap,
                client_gps: cachedClientGPS, device_id: CURRENT_DEVICE_ID, device_name: getFriendlyDeviceName(),
                page_gate_token: window.__kizaPageGateToken || ""
            })
        }, 25000);
        if (data.gate_expired) { reopenTurnstileGateForExpiredPass(data.message); return; }
        if (!data.success) {
            errBox.style.color = "var(--danger)";
            errBox.innerText = data.message || "Invalid credentials.";
            if (data.is_lockdown && typeof recordGlobalLockdownToEveryone === "function") {
                recordGlobalLockdownToEveryone("🚨 System Lockdown Active", data.message);
            }
            showNotification("Access Denied", data.message || "Invalid credentials.", true);
            return;
        }
        if (data.require_face_challenge && data.face_challenge_token) {
            await runMandatoryFaceLoginChallenge(data.face_challenge_token, data.username);
            return;
        }
        errBox.innerText = "";
        await finalizeLogin(
            cleanDisplayNameOnly(data.username), data.db_username || resolveDBUser(data.username), data.role,
            data.face_id || faceData, true, data.reply, data.audio_base64, data.token_version || 1,
            Boolean(data.require_pin_challenge), data.session_sig || "",
            Boolean(data.has_face_embedding), Boolean(data.require_face_on_login)
        );
    } catch (err) {
        errBox.style.color = "var(--danger)";
        errBox.innerText = `Sign-In Error: ${err.message}`;
    } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerText = authMode === "signup" ? "Send Verification Code →" : "Sign In"; }
    }
}
