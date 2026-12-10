// ==========================================================
// KIZA v12.4.4 — AUTH, STRICT DB-ID ACCOUNT SWITCHER, 3D ANTI-SPOOF FACE 2FA & IDLE LOCK
// ==========================================================
const SERVER_URL = "https://kiza-brain.onrender.com";
const WS_URL = "wss://kiza-brain.onrender.com/api/ws";
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
const IDLE_LOCK_MS = 30 * 60 * 1000;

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
let currentArchiveExportData = [];
let currentSessionId = generateSessionId();
let currentNotifFilter = "all";
let lastLockdownSignature = "";

let pinGateMode = "setup";
let isPinLocked = false;
let pendingLoginData = null;
let activeFaceChallengeToken = "";
let idleLockTimer = null;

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

function getProfileUniqueId(prof) {
    if (!prof) return "";
    const raw = prof.db_username || prof.dbUser || prof.email || prof.username || "";
    return String(raw).trim().toLowerCase();
}

let storedProfiles = (function loadAndDedupeProfiles() {
    const rawList = safeGetJSON('kiza_profiles', []);
    if (!Array.isArray(rawList)) return [];
    const seen = new Map();
    rawList.forEach(p => {
        if (!p || (!p.db_username && !p.username)) return;
        const uid = getProfileUniqueId(p);
        if (!uid) return;
        const prev = seen.get(uid);
        if (!prev || (!prev.session_sig && p.session_sig)) {
            seen.set(uid, p);
        }
    });
    return Array.from(seen.values());
})();

let userSettings = safeGetJSON('kiza_settings', { theme: 'light', voiceDefault: 'off', showNotifs: 'on', sfx: 'on' });

function generateSessionId() {
    return 'sess_' + Math.random().toString(36).substr(2, 9) + '_' + Date.now();
}

// Strict Master Owner check: ONLY viyan_arora_owner DB ID (never display names)
function isMasterOwnerUser(nameStr) {
    if (!nameStr) return false;
    const s = String(nameStr).toLowerCase().trim();
    if (s === "viyan_arora_owner") return true;
    if (nameStr === currentUser && currentUser !== "Guest") {
        return String(currentDBUser || "").toLowerCase().trim() === "viyan_arora_owner";
    }
    return false;
}

function cleanDisplayNameOnly(nameStr) {
    if (!nameStr) return "User";
    return String(nameStr)
        .replace(/\s*\((master owner|owner|admin|mod|moderator|user|operative|you)\)/gi, '')
        .trim();
}

function formatCleanRole(roleStr, dbUserHint = "") {
    if (String(dbUserHint || "").toLowerCase().trim() === "viyan_arora_owner") return "MASTER OWNER";
    const r = String(roleStr || "USER").toUpperCase().split("/")[0].trim();
    if (r.includes("MASTER")) return "USER";
    if (r.includes("OWNER")) return "OWNER";
    if (r.includes("MOD")) return "MODERATOR";
    if (r.includes("ADMIN")) return "ADMIN";
    if (r.includes("LOCKED")) return "LOCKED";
    return "USER";
}

function computeRankNumber(roleStr, dbUserHint = "") {
    if (String(dbUserHint || "").toLowerCase().trim() === "viyan_arora_owner") return 1;
    const cleanR = formatCleanRole(roleStr, dbUserHint);
    if (cleanR === "MASTER OWNER") return 1;
    if (cleanR === "OWNER") return 2;
    if (cleanR === "MODERATOR") return 3;
    if (cleanR === "ADMIN") return 4;
    return 5;
}

