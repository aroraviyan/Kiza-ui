// ==========================================================
// KIZA v12.4.6 — EMERALD EDITION: INSTANT REFRESH PAGE PASS, /PURGE GMAIL PICKER & MULTI-CHAT
// ==========================================================
if (typeof pdfjsLib !== "undefined") {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// ==========================================================
// 0. STAGE 0 (CLOUDFLARE TURNSTILE + 60-MIN SESSION PASS) & STAGE 1 (3-TIER WI-FI BOOT)
// ==========================================================
const KIZA_TURNSTILE_SITEKEY = "0x4AAAAAAGf44ty6rwzRXcuA";
const KIZA_PAGE_GATE_STORAGE_KEY = "kiza_page_gate_v12";
let kizaTurnstileWidgetId = null;
let kizaTurnstileWatchdog = null;
let kizaBootRunning = false;
let kizaBootCompleted = false;
let kizaHasBootedOnce = false;

function getRawFetchFn() {
    return (typeof window.__kizaRawFetch === "function") ? window.__kizaRawFetch : window.fetch.bind(window);
}

function savePageGateToken(token, expiresAtSec = 0) {
    if (!token) return;
    window.__kizaPageGateToken = token;
    try {
        const expMs = expiresAtSec ? (Number(expiresAtSec) * 1000) : (Date.now() + 55 * 60 * 1000);
        sessionStorage.setItem(KIZA_PAGE_GATE_STORAGE_KEY, JSON.stringify({ token, exp: expMs }));
    } catch (e) {}
}

function getSavedPageGateToken() {
    try {
        const raw = sessionStorage.getItem(KIZA_PAGE_GATE_STORAGE_KEY);
        if (!raw) return "";
        const parsed = JSON.parse(raw);
        if (parsed && parsed.token && Number(parsed.exp || 0) > Date.now() + 30000) {
            return String(parsed.token);
        }
        sessionStorage.removeItem(KIZA_PAGE_GATE_STORAGE_KEY);
    } catch (e) {}
    return "";
}

function clearSavedPageGateToken() {
    window.__kizaPageGateToken = "";
    try { sessionStorage.removeItem(KIZA_PAGE_GATE_STORAGE_KEY); } catch (e) {}
}

function setPreBootStatus(text, color = "#34d399") {
    const el = document.getElementById('preBootStatus');
    if (el) {
        el.innerText = text;
        el.style.color = color;
    }
}

function showPreBootError(title, msg) {
    const box = document.getElementById('preBootWifiError');
    const tEl = document.getElementById('preBootErrTitle');
    const mEl = document.getElementById('preBootErrMsg');
    if (tEl) tEl.innerText = title;
    if (mEl) mEl.innerText = msg;
    if (box) box.style.display = "flex";
}

function hidePreBootError() {
    const box = document.getElementById('preBootWifiError');
    if (box) box.style.display = "none";
}

function clearTurnstileWatchdog() {
    if (kizaTurnstileWatchdog) {
        clearTimeout(kizaTurnstileWatchdog);
        kizaTurnstileWatchdog = null;
    }
}

function bootKizaOnPageLoad() {
    const cachedPass = getSavedPageGateToken();
    if (cachedPass) {
        window.__kizaPageGateToken = cachedPass;
        runKizaStartupBootSequence(true);
        return;
    }
    openPreBootTurnstileGate("Complete human verification to boot KIZA");
}

function openPreBootTurnstileGate(reasonText = "Complete human verification to boot KIZA") {
    clearSavedPageGateToken();
    const screen = document.getElementById('kizaBootScreen');
    const prePane = document.getElementById('kizaPreBootPane');
    const bootPane = document.getElementById('kizaBootLoaderPane');
    const topStatus = document.getElementById('bootStatusText');

    if (screen) screen.classList.remove('boot-hidden');
    if (prePane) prePane.style.display = "flex";
    if (bootPane) bootPane.style.display = "none";
    if (topStatus) topStatus.innerText = reasonText;

    hidePreBootError();
    setPreBootStatus("Checking Wi-Fi & loading Cloudflare Turnstile...", "#34d399");

    // Silently wake Render backend in the background while user verifies
    if (navigator.onLine) {
        getRawFetchFn()(`${SERVER_URL}/health`, { cache: "no-store" }).catch(() => {});
    }

    mountOrResetPreBootTurnstile();
}

function retryPreBootTurnstileGate() {
    hidePreBootError();
    if (!navigator.onLine) {
        setPreBootStatus("No Wi-Fi / internet connection detected.", "#f87171");
        showPreBootError(
            "📴 Wi-Fi Disconnected",
            "Your device is currently offline. Reconnect to Wi-Fi or mobile data and tap Retry — or open Offline Cache Mode."
        );
        return;
    }
    if (typeof window.turnstile === "undefined" && !document.querySelector('script[src*="challenges.cloudflare.com/turnstile"]')) {
        const sc = document.createElement('script');
        sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        sc.async = true;
        sc.defer = true;
        document.head.appendChild(sc);
    }
    mountOrResetPreBootTurnstile();
}

function mountOrResetPreBootTurnstile() {
    clearTurnstileWatchdog();
    const box = document.getElementById('kizaTurnstileBox');
    if (!box) return;

    if (!navigator.onLine) {
        box.innerHTML = `<span style="font-size:12px; color:#f87171;">📴 Wi-Fi offline — cannot load security check</span>`;
        setPreBootStatus("Wi-Fi is disconnected.", "#f87171");
        showPreBootError(
            "📴 Wi-Fi Disconnected",
            "Turn on Wi-Fi or mobile data and tap Retry, or open Offline Cache Mode to view saved chats."
        );
        return;
    }

    const sitekey = box.getAttribute('data-sitekey') || KIZA_TURNSTILE_SITEKEY;

    const renderWidgetNow = () => {
        clearTurnstileWatchdog();
        try {
            if (kizaTurnstileWidgetId !== null && typeof window.turnstile.remove === "function") {
                try { window.turnstile.remove(kizaTurnstileWidgetId); } catch (e) {}
                kizaTurnstileWidgetId = null;
            }
            box.innerHTML = "";
            setPreBootStatus("Waiting for human verification...", "#34d399");
            kizaTurnstileWidgetId = window.turnstile.render(box, {
                sitekey: sitekey,
                theme: "dark",
                appearance: "always",
                callback: (cfToken) => handlePreBootTurnstileSuccess(cfToken),
                "expired-callback": () => {
                    clearSavedPageGateToken();
                    setPreBootStatus("Verification expired — tap Retry to verify again.", "#fbbf24");
                },
                "error-callback": () => {
                    setPreBootStatus("Verification widget error.", "#f87171");
                    showPreBootError(
                        "⚠️ Security Check Interrupted",
                        "Cloudflare Turnstile couldn't finish verifying. Check your Wi-Fi stability or disable strict ad-blockers, then tap Retry."
                    );
                }
            });
        } catch (err) {
            setPreBootStatus("Could not initialize verification widget.", "#f87171");
            showPreBootError("⚠️ Widget Load Failed", "Please check your Wi-Fi or reload the page.");
        }
    };

    if (typeof window.turnstile !== "undefined" && typeof window.turnstile.render === "function") {
        renderWidgetNow();
        return;
    }

    box.innerHTML = `<span style="font-size:12px; color:#34d399;"><span class="boot-spinner-dot"></span> Loading Cloudflare Turnstile...</span>`;
    const startWait = Date.now();
    const pollTurnstile = () => {
        if (typeof window.turnstile !== "undefined" && typeof window.turnstile.render === "function") {
            renderWidgetNow();
            return;
        }
        if (Date.now() - startWait >= 5000) {
            box.innerHTML = `<span style="font-size:12px; color:#fbbf24;">⚠️ Verification server unreachable</span>`;
            setPreBootStatus("Security script timed out after 5s.", "#f87171");
            showPreBootError(
                "⚠️ Wi-Fi or Ad-Blocker Blocking Verification",
                "Your Wi-Fi may have no internet access, or a browser ad-blocker / Brave Shields / firewall is blocking challenges.cloudflare.com. Check your Wi-Fi or allow Turnstile, then tap Retry."
            );
            return;
        }
        kizaTurnstileWatchdog = setTimeout(pollTurnstile, 160);
    };
    kizaTurnstileWatchdog = setTimeout(pollTurnstile, 160);
}

async function handlePreBootTurnstileSuccess(cfToken) {
    hidePreBootError();
    setPreBootStatus("✓ Verified! Issuing 60-min IP-bound Page Pass...", "#34d399");

    const postGateVerify = async () => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 18000);
        try {
            const res = await getRawFetchFn()(`${SERVER_URL}/api/gate/verify`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ turnstile_token: cfToken }),
                signal: ctrl.signal
            });
            return await res.json();
        } finally {
            clearTimeout(timer);
        }
    };

    try {
        let data = null;
        try {
            data = await postGateVerify();
        } catch (firstErr) {
            setPreBootStatus("KIZA server waking up — retrying verification...", "#fbbf24");
            data = await postGateVerify();
        }

        if (data && data.success && data.page_gate_token) {
            savePageGateToken(data.page_gate_token, data.expires_at);
            setPreBootStatus("✓ Page Pass Active! Launching KIZA...", "#34d399");

            if (kizaHasBootedOnce) {
                setTimeout(() => dismissKizaBootScreen(), 180);
                return;
            }

            const prePane = document.getElementById('kizaPreBootPane');
            const bootPane = document.getElementById('kizaBootLoaderPane');
            if (prePane) prePane.style.display = "none";
            if (bootPane) bootPane.style.display = "flex";
            await runKizaStartupBootSequence(false);
        } else {
            clearSavedPageGateToken();
            setPreBootStatus(data?.message || "Verification rejected — tap Retry.", "#f87171");
            showPreBootError(
                "🛡️ Verification Rejected",
                data?.message || "Cloudflare rejected the token (or TURNSTILE_SECRET_KEY is missing on Render). Tap Retry to verify again."
            );
        }
    } catch (e) {
        clearSavedPageGateToken();
        setPreBootStatus("Could not reach KIZA server to issue Page Pass.", "#f87171");
        showPreBootError(
            "⚠️ Wi-Fi / Server Connection Issue",
            "Human check passed, but your Wi-Fi could not reach KIZA Brain (Render may still be booting). Tap Retry to reconnect."
        );
    }
}

function setBootStepState(stepId, stateClass, labelText) {
    const row = document.getElementById(stepId);
    if (!row) return;
    row.classList.remove('ok', 'warn', 'err');
    if (stateClass) row.classList.add(stateClass);
    const st = row.querySelector('.boot-step-state');
    if (st) st.innerHTML = labelText;
}

function setBootProgress(pct, statusText = null) {
    const fill = document.getElementById('bootProgressFill');
    const st = document.getElementById('bootStatusText');
    if (fill) fill.style.width = `${Math.min(100, Math.max(5, pct))}%`;
    if (statusText && st) st.innerText = statusText;
}

function setBootWifiBadge(text, mode = "info") {
    const badge = document.getElementById('bootWifiBadge');
    if (!badge) return;
    const palette = {
        info: { bg: "rgba(16,185,129,0.16)", br: "rgba(52,211,153,0.45)", col: "#34d399" },
        ok:   { bg: "rgba(16,185,129,0.20)", br: "rgba(110,231,183,0.55)", col: "#6ee7b7" },
        warn: { bg: "rgba(245,158,11,0.14)", br: "rgba(245,158,11,0.45)", col: "#fbbf24" },
        err:  { bg: "rgba(239,68,68,0.16)", br: "rgba(239,68,68,0.5)", col: "#f87171" }
    }[mode] || { bg: "rgba(16,185,129,0.16)", br: "rgba(52,211,153,0.45)", col: "#34d399" };
    badge.style.background = palette.bg;
    badge.style.borderColor = palette.br;
    badge.style.color = palette.col;
    badge.innerText = text;
}

function setBootWifiAdvice(msg = "") {
    const el = document.getElementById('bootWifiAdvice');
    if (!el) return;
    if (!msg) {
        el.style.display = "none";
        el.innerText = "";
    } else {
        el.innerText = msg;
        el.style.display = "block";
    }
}

function showBootWifiError(messageStr) {
    const box = document.getElementById('bootErrorBox');
    const msg = document.getElementById('bootErrorMsg');
    if (msg) msg.innerText = messageStr;
    if (box) box.style.display = "flex";
}

function dismissKizaBootScreen() {
    clearTurnstileWatchdog();
    const screen = document.getElementById('kizaBootScreen');
    if (screen) screen.classList.add('boot-hidden');
    kizaBootCompleted = true;
}

async function fetchHealthWithTimeout(timeoutMs = 16000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = performance.now();
    try {
        const res = await getRawFetchFn()(`${SERVER_URL}/health`, { cache: "no-store", signal: ctrl.signal });
        const rttMs = Math.max(10, Math.round(performance.now() - t0));
        if (!res.ok) return { ok: false, rttMs, status: res.status, data: null };
        const data = await res.json().catch(() => null);
        return { ok: true, rttMs, status: res.status, data };
    } catch (e) {
        return { ok: false, rttMs: Math.round(performance.now() - t0), error: e.name === "AbortError" ? "Timeout" : e.message };
    } finally {
        clearTimeout(timer);
    }
}

async function runKizaStartupBootSequence(isFastRefresh = false) {
    if (kizaBootRunning) return;
    kizaBootRunning = true;

    const screen = document.getElementById('kizaBootScreen');
    const prePane = document.getElementById('kizaPreBootPane');
    const bootPane = document.getElementById('kizaBootLoaderPane');
    const errBox = document.getElementById('bootErrorBox');
    if (screen) screen.classList.remove('boot-hidden');
    if (prePane) prePane.style.display = "none";
    if (bootPane) bootPane.style.display = "flex";
    if (errBox) errBox.style.display = "none";
    setBootWifiAdvice("");

    setBootStepState('bootStepWifi', '', '<span class="boot-spinner-dot"></span>');
    setBootStepState('bootStepServer', '', 'Waiting');
    setBootStepState('bootStepEngines', '', 'Waiting');
    setBootStepState('bootStepSecurity', '', 'Waiting');
    setBootProgress(18, isFastRefresh ? "Page Pass active — fast-reconnecting KIZA..." : "Running 3-tier Wi-Fi & network diagnostics...");
    setBootWifiBadge(isFastRefresh ? "⚡ Page Pass Active — Fast Boot" : "📶 Checking Wi-Fi signal & speed...", "info");

    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
    const effType = conn?.effectiveType ? String(conn.effectiveType).toUpperCase() : "";
    const downlinkMbps = (typeof conn?.downlink === "number" && conn.downlink > 0) ? conn.downlink : null;
    const estRtt = (typeof conn?.rtt === "number" && conn.rtt > 0) ? conn.rtt : null;
    const radioWeak = (effType === "SLOW-2G" || effType === "2G" || effType === "3G" || (downlinkMbps !== null && downlinkMbps < 1.5) || (estRtt !== null && estRtt > 800));

    if (!navigator.onLine) {
        setBootStepState('bootStepWifi', 'err', '✕ Offline');
        setBootWifiBadge("🔴 Wi-Fi Down — No Internet Connection", "err");
        setBootProgress(20, "Wi-Fi is disconnected.");
        showBootWifiError("No Wi-Fi or mobile data detected. Reconnect your internet and tap Retry Connection — or continue in Offline Cache Mode.");
        kizaBootRunning = false;
        return;
    }

    const savedUser = localStorage.getItem('kiza_user');
    const savedDB = localStorage.getItem('kiza_db');
    const savedFace = localStorage.getItem('kiza_face');
    const safeDB = (savedDB && savedDB !== "undefined") ? savedDB : resolveDBUser(savedUser || "");
    const savedSig = localStorage.getItem('kiza_sig') || localStorage.getItem(getSessionSigStorageKey(safeDB));
    const savedTokVer = parseInt(localStorage.getItem(getTokenVerStorageKey(safeDB)) || "1", 10) || 1;

    setBootProgress(38, isFastRefresh ? "Syncing KIZA Brain & saved session..." : "Probing KIZA Brain latency & packet stability...");
    setBootStepState('bootStepServer', '', '<span class="boot-spinner-dot"></span> Connecting');
    if (savedUser && savedSig) {
        setBootStepState('bootStepSecurity', '', '<span class="boot-spinner-dot"></span>');
    }

    // Run health check and saved session verification in parallel for instant refresh boot
    const healthPromise = fetchHealthWithTimeout(16000);
    const sessionPromise = (savedUser && savedSig)
        ? verifySessionWithServer(safeDB, savedTokVer, savedSig)
        : Promise.resolve(null);

    let [probe1, verified] = await Promise.all([healthPromise, sessionPromise]);
    let droppedOnce = false;

    if (!probe1.ok && navigator.onLine) {
        droppedOnce = true;
        setBootProgress(48, "Server waking / unstable Wi-Fi — Probe 2/2...");
        setBootStepState('bootStepServer', 'warn', '<span class="boot-spinner-dot"></span> Retry 2/2');
        probe1 = await fetchHealthWithTimeout(22000);
        if (probe1.ok && savedUser && savedSig && !verified) {
            verified = await verifySessionWithServer(safeDB, savedTokVer, savedSig);
        }
    }

    if (!probe1.ok) {
        setBootStepState('bootStepWifi', 'err', '✕ Blocked / Down');
        setBootStepState('bootStepServer', 'err', '✕ Unreachable');
        setBootWifiBadge("🔴 Wi-Fi Issue — Cannot Reach KIZA Server", "err");
        setBootProgress(52, "Connection blocked or server offline.");
        showBootWifiError(
            "Your Wi-Fi is connected to a router, but internet packets cannot reach KIZA Brain. Try switching Wi-Fi / mobile data, disabling VPNs, or tapping Retry Connection."
        );
        kizaBootRunning = false;
        return;
    }

    let steadyRtt = probe1.rttMs;
    let jitterMs = 0;

    // Skip redundant 2nd RTT probe on fast refresh when server responded cleanly
    if (!isFastRefresh || probe1.rttMs >= 1200) {
        setBootProgress(58, "Measuring Wi-Fi jitter & steady ping...");
        const probe2 = await fetchHealthWithTimeout(6000);
        steadyRtt = probe2.ok ? probe2.rttMs : probe1.rttMs;
        jitterMs = probe2.ok ? Math.abs(probe2.rttMs - probe1.rttMs) : 0;
        if (!probe2.ok) droppedOnce = true;
    }

    const netMeta = [effType, downlinkMbps ? `${downlinkMbps} Mbps` : ""].filter(Boolean).join(" • ");
    const pingEl = document.getElementById('pingHudPill');
    const isSlowOrUnstable = (steadyRtt >= 450 || radioWeak || droppedOnce || jitterMs > 350);

    if (isSlowOrUnstable) {
        setBootStepState('bootStepWifi', 'warn', `⚠️ ${steadyRtt}ms${droppedOnce ? ' (Drops)' : ''}`);
        setBootStepState('bootStepServer', 'ok', `✓ Online (${steadyRtt}ms)`);
        setBootWifiBadge(`🟡 Slow / Unstable Wi-Fi (${steadyRtt}ms${netMeta ? ' • ' + netMeta : ''})`, "warn");
        setBootWifiAdvice("⚠️ Slow or unstable Wi-Fi detected — chat will work fine, but HD images, 30fps videos, and Live Call may take extra time.");
        if (pingEl) { pingEl.innerText = `⚠️ ${steadyRtt}ms`; pingEl.style.color = "var(--warning)"; }
    } else {
        setBootStepState('bootStepWifi', 'ok', `✓ Strong (${steadyRtt}ms${netMeta ? ' • ' + netMeta : ''})`);
        setBootStepState('bootStepServer', 'ok', `✓ Online (${steadyRtt}ms)`);
        setBootWifiBadge(`🟢 Strong Wi-Fi (${steadyRtt}ms) — Full HD & Live Call Ready`, "ok");
        if (pingEl) { pingEl.innerText = `⚡ ${steadyRtt}ms`; pingEl.style.color = "var(--success)"; }
    }

    setBootProgress(78, "Loading Media, Document, Math & Voice engines...");
    setBootStepState('bootStepEngines', '', '<span class="boot-spinner-dot"></span>');
    try {
        if (typeof mermaid !== "undefined") mermaid.initialize({ startOnLoad: false, theme: 'default', securityLevel: 'loose' });
        if (window.speechSynthesis) window.speechSynthesis.getVoices();
        checkUrlForSharedMiniApp();
        applySettings();
        renderCustomGemsBar();
        voiceEnabled = (userSettings.voiceDefault === 'on');
        updateVoiceUI();
        initCamera();
        setBootStepState('bootStepEngines', 'ok', '✓ Ready');
    } catch (e) {
        setBootStepState('bootStepEngines', 'warn', '✓ Core Ready');
    }

    setBootProgress(92, "Finalizing account & session...");

    if (savedUser && savedSig) {
        if (verified) {
            completeLoginAfterVerification(
                verified.username, verified.db_username, verified.role, savedFace,
                false, "", null, verified.token_version, verified.session_sig,
                Boolean(verified.has_face_embedding), Boolean(verified.require_face_on_login)
            );
            ensureAccountIsolation();
            syncComposerJobStateUI();
            setBootStepState('bootStepSecurity', 'ok', '✓ Signed In');
        } else {
            forceLogout();
            const errBoxAuth = document.getElementById('authError');
            if (errBoxAuth) { errBoxAuth.style.color = "var(--danger)"; errBoxAuth.innerText = "Session expired — sign in anytime with Google or your Email ID."; }
            setBootStepState('bootStepSecurity', 'ok', '✓ Login Ready');
        }
    } else {
        if (savedUser) forceLogout();
        setBootStepState('bootStepSecurity', 'ok', '✓ Login Ready');
    }

    kizaHasBootedOnce = true;
    setBootProgress(100, isSlowOrUnstable ? "Ready (Slow Wi-Fi notice active)" : "All KIZA systems ready!");
    kizaBootRunning = false;
    setTimeout(() => dismissKizaBootScreen(), isSlowOrUnstable ? 950 : (isFastRefresh ? 120 : 320));
}

// ==========================================================
// 1. CONCURRENT MULTI-CHAT STATE & ACCOUNT ISOLATION
// ==========================================================
const sessionDomBuckets = new Map();
const activeSessionJobs = new Map();
let lastActiveAccountScope = "";
let activeContextSessionId = null;

function getAccountScopeKey() {
    const raw = (typeof currentDBUser !== "undefined" && currentDBUser && currentDBUser !== "guest")
        ? currentDBUser
        : (typeof resolveDBUser === "function" ? resolveDBUser(currentUser || "guest") : "guest");
    return String(raw || "guest").toLowerCase().trim();
}

function makeScopedSessionKey(sessionId, acctKey = null) {
    return `${acctKey || getAccountScopeKey()}::${sessionId || "default_session"}`;
}

function getOrCreateSessionDomBucket(sessionId, acctKey = null) {
    const key = makeScopedSessionKey(sessionId, acctKey);
    if (!sessionDomBuckets.has(key)) {
        const div = document.createElement('div');
        sessionDomBuckets.set(key, div);
    }
    return sessionDomBuckets.get(key);
}

function parkCurrentSessionDom() {
    const logBox = document.getElementById('actionLog');
    if (!logBox || !currentSessionId) return;
    const bucket = getOrCreateSessionDomBucket(currentSessionId);
    while (logBox.firstChild) {
        bucket.appendChild(logBox.firstChild);
    }
}

function restoreSessionDomIfCached(sessionId) {
    const logBox = document.getElementById('actionLog');
    const key = makeScopedSessionKey(sessionId);
    if (!logBox || !sessionDomBuckets.has(key)) return false;
    const bucket = sessionDomBuckets.get(key);
    if (!bucket.childNodes.length) return false;
    logBox.innerHTML = "";
    while (bucket.firstChild) {
        logBox.appendChild(bucket.firstChild);
    }
    logBox.scrollTop = logBox.scrollHeight;
    return true;
}

function isSessionJobRunning(sessionId = currentSessionId, acctKey = null) {
    return activeSessionJobs.has(makeScopedSessionKey(sessionId, acctKey));
}

function syncComposerJobStateUI() {
    const runningHere = isSessionJobRunning(currentSessionId);
    isChatActive = runningHere;
    setSendButtonToStopMode(runningHere);
    const orbEl = document.getElementById('orb');
    if (orbEl) orbEl.classList.toggle('processing', runningHere);
    const statusEl = document.getElementById('uiStatus');
    if (statusEl) {
        if (runningHere) {
            const job = activeSessionJobs.get(makeScopedSessionKey(currentSessionId));
            statusEl.innerText = job?.statusText || "Thinking...";
        } else {
            const bgCount = Array.from(activeSessionJobs.keys()).filter(k => k.startsWith(`${getAccountScopeKey()}::`)).length;
            const baseTxt = `${cleanDisplayNameOnly(currentUser)} • Rank ${currentRankNum}`;
            statusEl.innerText = bgCount > 0 ? `${baseTxt} • ${bgCount} active` : baseTxt;
        }
    }
}

function ensureAccountIsolation() {
    const curScope = getAccountScopeKey();
    if (lastActiveAccountScope && lastActiveAccountScope !== curScope) {
        const logBox = document.getElementById('actionLog');
        if (logBox && currentSessionId) {
            const oldBucket = getOrCreateSessionDomBucket(currentSessionId, lastActiveAccountScope);
            while (logBox.firstChild) oldBucket.appendChild(logBox.firstChild);
        }
    }
    lastActiveAccountScope = curScope;
}

// ==========================================================
// 2. VIEWPORT LOCK, OFFLINE BANNER, TOOLS MENU & PWA
// ==========================================================
(function initAutoViewportAdapter() {
    function syncViewportHeight() {
        const vv = window.visualViewport;
        const vh = vv ? Math.round(vv.height) : window.innerHeight;
        if (vh && vh > 100) document.documentElement.style.setProperty('--app-height', `${vh}px`);
        if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
    }
    syncViewportHeight();
    window.addEventListener('resize', syncViewportHeight, { passive: true });
    window.addEventListener('orientationchange', () => setTimeout(syncViewportHeight, 120), { passive: true });
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncViewportHeight, { passive: true });
        window.visualViewport.addEventListener('scroll', syncViewportHeight, { passive: true });
    }
    window.addEventListener('DOMContentLoaded', syncViewportHeight);
})();

(function initOfflineCacheMonitor() {
    function updateOnlineStatus() {
        const banner = document.getElementById('offlineBanner');
        const pingEl = document.getElementById('pingHudPill');
        if (banner) banner.style.display = navigator.onLine ? "none" : "block";
        if (pingEl && !navigator.onLine) {
            pingEl.innerText = "📴 No Wi-Fi";
            pingEl.style.color = "var(--danger)";
        } else if (pingEl && navigator.onLine && pingEl.innerText.includes("No Wi-Fi")) {
            pingEl.innerText = "⚡ Online";
            pingEl.style.color = "var(--success)";
        }
    }
    window.addEventListener('online', () => {
        updateOnlineStatus();
        if (!window.__kizaPageGateToken && !kizaBootCompleted) retryPreBootTurnstileGate();
        else if (!kizaBootCompleted) runKizaStartupBootSequence(false);
        else if (currentUser && currentUser !== "Guest" && !wsConnected) initWebSocket();
    });
    window.addEventListener('offline', updateOnlineStatus);
    window.addEventListener('DOMContentLoaded', updateOnlineStatus);
})();

function toggleHeaderToolsMenu(e) {
    if (e) e.stopPropagation();
    const menu = document.getElementById('headerToolsMenu');
    if (menu) menu.classList.toggle('open');
}

function closeChatContextMenu() {
    const ctx = document.getElementById('chatContextMenu');
    if (ctx) ctx.style.display = "none";
    activeContextSessionId = null;
}

document.addEventListener('click', (e) => {
    const menu = document.getElementById('headerToolsMenu');
    if (menu && menu.classList.contains('open') && !e.target.closest('#headerToolsMenu') && !e.target.closest('[onclick*="toggleHeaderToolsMenu"]')) {
        menu.classList.remove('open');
    }
    const autoBox = document.getElementById('slashAutocomplete');
    if (autoBox && !e.target.closest('.input-container')) autoBox.style.display = 'none';
    const ctx = document.getElementById('chatContextMenu');
    if (ctx && ctx.style.display !== 'none' && !e.target.closest('#chatContextMenu')) {
        closeChatContextMenu();
    }
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeChatContextMenu();
});

let deferredPWAPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPWAPrompt = e;
    const hdrBtn = document.getElementById('pwaInstallHeaderBtn');
    if (hdrBtn) hdrBtn.style.display = "inline-flex";
});

async function triggerPWAInstall() {
    if (deferredPWAPrompt) {
        deferredPWAPrompt.prompt();
        const { outcome } = await deferredPWAPrompt.userChoice;
        if (outcome === 'accepted') showNotification("App Installed", "KIZA has been installed!", false, { skipStore: true });
        deferredPWAPrompt = null;
        const hdrBtn = document.getElementById('pwaInstallHeaderBtn');
        if (hdrBtn) hdrBtn.style.display = "none";
    } else {
        showNotification("Install KIZA App", "Use your browser menu -> 'Install App' or 'Add to Home Screen'!", false, { skipStore: true });
    }
}

// ==========================================================
// 3. BATTERY HUD, POWER SAVER & SOUND EFFECTS
// ==========================================================
let powerSaverActive = false;
let batteryLevelPct = 100;
let batteryCharging = true;
let sfxEnabled = (userSettings.sfx !== 'off');
let voiceEnabled = false;
let currentAudio = null;
let audioCtx = null;
let isKizaSpeaking = false;

const PERSONA_VOICE_CONFIG = {
    helpful: { label: "IN • NEURAL", rate: 1.03 },
    energetic: { label: "IN • NEERJA", rate: 1.08 },
    normal: { label: "UK • DRY WIT", rate: 1.04 },
    security: { label: "UK • TACTICAL", rate: 0.94 }
};

const DEFAULT_UPDATES_FALLBACK = [
    {
        version: "v12.4.6",
        title: "Emerald Edition: Instant Refresh Boot, /purge Gmail Picker & Strict Owner Lock",
        description: "Added live Gmail autocomplete when typing /purge, 60-minute tab Page Pass reuse and parallel boot verification for instant refreshes, deferred heavy CDN libraries, locked Master Owner strictly to verified OWNER_EMAILS, and keyed Saved Accounts by unique DB ID.",
        author: "Viyan Arora",
        date: "LIVE"
    }
];

function togglePowerSaverMode(forceState = null) {
    powerSaverActive = forceState !== null ? forceState : !powerSaverActive;
    document.body.classList.toggle('power-saver', powerSaverActive);
    const pill = document.getElementById('batteryHudPill');
    if (pill) pill.classList.toggle('low-power', powerSaverActive);
    updateBatteryHudDisplay();
}

function updateBatteryHudDisplay() {
    const pill = document.getElementById('batteryHudPill');
    if (!pill) return;
    let memStr = "";
    if (window.performance && performance.memory) {
        memStr = ` • ${Math.round(performance.memory.usedJSHeapSize / (1024 * 1024))}MB`;
    }
    const icon = batteryCharging ? "⚡" : (batteryLevelPct <= 20 ? "🪫" : "🔋");
    pill.innerText = `${icon} ${batteryLevelPct}%${memStr}${powerSaverActive ? ' (Eco)' : ''}`;
}

if ('getBattery' in navigator) {
    navigator.getBattery().then(bat => {
        const sync = () => {
            batteryLevelPct = Math.round((bat.level || 1) * 100);
            batteryCharging = Boolean(bat.charging);
            if (batteryLevelPct <= 20 && !batteryCharging && !powerSaverActive) togglePowerSaverMode(true);
            updateBatteryHudDisplay();
        };
        sync();
        bat.addEventListener('levelchange', sync);
        bat.addEventListener('chargingchange', sync);
    }).catch(() => updateBatteryHudDisplay());
} else {
    updateBatteryHudDisplay();
}
setInterval(updateBatteryHudDisplay, 15000);

function playTacticalSFX(type = "click") {
    if (!sfxEnabled) return;
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const now = audioCtx.currentTime;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain); gain.connect(audioCtx.destination);
        if (type === "click") {
            osc.type = "sine"; osc.frequency.setValueAtTime(1100, now); osc.frequency.exponentialRampToValueAtTime(520, now + 0.035);
            gain.gain.setValueAtTime(0.03, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
            osc.start(now); osc.stop(now + 0.04);
        } else if (type === "sonar") {
            osc.type = "sine"; osc.frequency.setValueAtTime(740, now); osc.frequency.exponentialRampToValueAtTime(1480, now + 0.14);
            gain.gain.setValueAtTime(0.045, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
            osc.start(now); osc.stop(now + 0.16);
        } else if (type === "complete") {
            osc.type = "triangle"; osc.frequency.setValueAtTime(587.33, now); osc.frequency.setValueAtTime(880, now + 0.07);
            gain.gain.setValueAtTime(0.04, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
            osc.start(now); osc.stop(now + 0.18);
        } else {
            osc.type = "sawtooth"; osc.frequency.setValueAtTime(240, now); osc.frequency.setValueAtTime(180, now + 0.09);
            gain.gain.setValueAtTime(0.045, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            osc.start(now); osc.stop(now + 0.22);
        }
    } catch (e) {}
}

function toggleTacticalSFX() {
    sfxEnabled = !sfxEnabled;
    userSettings.sfx = sfxEnabled ? 'on' : 'off';
    safeSetItem('kiza_settings', JSON.stringify(userSettings));
    const btn = document.getElementById('sfxToggleBtn');
    if (btn) btn.innerText = sfxEnabled ? "🎛️ SFX" : "🔇 Mute";
    if (sfxEnabled) playTacticalSFX("complete");
}

document.addEventListener('click', (e) => {
    if (e.target.closest('button') || e.target.closest('.attach-action-pill')) playTacticalSFX("click");
});

// ==========================================================
// 4. TEXT SANITIZERS, INDIAN VOICE + EMOJI REACTIONS & SPEECH INPUT
// ==========================================================
function stripSlashesFromText(textStr) {
    if (!textStr) return "";
    return String(textStr)
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/<\/?think>/gi, '')
        .replace(/\[IMG\s*:[^\]]*\]/gi, '')
        .replace(/\[IMAGE\s*:[^\]]*\]/gi, '')
        .replace(/\s*(?<!:)\/\/\s*(MASTER|COMMANDER|OVERSEER)/gi, '')
        .replace(/\s+(?<!:)\/\/\s+/g, ' • ');
}

function extractFriendlyAssistantMessage(fullText) {
    const cleaned = stripSlashesFromText(fullText)
        .replace(/\[QUIZ_DATA\][\s\S]*?(?:\[\/QUIZ_DATA\]|$)/gi, '')
        .replace(/\[CHART_DATA\][\s\S]*?(?:\[\/CHART_DATA\]|$)/gi, '')
        .replace(/```[\s\S]*?(?:```|$)/g, '')
        .replace(/\[ACTION:[A-Z_]+\]/g, '')
        .replace(/\[GENERATE_FILE:[^\]]+\]/g, '')
        .replace(/\[GENERATE_IMAGE:[^\]]+\]/gi, '')
        .replace(/\[GENERATE_VIDEO:[^\]]+\]/gi, '')
        .replace(/\[MEDIA_ID:[^\]]+\]/gi, '')
        .replace(/\[MEDIA_TITLE:[^\]]+\]/gi, '')
        .replace(/\[CONTINUITY_EDIT\]/gi, '')
        .replace(/\[GENERATING_PDF:[^\]]+\]/g, '')
        .replace(/\[ZERO_TRUST_CONFIRM:[^\]]+\]/g, '')
        .replace(/\[SYSTEM[^\]]*\]/gi, '')
        .replace(/\*\*/g, '')
        .trim();

    const introMatch = cleaned.match(/AI_INTRO:\s*([^\n]+)/i);
    if (introMatch) return introMatch[1].trim();
    if (/SLIDE\s*1\s*:|PAGE\s*1\s*:|SUBTITLE:|KPI:|SECTION:|SHEET:|TABLE_HEADER:/i.test(cleaned)) {
        const beforeTags = cleaned.split(/SLIDE\s*1\s*:|PAGE\s*1\s*:|SUBTITLE:|KPI:|SECTION:|SHEET:|TABLE_HEADER:/i)[0].trim();
        return beforeTags || "Your file is ready below — just prompt me in chat to edit anything!";
    }
    return cleaned || (fullText.includes("```") ? "Your interactive module is ready below!" : "");
}

function detectSpokenLangCode(text) {
    const s = String(text || ""), low = s.toLowerCase();
    if (/[\u0A00-\u0A7F]/.test(s)) return "pa-IN";
    if (/[\u0900-\u097F]/.test(s)) return "hi-IN";
    if (/\b(kive|kiven|pra|paaji|paji|veere|bhaji|tusi|tussi|vadiya|wadhiya|kidda|kiddan|sat\s+sri\s+akal|changa|haanji|mainu|menu|tuada|tuhada|sadda|theek\s+aa|ki\s+haal)\b/i.test(low)) return "pa-IN";
    if (/\b(kaise|kaisa|kaisi|hoon|hun|aap|theek|thik|kya|bhai|yaar|mera|meri|hai|nahi|haan|shukriya|namaste|dhanyawad|bilkul|accha|achha|batao)\b/i.test(low)) return "hi-IN";
    return null;
}

function humanizeEmojisForSpeech(text) {
    let s = String(text || "").replace(/\bK\.?\s*I\.?\s*Z\.?\s*A\.?\b/gi, "Keeza");
    s = s.replace(/[💖💕💗💓💞💘❤️🩷🥰😍🥺🎀🥹🤗🫶]+/gu, " awww, ");
    s = s.replace(/[😂🤣😆😹]+/gu, " haha, ");
    s = s.replace(/[😮‍💨😌😩😫🫠✨]+/gu, " ahhh, ");
    s = s.replace(/[😮🤯😱🔥⚡]+/gu, " oooh, ");
    s = s.replace(/[😢😭😔💔]+/gu, " oh no, ");
    s = s.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, " ");
    return s.replace(/(\b(?:awww|ahhh|haha|oooh|oh no)\b,?\s*){2,}/gi, "$1").replace(/\s+/g, " ").trim();
}