function resolveDBUser(nameStr) {
    if (!nameStr || nameStr === "undefined") return "guest";
    let d = String(nameStr).toLowerCase().trim();
    if (d === "viyan_arora_owner") return "viyan_arora_owner";
    if (d === "admin1" || d.startsWith("admin1 ")) return "admin1";
    if (d === "mod1" || d.startsWith("mod1 ")) return "mod1";
    return d.replace(/\s*\((master owner|owner|admin|mod|moderator|user|you)\)/gi, "").trim();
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
// 30-MINUTE AUTO-IDLE LOCK (FOR SHARED PCs / SCHOOL LABS)
// ==========================================================
function resetIdleLockTimer() {
    clearTimeout(idleLockTimer);
    if (currentUser === "Guest" || isPinLocked) return;
    idleLockTimer = setTimeout(() => {
        if (currentUser !== "Guest" && !isPinLocked) {
            openPinGate("verify", "🔒 Auto-locked after 30 minutes of inactivity. Enter your Backup PIN to resume:");
        }
    }, IDLE_LOCK_MS);
}
["mousedown", "keydown", "touchstart"].forEach(ev => {
    window.addEventListener(ev, resetIdleLockTimer, { passive: true });
});

// ==========================================================
// AUTO-ATTACH SIGNED X-KIZA-TOKEN TO ALL SERVER REQUESTS
// ==========================================================
(function installSecureFetchInterceptor() {
    const origFetch = window.fetch.bind(window);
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
        const isPublicRoute = /\/api\/(gate\/verify|auth|auth\/send_otp|google_auth|verify_session|biometrics\/login|biometrics\/verify_challenge|verify_pin|updates)|\/health/.test(url);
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
            throw new Error("Request timed out (25s) — Render is waking up or restarting. Wait 10s and try again.");
        }
        throw err;
    }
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
        navigator.geolocation.watchPosition(
            (pos) => updateLiveLocationAndWeatherFromCoords(pos.coords.latitude, pos.coords.longitude),
            () => {},
            { enableHighAccuracy: true, maximumAge: 90000 }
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

function ptDist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function computeEyeAspectRatio(landmarks) {
    const calcEye = (pts) => {
        const v1 = ptDist(pts[1], pts[5]);
        const v2 = ptDist(pts[2], pts[4]);
        const h = ptDist(pts[0], pts[3]) || 1;
        return (v1 + v2) / (2.0 * h);
    };
    return (calcEye(landmarks.getLeftEye()) + calcEye(landmarks.getRightEye())) / 2.0;
}

function compute3DYawRatio(landmarks) {
    const jaw = landmarks.getJawOutline();
    const nose = landmarks.getNose()[3];
    const leftEdge = jaw[1];
    const rightEdge = jaw[15];
    const dL = Math.max(1, nose.x - leftEdge.x);
    const dR = Math.max(1, rightEdge.x - nose.x);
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
    if (!cameraReady || !activeStream) {
        throw new Error("Camera is offline or permission denied.");
    }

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

        if (samples.length < 4) {
            throw new Error("Face not clearly visible. Move into brighter lighting.");
        }

        const first = samples[0];
        const last = samples[samples.length - 1];

        let maxSelfDist = 0;
        for (const s of samples) {
            const d = faceapi.euclideanDistance(first.descriptor, s.descriptor);
            if (d > maxSelfDist) maxSelfDist = d;
        }
        if (maxSelfDist > 0.44) {
            throw new Error("Face changed during scan. Keep only your own face in frame.");
        }

        const ears = samples.map(s => s.ear);
        const minEar = Math.min(...ears);
        const maxEar = Math.max(...ears);
        const blinkDetected = ((maxEar - minEar) >= 0.058) || (maxEar >= 0.24 && minEar <= 0.205);

        const yaws = samples.map(s => s.yaw);
        const yawShift = Number((Math.max(...yaws) - Math.min(...yaws)).toFixed(3));
        const headDelta = Number(Math.hypot(last.nose.x - first.nose.x, last.nose.y - first.nose.y).toFixed(2));

        if (!blinkDetected && yawShift < 0.085) {
            throw new Error("🛡️ Anti-Photo Check failed: Static or shaken photos are blocked! Blink once OR turn your head left/right.");
        }

        return {
            embedding: Array.from(last.descriptor),
            blinkDetected,
            yawShift,
            livenessDelta: headDelta,
            snapshot: captureSilentSecurityFrame()
        };
    } finally {
        showAuthFacePreview(false);
    }
}

function syncStrictFaceToggleUI(hasEmbed, isEnabled) {
    const chk = document.getElementById("requireFaceLoginToggle");
    const hint = document.getElementById("strictFaceToggleHint");
    if (!chk) return;
    chk.checked = Boolean(isEnabled);
    chk.disabled = !hasEmbed;
    if (hint) {
        hint.textContent = hasEmbed
            ? (isEnabled ? "✅ Active: Every Google & Password sign-in requires a 3D Face Scan (with Backup PIN fallback)." : "Enrolled! Flip the switch above to require a 3D Face Scan on every login.")
            : "Enroll your 128-D Face ID above first to enable mandatory Face Scan on every login.";
    }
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

// ==========================================================
// MANDATORY 2FA FACE SCAN WITH AUTOMATIC BACKUP PIN FALLBACK
// ==========================================================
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
            if (data.is_lockdown) {
                errBox.style.color = "var(--danger)";
                errBox.innerText = data.message;
                return;
            }
            showNotification("Face ID Mismatch", "Switching to Backup PIN verification.", true, { skipStore: true });
            openBackupPinFallback(data.message || "Face ID didn't match.");
            return;
        }
        activeFaceChallengeToken = "";
        errBox.innerText = "";
        completeLoginAfterVerification(
            cleanDisplayNameOnly(data.username),
            data.db_username,
            data.role,
            data.face_id || scan.snapshot,
            true,
            data.reply,
            null,
            data.token_version || 1,
            data.session_sig,
            true,
            true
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
                username,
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
            errBox.style.color = "var(--danger)";
            errBox.innerText = data.message || "Strict Face ID rejected.";
            showNotification("Biometrics Rejected", data.message || "Identity mismatch.", true);
            return;
        }
        errBox.innerText = "";
        completeLoginAfterVerification(
            cleanDisplayNameOnly(data.username),
            data.db_username,
            data.role,
            data.face_id || scan.snapshot,
            true,
            data.reply,
            null,
            data.token_version || 1,
            data.session_sig,
            Boolean(data.has_face_embedding),
            Boolean(data.require_face_on_login)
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
                embedding: scan.embedding,
                face_id: scan.snapshot,
                keep_device_id: CURRENT_DEVICE_ID,
                blink_detected: scan.blinkDetected,
                yaw_shift: scan.yawShift,
                liveness_delta: scan.livenessDelta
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
// DEVICES, LOGIN AUDIT & EMERGENCY REMOTE LOGOUT
// ==========================================================
async function registerCurrentDeviceOnServer() {
    if (currentUser === "Guest") return;
    try {
        await fetch(`${SERVER_URL}/api/devices/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                device_id: CURRENT_DEVICE_ID,
                device_name: getFriendlyDeviceName(),
                client_gps: cachedClientGPS
            })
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
    container.innerHTML = `<div style="text-align:center; padding:6px;">Loading login audit...</div>`;
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/login_audit`, {}, 15000);
        container.innerHTML = "";
        const logs = data.logs || [];
        if (logs.length === 0) {
            container.innerHTML = `<div style="color:var(--text-muted); text-align:center; padding:6px;">No recent sign-in records.</div>`;
            return;
        }
        logs.forEach(l => {
            const isFailed = String(l.status || "").includes("FAIL");
            const div = document.createElement('div');
            div.className = "notif-item";
            div.style.padding = "7px 10px";
            div.innerHTML = `
                <div style="display:flex; justify-content:space-between; gap:6px;">
                    <span style="font-weight:700; color:${isFailed ? 'var(--danger)' : 'var(--success)'};">${isFailed ? '⚠️' : '✓'} ${escapeHtml(l.status)} • ${escapeHtml(l.device)}</span>
                    <span style="font-size:10px; color:var(--text-muted); white-space:nowrap;">${escapeHtml(l.time)}</span>
                </div>
                <div style="font-size:10.5px; color:var(--text-muted);">🌐 IP: ${escapeHtml(l.ip)} • 📍 ${escapeHtml(l.location)}</div>
            `;
            container.appendChild(div);
        });
    } catch (e) {
        container.innerHTML = `<div style="color:var(--text-muted); text-align:center;">Audit offline.</div>`;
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
            embedding: scan.embedding,
            liveness_delta: scan.livenessDelta,
            blink_detected: scan.blinkDetected,
            yaw_shift: scan.yawShift,
            security_snap: scan.snapshot,
            keep_device_id: CURRENT_DEVICE_ID,
            client_gps: cachedClientGPS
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
        pin: pinVal,
        security_snap: captureSilentSecurityFrame(),
        keep_device_id: CURRENT_DEVICE_ID,
        client_gps: cachedClientGPS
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
    if (!/^\d{4,6}$/.test(pinVal)) {
        errEl.innerText = "PIN must be 4 to 6 digits.";
        return;
    }
    errEl.style.color = "var(--accent-primary)";
    errEl.innerText = pinGateMode === "setup" ? "Saving PIN..." : "Verifying PIN...";

    if (pinGateMode === "setup") {
        try {
            let data = await fetchJsonWithTimeout(`${SERVER_URL}/api/set_pin`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ pin: pinVal, keep_device_id: CURRENT_DEVICE_ID })
            }, 20000);
            if (!data.success) {
                errEl.style.color = "var(--danger)";
                errEl.innerText = data.message || "Failed.";
                return;
            }
            safeSetItem(getLocalHasPinKey(currentDBUser), "true");
            updateRotatedSessionToken(data.new_token_version, data.session_sig);
            closePinGate();
            showNotification("Backup PIN Updated", data.message || "Backup PIN saved & older sessions revoked.", false, { skipStore: true });
        } catch (e) {
            errEl.style.color = "var(--danger)";
            errEl.innerText = e.message || "Network error.";
        }
    } else {
        try {
            const challengeTok = activeFaceChallengeToken || (pendingLoginData && pendingLoginData.challengeToken) || null;
            const targetU = pendingLoginData ? pendingLoginData.username : currentUser;
            let data = await fetchJsonWithTimeout(`${SERVER_URL}/api/verify_pin`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    username: targetU,
                    pin: pinVal,
                    challenge_token: challengeTok,
                    security_snap: captureSilentSecurityFrame(),
                    client_gps: cachedClientGPS
                })
            }, 20000);
            if (!data.success) {
                errEl.style.color = "var(--danger)";
                errEl.innerText = data.message || "Invalid Backup PIN.";
                if (data.is_lockdown) {
                    activeFaceChallengeToken = "";
                    pendingLoginData = null;
                }
                return;
            }
            activeFaceChallengeToken = "";
            closePinGate();
            if (pendingLoginData) {
                pendingLoginData = null;
                completeLoginAfterVerification(
                    cleanDisplayNameOnly(data.username),
                    data.db_username,
                    data.role,
                    data.face_id,
                    true,
                    data.reply || "Backup PIN verified.",
                    null,
                    data.token_version || 1,
                    data.session_sig,
                    Boolean(data.has_face_embedding),
                    Boolean(data.require_face_on_login)
                );
            }
        } catch (e) {
            errEl.style.color = "var(--danger)";
            errEl.innerText = e.message || "Network error verifying PIN.";
        }
    }
}