function pickAuthenticIndianVoice(targetLang, voices) {
    if (!voices || !voices.length) return null;
    const indianNames = /neerja|prabhat|heera|ravi|madhur|swara|india|indian/i;
    if (targetLang === "en-IN" || targetLang === "hi-IN" || targetLang === "pa-IN") {
        return (
            voices.find(v => v.lang.toLowerCase() === targetLang.toLowerCase() && indianNames.test(v.name)) ||
            voices.find(v => indianNames.test(v.name)) ||
            voices.find(v => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
            voices.find(v => v.lang.toLowerCase() === "en-in") ||
            voices.find(v => v.lang.toLowerCase() === "hi-in")
        );
    }
    return voices.find(v => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
           voices.find(v => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2)));
}

function speakMessageDirectly(textToRead) {
    if (!window.speechSynthesis || !textToRead) return;
    try {
        window.speechSynthesis.cancel();
        const spoken = humanizeEmojisForSpeech(textToRead.slice(0, 320));
        if (!spoken) return;
        const utter = new SpeechSynthesisUtterance(spoken);
        const detectedLang = detectSpokenLangCode(textToRead);
        const p = document.getElementById('personaSelect')?.value || "helpful";
        const targetLang = detectedLang || (p === "helpful" || p === "energetic" ? "en-IN" : "en-GB");
        utter.lang = targetLang;
        const chosen = pickAuthenticIndianVoice(targetLang, window.speechSynthesis.getVoices() || []);
        if (chosen) utter.voice = chosen;
        utter.rate = detectedLang ? 1.02 : (PERSONA_VOICE_CONFIG[p] || PERSONA_VOICE_CONFIG.helpful).rate;
        isKizaSpeaking = true;
        utter.onend = () => { isKizaSpeaking = false; };
        utter.onerror = () => { isKizaSpeaking = false; };
        window.speechSynthesis.speak(utter);
    } catch (e) {}
}

function playKizaAudio(base64Data, fallbackText = "") {
    if (!voiceEnabled) return;
    if (!base64Data) { if (fallbackText) speakMessageDirectly(fallbackText); return; }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    isKizaSpeaking = true;
    currentAudio = new Audio("data:audio/mp3;base64," + base64Data);
    currentAudio.playsInline = true;
    currentAudio.playbackRate = (PERSONA_VOICE_CONFIG[document.getElementById('personaSelect')?.value || "helpful"] || PERSONA_VOICE_CONFIG.helpful).rate;
    currentAudio.onended = () => { isKizaSpeaking = false; };
    currentAudio.onerror = () => { isKizaSpeaking = false; if (fallbackText) speakMessageDirectly(fallbackText); };
    currentAudio.play().catch(() => { isKizaSpeaking = false; });
}

function updateVoiceUI() {
    const btn = document.getElementById('voiceToggleBtn'), mb = document.getElementById('mobileVoiceBtn');
    if (voiceEnabled) { if (btn) btn.innerText = "🔊 Voice: On"; if (mb) mb.innerText = "🔊"; }
    else {
        if (btn) btn.innerText = "🔇 Voice: Off"; if (mb) mb.innerText = "🔇";
        if (currentAudio) { currentAudio.pause(); currentAudio = null; }
        if (window.speechSynthesis) window.speechSynthesis.cancel();
        isKizaSpeaking = false;
    }
}
function toggleVoiceMute() { voiceEnabled = !voiceEnabled; updateVoiceUI(); }
function handlePersonaChange() {
    const pVal = document.getElementById('personaSelect').value || "helpful";
    logAction(`[KIZA]: Switched voice preset to ${pVal.toUpperCase()} (Indian Neural + Emoji Reactions active).`);
}

function showVoiceHologram(textStr) {
    const box = document.getElementById('voiceHologramBox'), span = document.getElementById('voiceHologramText');
    if (box && span) { span.innerText = textStr || "Listening..."; box.style.display = "inline-flex"; }
}
function hideVoiceHologram() { const box = document.getElementById('voiceHologramBox'); if (box) box.style.display = "none"; }

let recognition = null, isRecording = false;
let wakeWordEnabled = false, wakeRecognition = null, awaitingWakeCommand = false, wakeCommandTimeout = null;
const WAKE_WORD_VARIATIONS = ["hello", "helo", "listen", "lissen", "kiza"];

function getSelectedSpeechLocale() { return document.getElementById('micLangSelect')?.value || "en-IN"; }

function initSpeechRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    const rec = new SR();
    rec.continuous = false; rec.interimResults = true; rec.lang = getSelectedSpeechLocale();
    rec.onstart = () => { isRecording = true; showVoiceHologram(`Listening (${rec.lang})...`); };
    rec.onresult = (event) => {
        let finalText = "";
        for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) finalText += event.results[i][0].transcript;
        if (finalText.trim()) { hideVoiceHologram(); document.getElementById('textInput').value = finalText.trim(); submitCommand(); }
    };
    rec.onerror = () => { isRecording = false; hideVoiceHologram(); };
    rec.onend = () => { isRecording = false; hideVoiceHologram(); };
    return rec;
}

function toggleSpeechRecognition() {
    recognition = initSpeechRecognition();
    if (!recognition) { showNotification("Mic Unavailable", "Voice input is not supported in this browser.", true, { skipStore: true }); return; }
    if (isRecording) recognition.stop();
    else { try { recognition.start(); } catch (e) {} }
}

function initWakeWordEngine() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    const rec = new SR();
    rec.continuous = true; rec.interimResults = true; rec.lang = getSelectedSpeechLocale();
    rec.onresult = (event) => {
        if (isSessionJobRunning(currentSessionId) || isKizaSpeaking || isPinLocked) return;
        let finalStr = "";
        for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) finalStr += event.results[i][0].transcript;
        const transcript = finalStr.trim();
        if (!transcript) return;
        if (awaitingWakeCommand) { clearTimeout(wakeCommandTimeout); awaitingWakeCommand = false; hideVoiceHologram(); document.getElementById('textInput').value = transcript; submitCommand(); return; }
        const matched = WAKE_WORD_VARIATIONS.find(v => transcript.toLowerCase().includes(v));
        if (matched) {
            playTacticalSFX("sonar");
            const cmdPart = transcript.slice(transcript.toLowerCase().indexOf(matched) + matched.length).replace(/^[,.\s!?-]+/, '').trim();
            if (cmdPart.length > 2) { document.getElementById('textInput').value = cmdPart; submitCommand(); }
            else { awaitingWakeCommand = true; showVoiceHologram("Listening • Speak now..."); wakeCommandTimeout = setTimeout(() => { awaitingWakeCommand = false; hideVoiceHologram(); }, 7000); }
        }
    };
    rec.onend = () => { if (wakeWordEnabled && !isRecording) setTimeout(() => { try { rec.start(); } catch (e) {} }, 300); };
    return rec;
}

function toggleWakeWord() {
    if (!wakeRecognition) wakeRecognition = initWakeWordEngine();
    if (!wakeRecognition) return;
    wakeWordEnabled = !wakeWordEnabled;
    const btn = document.getElementById('wakeToggleBtn');
    if (btn) btn.innerText = wakeWordEnabled ? "🗣️ Wake: On" : "🗣️ Wake: Off";
    if (wakeWordEnabled) { try { wakeRecognition.lang = getSelectedSpeechLocale(); wakeRecognition.start(); } catch (e) {} }
    else { try { wakeRecognition.stop(); } catch (e) {} }
}

// ==========================================================
// 5. CAMERA & HARDWARE SELECTORS
// ==========================================================
async function refreshHardwareDeviceDropdowns() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        videoDevices = devs.filter(d => d.kind === 'videoinput');
        audioInputDevices = devs.filter(d => d.kind === 'audioinput');
        [document.getElementById('settingsCamSelect'), document.getElementById('visionDrawerCamSelect')].forEach(sel => {
            if (!sel) return; sel.innerHTML = '';
            videoDevices.forEach((dev, i) => { const o = document.createElement('option'); o.value = dev.deviceId; o.textContent = dev.label || `Camera ${i+1}`; if (dev.deviceId === preferredCamId) o.selected = true; sel.appendChild(o); });
        });
        const micSel = document.getElementById('settingsMicSelect');
        if (micSel) {
            micSel.innerHTML = '';
            audioInputDevices.forEach((dev, i) => { const o = document.createElement('option'); o.value = dev.deviceId; o.textContent = dev.label || `Microphone ${i+1}`; if (dev.deviceId === preferredMicId) o.selected = true; micSel.appendChild(o); });
        }
    } catch (e) {}
}

async function selectPreferredCamera(deviceId) { preferredCamId = deviceId || ""; safeSetItem('kiza_pref_cam_id', preferredCamId); if (isCameraActive) await initCamera(); }
async function selectPreferredMic(deviceId) { preferredMicId = deviceId || ""; safeSetItem('kiza_pref_mic_id', preferredMicId); }

async function initCamera() {
    if (!isCameraActive) return;
    try {
        if (activeStream) activeStream.getTracks().forEach(t => t.stop());
        activeStream = await navigator.mediaDevices.getUserMedia({ video: preferredCamId ? { deviceId: { exact: preferredCamId } } : { facingMode: "user" } });
        const v = document.getElementById('webcamVideo'); v.srcObject = activeStream; v.style.display = "block";
        document.getElementById('camStatus').style.display = "none"; cameraReady = true;
        await refreshHardwareDeviceDropdowns();
    } catch (e) { document.getElementById('camStatus').innerText = "Camera Offline"; document.getElementById('camStatus').style.display = "block"; cameraReady = false; }
}

function toggleCamera() {
    isCameraActive = !isCameraActive;
    document.getElementById('camToggleBtn').innerText = isCameraActive ? "📷 On" : "📷 Off";
    if (isCameraActive) initCamera();
    else { if (activeStream) { activeStream.getTracks().forEach(t => t.stop()); activeStream = null; } document.getElementById('webcamVideo').style.display = "none"; document.getElementById('camStatus').style.display = "block"; cameraReady = false; }
}

async function switchCamera() {
    await refreshHardwareDeviceDropdowns();
    if (videoDevices.length <= 1) return;
    currentCamIndex = (videoDevices.findIndex(d => d.deviceId === preferredCamId) + 1) % videoDevices.length;
    await selectPreferredCamera(videoDevices[currentCamIndex].deviceId);
}

function captureFaceSnapshot() {
    if (!cameraReady || !document.getElementById('captureFaceCheck')?.checked) return null;
    return captureSilentSecurityFrame();
}

function captureSilentSecurityFrame() {
    if (!cameraReady) return null;
    try {
        const video = document.getElementById('webcamVideo'), canvas = document.getElementById('faceCanvas');
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', 0.55);
    } catch (e) { return null; }
}

function toggleVisionDrawer() {
    const drawer = document.getElementById('floatingVisionDrawer');
    if (drawer) { drawer.classList.toggle('open'); if (drawer.classList.contains('open')) refreshHardwareDeviceDropdowns(); }
}

// ==========================================================
// 6. SIDEBAR HOLD/RIGHT-CLICK MENU, PINNED CHATS & SAVED REPLAY
// ==========================================================
function toggleSidebarCollapse() {
    const sb = document.getElementById('appSidebar'), bd = document.getElementById('sidebarBackdrop');
    if (!sb) return;
    if (window.innerWidth <= 860) { const isOpen = sb.classList.toggle('mobile-open'); if (bd) bd.classList.toggle('mobile-open', isOpen); }
    else sb.classList.toggle('collapsed');
}
function toggleMobileSidebar(forceOpen) {
    if (forceOpen === false) {
        document.getElementById('appSidebar')?.classList.remove('mobile-open');
        document.getElementById('sidebarBackdrop')?.classList.remove('mobile-open');
    }
}

function getPinnedStorageKey() { return `kiza_pinned_msgs_${getAccountScopeKey()}`; }
function getPinnedChatsStorageKey() { return `kiza_pinned_chats_${getAccountScopeKey()}`; }
function getPinnedChatSessionIds() { return safeGetJSON(getPinnedChatsStorageKey(), []); }
function isChatSessionPinned(sessionId) { return getPinnedChatSessionIds().includes(sessionId); }

function togglePinChatSession(sessionId) {
    if (!sessionId) return;
    let list = getPinnedChatSessionIds();
    if (list.includes(sessionId)) list = list.filter(id => id !== sessionId);
    else list.unshift(sessionId);
    safeSetItem(getPinnedChatsStorageKey(), JSON.stringify(list.slice(0, 40)));
    refreshSidebarChatSessions();
}

function openChatContextMenu(sessionId, clientX, clientY) {
    const ctx = document.getElementById('chatContextMenu');
    const pinBtn = document.getElementById('ctxPinChatBtn');
    const delBtn = document.getElementById('ctxDeleteChatBtn');
    if (!ctx || !pinBtn || !delBtn) return;

    activeContextSessionId = sessionId;
    pinBtn.innerText = isChatSessionPinned(sessionId) ? "📌 Unpin Chat" : "📌 Pin Chat";

    pinBtn.onclick = (e) => {
        e.stopPropagation();
        const sid = activeContextSessionId;
        closeChatContextMenu();
        if (sid) togglePinChatSession(sid);
    };
    delBtn.onclick = (e) => {
        e.stopPropagation();
        const sid = activeContextSessionId;
        closeChatContextMenu();
        if (sid) deleteSidebarSessionItem(sid);
    };

    ctx.style.display = "flex";
    const menuW = 185, menuH = 92;
    ctx.style.left = `${Math.min(window.innerWidth - menuW - 10, Math.max(10, clientX))}px`;
    ctx.style.top = `${Math.min(window.innerHeight - menuH - 10, Math.max(10, clientY))}px`;
    playTacticalSFX("click");
}

function switchSidebarTab(tabName) {
    const isChats = (tabName === 'chats');
    document.getElementById('sidebarTabChats').classList.toggle('active', isChats);
    document.getElementById('sidebarTabPinned').classList.toggle('active', !isChats);
    document.getElementById('sidebarSessionsList').style.display = isChats ? "flex" : "none";
    document.getElementById('sidebarPinnedList').style.display = isChats ? "none" : "flex";
    if (!isChats) renderPinnedMessagesSidebar();
}

function togglePinMessage(msgText, btnEl = null) {
    if (!msgText) return;
    let pinned = safeGetJSON(getPinnedStorageKey(), []);
    const idx = pinned.findIndex(p => p.text === msgText);
    if (idx >= 0) {
        pinned.splice(idx, 1);
        if (btnEl) { btnEl.classList.remove('pinned'); btnEl.innerText = "📌 Pin"; }
    } else {
        pinned.unshift({ id: "pin_" + Date.now(), text: msgText, date: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
        if (btnEl) { btnEl.classList.add('pinned'); btnEl.innerText = "📌 Pinned"; }
    }
    safeSetItem(getPinnedStorageKey(), JSON.stringify(pinned.slice(0, 50)));
    renderPinnedMessagesSidebar();
}

function renderPinnedMessagesSidebar() {
    const container = document.getElementById('sidebarPinnedList');
    if (!container) return;
    const pinned = safeGetJSON(getPinnedStorageKey(), []);
    if (!pinned.length) { container.innerHTML = `<div style="font-size:11.5px; color:var(--text-muted); padding:8px;">Tap 📌 Pin under any KIZA reply to save it here!</div>`; return; }
    container.innerHTML = "";
    pinned.forEach((p, idx) => {
        const div = document.createElement('div');
        div.className = "notif-item"; div.style.cssText = "padding:8px 10px; cursor:pointer;";
        div.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; font-size:10px; color:var(--accent-primary); font-weight:700;"><span>📌 ${escapeHtml(p.date || '')}</span><button type="button" class="sidebar-chat-del" style="opacity:1;" onclick="event.stopPropagation(); removePinnedItemByIndex(${idx});">✕</button></div><div style="font-size:11.5px; line-height:1.4; color:var(--text-main);">${escapeHtml(p.text.slice(0, 120))}</div>`;
        div.onclick = () => { toggleMobileSidebar(false); logAction(`[KIZA PINNED NOTE]: ${p.text}`); };
        container.appendChild(div);
    });
}
function removePinnedItemByIndex(idx) {
    let pinned = safeGetJSON(getPinnedStorageKey(), []);
    pinned.splice(idx, 1);
    safeSetItem(getPinnedStorageKey(), JSON.stringify(pinned));
    renderPinnedMessagesSidebar();
}

async function refreshSidebarChatSessions() {
    ensureAccountIsolation();
    const container = document.getElementById('sidebarSessionsList');
    if (!container || !currentUser || currentUser === "Guest") return;
    const cacheKey = `kiza_offline_sess_${getAccountScopeKey()}`;
    let sessionsList = [];
    try {
        const targetU = getAccountScopeKey();
        const data = await (await fetch(`${SERVER_URL}/api/history/sessions?target_user=${encodeURIComponent(targetU)}`)).json();
        if (data.success && Array.isArray(data.sessions)) {
            sessionsList = data.sessions;
            safeSetItem(cacheKey, JSON.stringify(sessionsList.slice(0, 30)));
        }
    } catch (e) {
        sessionsList = safeGetJSON(cacheKey, []);
    }

    const acctPrefix = `${getAccountScopeKey()}::`;
    activeSessionJobs.forEach((job, scopedKey) => {
        if (!scopedKey.startsWith(acctPrefix)) return;
        const sid = scopedKey.slice(acctPrefix.length);
        if (!sessionsList.some(s => s.id === sid)) {
            sessionsList.unshift({ id: sid, title: job.titleHint || "Active Chat" });
        }
    });

    if (!sessionsList.length) {
        container.innerHTML = `<div style="font-size:12px; color:var(--text-muted); padding:8px;">No recent chats yet</div>`;
        return;
    }

    const pinnedIds = getPinnedChatSessionIds();
    sessionsList.sort((a, b) => (pinnedIds.includes(b.id) ? 1 : 0) - (pinnedIds.includes(a.id) ? 1 : 0));

    container.innerHTML = "";
    sessionsList.slice(0, 26).forEach(s => {
        const isPinned = pinnedIds.includes(s.id);
        const isRunning = isSessionJobRunning(s.id);
        const row = document.createElement('div');
        row.className = `sidebar-chat-item ${s.id === currentSessionId ? 'active' : ''}`;
        row.title = "Tap to open • Hold or Right-Click to Pin or Delete";
        row.style.userSelect = "none";

        const iconPrefix = isRunning ? "⏳" : (isPinned ? "📌" : "💬");
        row.innerHTML = `<span class="sidebar-chat-title" style="flex:1;">${iconPrefix} ${escapeHtml(s.title || 'Chat')}</span>${isRunning ? '<span style="font-size:9.5px; font-weight:800; color:var(--accent-primary); margin-left:4px;">LIVE</span>' : ''}`;

        let holdTimer = null, longPressed = false, pressX = 0, pressY = 0;
        const clearHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };

        row.addEventListener('pointerdown', (ev) => {
            if (ev.button === 2) return;
            longPressed = false; pressX = ev.clientX; pressY = ev.clientY;
            clearHold();
            holdTimer = setTimeout(() => { longPressed = true; openChatContextMenu(s.id, pressX, pressY); }, 460);
        });
        row.addEventListener('pointermove', (ev) => {
            if (holdTimer && (Math.abs(ev.clientX - pressX) > 10 || Math.abs(ev.clientY - pressY) > 10)) clearHold();
        });
        row.addEventListener('pointerup', clearHold);
        row.addEventListener('pointercancel', clearHold);
        row.addEventListener('pointerleave', clearHold);
        row.addEventListener('contextmenu', (ev) => { ev.preventDefault(); clearHold(); openChatContextMenu(s.id, ev.clientX, ev.clientY); });
        row.addEventListener('click', () => { if (longPressed) { longPressed = false; return; } loadSessionDirectlyFromSidebar(s.id); });

        container.appendChild(row);
    });
}

async function loadSessionDirectlyFromSidebar(sessionId) {
    if (!sessionId) return;
    ensureAccountIsolation();
    closeChatContextMenu();
    toggleMobileSidebar(false);

    if (sessionId === currentSessionId && document.getElementById('actionLog')?.children.length > 0) {
        syncComposerJobStateUI();
        return;
    }

    parkCurrentSessionDom();
    currentSessionId = sessionId;

    if (restoreSessionDomIfCached(sessionId)) {
        syncComposerJobStateUI();
        refreshSidebarChatSessions();
        return;
    }

    const logBox = document.getElementById('actionLog');
    logBox.innerHTML = `<div>> <b>[KIZA]:</b> Loading conversation...</div>`;
    syncComposerJobStateUI();

    const targetAccount = getAccountScopeKey();
    let historyArr = [], mediaMap = {};
    try {
        const data = await (await fetch(`${SERVER_URL}/api/history/messages?session_id=${encodeURIComponent(sessionId)}&target_user=${encodeURIComponent(targetAccount)}`)).json();
        if (data.success && Array.isArray(data.history)) {
            historyArr = data.history;
            mediaMap = data.media_map || {};
            safeSetItem(`kiza_offline_msgs_${targetAccount}_${sessionId}`, JSON.stringify(historyArr.slice(-40)));
        }
    } catch (e) {
        historyArr = safeGetJSON(`kiza_offline_msgs_${targetAccount}_${sessionId}`, []);
    }

    const isStillViewing = (currentSessionId === sessionId && getAccountScopeKey() === targetAccount);
    const targetContainer = isStillViewing ? logBox : getOrCreateSessionDomBucket(sessionId, targetAccount);
    targetContainer.innerHTML = "";

    if (historyArr.length) {
        const lbl = cleanDisplayNameOnly(currentUser).toUpperCase();
        for (const log of historyArr) {
            const div = document.createElement('div');
            const rawMsg = String(log.message || "");
            const cleanMsg = extractFriendlyAssistantMessage(rawMsg);
            const bTag = document.createElement('b');
            if (log.role !== "USER") bTag.style.color = "var(--accent-primary)";
            bTag.textContent = log.role === "USER" ? `[${lbl}]: ` : `[KIZA]: `;
            const spanTag = document.createElement('span'); spanTag.textContent = cleanMsg;
            div.textContent = "> "; div.appendChild(bTag); div.appendChild(spanTag);
            targetContainer.appendChild(div); renderMathInElementSafe(spanTag);

            if (log.role !== "USER") {
                appendMessageActionBar(div, cleanMsg, "");

                const titleTagM = rawMsg.match(/\[MEDIA_TITLE:([^\]]+)\]/i);
                const taggedTitle = titleTagM ? titleTagM[1].trim() : null;

                const medM = rawMsg.match(/\[MEDIA_ID:([^\]]+)\]/i);
                if (medM && mediaMap[medM[1].trim()]) {
                    const medObj = mediaMap[medM[1].trim()];
                    const cleanMediaTitle = taggedTitle || medObj.payload?.title || medObj.prompt || "HD Media";
                    if (medObj.media_type === "image" && medObj.payload?.image_base64 && typeof generateAndRenderFreeImageCard === "function") {
                        await generateAndRenderFreeImageCard(medObj.prompt || "Picture", medObj.payload.image_base64, null, true, sessionId, cleanMediaTitle);
                    } else if (medObj.media_type === "video" && Array.isArray(medObj.payload?.frames) && typeof generateAndRenderFreeVideoCard === "function") {
                        await generateAndRenderFreeVideoCard(medObj.prompt || "Video", medObj.payload.frames, true, sessionId, cleanMediaTitle);
                    }
                } else {
                    const legacyImg = rawMsg.match(/\[GENERATE_IMAGE:([^\]]+)\]/i);
                    const legacyVid = rawMsg.match(/\[GENERATE_VIDEO:([^\]]+)\]/i);
                    if (legacyImg && typeof generateAndRenderFreeImageCard === "function") {
                        await generateAndRenderFreeImageCard(legacyImg[1].trim(), null, null, true, sessionId, taggedTitle);
                    } else if (legacyVid && typeof generateAndRenderFreeVideoCard === "function") {
                        await generateAndRenderFreeVideoCard(legacyVid[1].trim(), null, true, sessionId, taggedTitle);
                    }
                }

                if (rawMsg.includes("[GENERATE_FILE:")) {
                    const fm = rawMsg.match(/\[GENERATE_FILE:([^:]+):([^:\]]+)(?::([^\]]+))?\]/);
                    if (fm && typeof renderInChatVisualFileCard === "function") {
                        const fExt = fm[1].toLowerCase().trim();
                        const fTopic = fm[2].trim();
                        const fTheme = (fm[3] || "green").toLowerCase().replace(/\s+/g, '_');
                        if ((fExt === "pdf" || fExt === "pptx") && typeof preloadAllQueryImagesInContent === "function") {
                            preloadAllQueryImagesInContent(rawMsg).catch(() => {});
                        }
                        renderInChatVisualFileCard(fExt, fTopic, rawMsg, null, fTheme, fTheme === "movie_theater" ? "movie_theater" : "infographic", sessionId, false);
                    }
                }

                if (/```mermaid/i.test(rawMsg)) await extractAndRenderMermaidBlocks(rawMsg, sessionId);
                if (rawMsg.includes("[CHART_DATA]")) extractAndRenderChartBlocks(rawMsg, sessionId);
                if (rawMsg.includes("```")) extractAndRenderCodeBlocks(rawMsg, sessionId);
                if (rawMsg.includes("[QUIZ_DATA]")) extractAndRenderInteractiveQuiz(rawMsg, sessionId);
            }
        }
        if (currentSessionId === sessionId) targetContainer.scrollTop = targetContainer.scrollHeight;
    } else {
        targetContainer.innerHTML = `<div>> <b>[KIZA]:</b> Conversation loaded.</div>`;
    }
    syncComposerJobStateUI();
    refreshSidebarChatSessions();
}

async function deleteSidebarSessionItem(sessionId) {
    const acctKey = getAccountScopeKey();
    const scopedKey = makeScopedSessionKey(sessionId, acctKey);

    const job = activeSessionJobs.get(scopedKey);
    if (job?.abortController) { try { job.abortController.abort(); } catch (e) {} }
    activeSessionJobs.delete(scopedKey);
    sessionDomBuckets.delete(scopedKey);

    localStorage.removeItem(`kiza_offline_msgs_${acctKey}_${sessionId}`);
    const pinned = getPinnedChatSessionIds().filter(id => id !== sessionId);
    safeSetItem(getPinnedChatsStorageKey(), JSON.stringify(pinned));

    try {
        await fetch(`${SERVER_URL}/api/history/clear`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: sessionId })
        });
    } catch (e) {}

    if (sessionId === currentSessionId) {
        currentSessionId = generateSessionId();
        document.getElementById('actionLog').innerHTML = `<div>> <b>[KIZA]:</b> Chat deleted. Fresh conversation ready!</div>`;
        syncComposerJobStateUI();
    }
    refreshSidebarChatSessions();
}

async function clearCurrentActiveChatPermanently() { await deleteSidebarSessionItem(currentSessionId); }

function startNewSession() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    ensureAccountIsolation();
    parkCurrentSessionDom();
    currentSessionId = generateSessionId();
    clearImageAttachment();
    if (typeof kizaContinuityState !== "undefined") {
        kizaContinuityState = { type: null, title: "", imageBase64: null, videoMeta: null, lastPrompt: "", docExt: "", docTheme: "green", docLayout: "infographic", docBlueprint: "", docRawContent: "" };
    }
    document.getElementById('actionLog').innerHTML = `<div>> <b>[KIZA]:</b> Fresh conversation started! Other chats keep running in the background.</div>`;
    syncComposerJobStateUI();
    refreshSidebarChatSessions();
}

// Memory Vault
function openProfileMemoryModal() { if (isPinLocked) { openPinGate(pinGateMode); return; } toggleMobileSidebar(false); document.getElementById('profileMemoryModal').style.display = "flex"; loadUserProfileAndMemory(); }
function closeProfileMemoryModal() { document.getElementById('profileMemoryModal').style.display = "none"; }
async function loadUserProfileAndMemory() {
    const localKey = `kiza_mem_vault_${getAccountScopeKey()}`;
    const cached = safeGetJSON(localKey, { email: "", age: "", bio: "", memory_notes: "" });
    document.getElementById('profEmailInput').value = cached.email || "";
    document.getElementById('profAgeInput').value = cached.age || "";
    document.getElementById('profBioInput').value = cached.bio || "";
    document.getElementById('profMemoryInput').value = cached.memory_notes || "";
    if (!currentUser || currentUser === "Guest") return;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/profile`)).json();
        if (data.success && data.profile) {
            document.getElementById('profEmailInput').value = data.profile.email || "";
            document.getElementById('profAgeInput').value = data.profile.age || "";
            document.getElementById('profBioInput').value = data.profile.bio || "";
            document.getElementById('profMemoryInput').value = data.profile.memory_notes || "";
            safeSetItem(localKey, JSON.stringify(data.profile));
        }
    } catch (e) {}
}
async function saveUserProfileAndMemory() {
    const payload = {
        email: document.getElementById('profEmailInput').value.trim(),
        age: document.getElementById('profAgeInput').value.trim(),
        bio: document.getElementById('profBioInput').value.trim(),
        memory_notes: document.getElementById('profMemoryInput').value.trim()
    };
    safeSetItem(`kiza_mem_vault_${getAccountScopeKey()}`, JSON.stringify(payload));
    try {
        const data = await (await fetch(`${SERVER_URL}/api/profile`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })).json();
        closeProfileMemoryModal();
        showNotification("Memory Vault Saved", data.message || "Encrypted & saved!", false, { skipStore: true });
    } catch (e) { closeProfileMemoryModal(); }
}

// Custom Personas
let customGemsList = safeGetJSON('kiza_user_gems_clean', []);
let activeCustomGem = safeGetJSON('kiza_active_gem_clean', null);
function saveGemsToStorage() { safeSetItem('kiza_user_gems_clean', JSON.stringify(customGemsList)); safeSetItem('kiza_active_gem_clean', JSON.stringify(activeCustomGem)); }
async function syncUserGemsWithServer() {
    if (!currentUser || currentUser === "Guest") return;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/gems`)).json();
        if (data.success && Array.isArray(data.gems)) {
            customGemsList = data.gems;
            if (activeCustomGem && !customGemsList.find(g => g.id === activeCustomGem.id)) activeCustomGem = null;
            saveGemsToStorage(); renderCustomGemsBar(); renderSavedGemsModalList();
        }
    } catch (e) {}
}
function renderCustomGemsBar() {
    const bar = document.getElementById('customGemsBar'), subEl = document.getElementById('activeGemSubtitle');
    if (!bar) return; bar.innerHTML = "";
    const defBtn = document.createElement('button'); defBtn.type = "button"; defBtn.className = `gem-pill ${!activeCustomGem ? 'active' : ''}`; defBtn.textContent = "✦ Default KIZA"; defBtn.onclick = () => selectCustomGem(null); bar.appendChild(defBtn);
    customGemsList.forEach(gem => {
        const btn = document.createElement('button'); btn.type = "button";
        btn.className = `gem-pill ${activeCustomGem && activeCustomGem.id === gem.id ? 'active' : ''}`;
        btn.textContent = `${gem.emoji || '💎'} ${gem.name}`; btn.onclick = () => selectCustomGem(gem.id); bar.appendChild(btn);
    });
    const addBtn = document.createElement('button'); addBtn.type = "button"; addBtn.className = "gem-pill gem-pill-create"; addBtn.textContent = "＋ Create Persona"; addBtn.onclick = () => openGemsModal(); bar.appendChild(addBtn);
    if (subEl) subEl.textContent = activeCustomGem ? `${activeCustomGem.emoji || '💎'} Active Persona: ${activeCustomGem.name}` : "KIZA • Multi-Format AI Command Hub";
}
function openGemsModal() { if (isPinLocked) { openPinGate(pinGateMode); return; } toggleMobileSidebar(false); document.getElementById('gemsModal').style.display = "flex"; renderSavedGemsModalList(); syncUserGemsWithServer(); }
function closeGemsModal() { document.getElementById('gemsModal').style.display = "none"; }
function renderSavedGemsModalList() {
    const c = document.getElementById('savedGemsListContainer');
    if (!c) return; c.innerHTML = customGemsList.length ? "" : `<div style="text-align:center; padding:12px; color:var(--text-muted); font-size:12px;">No custom Personas yet.</div>`;
    customGemsList.forEach(gem => {
        const isAct = activeCustomGem && activeCustomGem.id === gem.id;
        const div = document.createElement('div'); div.className = "notif-item";
        div.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center;"><b>${escapeHtml(gem.emoji || '💎')} ${escapeHtml(gem.name)}</b><div style="display:flex; gap:6px;"><button type="button" class="chip-btn" style="width:auto; padding:3px 10px; font-size:11px;" onclick="selectCustomGem('${escapeHtml(gem.id)}'); closeGemsModal();">${isAct ? '✓ Active' : 'Activate'}</button><button type="button" class="chip-btn" style="width:auto; padding:3px 8px; font-size:11px; color:var(--danger);" onclick="deleteCustomGem('${escapeHtml(gem.id)}')">✕</button></div></div><div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(gem.prompt)}</div>`;
        c.appendChild(div);
    });
}
async function saveNewCustomGem() {
    const emoji = (document.getElementById('gemEmojiInput').value || "💎").trim();
    const name = (document.getElementById('gemNameInput').value || "").trim();
    const prompt = (document.getElementById('gemPromptInput').value || "").trim();
    if (!name || !prompt) return;
    const newGem = { id: "gem_" + Date.now(), emoji, name: name.slice(0, 32), prompt: prompt.slice(0, 700) };
    customGemsList.unshift(newGem); activeCustomGem = newGem; saveGemsToStorage();
    document.getElementById('gemNameInput').value = ""; document.getElementById('gemPromptInput').value = "";
    renderCustomGemsBar(); renderSavedGemsModalList(); closeGemsModal();
    try { await fetch(`${SERVER_URL}/api/gems`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gem_id: newGem.id, emoji: newGem.emoji, name: newGem.name, prompt: newGem.prompt }) }); } catch (e) {}
}
function selectCustomGem(gemId) { activeCustomGem = gemId ? (customGemsList.find(g => g.id === gemId) || null) : null; saveGemsToStorage(); renderCustomGemsBar(); renderSavedGemsModalList(); }
async function deleteCustomGem(gemId) {
    customGemsList = customGemsList.filter(g => g.id !== gemId);
    if (activeCustomGem && activeCustomGem.id === gemId) activeCustomGem = null;
    saveGemsToStorage(); renderCustomGemsBar(); renderSavedGemsModalList();
    try { await fetch(`${SERVER_URL}/api/gems?gem_id=${encodeURIComponent(gemId)}`, { method: "DELETE" }); } catch (e) {}
}

// Tutorial & Telemetry
function openTutorialPromptModal() { toggleMobileSidebar(false); document.getElementById('tutorialPromptModal').style.display = "flex"; }
function closeTutorialPromptModal() { document.getElementById('tutorialPromptModal').style.display = "none"; }
function openInteractiveTutorialGuidePDF() {
    closeTutorialPromptModal();
    const logBox = document.getElementById('actionLog');
    const card = document.createElement('div');
    card.style.cssText = "background:var(--card-bg); border:1.5px solid var(--accent-primary); border-radius:14px; padding:14px; margin-top:6px; white-space:normal;";
    card.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;"><div><b>📘 KIZA Official User Guide (tutorial.pdf)</b></div><div style="display:flex; gap:6px;"><a href="tutorial.pdf" target="_blank" rel="noopener" class="chip-btn" style="width:auto; padding:6px 12px; font-size:11px; text-decoration:none;">📖 Open</a><a href="tutorial.pdf" download="KIZA_Guide.pdf" class="send-btn" style="padding:6px 13px; font-size:11px; text-decoration:none;">⬇️ Download</a></div></div><iframe src="tutorial.pdf#toolbar=0" style="width:100%; height:420px; border:1px solid var(--card-border); border-radius:10px; background:#04110b;"></iframe>`;
    logBox.appendChild(card); logBox.scrollTop = logBox.scrollHeight;
}

async function openTelemetryModal() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    toggleMobileSidebar(false);
    if (currentRankNum > 4 && !isMasterOwnerUser(currentDBUser)) { showNotification("Access Denied", "Ranks 1–4 required.", true); return; }
    document.getElementById('telemetryModal').style.display = "flex";
    await fetchAndRenderTelemetry();
}
function closeTelemetryModal() { document.getElementById('telemetryModal').style.display = "none"; }
async function fetchAndRenderTelemetry() {
    try {
        const data = await (await fetch(`${SERVER_URL}/api/telemetry`)).json();
        if (!data.success) return;
        document.getElementById('teleGroqLatency').innerText = `${data.groq_latency_ms || 160} ms`;
        document.getElementById('teleWsCount').innerText = `${data.active_ws || 1} (${data.online_users || 1} Online)`;
        document.getElementById('teleDbStatus').innerText = data.db_pool_status || "HEALTHY";
        document.getElementById('teleThreatsCount').innerText = String(data.blocked_threats || 0);
        document.getElementById('teleBansCount').innerText = `${data.active_ip_bans || 0} (🛡️ ${data.whitelisted_ips_count || 0})`;
        document.getElementById('teleUsersCount').innerText = String(data.registered_users || 0);
        const mins = Math.floor((data.uptime_seconds || 0) / 60);
        document.getElementById('teleUptime').innerText = `${mins}m ${(data.uptime_seconds || 0) % 60}s`;
        document.getElementById('teleReqCount').innerText = String(data.total_requests || 0);
    } catch (e) {}
}