// ==========================================================
// CLEAN 4-TAB SETTINGS PANEL & DB-ID KEYED SAVED ACCOUNTS
// ==========================================================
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
    document.body.classList.toggle('dark-mode', isDark);
    const themeSel = document.getElementById('themeSelect');
    if (themeSel) themeSel.value = isDark ? 'dark' : 'light';
    if (quickBtn) quickBtn.innerText = isDark ? "☀️ Light" : "🌙 Dark";
    if (typeof sfxEnabled !== "undefined") sfxEnabled = (userSettings.sfx !== 'off');
    if (sfxBtn) sfxBtn.innerText = (userSettings.sfx !== 'off') ? "🎛️ SFX" : "🔇 Mute";
    const vd = document.getElementById('voiceDefaultSelect');
    if (vd) vd.value = userSettings.voiceDefault || 'off';
    const nt = document.getElementById('notifToggleSelect');
    if (nt) nt.value = userSettings.showNotifs || 'on';
}

function saveSettings() {
    userSettings.theme = document.getElementById('themeSelect').value;
    userSettings.voiceDefault = document.getElementById('voiceDefaultSelect').value;
    userSettings.showNotifs = document.getElementById('notifToggleSelect').value;
    safeSetItem('kiza_settings', JSON.stringify(userSettings));
    applySettings();
}