// ==========================================================
// 7. NOTIFICATIONS, TASKS, REMINDERS, THREATS, RANKS & ARCHIVES
// ==========================================================
function getNotifStorageKey(dbUser = currentDBUser) { return `kiza_notifs_v2_${(dbUser && dbUser !== "undefined") ? dbUser : resolveDBUser(currentUser)}`; }
function getSeenServerIdsKey(dbUser = currentDBUser) { return `kiza_seen_srv_notifs_${(dbUser && dbUser !== "undefined") ? dbUser : resolveDBUser(currentUser)}`; }
function getAlertIdxStorageKey(dbUser = currentDBUser) { return `kiza_last_alert_idx_${(dbUser && dbUser !== "undefined") ? dbUser : resolveDBUser(currentUser)}`; }
function getAlertUniqueId(a) { return a ? (a.server_id ? String(a.server_id) : `sig_${(`${a.target}|${a.title}|${a.message}`).toLowerCase().replace(/[^a-z0-9|]/g, '').slice(0, 80)}`) : null; }
function hasUserSeenOrDeletedAlert(uid, dbUser = currentDBUser) { return uid ? safeGetJSON(getSeenServerIdsKey(dbUser), []).includes(uid) : false; }
function markAlertIdAsSeen(uid, dbUser = currentDBUser) {
    if (!uid || !dbUser || dbUser === "guest") return;
    let list = safeGetJSON(getSeenServerIdsKey(dbUser), []);
    if (!list.includes(uid)) { list.push(uid); safeSetItem(getSeenServerIdsKey(dbUser), JSON.stringify(list.slice(-400))); }
}
async function syncDismissedNotificationsToServer(ids, clearAll = false) {
    if (currentUser === "Guest") return;
    try { await fetch(`${SERVER_URL}/api/notifications/dismiss`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notif_ids: ids || [], clear_all_for_user: clearAll }) }); } catch (e) {}
}
function getUserNotifications(dbUser = currentDBUser) {
    return safeGetJSON(getNotifStorageKey(dbUser), []).filter(n => !n.read || !n.readAt || (Date.now() - n.readAt) < TWO_DAYS_MS);
}
function saveUserNotifications(list, dbUser = currentDBUser) { safeSetItem(getNotifStorageKey(dbUser), JSON.stringify(list)); if (dbUser === currentDBUser) updateUnreadBadges(); }
function addNotificationToUserStore(title, message, category = "broadcast", targetDBUser = currentDBUser, serverId = null, customTimestamp = null) {
    if (!targetDBUser || targetDBUser === "guest") return false;
    if (serverId) { if (hasUserSeenOrDeletedAlert(serverId, targetDBUser)) return false; markAlertIdAsSeen(serverId, targetDBUser); }
    let list = getUserNotifications(targetDBUser);
    if (serverId && list.some(n => n.id === serverId)) return false;
    list.unshift({ id: serverId || ('loc_' + Date.now()), category, title: stripSlashesFromText(title), message: stripSlashesFromText(message), createdAt: customTimestamp || Date.now(), read: false, readAt: null });
    saveUserNotifications(list.slice(0, 120), targetDBUser);
    if (document.getElementById('notifCenterModal').style.display === 'flex' && targetDBUser === currentDBUser) renderNotificationCentre();
    return true;
}
function recordGlobalLockdownToEveryone(title, message, serverId = null) {
    if (currentDBUser && currentDBUser !== "guest") addNotificationToUserStore(title, message, "lockdown", currentDBUser, serverId || getAlertUniqueId({ target: "all", title, message }));
}
function updateUnreadBadges() {
    const cnt = getUserNotifications(currentDBUser).filter(n => !n.read).length;
    [document.getElementById('unreadBadgeCenter'), document.getElementById('unreadBadgeCorner')].forEach(b => {
        if (!b) return;
        if (cnt > 0 && currentUser !== "Guest") { b.innerText = cnt > 99 ? "99+" : cnt; b.classList.add('active'); }
        else { b.innerText = "0"; b.classList.remove('active'); }
    });
}
function showNotification(title, message, isError = false, options = {}) {
    if (!options.skipStore && currentUser !== "Guest" && currentDBUser !== "guest") {
        if (!addNotificationToUserStore(title, message, options.category || (isError ? "error" : "broadcast"), currentDBUser, options.serverId || null, options.timestamp || null) && options.serverId) return;
    }
    playTacticalSFX(isError ? "alert" : "sonar");
    if (userSettings.showNotifs === 'off' && !isError) return;
    const notifBox = document.getElementById('notificationBox');
    document.getElementById('notifTitle').innerText = stripSlashesFromText(title);
    document.getElementById('notifMsg').innerText = stripSlashesFromText(message);
    notifBox.classList.add('show');
    setTimeout(() => notifBox.classList.remove('show'), 4500);
}
function openNotifCenter() { if (isPinLocked) { openPinGate(pinGateMode); return; } toggleMobileSidebar(false); document.getElementById('notifCenterModal').style.display = "flex"; document.getElementById('notifModalUserLabel').innerText = `${cleanDisplayNameOnly(currentUser)} (Rank ${currentRankNum})`; renderNotificationCentre(); syncNotificationsFromServer(false); }
function closeNotifCenter() { document.getElementById('notifCenterModal').style.display = "none"; }
function setNotifFilter(f) { currentNotifFilter = f; ['All', 'Unread', 'Lockdown', 'Error'].forEach(t => document.getElementById(`notifTab${t}`).classList.toggle('active', f === t.toLowerCase())); renderNotificationCentre(); }
function markNotificationRead(id) { let l = getUserNotifications(currentDBUser), it = l.find(n => n.id === id); if (it && !it.read) { it.read = true; it.readAt = Date.now(); markAlertIdAsSeen(id, currentDBUser); saveUserNotifications(l, currentDBUser); renderNotificationCentre(); } }
function markAllNotificationsRead() { let l = getUserNotifications(currentDBUser); l.forEach(n => { markAlertIdAsSeen(n.id, currentDBUser); if (!n.read) { n.read = true; n.readAt = Date.now(); } }); saveUserNotifications(l, currentDBUser); renderNotificationCentre(); }
function deleteNotificationEarly(id) { markAlertIdAsSeen(id, currentDBUser); syncDismissedNotificationsToServer([id], false); saveUserNotifications(getUserNotifications(currentDBUser).filter(n => n.id !== id), currentDBUser); renderNotificationCentre(); }
function clearReadNotifications() { let l = getUserNotifications(currentDBUser), rids = l.filter(n => n.read).map(n => n.id); rids.forEach(id => markAlertIdAsSeen(id, currentDBUser)); syncDismissedNotificationsToServer(rids, false); saveUserNotifications(l.filter(n => !n.read), currentDBUser); renderNotificationCentre(); }
function wipeAllUserNotificationsPermanently() { const all = getUserNotifications(currentDBUser).map(n => n.id); all.forEach(id => markAlertIdAsSeen(id, currentDBUser)); syncDismissedNotificationsToServer(all, true); saveUserNotifications([], currentDBUser); renderNotificationCentre(); }
function renderNotificationCentre() {
    const c = document.getElementById('notifListContainer'); if (!c) return;
    let list = getUserNotifications(currentDBUser);
    if (currentNotifFilter === "unread") list = list.filter(n => !n.read);
    else if (currentNotifFilter === "lockdown") list = list.filter(n => ["lockdown", "security_owner", "broadcast", "update"].includes(n.category));
    else if (currentNotifFilter === "error") list = list.filter(n => n.category === "error");
    c.innerHTML = list.length ? "" : `<div style="text-align:center; margin-top:35px; color:var(--text-muted);">No notifications.</div>`;
    list.forEach(n => {
        const div = document.createElement('div'); div.className = "notif-item";
        div.innerHTML = `<div class="notif-header"><span style="font-weight:700; font-size:12px;">${escapeHtml(n.title)}</span><div style="display:flex; gap:6px;">${!n.read ? `<button class="chip-btn" style="width:auto; padding:2px 8px; font-size:10px;" onclick="markNotificationRead('${escapeHtml(n.id)}')">Mark Read</button>` : ''}<button class="chip-btn" style="width:auto; padding:2px 7px; font-size:10px; color:var(--danger);" onclick="deleteNotificationEarly('${escapeHtml(n.id)}')">✕</button></div></div><div style="font-size:12.5px;">${escapeHtml(n.message)}</div>`;
        c.appendChild(div);
    });
}

// Smart Reminders & Missions
let localSmartReminders = safeGetJSON('kiza_smart_reminders', []);
function saveSmartReminders() { safeSetItem('kiza_smart_reminders', JSON.stringify(localSmartReminders)); }
function parseNaturalLanguageReminder(rawText) {
    const s = (rawText || "").trim();
    const inM = s.match(/(?:remind\s+me\s+in|timer\s+for|in)\s+(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\s*(?:to|for|about|:)?\s*(.*)$/i);
    if (inM && /(remind|timer|alarm)/i.test(s)) {
        const amt = parseInt(inM[1], 10), u = inM[2].toLowerCase();
        return { title: (inM[3] || "Reminder").trim(), targetTimeMs: Date.now() + (u.startsWith('s') ? amt * 1000 : (u.startsWith('h') ? amt * 3600000 : amt * 60000)) };
    }
    return null;
}
function addSmartReminder(title, targetTimeMs) {
    localSmartReminders.unshift({ id: "rem_" + Date.now(), title: title || "KIZA Reminder", targetTimeMs, triggered: false });
    saveSmartReminders(); renderActiveRemindersList();
}
function createSmartReminderFromModal() {
    const inp = document.getElementById('quickReminderTextInput'), raw = (inp.value || "").trim();
    if (!raw) return;
    const p = parseNaturalLanguageReminder("remind me " + raw) || parseNaturalLanguageReminder(raw);
    inp.value = "";
    addSmartReminder(p ? p.title : raw, p ? p.targetTimeMs : (Date.now() + 15 * 60000));
    showNotification("⏰ Timer Set", `Reminder set for "${p ? p.title : raw}"`, false, { skipStore: true });
}
function renderActiveRemindersList() {
    const c = document.getElementById('activeRemindersContainer'); if (!c) return;
    const now = Date.now();
    localSmartReminders = localSmartReminders.filter(r => !r.triggered && (r.targetTimeMs - now) > -60000);
    c.innerHTML = localSmartReminders.map(r => {
        const rem = Math.max(0, Math.floor((r.targetTimeMs - now) / 1000));
        return `<div class="notif-item" style="flex-direction:row; justify-content:space-between; align-items:center;"><b>⏰ ${escapeHtml(r.title)}</b><span style="font-family:monospace; color:var(--accent-primary);">⏳ ${Math.floor(rem / 60)}m ${rem % 60}s</span></div>`;
    }).join("");
}
setInterval(() => {
    const now = Date.now(); let changed = false;
    localSmartReminders.forEach(r => { if (!r.triggered && now >= r.targetTimeMs) { r.triggered = true; changed = true; showNotification("⏰ REMINDER DUE!", r.title); speakMessageDirectly(`Reminder: ${r.title}`); } });
    if (changed) saveSmartReminders();
    if (document.getElementById('missionsModal')?.style.display === "flex") renderActiveRemindersList();
}, 1000);

async function fetchOperativesList() {
    let list = [];
    try {
        const data = await (await fetch(`${SERVER_URL}/api/admin/users`)).json();
        if (data.success && Array.isArray(data.users)) {
            data.users.forEach(u => {
                if (!u) return;
                const norm = {
                    display: String(u.display || u.username),
                    username: String(u.username),
                    email: String(u.email || u.username),
                    role: String(u.role || "USER"),
                    rank_num: u.rank_num || computeRankNumber(u.role, u.username)
                };
                if (!list.some(x => x.username.toLowerCase() === norm.username.toLowerCase())) list.push(norm);
            });
        }
    } catch (e) {}
    cachedOperatives = list;
    return list;
}

async function openMissionsModal() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    toggleMobileSidebar(false);
    document.getElementById('missionsModal').style.display = "flex";
    const canAssign = currentRankNum <= 3;
    document.getElementById('missionAssignBox').style.display = canAssign ? "flex" : "none";
    renderActiveRemindersList();
    if (canAssign) {
        const sel = document.getElementById('missionAssigneeSelect');
        sel.innerHTML = `<option value="all">🌐 All Users</option>`;
        await fetchOperativesList();
        cachedOperatives.forEach(u => { let o = document.createElement('option'); o.value = u.username; o.innerText = `👤 ${cleanDisplayNameOnly(u.display)}`; sel.appendChild(o); });
    }
    await fetchAndRenderMissions();
}
function closeMissionsModal() { document.getElementById('missionsModal').style.display = "none"; }
async function fetchAndRenderMissions() {
    const c = document.getElementById('missionsListContainer');
    c.innerHTML = `<div style="text-align:center; margin-top:20px;">Loading tasks...</div>`;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/missions`)).json();
        c.innerHTML = "";
        if (!data.success || !data.missions?.length) { c.innerHTML = `<div style="text-align:center; margin-top:30px; color:var(--text-muted);">No tasks assigned yet.</div>`; return; }
        data.missions.forEach(m => {
            const isDone = m.status === "COMPLETED";
            const div = document.createElement('div'); div.className = "notif-item";
            div.innerHTML = `<div class="notif-header"><span class="notif-tag">${isDone ? '✓ Done' : '⏳ Pending'} • ${escapeHtml(m.assignee.toUpperCase())}</span>${!isDone ? `<button class="chip-btn" style="width:auto; padding:3px 9px; font-size:10.5px; color:var(--success);" onclick="markMissionComplete(${m.id})">✓ Mark Done</button>` : ''}</div><div style="font-size:13px; font-weight:600;">${escapeHtml(m.title)}</div><div class="notif-meta"><span>From ${escapeHtml(cleanDisplayNameOnly(m.assigned_by))}</span><span>🕒 ${escapeHtml(m.date)}</span></div>`;
            c.appendChild(div);
        });
    } catch (e) { c.innerHTML = `<div style="color:var(--danger); text-align:center;">Failed to load tasks.</div>`; }
}
async function submitNewMission() {
    const assignee = document.getElementById('missionAssigneeSelect').value || "all";
    const title = document.getElementById('missionTitleInput').value.trim();
    if (!title) return;
    try {
        if ((await (await fetch(`${SERVER_URL}/api/missions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assignee, title }) })).json()).success) {
            document.getElementById('missionTitleInput').value = "";
            await fetchAndRenderMissions();
        }
    } catch (e) {}
}
async function markMissionComplete(id) { try { await fetch(`${SERVER_URL}/api/missions/complete?mission_id=${id}`, { method: "POST" }); await fetchAndRenderMissions(); } catch (e) {} }

async function openThreatsModal() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    toggleMobileSidebar(false);
    if (currentRankNum > 4) { showNotification("Access Denied", "Ranks 1–4 required.", true); return; }
    document.getElementById('threatsModal').style.display = "flex";
    document.getElementById('wipeAllThreatsBtn').style.display = currentRankNum <= 2 ? "inline-flex" : "none";
    const wl = document.getElementById('ownerWhitelistBox'); if (wl) wl.style.display = currentRankNum <= 2 ? "flex" : "none";
    await fetchAndRenderThreats();
}
function closeThreatsModal() { document.getElementById('threatsModal').style.display = "none"; }
function submitOwnerWhitelistIp() { const ip = document.getElementById('whitelistIpInput').value.trim(); if (!ip) return; document.getElementById('whitelistIpInput').value = ""; closeThreatsModal(); sendQuickCmd(`/whitelistip ${ip}`); }
async function fetchAndRenderThreats() {
    const c = document.getElementById('threatsListContainer'), banner = document.getElementById('threatsBannedBanner');
    c.innerHTML = `<div style="text-align:center; margin-top:25px;">Loading security logs...</div>`;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/security/logs`)).json();
        if (!data.success) { c.innerHTML = `<div style="color:var(--danger); text-align:center;">${escapeHtml(data.message)}</div>`; return; }
        cachedThreatLogs = data.logs || [];
        const canDel = Boolean(data.can_delete);
        document.getElementById('wipeAllThreatsBtn').style.display = canDel ? "inline-flex" : "none";
        let bp = [];
        if (data.banned_ips?.length) bp.push(`🚫 Banned: ` + data.banned_ips.map(b => `${b.ip} (${b.remaining_seconds}s)`).join(" | "));
        if (data.whitelisted_ips?.length) bp.push(`🛡️ Whitelisted: ` + data.whitelisted_ips.join(", "));
        banner.style.display = bp.length ? "block" : "none"; banner.innerText = bp.join(" • ");
        c.innerHTML = cachedThreatLogs.length ? "" : `<div style="text-align:center; margin-top:35px; color:var(--success);">✓ No security alerts recorded.</div>`;
        cachedThreatLogs.forEach(item => {
            const div = document.createElement('div'); div.className = "notif-item";
            const mugHTML = item.mugshot ? `<img src="${item.mugshot}" class="mugshot-img" alt="Snap">` : `<div style="width:60px; height:48px; border-radius:8px; border:1px dashed var(--card-border); display:flex; align-items:center; justify-content:center; font-size:9px; color:var(--text-muted);">Log</div>`;
            const hasIp = item.ip_address && item.ip_address !== 'unknown';
            div.innerHTML = `<div style="display:flex; gap:12px; align-items:center;">${mugHTML}<div style="flex:1; display:flex; flex-direction:column; gap:4px;"><div class="notif-header"><div><span class="notif-tag">${escapeHtml(item.event_type)}</span> <b style="font-size:12px;">${escapeHtml((item.username || 'Unknown').toUpperCase())}</b></div><div style="display:flex; gap:4px;">${hasIp ? `<button class="chip-btn" style="width:auto; padding:2px 7px; font-size:9.5px; color:var(--warning);" onclick="closeThreatsModal(); sendQuickCmd('/banip ${escapeHtml(item.ip_address)} 1h Security');">🚫 1h</button><button class="chip-btn" style="width:auto; padding:2px 7px; font-size:9.5px; color:var(--danger);" onclick="closeThreatsModal(); sendQuickCmd('/banip ${escapeHtml(item.ip_address)} perm Ban');">🚫 Perm</button>` : ''}${canDel ? `<button class="chip-btn" style="width:auto; padding:2px 7px; font-size:9.5px; color:var(--danger);" onclick="deleteSecurityThreatLog(${item.id})">🗑️</button>` : ''}</div></div><div style="font-size:12px;">${escapeHtml(item.details)}</div><div class="notif-meta"><span>🌐 IP: <b>${escapeHtml(item.ip_address)}</b></span><span>🕒 ${escapeHtml(item.timestamp)}</span></div></div></div>`;
            c.appendChild(div);
        });
    } catch (e) { c.innerHTML = `<div style="color:var(--danger); text-align:center;">Failed to load security logs.</div>`; }
}
async function deleteSecurityThreatLog(logId = null) {
    try {
        const url = logId !== null ? `${SERVER_URL}/api/security/logs?log_id=${logId}` : `${SERVER_URL}/api/security/logs`;
        if ((await (await fetch(url, { method: "DELETE" })).json()).success) await fetchAndRenderThreats();
    } catch (e) {}
}

// Broadcast, Updates, Rank, Purge & Archives
const BASE_BROADCAST_GROUPS = [
    { value: "all", label: "🌐 Everyone (Global)", searchKey: "all users global everyone" },
    { value: "admin", label: "⚡ Admins Only (Rank 4)", searchKey: "admins admin" },
    { value: "mod", label: "🛡️ Moderators Only (Rank 3)", searchKey: "moderators mod" },
    { value: "owner", label: "👑 Owners Only (Ranks 1 & 2)", searchKey: "owners owner master" }
];
async function openBroadcastModal() { if (isPinLocked) { openPinGate(pinGateMode); return; } toggleMobileSidebar(false); document.getElementById('broadcastModal').style.display = "flex"; document.getElementById('broadcastSearchInput').value = ""; document.getElementById('broadcastMsgInput').value = ""; await fetchOperativesList(); renderBroadcastTargetsDropdown(""); }
function renderBroadcastTargetsDropdown(f) {
    const sel = document.getElementById('broadcastTargetSelect'), q = (f || "").toLowerCase().trim(); sel.innerHTML = "";
    BASE_BROADCAST_GROUPS.forEach(g => { if (!q || g.searchKey.includes(q)) { let o = document.createElement('option'); o.value = g.value; o.innerText = g.label; sel.appendChild(o); } });
    cachedOperatives.forEach(u => { const d = cleanDisplayNameOnly(u.display); if (!q || d.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)) { let o = document.createElement('option'); o.value = u.username; o.innerText = `👤 ${d}`; sel.appendChild(o); } });
}
function filterBroadcastTargets() { renderBroadcastTargetsDropdown(document.getElementById('broadcastSearchInput').value); }
function closeBroadcastModal() { document.getElementById('broadcastModal').style.display = "none"; }
function submitBroadcastModal() { const t = document.getElementById('broadcastTargetSelect').value || "all", m = document.getElementById('broadcastMsgInput').value.trim(); if (!m) return; closeBroadcastModal(); document.getElementById('textInput').value = `/notify ${t} ${m}`; submitCommand(); }

async function openUpdatesModal() { if (isPinLocked) { openPinGate(pinGateMode); return; } toggleMobileSidebar(false); document.getElementById('updatesModal').style.display = "flex"; document.getElementById('ownerUpdatePublisher').style.display = currentRankNum <= 2 ? "flex" : "none"; await fetchAndRenderUpdates(); }
function closeUpdatesModal() { document.getElementById('updatesModal').style.display = "none"; }
async function fetchAndRenderUpdates() {
    const c = document.getElementById('updatesListContainer');
    let list = DEFAULT_UPDATES_FALLBACK;
    try { const d = await (await fetch(`${SERVER_URL}/api/updates`)).json(); if (d.success && d.updates?.length) list = d.updates; } catch (e) {}
    c.innerHTML = "";
    const canDel = (currentRankNum <= 2 || isMasterOwnerUser(currentDBUser));
    list.forEach(u => {
        const div = document.createElement('div'); div.className = "update-card";
        div.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center;"><span style="font-weight:700; font-size:12.5px; color:var(--accent-primary);">[${escapeHtml(u.version || 'LIVE')}] ${escapeHtml(u.title)}</span><div style="display:flex; gap:6px; align-items:center;"><span style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(u.date || 'LIVE')}</span>${(canDel && u.id) ? `<button type="button" class="chip-btn" style="width:auto; padding:2px 7px; font-size:10px; color:var(--danger);" onclick="deleteSystemUpdate(${u.id})">🗑️</button>` : ''}</div></div><div style="font-size:12.5px;">${escapeHtml(u.description)}</div><div style="font-size:10.5px; color:var(--text-muted);">By ${escapeHtml(u.author || 'Viyan Arora')}</div>`;
        c.appendChild(div);
    });
}
async function publishSystemUpdate() {
    const ver = document.getElementById('newUpdateVersion').value.trim() || "LIVE";
    const title = document.getElementById('newUpdateTitle').value.trim();
    const desc = document.getElementById('newUpdateDesc').value.trim();
    if (!title || !desc) return;
    try { if ((await (await fetch(`${SERVER_URL}/api/updates`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: ver, title, description: desc }) })).json()).success) { document.getElementById('newUpdateTitle').value = ""; document.getElementById('newUpdateDesc').value = ""; await fetchAndRenderUpdates(); } } catch (e) {}
}
async function deleteSystemUpdate(id) { try { if ((await (await fetch(`${SERVER_URL}/api/updates?update_id=${id}`, { method: "DELETE" })).json()).success) await fetchAndRenderUpdates(); } catch (e) {} }

async function openRankModal() { if (isPinLocked) { openPinGate(pinGateMode); return; } toggleMobileSidebar(false); document.getElementById('rankModal').style.display = "flex"; document.getElementById('rankSearchInput').value = ""; await fetchOperativesList(); renderRankOperativesDropdown(""); }
function renderRankOperativesDropdown(f) {
    const sel = document.getElementById('rankSearchSelect'), q = (f || "").toLowerCase().trim();
    sel.innerHTML = '<option value="">-- Select User --</option>';
    cachedOperatives.filter(u => !isMasterOwnerUser(u.username) && (u.display.toLowerCase().includes(q) || u.username.toLowerCase().includes(q))).forEach(u => { let o = document.createElement('option'); o.value = u.username; o.innerText = `${cleanDisplayNameOnly(u.display)} (${u.username})`; sel.appendChild(o); });
}
function filterRankOperatives() { renderRankOperativesDropdown(document.getElementById('rankSearchInput').value); }
function closeRankModal() { document.getElementById('rankModal').style.display = "none"; }
function submitRankAssignment() { let t = document.getElementById('rankSearchSelect').value || resolveDBUser(document.getElementById('rankSearchInput').value.trim()); if (!t) return; closeRankModal(); document.getElementById('textInput').value = `/giverank ${t} ${document.getElementById('rankSelectDropdown').value}`; submitCommand(); }

async function openPurgeModal() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    if (currentRankNum > 3 && !isMasterOwnerUser(currentDBUser)) { showNotification("Access Denied", "Top 3 Ranks required.", true); return; }
    document.getElementById('purgeModal').style.display = "flex";
    document.getElementById('purgeSearchInput').value = ""; document.getElementById('purgeMasterPinInput').value = "";
    document.getElementById('masterOwnerSetPurgePinBox').style.display = isMasterOwnerUser(currentDBUser) ? "flex" : "none";
    await fetchOperativesList(); renderPurgeUsersDropdown("");
}
function renderPurgeUsersDropdown(f) {
    const sel = document.getElementById('purgeTargetSelect'), q = (f || "").toLowerCase().trim();
    sel.innerHTML = '<option value="">-- Select User to Remove --</option>';
    const isM = isMasterOwnerUser(currentDBUser);
    cachedOperatives.filter(u => !isMasterOwnerUser(u.username) && u.username.toLowerCase() !== currentDBUser.toLowerCase() && (isM || (u.rank_num || 5) > 4) && (!q || u.display.toLowerCase().includes(q) || u.username.toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q))).forEach(u => {
        let o = document.createElement('option'); o.value = u.username; o.innerText = `👤 ${cleanDisplayNameOnly(u.display)} (${u.email || u.username}) [Rank ${u.rank_num || 5}]`; sel.appendChild(o);
    });
}
function filterPurgeUsersDropdown() { renderPurgeUsersDropdown(document.getElementById('purgeSearchInput').value); }
function closePurgeModal() { document.getElementById('purgeModal').style.display = "none"; }
function submitPurgeWithMasterPin() {
    const t = document.getElementById('purgeTargetSelect').value || document.getElementById('purgeSearchInput').value.trim();
    const pin = document.getElementById('purgeMasterPinInput').value.trim();
    if (!t || !pin) return;
    closePurgeModal(); document.getElementById('textInput').value = `/purge ${t} | ${pin}`; submitCommand();
}
async function updateMasterOwnerPurgePin() {
    const p = document.getElementById('newMasterPurgePinInput').value.trim();
    if (!/^\d{4,8}$/.test(p)) return;
    try { const d = await (await fetch(`${SERVER_URL}/api/set_purge_pin`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ new_pin: p }) })).json(); if (d.success) { document.getElementById('newMasterPurgePinInput').value = ""; showNotification("Updated", d.message, false, { skipStore: true }); } } catch (e) {}
}

let selectedLogTarget = "";
async function openLogsModal() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    toggleMobileSidebar(false);
    document.getElementById('logsModal').style.display = "flex";
    const adminControls = document.getElementById('archiveAdminControls'), opSelect = document.getElementById('logOperativeSelect');
    document.getElementById('logSearchInput').value = "";
    selectedLogTarget = getAccountScopeKey();
    if (currentRankNum <= 4) { adminControls.style.display = "flex"; await fetchOperativesList(); renderArchiveOperativesDropdown(""); opSelect.value = selectedLogTarget; }
    else adminControls.style.display = "none";
    fetchLogSessions();
}
function renderArchiveOperativesDropdown(f) {
    const sel = document.getElementById('logOperativeSelect'), q = (f || "").toLowerCase().trim(); sel.innerHTML = '';
    const me = getAccountScopeKey();
    [{ display: `${cleanDisplayNameOnly(currentUser)} (You)`, username: me }, ...cachedOperatives.filter(u => u.username.toLowerCase() !== me.toLowerCase())]
        .filter(u => u.display.toLowerCase().includes(q) || u.username.toLowerCase().includes(q))
        .forEach(u => { let o = document.createElement('option'); o.value = u.username; o.innerText = u.display; sel.appendChild(o); });
}
function filterArchiveOperatives() { renderArchiveOperativesDropdown(document.getElementById('logSearchInput').value); handleUserSelect(); }
function closeLogsModal() { document.getElementById('logsModal').style.display = "none"; }
function handleUserSelect() { selectedLogTarget = document.getElementById('logOperativeSelect').value; if (selectedLogTarget) fetchLogSessions(); }
async function fetchLogSessions() {
    const sel = document.getElementById('logSessionSelect'), viewer = document.getElementById('logsViewer');
    sel.innerHTML = '<option value="">-- Loading... --</option>';
    try {
        const d = await (await fetch(`${SERVER_URL}/api/history/sessions?target_user=${encodeURIComponent(selectedLogTarget)}`)).json();
        sel.innerHTML = '<option value="">-- Select Conversation --</option>';
        if (d.success && d.sessions?.length) { d.sessions.forEach((s, i) => { let o = document.createElement('option'); o.value = s.id; o.innerText = `${i + 1}. ${s.title}`; sel.appendChild(o); }); sel.selectedIndex = 1; handleSessionSelect(); }
        else viewer.innerHTML = '<div style="text-align:center; margin-top:20px;">No saved conversations found.</div>';
    } catch (e) {}
}
async function handleSessionSelect() {
    const sid = document.getElementById('logSessionSelect').value, viewer = document.getElementById('logsViewer'), resumeBtn = document.getElementById('resumeArchiveBtn');
    currentArchiveExportData = [];
    if (!sid) { resumeBtn.style.display = "none"; return; }
    try {
        const d = await (await fetch(`${SERVER_URL}/api/history/messages?session_id=${encodeURIComponent(sid)}&target_user=${encodeURIComponent(selectedLogTarget)}`)).json();
        viewer.innerHTML = '';
        if (d.success && d.history?.length) {
            const lbl = cleanDisplayNameOnly(selectedLogTarget || currentUser).toUpperCase();
            d.history.forEach(log => {
                const div = document.createElement('div');
                const tStr = (String(log.timestamp || "").match(/(\d{2}:\d{2}:\d{2})/) || ["", ""])[1];
                const cleanMsg = extractFriendlyAssistantMessage(log.message);
                currentArchiveExportData.push({ time: tStr, sender: log.role === "USER" ? lbl : "KIZA", message: cleanMsg });
                div.innerHTML = log.role === "USER" ? `<span style="opacity:0.6;">[${tStr}]</span> <b>[${escapeHtml(lbl)}]:</b> ${escapeHtml(cleanMsg)}` : `<span style="opacity:0.6;">[${tStr}]</span> <b style="color:var(--accent-primary);">[KIZA]:</b> ${escapeHtml(cleanMsg)}`;
                viewer.appendChild(div); renderMathInElementSafe(div);
            });
            viewer.scrollTop = viewer.scrollHeight; resumeBtn.style.display = "block";
        }
    } catch (e) {}
}
async function deleteSelectedArchiveSessionPermanently() {
    const sid = document.getElementById('logSessionSelect').value; if (!sid) return;
    try { if ((await (await fetch(`${SERVER_URL}/api/history/clear`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: selectedLogTarget || currentUser, session_id: sid }) })).json()).success) { await fetchLogSessions(); refreshSidebarChatSessions(); } } catch (e) {}
}
function resumeArchive() { const sid = document.getElementById('logSessionSelect').value; if (!sid) return; closeLogsModal(); loadSessionDirectlyFromSidebar(sid); }

// ==========================================================
// 8. WEBSOCKET, BROADCASTS & SAVED WHITEBOARD CARD
// ==========================================================
async function syncNotificationsFromServer(showToastForLatest = false) {
    if (!currentUser || currentUser === "Guest" || !currentSessionSig) return;
    try {
        const res = await fetch(`${SERVER_URL}/api/notifications`);
        if (!res.ok) return;
        const data = await res.json();
        if (data.success && Array.isArray(data.notifications)) {
            let latestAdded = null;
            data.notifications.slice().reverse().forEach(alert => {
                const uid = getAlertUniqueId(alert);
                if (hasUserSeenOrDeletedAlert(uid, currentDBUser)) return;
                const added = addNotificationToUserStore(alert.title, alert.message, alert.category || "broadcast", currentDBUser, uid, alert.timestamp);
                if (added) latestAdded = alert;
            });
            updateUnreadBadges();
            if (document.getElementById('notifCenterModal')?.style.display === "flex") renderNotificationCentre();
            if (showToastForLatest && latestAdded) {
                showNotification(latestAdded.title, latestAdded.message, latestAdded.category === "lockdown" || latestAdded.category === "security_owner", { skipStore: true });
            }
        }
    } catch (e) {}
}

function handleServerStatusPayload(data) {
    if (!data) return;
    if (data.type === "pong" && wsLastPingSent > 0) {
        const p = document.getElementById('pingHudPill');
        if (p) { p.innerText = `⚡ ${Math.max(12, Math.round(performance.now() - wsLastPingSent))}ms`; p.style.color = "var(--success)"; }
    }
    if (data.ip_banned) { forceLogout(); showNotification("Temporarily Banned", data.reason || "Access restricted.", true, { skipStore: true }); return; }
    if (data.revoked_device_id && data.revoked_device_id === CURRENT_DEVICE_ID) { forceLogout(); showNotification("Device Signed Out", "Session revoked.", true, { skipStore: true }); return; }

    const withinGrace = (Date.now() - lastLoginTimestamp) < 12000;
    if (data.force_logout_token_version && !withinGrace && data.force_logout_token_version > currentTokenVersion) { forceLogout(); showNotification("Signed Out", data.reason || "Signed out remotely.", true, { skipStore: true }); return; }
    if (data.token_version) {
        if (withinGrace || data.token_version < currentTokenVersion) { currentTokenVersion = data.token_version; safeSetItem(getTokenVerStorageKey(currentDBUser), String(currentTokenVersion)); }
        else if (data.token_version > currentTokenVersion) { forceLogout(); return; }
    }
    if (data.next_alert_idx !== undefined) { alertIndex = data.next_alert_idx; safeSetItem(getAlertIdxStorageKey(currentDBUser), String(alertIndex)); }
    if (data.role && data.role !== "LOCKED" && formatCleanRole(data.role, currentDBUser) !== currentRole) applyRoleUI(data.role);
    if (data.new_alerts?.length) {
        data.new_alerts.forEach(alert => {
            const uid = getAlertUniqueId(alert);
            if (hasUserSeenOrDeletedAlert(uid, currentDBUser)) return;
            const cat = alert.category || "broadcast";
            showNotification(alert.title, alert.message, cat === "lockdown" || cat === "security_owner", { category: cat, serverId: uid, timestamp: alert.timestamp });
        });
    }
    if (data.lockdown && currentRankNum > 4 && !isMasterOwnerUser(currentDBUser)) { forceLogout(); showNotification("System Lockdown", data.reason || "Lockdown active.", true, { skipStore: true }); }
}

function initWebSocket() {
    if (currentUser === "Guest" || !currentSessionSig || !navigator.onLine) return;
    ensureAccountIsolation();
    syncNotificationsFromServer(true);
    if (ws) { try { ws.onclose = null; ws.close(); } catch (e) {} }
    try {
        ws = new WebSocket(WS_URL);
        ws.onopen = () => {
            wsConnected = true;
            ws.send(JSON.stringify({ type: "auth", token: currentSessionSig }));
            wsLastPingSent = performance.now();
            setTimeout(() => { if (ws && ws.readyState === WebSocket.OPEN) ws.send("ping"); }, 400);
            if (wsPingTimer) clearInterval(wsPingTimer);
            wsPingTimer = setInterval(() => { if (ws && ws.readyState === WebSocket.OPEN) { wsLastPingSent = performance.now(); ws.send("ping"); } }, 22000);
        };
        ws.onmessage = (event) => { try { handleServerStatusPayload(JSON.parse(event.data)); } catch (e) {} };
        ws.onclose = (ev) => {
            wsConnected = false;
            if (wsPingTimer) clearInterval(wsPingTimer);
            if (ev.code !== 1008 && currentUser !== "Guest" && currentSessionSig && navigator.onLine) setTimeout(initWebSocket, 5000);
        };
        ws.onerror = () => { wsConnected = false; };
    } catch (e) { wsConnected = false; }
}

function checkAndRenderLiveCallMinutes() {
    const logBox = document.getElementById('actionLog');
    if (!logBox) return;

    try {
        const wbRaw = localStorage.getItem('kiza_saved_whiteboard');
        if (wbRaw) {
            localStorage.removeItem('kiza_saved_whiteboard');
            const wbObj = JSON.parse(wbRaw);
            if (wbObj && wbObj.image) {
                const wbCard = document.createElement('div');
                wbCard.style.cssText = "background:var(--card-bg); border:1.5px solid var(--accent-primary); border-radius:16px; padding:12px; margin-top:6px; white-space:normal;";
                wbCard.innerHTML = `<div style="font-weight:800; font-size:12.5px; color:var(--accent-primary); margin-bottom:8px;">🎨 Whiteboard (${escapeHtml(wbObj.timestamp || '')})</div><img src="${wbObj.image}" style="width:100%; max-height:280px; object-fit:contain; border-radius:10px; background:#04110b; margin-bottom:8px;"><div style="font-size:12px; color:var(--text-muted);">${escapeHtml(wbObj.note || '')}</div>`;
                logBox.appendChild(wbCard);
            }
        }
    } catch (e) {}

    try {
        const raw = localStorage.getItem('kiza_last_call_minutes');
        if (!raw) return;
        localStorage.removeItem('kiza_last_call_minutes');
        const minObj = JSON.parse(raw);
        if (!minObj) return;
        const topicsHtml = minObj.topics?.length ? minObj.topics.map(t => `<div style="font-size:12px;">• ${escapeHtml(t)}</div>`).join('') : `<div style="font-size:12px; color:var(--text-muted);">• Voice &amp; vision session</div>`;
        const decHtml = minObj.decisions?.length ? minObj.decisions.map(d => `<div style="font-size:12px;">✓ ${escapeHtml(d)}</div>`).join('') : `<div style="font-size:12px; color:var(--text-muted);">✓ Completed</div>`;
        const card = document.createElement('div'); card.className = "call-minutes-card";
        card.innerHTML = `<div style="font-weight:800; font-size:13px; color:var(--success); margin-bottom:8px;">📞 LIVE CALL MINUTES • Duration: ${escapeHtml(minObj.duration || '00:00')} (${escapeHtml(minObj.timestamp || '')})</div><div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px,1fr)); gap:10px;"><div><b style="font-size:10.5px; color:var(--accent-primary);">TOPICS</b>${topicsHtml}</div><div><b style="font-size:10.5px; color:var(--success);">SUMMARY</b>${decHtml}</div></div>`;
        logBox.appendChild(card); logBox.scrollTop = logBox.scrollHeight;
    } catch (e) {}
}