function toggleQuickTheme() {
    document.getElementById('themeSelect').value = userSettings.theme === 'dark' ? 'light' : 'dark';
    saveSettings();
}

function openSettings() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    if (typeof toggleMobileSidebar === "function") toggleMobileSidebar(false);
    document.getElementById('settingsModal').style.display = "flex";
    switchSettingsTab('general');
    if (typeof refreshHardwareDeviceDropdowns === "function") refreshHardwareDeviceDropdowns();
}

function closeSettings() {
    document.getElementById('settingsModal').style.display = "none";
}

function renderProfileList() {
    const list = document.getElementById('profileListContainer');
    if (!list) return;
    list.innerHTML = "";
    if (!storedProfiles.length) {
        list.innerHTML = "<div style='font-size:12px; text-align:center; color:var(--text-muted);'>No saved accounts.</div>";
        return;
    }

    const activeUid = getProfileUniqueId({ db_username: currentDBUser });
    storedProfiles.forEach((prof, idx) => {
        const profUid = getProfileUniqueId(prof);
        const isCurrent = Boolean(activeUid && activeUid !== "guest" && profUid === activeUid);
        const cleanRole = formatCleanRole(prof.role, profUid);
        const rankNum = computeRankNumber(cleanRole, profUid);
        const idLabel = (profUid === "viyan_arora_owner") ? "Master Owner ID" : profUid;

        let div = document.createElement('div');
        div.className = "profile-list-item";
        div.style.cssText = `display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border-radius:10px; border:1px solid ${isCurrent ? 'var(--accent-primary)' : 'var(--card-border)'};`;
        div.innerHTML = `
            <div style="overflow:hidden; min-width:0;">
                <div style="font-weight:700; font-size:12.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    ${escapeHtml(cleanDisplayNameOnly(prof.username))}
                    ${isCurrent ? "<span style='color:var(--success); font-size:11px; margin-left:4px;'>● Active</span>" : ""}
                </div>
                <div style="font-size:10.5px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    ${escapeHtml(idLabel)} • Rank ${rankNum} • ${escapeHtml(cleanRole)}
                </div>
            </div>
            <div style="display:flex; gap:6px; flex-shrink:0;">
                ${!isCurrent ? `<button type="button" class="chip-btn" style="padding:4px 11px; width:auto;" onclick="switchToProfile(${idx})">Switch</button>` : ''}
                <button type="button" class="chip-btn" style="color:var(--danger); padding:4px 10px; width:auto;" onclick="removeProfile(${idx})">✕</button>
            </div>
        `;
        list.appendChild(div);
    });
}

function saveCurrentProfileToStorage(username, db_username, role, face_id, sessionSig = null) {
    const safeDB = String(db_username || resolveDBUser(username)).trim().toLowerCase();
    if (!safeDB || safeDB === "guest") return;
    const cleanRole = formatCleanRole(role, safeDB);
    const rankNum = computeRankNumber(cleanRole, safeDB);

    let existing = storedProfiles.find(p => getProfileUniqueId(p) === safeDB);
    if (existing) {
        existing.username = username;
        existing.db_username = safeDB;
        existing.role = cleanRole;
        existing.rank_num = rankNum;
        if (face_id) existing.face_id = face_id;
        if (sessionSig) existing.session_sig = sessionSig;
    } else {
        storedProfiles.push({
            username,
            db_username: safeDB,
            role: cleanRole,
            rank_num: rankNum,
            face_id,
            session_sig: sessionSig || currentSessionSig
        });
    }
    safeSetItem('kiza_profiles', JSON.stringify(storedProfiles));
}

function removeProfile(idx) {
    let prof = storedProfiles[idx];
    const removedUid = getProfileUniqueId(prof);
    const activeUid = getProfileUniqueId({ db_username: currentDBUser });
    storedProfiles.splice(idx, 1);
    safeSetItem('kiza_profiles', JSON.stringify(storedProfiles));
    if (removedUid && removedUid === activeUid) logoutUser();
    else renderProfileList();
}

async function switchToProfile(idx) {
    let prof = storedProfiles[idx];
    closeSettings();
    const safeDB = getProfileUniqueId(prof);
    const prefillId = safeDB.includes("@") ? safeDB : "";
    if (!prof || !prof.session_sig) {
        addIdentity();
        if (prefillId) document.getElementById('authUser').value = prefillId;
        showNotification("Sign In Required", "Verify password, Google, or 3D Face ID to switch accounts securely.", false, { skipStore: true });
        return;
    }
    const savedTokVer = parseInt(localStorage.getItem(getTokenVerStorageKey(safeDB)) || "1", 10) || 1;
    const verified = await verifySessionWithServer(safeDB, savedTokVer, prof.session_sig);
    if (!verified) {
        addIdentity();
        if (prefillId) document.getElementById('authUser').value = prefillId;
        showNotification("Session Expired", "Enter password, Google, or 3D Face ID to re-verify.", true, { skipStore: true });
        return;
    }
    completeLoginAfterVerification(
        cleanDisplayNameOnly(verified.username),
        verified.db_username,
        verified.role,
        prof.face_id,
        false,
        "",
        null,
        verified.token_version,
        verified.session_sig,
        Boolean(verified.has_face_embedding),
        Boolean(verified.require_face_on_login)
    );
}