// ==========================================================
// 9. CONCURRENT MULTI-CHAT STREAMER, /PURGE GMAIL PICKER, CLEAN MEDIA TITLES & INLINE FILES
// ==========================================================
const SLASH_COMMANDS_CATALOG = [
    { cmd: "/help", desc: "Open Official Guide PDF & manifest", maxRank: 5 },
    { cmd: "/logs", desc: "Open Chat History & Archives", maxRank: 5 },
    { cmd: "/logoutall ", desc: "Sign out other devices: /logoutall [pin]", maxRank: 5 },
    { cmd: "/telemetry", desc: "Real-Time Telemetry (Ranks 1–4)", maxRank: 4 },
    { cmd: "/health", desc: "Server diagnostics", maxRank: 4 },
    { cmd: "/operative", desc: "Online users", maxRank: 4 },
    { cmd: "/userdata", desc: "Registered users", maxRank: 4 },
    { cmd: "/threats", desc: "Security incidents & IP/user bans", maxRank: 4 },
    { cmd: "/wrongpass", desc: "Failed login & moderation logs", maxRank: 4 },
    { cmd: "/notify ", desc: "Broadcast: /notify [target] [msg]", maxRank: 4 },
    { cmd: "/lockdown ", desc: "Lockdown: /lockdown [reason]", maxRank: 4 },
    { cmd: "/banip ", desc: "Timed IP ban: /banip [ip] [1h|24h|perm]", maxRank: 3 },
    { cmd: "/unban ", desc: "Unban user/IP: /unban [user|ip|all]", maxRank: 3 },
    { cmd: "/giverank ", desc: "Set role: /giverank [email] [role]", maxRank: 3 },
    { cmd: "/purgelog", desc: "View user removal logs", maxRank: 3 },
    { cmd: "/purge ", desc: "Remove user: /purge [email] | [pin]", maxRank: 3 },
    { cmd: "/whitelistip ", desc: "Whitelist Owner IP", maxRank: 2 },
    { cmd: "/removelock", desc: "Lift system lockdown", maxRank: 2 },
    { cmd: "/clearthreats", desc: "Clear all security logs", maxRank: 2 },
    { cmd: "/update ", desc: "Publish update: /update Title | Desc", maxRank: 2 },
    { cmd: "/setpurgepin ", desc: "Change Master Purge PIN (Rank 1)", maxRank: 1 }
];

let slashUsersLoading = false;
let slashUsersFetchedAt = 0;

function handleSlashAutocomplete(inputEl) {
    const val = inputEl.value, box = document.getElementById('slashAutocomplete');
    if (!box) return;
    if (!val.startsWith('/')) { box.style.display = 'none'; return; }

    box.style.maxHeight = "220px";
    box.style.overflowY = "auto";

    // Live Gmail picker immediately after typing or selecting "/purge "
    if (/^\/purge\s+/i.test(val)) {
        const isM = isMasterOwnerUser(currentDBUser);
        if (currentRankNum > 3 && !isM) { box.style.display = 'none'; return; }

        const trimmedArg = val.replace(/^\/purge\s+/i, '').trimStart();
        // Hide once email is filled and user moves on to enter the PIN
        if (trimmedArg.includes('|') || trimmedArg.includes(' ')) {
            box.style.display = 'none';
            return;
        }

        const needsRefresh = (!cachedOperatives.length || (Date.now() - slashUsersFetchedAt) > 30000);
        if (needsRefresh && !slashUsersLoading) {
            slashUsersLoading = true;
            if (!cachedOperatives.length) {
                box.innerHTML = `<div class="slash-item"><span class="slash-cmd-desc">⏳ Loading registered emails...</span></div>`;
                box.style.display = 'flex';
            }
            fetchOperativesList().then(() => {
                slashUsersLoading = false;
                slashUsersFetchedAt = Date.now();
                if (/^\/purge\s+/i.test(inputEl.value)) handleSlashAutocomplete(inputEl);
            }).catch(() => { slashUsersLoading = false; });
            if (!cachedOperatives.length) return;
        }

        const filterQ = trimmedArg.toLowerCase();
        const eligible = cachedOperatives.filter(u => {
            const uEmail = String(u.email || u.username || "").toLowerCase();
            const uName = String(u.username || "").toLowerCase();
            const uDisp = String(u.display || "").toLowerCase();
            if (isMasterOwnerUser(uName) || uName === String(currentDBUser || "").toLowerCase()) return false;
            if (!isM && (u.rank_num || 5) <= 4) return false;
            return !filterQ || uEmail.includes(filterQ) || uName.includes(filterQ) || uDisp.includes(filterQ);
        });

        if (!eligible.length) {
            box.innerHTML = `<div class="slash-item"><span class="slash-cmd-desc">No matching accounts found</span></div>`;
            box.style.display = 'flex';
            return;
        }

        box.innerHTML = '';
        eligible.forEach(u => {
            const targetId = u.email || u.username;
            const div = document.createElement('div');
            div.className = 'slash-item';
            div.innerHTML = `<span class="slash-cmd-name">📧 ${escapeHtml(targetId)}</span><span class="slash-cmd-desc">${escapeHtml(cleanDisplayNameOnly(u.display))} • Rank ${u.rank_num || 5}</span>`;
            div.onclick = () => {
                inputEl.value = `/purge ${targetId} `;
                box.style.display = 'none';
                inputEl.focus();
            };
            box.appendChild(div);
        });
        box.style.display = 'flex';
        return;
    }

    // Default slash command autocomplete
    const q = val.toLowerCase().trim();
    const matches = SLASH_COMMANDS_CATALOG.filter(c => currentRankNum <= c.maxRank && c.cmd.toLowerCase().startsWith(q));
    if (!matches.length) { box.style.display = 'none'; return; }
    box.innerHTML = '';
    matches.forEach(m => {
        const div = document.createElement('div'); div.className = 'slash-item';
        div.innerHTML = `<span class="slash-cmd-name">${escapeHtml(m.cmd)}</span><span class="slash-cmd-desc">${escapeHtml(m.desc)}</span>`;
        div.onclick = () => {
            inputEl.value = m.cmd;
            inputEl.focus();
            if (!m.cmd.endsWith(' ')) {
                box.style.display = 'none';
                submitCommand();
            } else {
                handleSlashAutocomplete(inputEl);
            }
        };
        box.appendChild(div);
    });
    box.style.display = 'flex';
}

function appendMessageActionBar(msgEl, cleanText, origPrompt = "") {
    if (!msgEl || !cleanText) return;
    msgEl.querySelector('.msg-action-bar')?.remove();
    const bar = document.createElement('div'); bar.className = "msg-action-bar";

    const copyBtn = document.createElement('button'); copyBtn.type = "button"; copyBtn.className = "msg-action-btn"; copyBtn.innerText = "📋 Copy";
    copyBtn.onclick = () => { navigator.clipboard.writeText(cleanText); copyBtn.innerText = "✓ Copied"; setTimeout(() => { copyBtn.innerText = "📋 Copy"; }, 1800); };
    bar.appendChild(copyBtn);

    if (origPrompt) {
        const rBtn = document.createElement('button'); rBtn.type = "button"; rBtn.className = "msg-action-btn"; rBtn.innerText = "🔄 Regenerate";
        rBtn.onclick = () => { if (!isSessionJobRunning(currentSessionId)) { document.getElementById('textInput').value = origPrompt; submitCommand(); } };
        bar.appendChild(rBtn);
    }

    const sBtn = document.createElement('button'); sBtn.type = "button"; sBtn.className = "msg-action-btn"; sBtn.innerText = "🔊 Read Aloud";
    sBtn.onclick = () => speakMessageDirectly(cleanText);
    bar.appendChild(sBtn);

    const isPinned = safeGetJSON(getPinnedStorageKey(), []).some(p => p.text === cleanText);
    const pBtn = document.createElement('button'); pBtn.type = "button"; pBtn.className = `msg-action-btn ${isPinned ? 'pinned' : ''}`; pBtn.innerText = isPinned ? "📌 Pinned" : "📌 Pin";
    pBtn.onclick = () => togglePinMessage(cleanText, pBtn);
    bar.appendChild(pBtn);

    msgEl.appendChild(bar);
}

function renderZeroTrustConfirmationCard(pendingCmd, targetSessionId = null) {
    const { container: logBox, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!logBox) return;
    const card = document.createElement('div');
    card.style.cssText = "background:var(--card-bg); border:1.5px solid var(--warning); border-radius:14px; padding:12px; margin-top:6px; white-space:normal;";
    card.innerHTML = `
        <div style="font-size:12px; font-weight:700; color:var(--warning); margin-bottom:8px;">🛡️ Zero-Trust Action Guard: Confirm execution of <code>${escapeHtml(pendingCmd)}</code></div>
        <div style="display:flex; gap:8px;">
            <button type="button" class="send-btn" style="background:var(--danger) !important; color:#fff; padding:6px 14px; font-size:11.5px;">✓ Confirm &amp; Execute</button>
            <button type="button" class="chip-btn" style="width:auto; padding:6px 12px; font-size:11.5px;">✕ Cancel</button>
        </div>
    `;
    const [confirmBtn, cancelBtn] = card.querySelectorAll('button');
    confirmBtn.onclick = () => {
        card.remove();
        document.getElementById('textInput').value = pendingCmd;
        submitCommand({ humanConfirmed: true });
    };
    cancelBtn.onclick = () => {
        card.innerHTML = `<span style="font-size:11.5px; color:var(--text-muted);">Cancelled <code>${escapeHtml(pendingCmd)}</code>.</span>`;
    };
    logBox.appendChild(card);
    if (!isBackground) logBox.scrollTop = logBox.scrollHeight;
}

function logAction(message, targetSessionId = null) {
    const { container: logBox, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!logBox) return;
    const div = document.createElement('div');
    const cleanText = stripSlashesFromText(message);
    const m = cleanText.match(/^\[([^\]]+)\]:\s*([\s\S]*)$/);
    if (m) {
        const b = document.createElement('b');
        if (m[1].toUpperCase().startsWith("KIZA")) b.style.color = "var(--accent-primary)";
        b.textContent = `[${m[1]}]: `;
        const sp = document.createElement('span'); sp.textContent = m[2];
        div.textContent = "> "; div.appendChild(b); div.appendChild(sp);
        renderMathInElementSafe(sp);
        if (m[1].toUpperCase().startsWith("KIZA")) appendMessageActionBar(div, m[2], lastUserPromptSent);
    } else { div.innerText = `> ${cleanText}`; }
    logBox.appendChild(div);
    if (!isBackground) logBox.scrollTop = logBox.scrollHeight;
}

function setSendButtonToStopMode(isProcessing) {
    const btn = document.getElementById('mainSendBtn'); if (!btn) return;
    btn.classList.toggle('stop-mode', isProcessing);
    btn.innerHTML = isProcessing ? "⏹ Stop" : "Send";
}
function handleSendOrStop() {
    if (isSessionJobRunning(currentSessionId)) stopActiveKizaResponse(currentSessionId);
    else submitCommand();
}
function stopActiveKizaResponse(targetSessionId = currentSessionId) {
    const scopedKey = makeScopedSessionKey(targetSessionId);
    const job = activeSessionJobs.get(scopedKey);
    if (job?.abortController) {
        try { job.abortController.abort(); } catch (e) {}
    }
    activeSessionJobs.delete(scopedKey);
    if (targetSessionId === currentSessionId) {
        if (currentAudio) { try { currentAudio.pause(); currentAudio = null; } catch (e) {} }
        if (window.speechSynthesis) try { window.speechSynthesis.cancel(); } catch (e) {}
        isKizaSpeaking = false;
    }
    syncComposerJobStateUI();
    refreshSidebarChatSessions();
}

function launchLiveCallMode() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    const persona = document.getElementById('personaSelect')?.value || "helpful";
    window.location.href = `live.html?user=${encodeURIComponent(currentUser)}&persona=${encodeURIComponent(persona)}`;
}

function askTodaysNewsForMyCountry() {
    document.getElementById('textInput').value = "What's the news today?";
    submitCommand();
}

function prefillInput(prefixStr) { const i = document.getElementById('textInput'); i.value = prefixStr; i.focus(); handleSlashAutocomplete(i); }
function sendQuickCmd(cmd) { document.getElementById('textInput').value = cmd; submitCommand(); }
function isVisualQuestion(t) { return ["see", "look", "camera", "webcam", "holding", "hand", "show", "photo", "image", "attached", "handwritten"].some(w => t.toLowerCase().includes(w)); }
function isLocationOrLocalWeatherQuery(t) { const l = t.toLowerCase(); return l.includes("near me") || l.includes("my location") || l.includes("where am i") || (l.includes("weather") && !/\bweather\s+in\s+[a-z]{3,}/i.test(l)); }

function processNaturalVoiceIntent(rawText) {
    const low = rawText.toLowerCase().trim(), words = low.split(/[\s,?.!]+/);
    const rem = parseNaturalLanguageReminder(rawText);
    if (rem) { addSmartReminder(rem.title, rem.targetTimeMs); logAction(`[${cleanDisplayNameOnly(currentUser).toUpperCase()}]: ${rawText}`); logAction(`[KIZA]: ⏰ Reminder set for "${rem.title}"!`); return { handledLocally: true }; }
    if ((words.includes("live") && (words.includes("call") || words.includes("mode"))) || low === "call kiza") { launchLiveCallMode(); return { handledLocally: true }; }
    if (low === "/logs" || low === "/archive") { openLogsModal(); return { handledLocally: true }; }
    if (words.includes("dark") && (words.includes("mode") || words.includes("theme"))) { document.getElementById('themeSelect').value = 'dark'; saveSettings(); return { handledLocally: true }; }
    if (words.includes("light") && (words.includes("mode") || words.includes("theme"))) { document.getElementById('themeSelect').value = 'light'; saveSettings(); return { handledLocally: true }; }
    return { handledLocally: false, mappedText: rawText };
}

function executeAIActionTags(r) {
    if (!r) return;
    if (r.includes("[ACTION:DARK_MODE]")) { document.getElementById('themeSelect').value = 'dark'; saveSettings(); }
    if (r.includes("[ACTION:LIGHT_MODE]")) { document.getElementById('themeSelect').value = 'light'; saveSettings(); }
    if (r.includes("[ACTION:OPEN_ARCHIVE]")) openLogsModal();
    if (r.includes("[ACTION:OPEN_SETTINGS]")) openSettings();
    if (r.includes("[ACTION:OPEN_RANK]")) openRankModal();
    if (r.includes("[ACTION:OPEN_NOTIFS]")) openNotifCenter();
    if (r.includes("[ACTION:OPEN_UPDATES]")) openUpdatesModal();
    if (r.includes("[ACTION:OPEN_THREATS]")) openThreatsModal();
    if (r.includes("[ACTION:OPEN_MISSIONS]")) openMissionsModal();
    if (r.includes("[ACTION:OPEN_PURGE]")) openPurgeModal();
    if (r.includes("[ACTION:OPEN_MEMORY]")) openProfileMemoryModal();
    if (r.includes("[ACTION:OPEN_TELEMETRY]")) openTelemetryModal();
    if (r.includes("[ACTION:PROMPT_TUTORIAL]")) openTutorialPromptModal();
    if (r.includes("[ACTION:NEW_CHAT]")) startNewSession();
}

async function fetchWithTransientRetry(url, fetchInit, onRetryCb = null) {
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const resp = await fetch(url, fetchInit);
            if ([502, 503, 504].includes(resp.status) && attempt === 0 && !fetchInit.signal?.aborted) {
                if (typeof onRetryCb === "function") onRetryCb();
                await new Promise(r => setTimeout(r, 1200));
                continue;
            }
            return resp;
        } catch (err) {
            if (err.name === "AbortError" || attempt === 1) throw err;
            if (typeof onRetryCb === "function") onRetryCb();
            await new Promise(r => setTimeout(r, 1200));
        }
    }
    throw new Error("Connection failed after retry.");
}