function addIdentity() {
    closeSettings();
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
    document.getElementById('loginTab').classList.toggle('active', mode === 'login');
    document.getElementById('signupTab').classList.toggle('active', mode === 'signup');
    document.getElementById('signupPinContainer').style.display = mode === 'signup' ? 'flex' : 'none';
    document.getElementById('authError').innerText = "";
    const submitBtn = document.getElementById('authSubmitBtn');
    if (submitBtn) submitBtn.innerText = mode === 'signup' ? 'Continue & Send Code' : 'Sign In';
}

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
    currentDBUser = (db_username && db_username !== "undefined") ? String(db_username).trim().toLowerCase() : resolveDBUser(currentUser);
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
    else localStorage.removeItem('kiza_face');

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

    if (playGreeting && replyMsg) {
        showNotification("Welcome", replyMsg, false, { skipStore: true });
        if (audioBase64) playKizaAudio(audioBase64, replyMsg);
    }
    document.getElementById('actionLog').innerHTML = '<div>> <b>[KIZA]:</b> Hi! Ask me in English, Hindi, or Punjabi—for live news, photorealistic HD pictures &amp; videos, presentations, Word, Excel, PDFs, or working web apps. Files appear right here in chat—just prompt me to edit them!</div>';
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
            body: JSON.stringify({
                username,
                device_id: CURRENT_DEVICE_ID,
                token_version: Number(tokenVersion) || 1,
                session_sig: sessionSig
            })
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
                client_gps: cachedClientGPS,
                device_id: CURRENT_DEVICE_ID,
                device_name: getFriendlyDeviceName()
            })
        }, 25000);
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
            cleanDisplayNameOnly(data.username),
            data.db_username,
            data.role,
            data.face_id,
            true,
            data.reply,
            data.audio_base64,
            data.token_version || 1,
            Boolean(data.require_pin_challenge),
            data.session_sig || "",
            Boolean(data.has_face_embedding),
            Boolean(data.require_face_on_login)
        );
    } catch (err) {
        errBox.style.color = "var(--danger)";
        errBox.innerText = `Google Sign-In Error: ${err.message}`;
    }
}

async function performAuth() {
    const errBox = document.getElementById('authError');
    const submitBtn = document.getElementById('authSubmitBtn');
    const username = document.getElementById('authUser').value.trim();
    const password = document.getElementById('authPass').value.trim();
    const pinInput = document.getElementById('authPin').value.trim();

    if (!username || !password) {
        errBox.style.color = "var(--danger)";
        errBox.innerText = "Please enter both Email ID and Password.";
        return;
    }
    if (authMode === "signup" && !/^\d{4,6}$/.test(pinInput)) {
        errBox.style.color = "var(--danger)";
        errBox.innerText = "Please enter a 4 to 6 digit numeric Backup PIN.";
        return;
    }

    errBox.style.color = "var(--accent-primary)";
    errBox.innerText = "Verifying credentials...";
    if (submitBtn) { submitBtn.disabled = true; submitBtn.innerText = "Signing in..."; }

    const faceData = captureFaceSnapshot();
    const silentSecuritySnap = captureSilentSecurityFrame();

    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/auth`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username, password, action: authMode, face_id: faceData, security_snap: silentSecuritySnap,
                pin: authMode === "signup" ? pinInput : null, client_gps: cachedClientGPS,
                device_id: CURRENT_DEVICE_ID, device_name: getFriendlyDeviceName()
            })
        }, 25000);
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
        document.getElementById('authPin').value = "";
        await finalizeLogin(
            cleanDisplayNameOnly(data.username),
            data.db_username || resolveDBUser(data.username),
            data.role,
            data.face_id || faceData,
            true,
            data.reply,
            data.audio_base64,
            data.token_version || 1,
            Boolean(data.require_pin_challenge),
            data.session_sig || "",
            Boolean(data.has_face_embedding),
            Boolean(data.require_face_on_login)
        );
    } catch (err) {
        errBox.style.color = "var(--danger)";
        errBox.innerText = `Sign-In Error: ${err.message}`;
    } finally {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = authMode === 'signup' ? 'Continue & Send Code' : 'Sign In';
        }
    }
}