async function submitCommand(opts = {}) {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    ensureAccountIsolation();

    const jobSessionId = currentSessionId;
    const jobAcctKey = getAccountScopeKey();
    const jobScopedKey = makeScopedSessionKey(jobSessionId, jobAcctKey);
    const jobTokenSnap = currentSessionSig;

    const inputField = document.getElementById('textInput');
    let rawText = inputField.value.trim();
    const autoBox = document.getElementById('slashAutocomplete');
    if (autoBox) autoBox.style.display = "none";

    if (!rawText && (attachedImageBase64 || attachedImageExtractedContext)) rawText = "Analyze and summarize this attached file.";
    if (!rawText || activeSessionJobs.has(jobScopedKey)) return;

    if (!navigator.onLine) {
        showNotification("No Wi-Fi Connection", "Please reconnect to Wi-Fi or mobile data to message KIZA.", true, { skipStore: true });
        return;
    }

    if ((rawText.toLowerCase() === "/purge" || rawText.toLowerCase().startsWith("/purge ")) && !rawText.includes("|") && !/\d{4,8}$/.test(rawText.trim())) {
        const possibleTarget = rawText.slice(6).trim();
        inputField.value = "";
        await openPurgeModal();
        if (possibleTarget && possibleTarget.toLowerCase() !== "all") { document.getElementById('purgeSearchInput').value = possibleTarget; filterPurgeUsersDropdown(); }
        return;
    }

    inputField.value = "";
    if (isScanningAttachment && attachmentScanPromise) {
        document.getElementById('uiStatus').innerText = "Scanning file...";
        try { await attachmentScanPromise; } catch (e) {}
    }

    const intent = processNaturalVoiceIntent(rawText);
    if (intent.handledLocally) return;

    let text = intent.mappedText;
    lastUserPromptSent = rawText;
    const cleanSpeaker = cleanDisplayNameOnly(currentUser).toUpperCase();
    const clientFileIntent = detectClientSideFileIntent(rawText);

    const currentAttachedImg = attachedImageBase64;
    const currentAttachedName = attachedImageName;
    const currentAttachedContext = attachedImageExtractedContext;

    const displayUserCmd = rawText.toLowerCase().startsWith("/purge ") ? rawText.split("|")[0].trim() + " [PIN]" : rawText;

    if (currentAttachedImg || currentAttachedContext) {
        lastAttachedFileTopic = (currentAttachedName || "Document").replace(/\.[a-z0-9]+$/i, '');
        if (currentAttachedContext) lastUploadedDocumentContext = currentAttachedContext;
        logAction(`[${cleanSpeaker}]: [📎 ${currentAttachedName}] ${displayUserCmd}`, jobSessionId);
        if (currentAttachedContext && !text.startsWith("/")) {
            text = `${text}\n\n${currentAttachedContext}\n[FORMAT INSTRUCTION: Preserve the exact page-by-page / section structure of this attached document!]`;
        }
        clearImageAttachment();
    } else {
        logAction(`[${cleanSpeaker}]: ${displayUserCmd}`, jobSessionId);
        if (lastUploadedDocumentContext && /(this pdf|this doc|this word|this excel|attached|same format|edit page)/i.test(rawText)) {
            text = `${text}\n\n${lastUploadedDocumentContext}\n[FORMAT INSTRUCTION: Copy and preserve the exact format of the uploaded document!]`;
        }
    }

    const pageMatch = rawText.match(/\b(\d+)\s+(pages|page|slides|slide)\b/i);
    if (pageMatch) text += `\n[FORMAT INSTRUCTION: Generate ALL ${pageMatch[1]} distinct sections without stopping early.]`;

    if (!text.startsWith("/") && isLocationOrLocalWeatherQuery(rawText) && cachedLat !== null && cachedLon !== null) {
        text += `\n\n[LIVE USER GPS & REAL-TIME WEATHER TELEMETRY: (${cachedLat.toFixed(4)}, ${cachedLon.toFixed(4)}) | Location = ${cachedClientCityName || 'Current GPS'} | Weather = ${cachedClientWeatherSummary || 'Clear'}]`;
    }

    const jobAbort = new AbortController();
    activeSessionJobs.set(jobScopedKey, {
        abortController: jobAbort,
        statusText: "Thinking...",
        startedAt: Date.now(),
        titleHint: displayUserCmd.slice(0, 26)
    });
    syncComposerJobStateUI();
    refreshSidebarChatSessions();

    let selectedPersona = document.getElementById('personaSelect').value || "helpful";
    let finalVisionFrame = currentAttachedImg;
    if (!finalVisionFrame && isCameraActive && cameraReady && isVisualQuestion(rawText)) {
        try {
            const video = document.getElementById('webcamVideo'), canvas = document.getElementById('faceCanvas');
            canvas.width = 640; canvas.height = 480; canvas.getContext('2d').drawImage(video, 0, 0, 640, 480);
            finalVisionFrame = canvas.toDataURL('image/jpeg', 0.75);
        } catch (e) {}
    }

    const getLiveJobContainer = () => {
        if (getAccountScopeKey() !== jobAcctKey) return getOrCreateSessionDomBucket(jobSessionId, jobAcctKey);
        return resolveTargetFeedContainer(jobSessionId).container;
    };
    const isViewingThisJob = () => (getAccountScopeKey() === jobAcctKey && currentSessionId === jobSessionId);

    const streamEntry = document.createElement('div');
    streamEntry.className = "streaming-cursor";
    const kizaBold = document.createElement('b'); kizaBold.style.color = "var(--accent-primary)"; kizaBold.textContent = "[KIZA]: ";
    const kizaSpan = document.createElement('span');
    streamEntry.textContent = "> "; streamEntry.appendChild(kizaBold); streamEntry.appendChild(kizaSpan);
    const startBox = getLiveJobContainer();
    if (startBox) {
        startBox.appendChild(streamEntry);
        if (isViewingThisJob()) startBox.scrollTop = startBox.scrollHeight;
    }

    let accumulatedText = "", isStreamError = false, renderedPlanner = false, playedAudioFromStream = false;
    let serverGeneratedImgB64 = null, serverGeneratedImgPrompt = "", serverGeneratedImgTitle = "";
    let serverGeneratedVidFrames = null, serverGeneratedVidPrompt = "", serverGeneratedVidTitle = "";

    const continuityPayload = (typeof getActiveContinuityPayload === "function") ? getActiveContinuityPayload() : {};
    const reqPayload = {
        command: text,
        image_base64: finalVisionFrame,
        is_attached_image: Boolean(finalVisionFrame),
        personality: selectedPersona,
        session_id: jobSessionId,
        human_confirmed: Boolean(opts.humanConfirmed),
        studio_context: null,
        continuity_type: continuityPayload.continuity_type || null,
        continuity_image_base64: continuityPayload.continuity_image_base64 || null,
        continuity_doc_context: continuityPayload.continuity_doc_context || null,
        custom_gem_name: activeCustomGem ? activeCustomGem.name : null,
        custom_gem_prompt: activeCustomGem ? activeCustomGem.prompt : null,
        client_gps: cachedClientGPS,
        client_country_code: cachedClientCountryCode || null,
        client_country_name: cachedClientCountryName || null
    };

    const reqHeaders = { "Content-Type": "application/json" };
    if (jobTokenSnap) reqHeaders["X-KIZA-Token"] = jobTokenSnap;

    try {
        let response = await fetchWithTransientRetry(
            `${SERVER_URL}/api/chat/stream`,
            { method: "POST", headers: reqHeaders, body: JSON.stringify(reqPayload), signal: jobAbort.signal },
            () => {
                const j = activeSessionJobs.get(jobScopedKey);
                if (j) j.statusText = "Reconnecting...";
                syncComposerJobStateUI();
            }
        );

        const ctype = (response.headers.get("content-type") || "").toLowerCase();
        if (response.ok && ctype.includes("application/json")) {
            const jsonData = await response.json();
            accumulatedText = jsonData.reply || jsonData.message || "";
            isStreamError = Boolean(jsonData.is_error);
            if (jsonData.generated_image_base64) {
                serverGeneratedImgB64 = jsonData.generated_image_base64;
                serverGeneratedImgPrompt = jsonData.generated_image_prompt || rawText;
                serverGeneratedImgTitle = jsonData.generated_image_title || rawText;
            }
            if (Array.isArray(jsonData.generated_video_frames) && jsonData.generated_video_frames.length) {
                serverGeneratedVidFrames = jsonData.generated_video_frames;
                serverGeneratedVidPrompt = jsonData.generated_video_prompt || rawText;
                serverGeneratedVidTitle = jsonData.generated_video_title || rawText;
            }
            if (jsonData.ip_banned && getAccountScopeKey() === jobAcctKey) {
                kizaSpan.textContent = accumulatedText;
                setTimeout(() => forceLogout(), 2500);
            }
        } else if (response.ok && response.body) {
            const reader = response.body.getReader(), decoder = new TextDecoder("utf-8");
            let buffer = "";
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                let lines = buffer.split("\n\n");
                buffer = lines.pop() || "";
                for (let block of lines) {
                    const trimmed = block.trim();
                    if (!trimmed.startsWith("data:")) continue;
                    try {
                        const payload = JSON.parse(trimmed.replace(/^data:\s*/, ""));
                        if (payload.type === "web_search" && payload.query && getAccountScopeKey() === jobAcctKey) {
                            renderWebSearchBadgeInFeed(payload.query, jobSessionId);
                            getLiveJobContainer()?.appendChild(streamEntry);
                        } else if (payload.type === "plan" && Array.isArray(payload.steps) && getAccountScopeKey() === jobAcctKey) {
                            renderedPlanner = true;
                            renderTaskPlannerQueueInFeed(payload.steps, jobSessionId);
                            getLiveJobContainer()?.appendChild(streamEntry);
                        } else if (payload.type === "media_image" && payload.image_base64) {
                            serverGeneratedImgB64 = payload.image_base64;
                            serverGeneratedImgPrompt = payload.prompt || rawText;
                            serverGeneratedImgTitle = payload.title || rawText;
                        } else if (payload.type === "media_video" && Array.isArray(payload.frames)) {
                            serverGeneratedVidFrames = payload.frames;
                            serverGeneratedVidPrompt = payload.prompt || rawText;
                            serverGeneratedVidTitle = payload.title || rawText;
                        } else if (payload.type === "token") {
                            if (payload.is_error) isStreamError = true;
                            accumulatedText += payload.text;
                            kizaSpan.textContent = extractFriendlyAssistantMessage(accumulatedText);
                            if (isViewingThisJob()) {
                                const box = document.getElementById('actionLog');
                                if (box) box.scrollTop = box.scrollHeight;
                            }
                        } else if (payload.type === "audio" && payload.audio_base64 && isViewingThisJob()) {
                            playedAudioFromStream = true;
                            playKizaAudio(payload.audio_base64, extractFriendlyAssistantMessage(accumulatedText));
                        }
                    } catch (e) {}
                }
            }
        }

        if (!stripSlashesFromText(accumulatedText).trim()) {
            let syncRes = await fetchWithTransientRetry(
                `${SERVER_URL}/api/chat`,
                { method: "POST", headers: reqHeaders, body: JSON.stringify(reqPayload), signal: jobAbort.signal }
            );
            if (syncRes.ok) {
                let syncData = await syncRes.json();
                accumulatedText = syncData.reply || ""; isStreamError = Boolean(syncData.is_error);
                if (syncData.web_query && getAccountScopeKey() === jobAcctKey) renderWebSearchBadgeInFeed(syncData.web_query, jobSessionId);
                if (syncData.plan_steps?.length && !renderedPlanner && getAccountScopeKey() === jobAcctKey) renderTaskPlannerQueueInFeed(syncData.plan_steps, jobSessionId);
                if (syncData.generated_image_base64) {
                    serverGeneratedImgB64 = syncData.generated_image_base64;
                    serverGeneratedImgPrompt = syncData.generated_image_prompt || rawText;
                    serverGeneratedImgTitle = syncData.generated_image_title || rawText;
                }
                if (Array.isArray(syncData.generated_video_frames) && syncData.generated_video_frames.length) {
                    serverGeneratedVidFrames = syncData.generated_video_frames;
                    serverGeneratedVidPrompt = syncData.generated_video_prompt || rawText;
                    serverGeneratedVidTitle = syncData.generated_video_title || rawText;
                }
                if (syncData.audio_base64 && isViewingThisJob()) { playedAudioFromStream = true; playKizaAudio(syncData.audio_base64, extractFriendlyAssistantMessage(accumulatedText)); }
            }
        }

        streamEntry.classList.remove("streaming-cursor");
        activeSessionJobs.delete(jobScopedKey);
        syncComposerJobStateUI();
        refreshSidebarChatSessions();

        const sameAccount = (getAccountScopeKey() === jobAcctKey);
        const viewingNow = isViewingThisJob();

        if (sameAccount) {
            if (accumulatedText.includes("[PURGE_PIN_REQUIRED]") && viewingNow) openPurgeModal();

            const ztMatch = accumulatedText.match(/\[ZERO_TRUST_CONFIRM:([^\]]+)\]/);
            if (ztMatch) renderZeroTrustConfirmationCard(ztMatch[1].trim(), jobSessionId);

            const mediaTitleM = accumulatedText.match(/\[MEDIA_TITLE:([^\]]+)\]/i);
            const taggedTitle = mediaTitleM ? mediaTitleM[1].trim() : "";

            const imgGenMatch = accumulatedText.match(/\[GENERATE_IMAGE:([^\]]+)\]/i);
            const vidGenMatch = accumulatedText.match(/\[GENERATE_VIDEO:([^\]]+)\]/i);
            const isContinuityEdit = /\[CONTINUITY_EDIT\]/i.test(accumulatedText);
            const refEditImg = isContinuityEdit ? (currentAttachedImg || (typeof kizaContinuityState !== "undefined" ? kizaContinuityState.imageBase64 : null) || null) : null;

            if ((serverGeneratedImgB64 || imgGenMatch) && typeof generateAndRenderFreeImageCard === "function") {
                await generateAndRenderFreeImageCard(
                    serverGeneratedImgPrompt || (imgGenMatch ? imgGenMatch[1].trim() : rawText),
                    serverGeneratedImgB64,
                    refEditImg,
                    false,
                    jobSessionId,
                    serverGeneratedImgTitle || taggedTitle || rawText
                );
            }
            if ((serverGeneratedVidFrames || vidGenMatch) && typeof generateAndRenderFreeVideoCard === "function") {
                await generateAndRenderFreeVideoCard(
                    serverGeneratedVidPrompt || (vidGenMatch ? vidGenMatch[1].trim() : rawText),
                    serverGeneratedVidFrames,
                    false,
                    jobSessionId,
                    serverGeneratedVidTitle || taggedTitle || rawText
                );
            }

            if (accumulatedText.includes("[GENERATE_FILE:")) {
                const fm = accumulatedText.match(/\[GENERATE_FILE:([^:]+):([^:\]]+)(?::([^\]]+))?\]/);
                const fileExt = fm ? fm[1] : (clientFileIntent ? clientFileIntent.ext : "pdf");
                const fileTopic = fm ? fm[2] : (clientFileIntent ? clientFileIntent.topic : "Report");
                const fileTheme = (fm && fm[3]) ? fm[3].toLowerCase().replace(/\s+/g, '_') : (clientFileIntent ? clientFileIntent.styleTheme : "green");
                const layoutToUse = (fileTheme === "movie_theater" || clientFileIntent?.layoutFormat === "movie_theater") ? "movie_theater" : (clientFileIntent?.layoutFormat || "infographic");
                await prepareAndPreviewUniversalFile(fileExt, fileTopic, accumulatedText, currentAttachedImg, fileTheme, layoutToUse, jobSessionId);
            } else if (clientFileIntent && !isStreamError && !imgGenMatch && !vidGenMatch && !serverGeneratedImgB64 && !serverGeneratedVidFrames) {
                await prepareAndPreviewUniversalFile(clientFileIntent.ext, clientFileIntent.topic, accumulatedText, currentAttachedImg, clientFileIntent.styleTheme, clientFileIntent.layoutFormat, jobSessionId);
            }

            if (/```mermaid/i.test(accumulatedText)) await extractAndRenderMermaidBlocks(accumulatedText, jobSessionId);
            if (accumulatedText.includes("[CHART_DATA]")) extractAndRenderChartBlocks(accumulatedText, jobSessionId);
            if (accumulatedText.includes("```")) extractAndRenderCodeBlocks(accumulatedText, jobSessionId);
            if (accumulatedText.includes("[QUIZ_DATA]")) extractAndRenderInteractiveQuiz(accumulatedText, jobSessionId);

            if (viewingNow) executeAIActionTags(accumulatedText);
        }

        let finalCleaned = extractFriendlyAssistantMessage(accumulatedText).replace(/\[PURGE_PIN_REQUIRED\]\s*/g, '') || "Done!";
        kizaSpan.textContent = finalCleaned;
        renderMathInElementSafe(kizaSpan);
        appendMessageActionBar(streamEntry, finalCleaned, rawText);

        if (viewingNow) {
            const box = document.getElementById('actionLog');
            if (box) box.scrollTop = box.scrollHeight;
            if (accumulatedText.includes("BANNED FOR 15 MINUTES")) {
                showNotification("15-Minute Auto-Ban", finalCleaned, true, { skipStore: true });
                setTimeout(() => forceLogout(), 2800);
                return;
            }
            if (!playedAudioFromStream && !isStreamError && voiceEnabled) speakMessageDirectly(finalCleaned);
            if (!isStreamError) playTacticalSFX("complete");
            else { streamEntry.style.borderLeftColor = "var(--danger)"; showNotification("Alert", finalCleaned, true); }
        } else if (sameAccount && !isStreamError) {
            showNotification("Chat Ready", `Finished "${displayUserCmd.slice(0, 34)}" in another chat.`, false, { skipStore: true });
        }
    } catch (error) {
        streamEntry.classList.remove("streaming-cursor");
        activeSessionJobs.delete(jobScopedKey);
        syncComposerJobStateUI();
        refreshSidebarChatSessions();
        if (error.name === "AbortError") {
            const stopBadge = document.createElement('div'); stopBadge.innerHTML = `<span class="stopped-tag">🛑 Stopped</span>`;
            streamEntry.appendChild(stopBadge);
            return;
        }
        const wifiHint = !navigator.onLine ? "Wi-Fi disconnected. Check your connection." : error.message;
        kizaSpan.textContent = `[Connection Error]: ${wifiHint}`;
        if (isViewingThisJob()) {
            showNotification("Connection Error", wifiHint, true, { category: "error" });
        }
    }
}

// ==========================================================
// 10. EVENT LISTENERS, DRAG-DROP & FAST-REFRESH TURNSTILE LAUNCHER
// ==========================================================
window.addEventListener('paste', (e) => {
    if (isPinLocked || currentUser === "Guest") return;
    const items = (e.clipboardData || e.originalEvent.clipboardData)?.items;
    if (!items) return;
    for (const item of items) {
        if (item.type.indexOf("image") === 0) {
            const blob = item.getAsFile();
            if (blob) { e.preventDefault(); processAttachedImageFileObject(blob, `Clipboard_${Date.now().toString().slice(-4)}.png`); break; }
        }
    }
});
window.addEventListener('dragover', (e) => { e.preventDefault(); if (!isPinLocked && currentUser !== "Guest") document.getElementById('dragDropOverlay').style.display = "flex"; });
window.addEventListener('dragleave', (e) => { if (e.relatedTarget === null || e.clientX <= 0 || e.clientY <= 0) document.getElementById('dragDropOverlay').style.display = "none"; });
window.addEventListener('drop', (e) => { e.preventDefault(); document.getElementById('dragDropOverlay').style.display = "none"; if (!isPinLocked && currentUser !== "Guest" && e.dataTransfer?.files?.length) processAttachedImageFileObject(e.dataTransfer.files[0], e.dataTransfer.files[0].name); });

function bindKizaDomListenersAndBoot() {
    document.getElementById('textInput')?.addEventListener("input", function() { handleSlashAutocomplete(this); });
    document.getElementById('textInput')?.addEventListener("keypress", (e) => { if (e.key === "Enter" && !isSessionJobRunning(currentSessionId)) submitCommand(); });
    document.getElementById('authUser')?.addEventListener("keypress", (e) => { if (e.key === "Enter") performAuth(); });
    document.getElementById('authPass')?.addEventListener("keypress", (e) => { if (e.key === "Enter") performAuth(); });
    document.getElementById('authFullName')?.addEventListener("keypress", (e) => { if (e.key === "Enter") performAuth(); });
    document.getElementById('authPin')?.addEventListener("keypress", (e) => { if (e.key === "Enter") performAuth(); });
    document.getElementById('authOtpInput')?.addEventListener("keypress", (e) => { if (e.key === "Enter") verifyOtpAndCompleteSignup(); });
    document.getElementById('pinGateInput')?.addEventListener("keypress", (e) => { if (e.key === "Enter") submitPinGate(); });
    document.getElementById('broadcastMsgInput')?.addEventListener("keypress", (e) => { if (e.key === "Enter") submitBroadcastModal(); });

    // Reuse 60-min tab Page Pass on refresh; otherwise run Stage 0 Turnstile Gate
    bootKizaOnPageLoad();
}

if (document.readyState === "loading") {
    window.addEventListener('DOMContentLoaded', bindKizaDomListenersAndBoot);
} else {
    bindKizaDomListenersAndBoot();
}
