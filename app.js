// ==========================================================
// KIZA v13.2.0 — EMERALD STUDIO EDITION: APP.JS
// Clean Flat Sidebar (Right-Click / Long-Press Pin & Trash, Zero Unconfirmed X),
// Real 30fps MP4 Video Compiler (WebCodecs + Mp4Muxer), Clean File Cards,
// IndexedDB Vault, Voice (EN/HI/PA), Multi-File Workspace & Native Streaming
// ==========================================================
if (typeof pdfjsLib !== "undefined") {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

// Render Cold-Start Pre-Warmer
fetch(`${SERVER_URL}/health`).catch(() => {});

// ==========================================================
// 1. INDEXEDDB OFFLINE VAULT & PWA SERVICE WORKER + AUTO "WHAT'S NEW" BADGE
// ==========================================================
const KizaIDB = (() => {
    const DB_NAME = "KizaOfflineVaultV13";
    const DB_VERSION = 1;
    let dbPromise = null;

    function openDB() {
        if (dbPromise) return dbPromise;
        dbPromise = new Promise((resolve) => {
            if (!window.indexedDB) { resolve(null); return; }
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (ev) => {
                const db = ev.target.result;
                if (!db.objectStoreNames.contains("sessions_cache")) db.createObjectStore("sessions_cache", { keyPath: "key" });
                if (!db.objectStoreNames.contains("messages_cache")) db.createObjectStore("messages_cache", { keyPath: "session_id" });
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        });
        return dbPromise;
    }

    async function put(store, val) {
        try {
            const db = await openDB(); if (!db) return false;
            return await new Promise((res) => {
                const tx = db.transaction(store, "readwrite");
                tx.objectStore(store).put(val);
                tx.oncomplete = () => res(true);
                tx.onerror = () => res(false);
            });
        } catch (e) { return false; }
    }
    async function get(store, key) {
        try {
            const db = await openDB(); if (!db) return null;
            return await new Promise((res) => {
                const tx = db.transaction(store, "readonly");
                const r = tx.objectStore(store).get(key);
                r.onsuccess = () => res(r.result || null);
                r.onerror = () => res(null);
            });
        } catch (e) { return null; }
    }
    async function getAll(store) {
        try {
            const db = await openDB(); if (!db) return [];
            return await new Promise((res) => {
                const tx = db.transaction(store, "readonly");
                const r = tx.objectStore(store).getAll();
                r.onsuccess = () => res(Array.isArray(r.result) ? r.result : []);
                r.onerror = () => res([]);
            });
        } catch (e) { return []; }
    }
    async function del(store, key) {
        try {
            const db = await openDB(); if (!db) return false;
            return await new Promise((res) => {
                const tx = db.transaction(store, "readwrite");
                tx.objectStore(store).delete(key);
                tx.oncomplete = () => res(true);
                tx.onerror = () => res(false);
            });
        } catch (e) { return false; }
    }
    return { put, get, getAll, del };
})();

function registerKizaServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("./sw.js").then((reg) => {
        if (reg.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
    }).catch(() => {});
}

function checkWhatsNewVersionBadge(serverVersionTag = KIZA_CLIENT_VERSION) {
    const tag = String(serverVersionTag || KIZA_CLIENT_VERSION).trim();
    const seen = localStorage.getItem("kiza_last_seen_release") || "";
    const badge = document.getElementById("whatsNewBadge");
    if (badge) badge.style.display = (seen !== tag) ? "inline-block" : "none";
}

function markWhatsNewSeen(versionTag = KIZA_CLIENT_VERSION) {
    safeSetItem("kiza_last_seen_release", String(versionTag || KIZA_CLIENT_VERSION).trim());
    const badge = document.getElementById("whatsNewBadge");
    if (badge) badge.style.display = "none";
}

// ==========================================================
// 2. VIEWPORT LOCK, OFFLINE BANNER, TOOLS MENU, PWA & TOP NOTICE BAR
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
        if (banner) banner.style.display = navigator.onLine ? "none" : "block";
    }
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    window.addEventListener('DOMContentLoaded', updateOnlineStatus);
})();

function toggleHeaderToolsMenu(e) {
    if (e) e.stopPropagation();
    const menu = document.getElementById('headerToolsMenu');
    if (menu) menu.classList.toggle('open');
}

document.addEventListener('click', (e) => {
    const menu = document.getElementById('headerToolsMenu');
    if (menu && menu.classList.contains('open') && !e.target.closest('#headerToolsMenu') && !e.target.closest('[onclick*="toggleHeaderToolsMenu"]')) {
        menu.classList.remove('open');
    }
    const autoBox = document.getElementById('slashAutocomplete');
    if (autoBox && !e.target.closest('.input-container')) autoBox.style.display = 'none';
    const ctx = document.getElementById('chatContextMenu');
    if (ctx && !e.target.closest('#chatContextMenu')) ctx.style.display = 'none';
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

// Live Top Notice Bar
let activeTopAnnouncement = null;
let noticeCountdownTimer = null;

async function fetchAndRenderTopAnnouncement() {
    try {
        const res = await window.__kizaRawFetch(`${SERVER_URL}/api/announcements/active`);
        const data = await res.json();
        renderTopNoticeBar(data.announcement || null);
    } catch (e) {}
}

function renderTopNoticeBar(notice) {
    const bar = document.getElementById("topNoticeBar");
    const txt = document.getElementById("topNoticeText");
    const cd = document.getElementById("topNoticeCountdown");
    const shell = document.querySelector(".app-shell");
    if (noticeCountdownTimer) { clearInterval(noticeCountdownTimer); noticeCountdownTimer = null; }
    if (!bar || !txt) return;

    if (!notice || !notice.message) {
        activeTopAnnouncement = null;
        bar.style.display = "none";
        if (shell) shell.style.paddingTop = "var(--safe-top)";
        return;
    }
    if (sessionStorage.getItem("kiza_dismissed_notice_id") === String(notice.id)) {
        bar.style.display = "none";
        if (shell) shell.style.paddingTop = "var(--safe-top)";
        return;
    }

    activeTopAnnouncement = notice;
    bar.classList.remove("notice-info", "notice-warn", "notice-urgent");
    bar.classList.add(`notice-${notice.level || "info"}`);
    txt.innerText = `📢 ${notice.message}`;
    bar.style.display = "flex";
    requestAnimationFrame(() => {
        if (shell) shell.style.paddingTop = `calc(var(--safe-top) + ${bar.offsetHeight || 32}px)`;
    });

    if (cd) {
        if (notice.expires_at) {
            const tick = () => {
                const rem = Math.max(0, Math.floor(notice.expires_at - Date.now() / 1000));
                if (rem <= 0) {
                    clearInterval(noticeCountdownTimer);
                    bar.style.display = "none";
                    if (shell) shell.style.paddingTop = "var(--safe-top)";
                    return;
                }
                const h = Math.floor(rem / 3600), m = Math.floor((rem % 3600) / 60), s = rem % 60;
                cd.style.display = "inline-block";
                cd.innerText = h > 0 ? `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
            };
            tick();
            noticeCountdownTimer = setInterval(tick, 1000);
        } else {
            cd.style.display = "none";
        }
    }
}

function dismissTopNoticeBar() {
    if (activeTopAnnouncement?.id) sessionStorage.setItem("kiza_dismissed_notice_id", String(activeTopAnnouncement.id));
    const bar = document.getElementById("topNoticeBar");
    const shell = document.querySelector(".app-shell");
    if (bar) bar.style.display = "none";
    if (shell) shell.style.paddingTop = "var(--safe-top)";
}

function openNoticePublisherModal() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    toggleMobileSidebar(false);
    document.getElementById("noticePublisherModal").style.display = "flex";
}
function closeNoticePublisherModal() { document.getElementById("noticePublisherModal").style.display = "none"; }

async function publishTopAnnouncement() {
    const message = (document.getElementById("noticeMsgInput")?.value || "").trim();
    const level = document.getElementById("noticeLevelSelect")?.value || "info";
    const duration_minutes = parseInt(document.getElementById("noticeDurationSelect")?.value || "60", 10);
    if (!message) { showNotification("Required", "Enter a notice message.", true, { skipStore: true }); return; }
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/announcements`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message, level, duration_minutes })
        }, 15000);
        if (data.success) {
            sessionStorage.removeItem("kiza_dismissed_notice_id");
            renderTopNoticeBar(data.announcement);
            document.getElementById("noticeMsgInput").value = "";
            closeNoticePublisherModal();
            showNotification("Notice Live", data.message, false, { skipStore: true });
        } else {
            showNotification("Denied", data.message || "Failed.", true);
        }
    } catch (e) { showNotification("Error", e.message, true, { skipStore: true }); }
}

async function clearTopAnnouncement() {
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/announcements`, { method: "DELETE" }, 15000);
        if (data.success) { renderTopNoticeBar(null); closeNoticePublisherModal(); showNotification("Cleared", data.message, false, { skipStore: true }); }
    } catch (e) {}
}

// ==========================================================
// 3. BATTERY HUD, POWER SAVER, SFX & VOICE ENGINE (EN/HI/PA)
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
    normal: { label: "UK • DRY WIT", rate: 1.04 },
    energetic: { label: "IN • NEERJA", rate: 1.12 },
    security: { label: "UK • TACTICAL", rate: 0.94 },
    helpful: { label: "IN • NEURAL", rate: 1.04 }
};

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
    let memStr = (window.performance && performance.memory) ? ` • ${Math.round(performance.memory.usedJSHeapSize / (1024 * 1024))}MB` : "";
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
        const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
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

function stripSlashesFromText(textStr) {
    if (!textStr) return "";
    const parts = String(textStr).split(/(```[\s\S]*?(?:```|$))/g);
    return parts.map((seg, idx) => {
        // Leave fenced code blocks completely intact (preserves // comments, URLs, regexes, etc.)
        if (idx % 2 === 1) return seg;
        return seg
            .replace(/<think>[\s\S]*?<\/think>/gi, '')
            .replace(/<\/?think>/gi, '')
            .replace(/\[IMG\s*:[^\]]*\]/gi, '')
            .replace(/\[IMAGE\s*:[^\]]*\]/gi, '')
            .replace(/\s*(?<!:)\/\/\s*(MASTER|COMMANDER|OVERSEER)/gi, '');
    }).join('');
}

function extractFriendlyAssistantMessage(fullText) {
    const cleaned = stripSlashesFromText(fullText)
        .replace(/\[QUIZ_DATA\][\s\S]*?(?:\[\/QUIZ_DATA\]|$)/gi, '')
        .replace(/\[CHART_DATA\][\s\S]*?(?:\[\/CHART_DATA\]|$)/gi, '')
        .replace(/\[(?:ACTION|GENERATE_FILE|GENERATING_PDF|GENERATE_IMAGE|GENERATE_VIDEO|MEDIA_ID|MEDIA_TITLE|ZERO_TRUST_CONFIRM):[^\]\n]+\]/gi, '')
        .replace(/\[CONTINUITY_EDIT\]|\[PURGE_PIN_REQUIRED\]/gi, '')
        .replace(/\[SYSTEM[^\]]*\]/gi, '')
        .trim();

    const introMatch = cleaned.match(/AI_INTRO:\s*([^\n]+)/i);
    if (introMatch) return introMatch[1].trim();
    if (/^(?:TITLE|SUBTITLE|PALETTE|SLIDE\s*1|PAGE\s*1|SECTION|SHEET|TABLE_HEADER)\s*:/im.test(cleaned)) {
        const beforeTags = cleaned.split(/(?:^|\n)(?:TITLE|PALETTE|SLIDE\s*1|PAGE\s*1|SUBTITLE|KPI|SECTION|SHEET|TABLE_HEADER)\s*:/i)[0].trim();
        return beforeTags || "Your file is ready below — click Download or ask me to edit any section!";
    }
    return cleaned || (fullText.includes("```") ? "Your code module is ready below!" : "");
}

function detectSpokenLangCode(text) {
    const s = String(text || ""), low = s.toLowerCase();
    if (/[\u0A00-\u0A7F]/.test(s)) return "pa-IN";
    if (/[\u0900-\u097F]/.test(s)) return "hi-IN";
    if (/\b(kive|kiven|paaji|paji|veere|bhaji|tusi|tussi|vadiya|wadhiya|kidda|kiddan|sat\s+sri\s+akal|changa|haanji|mainu|tuada|tuhada|sadda|theek\s+aa)\b/i.test(low)) return "pa-IN";
    if (/\b(kaise|kaisa|kaisi|hoon|hun|aap|theek|thik|kya|bhai|yaar|mera|meri|hai|nahi|haan|shukriya|namaste|dhanyawad|bilkul|accha|achha|batao)\b/i.test(low)) return "hi-IN";
    return null;
}

function speakMessageDirectly(textToRead) {
    if (!window.speechSynthesis || !textToRead) return;
    try {
        window.speechSynthesis.cancel();
        const plain = textToRead.replace(/```[\s\S]*?```/g, " Code snippet ready. ").replace(/[*#`]/g, "").slice(0, 320);
        const utter = new SpeechSynthesisUtterance(plain);
        const detectedLang = detectSpokenLangCode(plain);
        const voices = window.speechSynthesis.getVoices() || [];
        if (detectedLang) {
            utter.lang = detectedLang;
            const mv = voices.find(v => v.lang.toLowerCase() === detectedLang.toLowerCase()) ||
                voices.find(v => v.lang.toLowerCase().startsWith(detectedLang.slice(0, 2))) ||
                voices.find(v => v.lang.toLowerCase() === "hi-in") ||
                voices.find(v => v.lang.toLowerCase() === "en-in");
            if (mv) utter.voice = mv;
            utter.rate = 1.02;
        } else {
            const p = document.getElementById('personaSelect')?.value || "helpful";
            utter.rate = (PERSONA_VOICE_CONFIG[p] || PERSONA_VOICE_CONFIG.helpful).rate;
            utter.lang = (p === "helpful" || p === "energetic") ? "en-IN" : "en-GB";
        }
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
    logAction(`[KIZA]: Switched voice accent to ${pVal.toUpperCase()} (Hindi & Punjabi auto-detect active).`);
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
    if (isRecording) recognition.stop(); else { try { recognition.start(); } catch (e) {} }
}

function initWakeWordEngine() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    const rec = new SR();
    rec.continuous = true; rec.interimResults = true; rec.lang = getSelectedSpeechLocale();
    rec.onresult = (event) => {
        if (isChatActive || isKizaSpeaking || isPinLocked) return;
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
// 4. CAMERA & HARDWARE SELECTORS
// ==========================================================
async function refreshHardwareDeviceDropdowns() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        videoDevices = devs.filter(d => d.kind === 'videoinput');
        audioInputDevices = devs.filter(d => d.kind === 'audioinput');
        [document.getElementById('settingsCamSelect'), document.getElementById('visionDrawerCamSelect')].forEach(sel => {
            if (!sel) return; sel.innerHTML = '';
            videoDevices.forEach((dev, i) => { const o = document.createElement('option'); o.value = dev.deviceId; o.textContent = dev.label || `Camera ${i + 1}`; if (dev.deviceId === preferredCamId) o.selected = true; sel.appendChild(o); });
        });
        const micSel = document.getElementById('settingsMicSelect');
        if (micSel) {
            micSel.innerHTML = '';
            audioInputDevices.forEach((dev, i) => { const o = document.createElement('option'); o.value = dev.deviceId; o.textContent = dev.label || `Microphone ${i + 1}`; if (dev.deviceId === preferredMicId) o.selected = true; micSel.appendChild(o); });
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
// 5. MULTI-FILE CROSS-DOCUMENT WORKSPACE (UP TO 5 FILES)
// ==========================================================
let attachedFilesQueue = [];
let attachedImageBase64 = null;
let attachedImageName = "";
let attachedImageExtractedContext = "";
let isScanningAttachment = false;
let attachmentScanPromise = null;
let lastUploadedDocumentContext = "";
let lastAttachedFileTopic = "";

async function handleImageAttachment(event) {
    const files = Array.from(event.target?.files || []);
    if (!files.length) return;
    event.target.value = "";
    await enqueueAttachedFiles(files);
}

async function processAttachedImageFileObject(file, customName) {
    if (!file) return;
    const namedFile = customName && !file.name ? new File([file], customName, { type: file.type || "image/png" }) : file;
    await enqueueAttachedFiles([namedFile]);
}

async function enqueueAttachedFiles(files) {
    const slots = Math.max(0, 5 - attachedFilesQueue.length);
    if (slots <= 0) {
        showNotification("File Limit", "Maximum 5 files can be attached at once.", true, { skipStore: true });
        return;
    }
    const batch = files.slice(0, slots);
    isScanningAttachment = true;
    renderMultiFileBar();

    attachmentScanPromise = (async () => {
        for (const file of batch) {
            if (file.size > 12 * 1024 * 1024) {
                showNotification("File Too Large", `${file.name} exceeds 12 MB.`, true, { skipStore: true });
                continue;
            }
            try {
                const parsed = await extractFileForWorkspace(file);
                attachedFilesQueue.push(parsed);
                if (parsed.imageBase64) {
                    attachedImageBase64 = parsed.imageBase64;
                    attachedImageName = parsed.name;
                }
            } catch (err) {
                showNotification("Read Error", `${file.name}: ${err.message}`, true, { skipStore: true });
            }
        }
        syncLegacyAttachmentPreviewBar();
        renderMultiFileBar();
        isScanningAttachment = false;
    })();
    await attachmentScanPromise;
}

async function extractFileForWorkspace(file) {
    const name = file.name || "attachment";
    const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "txt";

    if (file.type.startsWith("image/")) {
        const b64 = await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = () => reject(new Error("Image read failed"));
            r.readAsDataURL(file);
        });
        return { name, ext, kind: "image", text: `[Image attachment: ${name}]`, imageBase64: b64 };
    }
    if (ext === "pdf" && typeof pdfjsLib !== "undefined") {
        const buf = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        let fullText = "";
        for (let p = 1; p <= Math.min(pdf.numPages, 15); p++) {
            const page = await pdf.getPage(p);
            const tc = await page.getTextContent();
            fullText += `\n--- Page ${p} ---\n` + tc.items.map(it => it.str).join(" ");
        }
        return { name, ext, kind: "doc", text: (fullText.trim() || "[Scanned PDF]").slice(0, 7500) };
    }
    if ((ext === "docx" || ext === "doc") && typeof mammoth !== "undefined") {
        const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
        return { name, ext, kind: "doc", text: (res.value || "").trim().slice(0, 7500) };
    }
    if ((ext === "xlsx" || ext === "xls" || ext === "csv") && typeof XLSX !== "undefined") {
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
        let out = "";
        wb.SheetNames.slice(0, 4).forEach(sh => { out += `\n--- Sheet: ${sh} ---\n${XLSX.utils.sheet_to_csv(wb.Sheets[sh])}`; });
        return { name, ext, kind: "sheet", text: out.trim().slice(0, 7500) };
    }
    const txt = await file.text();
    return { name, ext, kind: "text", text: txt.trim().slice(0, 7500) };
}

function renderMultiFileBar() {
    const bar = document.getElementById("multiFileBar");
    const clearBtn = document.getElementById("clearAllAttachmentsBtn");
    if (!bar) return;
    if (!attachedFilesQueue.length && !isScanningAttachment) {
        bar.style.display = "none"; bar.innerHTML = "";
        if (clearBtn) clearBtn.style.display = "none";
        return;
    }
    bar.style.display = "flex";
    if (clearBtn) clearBtn.style.display = attachedFilesQueue.length ? "inline-flex" : "none";
    bar.innerHTML = "";
    attachedFilesQueue.forEach((f, idx) => {
        const chip = document.createElement("span");
        chip.className = "attached-file-chip";
        const icon = f.kind === "image" ? "🖼️" : (f.kind === "sheet" ? "📊" : "📄");
        chip.innerHTML = `${icon} <span>${escapeHtml(f.name)}</span> <button type="button" style="background:none;border:none;color:var(--danger);cursor:pointer;font-weight:800;" onclick="removeAttachedFileAt(${idx})">✕</button>`;
        bar.appendChild(chip);
    });
    if (attachedFilesQueue.length > 1) {
        const clr = document.createElement("button");
        clr.type = "button";
        clr.className = "chip-btn";
        clr.style.cssText = "width:auto; padding:2px 8px; font-size:10px; color:var(--danger);";
        clr.innerText = "✕ Clear Files";
        clr.onclick = () => clearAllAttachedFiles();
        bar.appendChild(clr);
    }
    if (isScanningAttachment) {
        const sp = document.createElement("span");
        sp.className = "attached-file-chip"; sp.innerText = "⏳ Scanning...";
        bar.appendChild(sp);
    }
}

function syncLegacyAttachmentPreviewBar() {
    const preview = document.getElementById("attachmentPreviewBar");
    if (!preview) return;
    if (!attachedFilesQueue.length) { preview.style.display = "none"; return; }
    const last = attachedFilesQueue[attachedFilesQueue.length - 1];
    const thumb = document.getElementById("attachmentThumb");
    const docIcon = document.getElementById("attachmentDocIcon");
    const nameEl = document.getElementById("attachmentName");
    const statEl = document.getElementById("attachmentOcrStatus");
    preview.style.display = "flex";
    if (last.imageBase64) {
        if (thumb) { thumb.src = last.imageBase64; thumb.style.display = "block"; }
        if (docIcon) docIcon.style.display = "none";
    } else {
        if (thumb) thumb.style.display = "none";
        if (docIcon) docIcon.style.display = "inline-block";
    }
    if (nameEl) nameEl.innerText = attachedFilesQueue.length > 1 ? `${attachedFilesQueue.length} files ready (${last.name})` : last.name;
    if (statEl) statEl.innerText = "Ready for cross-document analysis, editing, or format cloning";
    attachedImageExtractedContext = buildMultiFileWorkspacePayload();
}

function removeAttachedFileAt(idx) {
    const removed = attachedFilesQueue.splice(idx, 1)[0];
    if (removed && removed.imageBase64 === attachedImageBase64) {
        const nextImg = attachedFilesQueue.find(f => f.imageBase64);
        attachedImageBase64 = nextImg ? nextImg.imageBase64 : null;
        attachedImageName = nextImg ? nextImg.name : "";
    }
    syncLegacyAttachmentPreviewBar();
    renderMultiFileBar();
}

function clearAllAttachedFiles() {
    attachedFilesQueue = [];
    attachedImageBase64 = null;
    attachedImageName = "";
    attachedImageExtractedContext = "";
    const preview = document.getElementById("attachmentPreviewBar");
    if (preview) preview.style.display = "none";
    renderMultiFileBar();
}
function clearImageAttachment() { clearAllAttachedFiles(); }

function buildMultiFileWorkspacePayload() {
    const docs = attachedFilesQueue.filter(f => f.text);
    if (!docs.length) return "";
    return `\n\n[MULTI-FILE WORKSPACE (${docs.length} ATTACHED FILE${docs.length > 1 ? "S" : ""}) — CROSS-REFERENCE & ANSWER USING ALL FILES BELOW]` +
        docs.map((d, i) => `\n=== FILE ${i + 1}: ${d.name} (.${d.ext.toUpperCase()}) ===\n${d.text}`).join("\n");
}

function triggerAttachmentQuickAction(promptText) {
    document.getElementById("textInput").value = promptText;
    submitCommand();
}

function convertHandwrittenPhotoToCleanPDF() {
    triggerAttachmentQuickAction("Read all handwritten text/notes from this attached photo and compile them into a clean, well-structured PDF document.");
}

// ==========================================================
// 6. CLEAN FLAT SIDEBAR (NO FOLDERS, NO UNCONFIRMED X — RIGHT-CLICK / LONG-PRESS MENU)
// ==========================================================
let activeSidebarTab = "chats";
let cachedSessionsList = [];
let cachedTrashList = [];
let sidebarSearchDebounce = null;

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

function getPinnedStorageKey() { return `kiza_pinned_msgs_${currentDBUser || 'guest'}`; }

function switchSidebarTab(tabName) {
    activeSidebarTab = tabName;
    const searchInp = document.getElementById("sidebarGlobalSearch");
    if (searchInp) searchInp.value = "";
    document.getElementById("sidebarSearchResults").style.display = "none";
    document.getElementById('sidebarTabChats')?.classList.toggle('active', tabName === 'chats');
    document.getElementById('sidebarTabPinned')?.classList.toggle('active', tabName === 'pinned');
    document.getElementById('sidebarTabTrash')?.classList.toggle('active', tabName === 'trash');
    document.getElementById('sidebarSessionsList').style.display = tabName === 'chats' ? "flex" : "none";
    document.getElementById('sidebarPinnedList').style.display = tabName === 'pinned' ? "flex" : "none";
    document.getElementById('sidebarTrashList').style.display = tabName === 'trash' ? "flex" : "none";
    if (tabName === 'pinned') renderPinnedMessagesSidebar();
    else refreshSidebarChatSessions();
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
        div.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; font-size:10px; color:var(--accent-primary); font-weight:700;"><span>📌 ${escapeHtml(p.date || '')}</span><button type="button" style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:11px;" onclick="event.stopPropagation(); removePinnedItemByIndex(${idx});">✕</button></div><div style="font-size:11.5px; line-height:1.4; color:var(--text-main);">${escapeHtml(p.text.slice(0, 120))}</div>`;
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

function openChatContextMenu(e, sessionObj, touchCoords = null) {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    const menu = document.getElementById("chatContextMenu");
    if (!menu) return;
    const cx = touchCoords ? touchCoords.x : (e?.clientX || 120);
    const cy = touchCoords ? touchCoords.y : (e?.clientY || 120);
    menu.style.left = `${Math.min(window.innerWidth - 185, Math.max(10, cx))}px`;
    menu.style.top = `${Math.min(window.innerHeight - 95, Math.max(10, cy))}px`;
    menu.style.display = "flex";
    const pinBtn = document.getElementById("ctxPinChatBtn");
    const delBtn = document.getElementById("ctxDeleteChatBtn");
    if (pinBtn) pinBtn.onclick = () => { menu.style.display = "none"; togglePinMessage(sessionObj.raw_title || sessionObj.title); };
    if (delBtn) delBtn.onclick = () => { menu.style.display = "none"; deleteSidebarSessionItem(sessionObj.id); };
}

async function refreshSidebarChatSessions() {
    if (!currentUser || currentUser === "Guest") return;
    const isTrash = (activeSidebarTab === "trash");
    const targetU = (currentDBUser && currentDBUser !== "guest") ? currentDBUser : resolveDBUser(currentUser);
    const cacheKey = `${targetU.toLowerCase()}_${isTrash ? "trash" : "active"}`;

    try {
        const res = await fetch(`${SERVER_URL}/api/history/sessions?target_user=${encodeURIComponent(targetU)}&include_trash=${isTrash}`);
        const data = await res.json();
        if (data.success && Array.isArray(data.sessions)) {
            if (isTrash) cachedTrashList = data.sessions; else cachedSessionsList = data.sessions;
            await KizaIDB.put("sessions_cache", { key: cacheKey, sessions: data.sessions, updatedAt: Date.now() });
            if (isTrash) renderSidebarTrashList(); else renderSidebarSessionsGrouped();
            return;
        }
    } catch (e) {}

    const offline = await KizaIDB.get("sessions_cache", cacheKey);
    if (offline?.sessions) {
        if (isTrash) { cachedTrashList = offline.sessions; renderSidebarTrashList(); }
        else { cachedSessionsList = offline.sessions; renderSidebarSessionsGrouped(); }
    }
}

function renderSidebarSessionsGrouped() {
    const container = document.getElementById('sidebarSessionsList');
    if (!container) return;
    if (!cachedSessionsList.length) {
        container.innerHTML = `<div style="font-size:12px; color:var(--text-muted); padding:8px;">No recent chats yet</div>`;
        return;
    }

    container.innerHTML = "";
    // Also surface any brand-new currently streaming session that hasn't hit the server list yet
    const renderedIds = new Set();
    const displayList = [...cachedSessionsList];
    activeSessionStreams.forEach((stObj, sid) => {
        if (!displayList.some(x => x.id === sid)) {
            displayList.unshift({ id: sid, raw_title: stObj.title || "New Conversation", title: stObj.title || "New Conversation" });
        }
    });

    displayList.forEach(s => {
        if (renderedIds.has(s.id)) return;
        renderedIds.add(s.id);
        const isLive = activeSessionStreams.has(s.id);
        const cleanTitle = stripChatTitlePrefix(s.raw_title || s.title || 'Untitled');
        const row = document.createElement('div');
        row.className = `sidebar-chat-item ${s.id === currentSessionId ? 'active' : ''} ${isLive ? 'is-streaming' : ''}`;
        row.title = isLive ? "Generating live reply... (Right-click or hold for options)" : "Right-click or hold to Pin or Remove";
        row.innerHTML = `<span class="sidebar-chat-title">${isLive ? '<span class="live-hourglass" title="Replying...">⏳</span> ' : ''}${escapeHtml(cleanTitle)}</span>`;

        // Desktop right-click menu
        row.oncontextmenu = (ev) => openChatContextMenu(ev, s);

        // Mobile long-press (500ms) menu
        let holdTimer = null;
        let held = false;
        row.addEventListener("touchstart", (ev) => {
            held = false;
            const touch = ev.touches && ev.touches[0];
            holdTimer = setTimeout(() => {
                held = true;
                openChatContextMenu(null, s, touch ? { x: touch.clientX, y: touch.clientY } : null);
            }, 500);
        }, { passive: true });
        row.addEventListener("touchend", () => { if (holdTimer) clearTimeout(holdTimer); }, { passive: true });
        row.addEventListener("touchmove", () => { if (holdTimer) clearTimeout(holdTimer); }, { passive: true });

        row.onclick = () => {
            if (held) { held = false; return; }
            loadSessionDirectlyFromSidebar(s.id);
        };
        container.appendChild(row);
    });
}

function renderSidebarTrashList() {
    const container = document.getElementById("sidebarTrashList");
    if (!container) return;
    if (!cachedTrashList.length) {
        container.innerHTML = `<div style="font-size:11.5px; color:var(--text-muted); padding:8px;">Trash is empty. Deleted chats stay recoverable for 7 days.</div>`;
        return;
    }
    container.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; padding:3px 4px; font-size:10.5px; color:var(--text-muted);"><span>${cachedTrashList.length} item(s)</span><button type="button" class="chip-btn" style="width:auto; padding:2px 7px; font-size:10px; color:var(--danger);" onclick="emptyTrashBin()">Empty Trash</button></div>`;
    cachedTrashList.forEach(s => {
        const row = document.createElement("div");
        row.className = "sidebar-chat-item";
        row.innerHTML = `<span class="sidebar-chat-title" title="${escapeHtml(s.title)}">⏳ ${s.days_left || 7}d • ${escapeHtml(s.raw_title || s.title)}</span><div style="display:flex; gap:3px;"><button type="button" style="background:none;border:none;color:var(--success);cursor:pointer;font-size:12px;" title="Restore" onclick="restoreTrashedSession('${escapeHtml(s.id)}')">♻️</button><button type="button" style="background:none;border:none;color:var(--danger);cursor:pointer;font-size:12px;" title="Delete Forever" onclick="permanentlyDeleteTrashedSession('${escapeHtml(s.id)}')">✕</button></div>`;
        container.appendChild(row);
    });
}

async function deleteSidebarSessionItem(sessionId, skipConfirm = false) {
    if (!skipConfirm && sessionId === currentSessionId) {
        if (!confirm("Move this active chat to Trash? You can recover it from the Trash tab for 7 days.")) return;
    }
    try {
        const data = await (await fetch(`${SERVER_URL}/api/history/clear`, {
            method: "DELETE", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: sessionId, permanent: false })
        })).json();
        if (data.success) {
            if (sessionId === currentSessionId) startNewSession();
            refreshSidebarChatSessions();
            showNotification("Moved to Trash", "Recoverable for 7 days in Trash tab.", false, { skipStore: true });
        }
    } catch (e) {}
}

async function restoreTrashedSession(sessionId) {
    try {
        const data = await (await fetch(`${SERVER_URL}/api/history/restore`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: sessionId })
        })).json();
        if (data.success) { refreshSidebarChatSessions(); showNotification("Restored", data.message, false, { skipStore: true }); }
    } catch (e) {}
}

async function permanentlyDeleteTrashedSession(sessionId) {
    if (!confirm("Permanently delete this chat forever?")) return;
    try {
        await fetch(`${SERVER_URL}/api/history/clear`, {
            method: "DELETE", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: sessionId, permanent: true })
        });
        await KizaIDB.del("messages_cache", sessionId);
        refreshSidebarChatSessions();
    } catch (e) {}
}

async function emptyTrashBin() {
    if (!confirm("Permanently empty all chats in Trash?")) return;
    try {
        await fetch(`${SERVER_URL}/api/history/clear`, {
            method: "DELETE", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ empty_trash: true })
        });
        refreshSidebarChatSessions();
    } catch (e) {}
}

function handleSidebarGlobalSearch(rawQuery) {
    if (sidebarSearchDebounce) clearTimeout(sidebarSearchDebounce);
    const q = (rawQuery || "").trim();
    const resBox = document.getElementById("sidebarSearchResults");
    const sessBox = document.getElementById("sidebarSessionsList");
    const pinBox = document.getElementById("sidebarPinnedList");
    const trashBox = document.getElementById("sidebarTrashList");

    if (q.length < 2) {
        resBox.style.display = "none";
        sessBox.style.display = activeSidebarTab === "chats" ? "flex" : "none";
        pinBox.style.display = activeSidebarTab === "pinned" ? "flex" : "none";
        trashBox.style.display = activeSidebarTab === "trash" ? "flex" : "none";
        return;
    }

    sessBox.style.display = "none"; pinBox.style.display = "none"; trashBox.style.display = "none";
    resBox.style.display = "flex";
    resBox.innerHTML = `<div style="font-size:11px; color:var(--text-muted); padding:8px;">Searching all messages...</div>`;

    sidebarSearchDebounce = setTimeout(async () => {
        let hits = [];
        try {
            const data = await (await fetch(`${SERVER_URL}/api/history/search?q=${encodeURIComponent(q)}`)).json();
            if (data.success) hits = data.results || [];
        } catch (e) {
            const qLow = q.toLowerCase();
            const all = await KizaIDB.getAll("messages_cache");
            for (const rec of all) {
                const f = (rec.history || []).find(m => String(m.message || "").toLowerCase().includes(qLow));
                if (f) hits.push({ session_id: rec.session_id, title: "Cached Chat", snippet: String(f.message).slice(0, 90) });
            }
        }
        if (!hits.length) {
            resBox.innerHTML = `<div style="font-size:11px; color:var(--text-muted); padding:8px;">No matching messages.</div>`;
            return;
        }
        resBox.innerHTML = "";
        hits.forEach(h => {
            const div = document.createElement("div");
            div.className = "notif-item"; div.style.cssText = "padding:7px 9px; cursor:pointer;";
            div.innerHTML = `<div style="font-size:11px; font-weight:700; color:var(--accent-primary);">${escapeHtml(h.title)}</div><div style="font-size:10.5px; color:var(--text-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(h.snippet)}</div>`;
            div.onclick = () => {
                document.getElementById("sidebarGlobalSearch").value = "";
                resBox.style.display = "none";
                sessBox.style.display = "flex";
                loadSessionDirectlyFromSidebar(h.session_id);
            };
            resBox.appendChild(div);
        });
    }, 260);
}

// Interactive Public Share Links (?share=id): Download Images/Videos/Files, Continue Chat & Re-Share With Your Name
let activeViewedShareId = null;
let activeViewedShareData = null;

function stripChatTitlePrefix(raw) {
    return String(raw || "")
        .replace(/^(?:chat|command)\s*:\s*/i, "")
        .replace(/\s*\(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\)\s*$/, "")
        .trim() || "Untitled";
}

async function shareCurrentChat() {
    if (!currentSessionId || currentUser === "Guest") return;
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/share/create`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: currentSessionId })
        }, 20000);
        if (!data.success || !data.share_id) {
            showNotification("Share Failed", data.message || "Send at least one message first.", true, { skipStore: true });
            return;
        }
        const url = `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(data.share_id)}`;
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url).catch(() => {});
        showNotification("🔗 Interactive Share Link Copied!", `Shared as ${data.shared_by || currentUser} • Includes images, videos & files!`, false, { skipStore: true });
    } catch (e) { showNotification("Share Error", e.message, true, { skipStore: true }); }
}

async function openSharedChatPublicView(shareId) {
    activeViewedShareId = shareId;
    activeViewedShareData = null;
    const ov = document.getElementById("shareViewerOverlay");
    const body = document.getElementById("shareViewerBody");
    const titleEl = document.getElementById("shareViewerTitle");
    const metaEl = document.getElementById("shareViewerMeta");
    const authM = document.getElementById("authModal");
    if (authM) authM.style.display = "none";
    if (ov) ov.style.display = "flex";
    if (body) body.innerHTML = `<div style="text-align:center; padding:24px; color:var(--text-muted);">Loading shared conversation & media...</div>`;
    try {
        const data = await (await window.__kizaRawFetch(`${SERVER_URL}/api/share/${encodeURIComponent(shareId)}`)).json();
        if (!data.success || !data.share) {
            body.innerHTML = `<div style="color:var(--danger); text-align:center;">${escapeHtml(data.message || "Share link not found.")}</div>`;
            return;
        }
        const sh = data.share;
        activeViewedShareData = sh;
        const cleanTitle = stripChatTitlePrefix(sh.title || "Shared KIZA Chat");
        const origTag = (sh.originally_shared_by && sh.originally_shared_by !== sh.shared_by)
            ? ` (Originally by ${sh.originally_shared_by})`
            : "";
        if (titleEl) titleEl.innerText = `🔗 ${cleanTitle}`;
        if (metaEl) metaEl.innerText = `Shared by ${sh.shared_by || "KIZA User"}${origTag} • ${sh.created || ""}`;

        body.innerHTML = "";
        const mediaMap = sh.media_map || {};
        (sh.messages || []).forEach((m, idx) => {
            const isU = String(m.role || "").toUpperCase() === "USER";
            const rawMsg = String(m.message || "");
            const card = document.createElement("div");
            card.style.cssText = "padding:11px 14px; border-radius:14px; background:var(--bg-surface); border:1px solid var(--card-border); margin-bottom:8px; white-space:normal;";
            card.innerHTML = `<b style="color:${isU ? 'var(--text-main)' : 'var(--accent-primary)'};">[${isU ? escapeHtml((sh.shared_by || 'USER').toUpperCase()) : 'KIZA'}]:</b> <div style="margin-top:5px;">${isU ? `<div style="white-space:pre-wrap;">${escapeHtml(rawMsg)}</div>` : renderSafeMarkdownHtml(rawMsg)}</div>`;
            body.appendChild(card);
            renderMathInElementSafe(card);
            enhanceCodeCardsInElement(card);

            if (!isU) {
                const extras = document.createElement("div");
                card.appendChild(extras);

                // 1. Render shared HD image or 30fps MP4 video from media_map
                const midMatch = rawMsg.match(/\[MEDIA_ID:([^\]]+)\]/i);
                const saved = midMatch ? mediaMap[midMatch[1].trim()] : null;
                if (saved?.media_type === "image" && saved?.payload?.image_base64) {
                    const imgTitle = (saved.payload.title || "Shared Image").slice(0, 60);
                    const safeF = imgTitle.replace(/[^a-zA-Z0-9_-]+/g, "_") || "KIZA_Shared_Image";
                    const mCard = document.createElement("div");
                    mCard.style.cssText = "margin-top:8px; padding:10px; border-radius:12px; border:1px solid var(--card-border); background:var(--card-bg);";
                    mCard.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:7px; font-size:12px;"><b style="color:var(--accent-primary);">🖼️ ${escapeHtml(imgTitle)}</b><a class="send-btn" style="text-decoration:none; padding:4px 11px; font-size:11px;" href="${saved.payload.image_base64}" download="${escapeHtml(safeF)}.jpg">⬇️ Download HD</a></div><img src="${saved.payload.image_base64}" style="width:100%; max-height:440px; object-fit:contain; border-radius:9px; background:#020a06; cursor:zoom-in;" onclick="window.open(this.src,'_blank')">`;
                    extras.appendChild(mCard);
                } else if (saved?.media_type === "video" && Array.isArray(saved?.payload?.frames) && saved.payload.frames.length) {
                    const vTitle = (saved.payload.title || "Shared Video").slice(0, 60);
                    const safeF = vTitle.replace(/[^a-zA-Z0-9_-]+/g, "_") || "KIZA_Shared_Video";
                    const vSlotId = `sh_vid_slot_${idx}`;
                    const vDlId = `sh_vid_dl_${idx}`;
                    const mCard = document.createElement("div");
                    mCard.style.cssText = "margin-top:8px; padding:10px; border-radius:12px; border:1.5px solid var(--accent-primary); background:var(--card-bg);";
                    mCard.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:7px; font-size:12px;"><b style="color:var(--accent-primary);">🎬 ${escapeHtml(vTitle)} • 30fps HD</b><a id="${vDlId}" class="send-btn" style="text-decoration:none; padding:4px 11px; font-size:11px; opacity:0.6; pointer-events:none;">⏳ Encoding MP4...</a></div><div id="${vSlotId}" style="min-height:200px; border-radius:9px; background:#020a06; display:flex; align-items:center; justify-content:center; color:var(--accent-secondary); font-size:12px;">🎞️ Preparing playable MP4...</div>`;
                    extras.appendChild(mCard);
                    encodeKeyframesToPlayableVideo(saved.payload.frames).then((res) => {
                        const vs = document.getElementById(vSlotId), dl = document.getElementById(vDlId);
                        if (vs) vs.innerHTML = `<video src="${res.url}" controls autoplay loop muted playsinline style="width:100%; max-height:420px; border-radius:9px; background:#000;"></video>`;
                        if (dl) { dl.href = res.url; dl.download = `${safeF}.${res.ext}`; dl.innerText = `⬇️ Download .${res.ext.toUpperCase()}`; dl.style.opacity = "1"; dl.style.pointerEvents = "auto"; }
                    }).catch(() => {
                        const vs = document.getElementById(vSlotId);
                        if (vs) vs.innerHTML = `<img src="${saved.payload.frames[0]}" style="width:100%; border-radius:9px;">`;
                    });
                }

                // 2. Render downloadable File Cards (.PDF / .PPTX / .DOCX / .XLSX / .CSV)
                const fileMatch = rawMsg.match(/\[GENERATE_FILE:([^:\]\n]+):([^:\]\n]+):?([^\]\n]*)\]/i);
                if (fileMatch) {
                    const extClean = fileMatch[1].trim().toUpperCase().slice(0, 6);
                    const topicClean = fileMatch[2].trim().slice(0, 48);
                    const iconMap = { PDF: "📕", PPTX: "📙", XLSX: "📗", DOCX: "📘", CSV: "📊" };
                    const fCard = document.createElement("div");
                    fCard.style.cssText = "margin-top:8px; padding:10px 13px; border-radius:12px; border:1.5px solid var(--accent-primary); background:var(--card-bg); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;";
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "send-btn";
                    btn.innerText = `⬇️ Download .${extClean}`;
                    btn.onclick = () => {
                        if (typeof exportKizaGeneratedFile === "function") exportKizaGeneratedFile(rawMsg);
                    };
                    fCard.innerHTML = `<div style="display:flex; align-items:center; gap:8px;"><span style="font-size:19px;">${iconMap[extClean] || "📄"}</span><b>${escapeHtml(topicClean)} (.${escapeHtml(extClean)})</b></div>`;
                    fCard.appendChild(btn);
                    extras.appendChild(fCard);
                }
            }
        });
    } catch (e) {
        body.innerHTML = `<div style="color:var(--danger); text-align:center;">Failed to load shared chat.</div>`;
    }
}

async function continueViewedSharedChat() {
    if (!activeViewedShareId) return;
    if (!currentSessionSig || currentUser === "Guest") {
        sessionStorage.setItem("kiza_pending_share_clone", activeViewedShareId);
        showNotification("Sign In to Continue", "Sign in to copy this chat & its files into your KIZA workspace!", false, { skipStore: true });
        exitShareViewer();
        return;
    }
    await executeCloneSharedChat(activeViewedShareId);
}

async function executeCloneSharedChat(shareId) {
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/share/${encodeURIComponent(shareId)}/clone`, {
            method: "POST", headers: { "Content-Type": "application/json" }
        }, 20000);
        if (data.success && data.session_id) {
            sessionStorage.removeItem("kiza_pending_share_clone");
            window.history.replaceState({}, "", `${window.location.origin}${window.location.pathname}`);
            const ov = document.getElementById("shareViewerOverlay");
            if (ov) ov.style.display = "none";
            await loadSessionDirectlyFromSidebar(data.session_id);
            refreshSidebarChatSessions();
            showNotification("✨ Chat Continued!", "Cloned into your workspace — keep chatting, editing, or re-sharing!", false, { skipStore: true });
        } else {
            showNotification("Could Not Continue", data.message || "Try signing in again.", true, { skipStore: true });
        }
    } catch (e) {
        showNotification("Clone Error", e.message, true, { skipStore: true });
    }
}

async function reshareViewedChatWithMyName() {
    if (!activeViewedShareId) return;
    let sharerName = (currentUser && currentUser !== "Guest") ? cleanDisplayNameOnly(currentUser) : "";
    const entered = prompt("Enter the name to display on your new share link:", sharerName || "");
    if (entered === null) return;
    sharerName = entered.trim() || sharerName || "KIZA User";
    try {
        const resp = await fetch(`${SERVER_URL}/api/share/${encodeURIComponent(activeViewedShareId)}/reshare`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sharer_name: sharerName })
        });
        const data = await resp.json();
        if (data.success && data.share_id) {
            const newUrl = `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(data.share_id)}`;
            if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(newUrl).catch(() => {});
            showNotification("🔗 Re-Shared Under Your Name!", `Copied link shared by ${data.shared_by}: ${newUrl}`, false, { skipStore: true });
        } else {
            showNotification("Re-Share Failed", data.message || "Could not create share link.", true, { skipStore: true });
        }
    } catch (e) {
        showNotification("Re-Share Error", e.message, true, { skipStore: true });
    }
}

function exitShareViewer() {
    window.history.replaceState({}, "", `${window.location.origin}${window.location.pathname}`);
    document.getElementById("shareViewerOverlay").style.display = "none";
    if (currentUser === "Guest") document.getElementById("authModal").style.display = "flex";
    initKizaPreBootFlow();
}

// Auto-complete pending "Continue This Chat" clone right after user signs in
setInterval(() => {
    const pendingId = sessionStorage.getItem("kiza_pending_share_clone");
    if (pendingId && currentSessionSig && currentUser && currentUser !== "Guest" && !isPinLocked) {
        sessionStorage.removeItem("kiza_pending_share_clone");
        executeCloneSharedChat(pendingId);
    }
}, 900);

// ==========================================================
// 7. MARKDOWN, SYNTAX CODE CARDS, SANDBOX, SOURCES & REAL 30FPS MP4 VIDEO ENGINE
// ==========================================================
const SANDBOX_CODE_REGISTRY = {};
let codeCardSeq = 0;
let activeSandboxCode = "";
let activeSandboxLang = "html";
let conversationBranches = {};
let activeBranchSelection = {};
let sessionMediaContinuityMap = {};
let lastSessionMediaContinuity = { type: null, imageBase64: null, title: "" };
const activeSessionStreams = new Map(); // sessionId -> { controller, turnIdx, branchObj, title }
const sessionMessagesMemCache = new Map(); // sessionId -> { history, media_map, ts }

function isCurrentSessionStreaming() {
    return activeSessionStreams.has(currentSessionId);
}

function syncCurrentSessionHeaderAndControls() {
    const streaming = isCurrentSessionStreaming();
    isChatActive = streaming;
    setSendButtonToStopMode(streaming);
    const orbEl = document.getElementById('orb');
    if (orbEl) orbEl.classList.toggle('processing', streaming);
    const statusEl = document.getElementById('uiStatus');
    if (statusEl && currentUser && currentUser !== "Guest") {
        statusEl.innerText = streaming ? "Thinking..." : `${cleanDisplayNameOnly(currentUser)} • Rank ${currentRankNum}`;
    }
}

function renderMathInElementSafe(el) {
    if (!el || typeof renderMathInElement === "undefined") return;
    try {
        renderMathInElement(el, {
            delimiters: [
                { left: "$$", right: "$$", display: true },
                { left: "$", right: "$", display: false }
            ],
            ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "option"],
            ignoredClasses: ["code-card", "code-card-body", "code-line", "code-line-text"],
            throwOnError: false
        });
    } catch (e) {}
}

function renderSafeMarkdownHtml(rawText) {
    let cleaned = String(rawText || "");
    let ztHtml = "";
    const ztMatch = cleaned.match(/\[ZERO_TRUST_CONFIRM:([^\]]+)\]/i);
    if (ztMatch) {
        const ztCmd = ztMatch[1].trim();
        cleaned = cleaned.replace(ztMatch[0], "").trim();
        ztHtml = `<div class="memory-suggest-chip" style="border-color:var(--warning);"><span>🛡️ Confirm command: <code>${escapeHtml(ztCmd)}</code></span><button type="button" class="send-btn" style="padding:4px 10px; font-size:11px;" onclick="executeZeroTrustConfirmedCommand('${escapeHtml(ztCmd).replace(/'/g, "\\'")}')">✓ Confirm</button></div>`;
    }
    cleaned = extractFriendlyAssistantMessage(cleaned);
    let html = "";
    if (typeof marked !== "undefined" && typeof marked.parse === "function") {
        try {
            html = marked.parse(cleaned, { breaks: true, gfm: true });
            const htmlParts = html.split(/(<pre\b[\s\S]*?<\/pre>|<code\b[\s\S]*?<\/code>)/gi);
            html = htmlParts.map((seg, i) => (i % 2 === 1) ? seg : seg.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, "")).join("");
        } catch (e) { html = `<div style="white-space:pre-wrap;">${escapeHtml(cleaned)}</div>`; }
    } else {
        html = `<div style="white-space:pre-wrap;">${escapeHtml(cleaned)}</div>`;
    }
    return ztHtml + html;
}

function enhanceCodeCardsInElement(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll("pre").forEach(pre => {
        if (pre.closest(".code-card")) return;
        const codeEl = pre.querySelector("code");
        const rawCode = codeEl ? codeEl.textContent : pre.textContent;
        const langMatch = (codeEl?.className || "").match(/language-([a-z0-9_+-]+)/i);
        const lang = (langMatch ? langMatch[1] : "text").toLowerCase();
        const bid = `kcode_${++codeCardSeq}`;
        SANDBOX_CODE_REGISTRY[bid] = { code: rawCode, lang };

        let highlighted = escapeHtml(rawCode);
        if (typeof hljs !== "undefined") {
            try {
                highlighted = (lang !== "text" && hljs.getLanguage(lang))
                    ? hljs.highlight(rawCode, { language: lang, ignoreIllegals: true }).value
                    : hljs.highlightAuto(rawCode).value;
            } catch (e) {}
        }
        const lines = highlighted.replace(/\n$/, "").split("\n");
        const linesHtml = lines.map((ln, idx) =>
            `<div class="code-line"><span class="code-line-num">${idx + 1}</span><span class="code-line-text">${ln || " "}</span></div>`
        ).join("");
        const runnable = ["html", "htm", "svg", "javascript", "js"].includes(lang) || /<html|<body|<script/i.test(rawCode);

        const card = document.createElement("div");
        card.className = "code-card";
        card.innerHTML = `
            <div class="code-card-header">
                <span class="code-lang-badge">${escapeHtml(lang)} • ${lines.length} lines</span>
                <div class="code-card-tools">
                    <button type="button" class="chip-btn" style="width:auto; padding:2px 7px; font-size:10px;" onclick="toggleCodeCardWrap('${bid}')">↩ Wrap</button>
                    <button type="button" class="chip-btn" style="width:auto; padding:2px 7px; font-size:10px;" onclick="copyCodeCard('${bid}', this)">📋 Copy</button>
                    ${runnable ? `<button type="button" class="chip-btn" style="width:auto; padding:2px 8px; font-size:10px; border-color:var(--accent-primary); color:var(--accent-primary);" onclick="openCodeSandboxFromCard('${bid}')">▶ Run in Sandbox</button>` : ""}
                </div>
            </div>
            <div id="${bid}_body" class="code-card-body">${linesHtml}</div>
        `;
        pre.replaceWith(card);
    });
}

function toggleCodeCardWrap(bid) { document.getElementById(`${bid}_body`)?.classList.toggle("wrap-lines"); }
async function copyCodeCard(bid, btn) {
    const e = SANDBOX_CODE_REGISTRY[bid]; if (!e) return;
    await navigator.clipboard.writeText(e.code).catch(() => {});
    if (btn) { const old = btn.innerText; btn.innerText = "✓ Copied"; setTimeout(() => { btn.innerText = old; }, 1400); }
}

function openCodeSandboxFromCard(bid) {
    const entry = SANDBOX_CODE_REGISTRY[bid];
    if (!entry) return;
    activeSandboxCode = entry.code;
    activeSandboxLang = entry.lang;
    const modal = document.getElementById("codeSandboxModal");
    const iframe = document.getElementById("codeSandboxIframe");
    const title = document.getElementById("codeSandboxTitle");
    if (!modal || !iframe) return;
    let docHtml = entry.code;
    if (entry.lang === "js" || entry.lang === "javascript") {
        docHtml = `<!DOCTYPE html><html><body style="font-family:monospace;padding:16px;background:#0f172a;color:#e2e8f0;"><pre id="out"></pre><script>const o=document.getElementById('out');console.log=(...a)=>{o.textContent+=a.map(x=>typeof x==='object'?JSON.stringify(x,null,2):String(x)).join(' ')+'\\n'};try{${entry.code}}catch(e){o.textContent+='ERROR: '+e.message}<\/script></body></html>`;
    }
    if (title) title.innerText = `💻 KIZA Live App Runner (${entry.lang.toUpperCase()})`;
    iframe.srcdoc = docHtml;
    modal.style.display = "flex";
}

function closeCodeSandboxModal() {
    const m = document.getElementById("codeSandboxModal"), f = document.getElementById("codeSandboxIframe");
    if (f) f.srcdoc = "";
    if (m) m.style.display = "none";
}
function reloadCurrentSandboxIframe() {
    const f = document.getElementById("codeSandboxIframe");
    if (f && f.srcdoc) { const cur = f.srcdoc; f.srcdoc = ""; setTimeout(() => { f.srcdoc = cur; }, 40); }
}
function copyCurrentSandboxCode() { if (activeSandboxCode) navigator.clipboard.writeText(activeSandboxCode).then(() => showNotification("Copied", "Sandbox code copied.", false, { skipStore: true })); }
function downloadCurrentSandboxCode() {
    if (!activeSandboxCode) return;
    const ext = activeSandboxLang === "javascript" || activeSandboxLang === "js" ? "js" : "html";
    const blob = new Blob([activeSandboxCode], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `KIZA_App_${Date.now()}.${ext}`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function shareCurrentSandboxMiniAppUrl() {
    if (!activeSandboxCode) return;
    const url = `${window.location.origin}${window.location.pathname}#miniapp=${encodeURIComponent(btoa(unescape(encodeURIComponent(activeSandboxCode.slice(0, 12000)))))}`;
    navigator.clipboard.writeText(url).then(() => showNotification("🔗 Mini-App Link Copied", "Paste anywhere to run this sandbox app.", false, { skipStore: true })).catch(() => {});
}
function autoFixCurrentSandboxCode() {
    if (!activeSandboxCode) return;
    closeCodeSandboxModal();
    document.getElementById("textInput").value = `Fix any errors or layout bugs in this ${activeSandboxLang} code and return a complete working single-file version:\n\`\`\`${activeSandboxLang}\n${activeSandboxCode.slice(0, 3500)}\n\`\`\``;
    submitCommand();
}
function checkUrlForSharedMiniApp() {
    if (!window.location.hash.startsWith("#miniapp=")) return;
    try {
        const decoded = decodeURIComponent(escape(atob(decodeURIComponent(window.location.hash.slice(9)))));
        const bid = `kcode_${++codeCardSeq}`;
        SANDBOX_CODE_REGISTRY[bid] = { code: decoded, lang: "html" };
        setTimeout(() => openCodeSandboxFromCard(bid), 500);
    } catch (e) {}
}

// --- REAL 30FPS HD MP4 VIDEO RENDERER (WebCodecs H.264 + Mp4Muxer, with MediaRecorder Fallback) ---
function drawAlignedCinemaFrame(ctx, img, w, h, globalProgress, alpha = 1) {
    if (!img || !img.naturalWidth) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    // Single continuous gentle dolly-in across the entire 10s clip so overlapping frames stay 100% aligned (ZERO double-head ghosting!)
    const scale = 1.0 + 0.065 * globalProgress;
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const canvasRatio = w / h;
    let drawW, drawH;
    if (imgRatio > canvasRatio) {
        drawH = h * scale;
        drawW = drawH * imgRatio;
    } else {
        drawW = w * scale;
        drawH = drawW / imgRatio;
    }
    const offsetX = (w - drawW) / 2;
    const offsetY = (h - drawH) / 2;
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    ctx.restore();
}

async function encodeKeyframesToPlayableVideo(frameUrls, onProgress = null) {
    const imgs = await Promise.all(frameUrls.map((src) => new Promise((resolve) => {
        const im = new Image();
        if (!String(src || "").startsWith("data:")) im.crossOrigin = "anonymous";
        im.onload = () => resolve(im);
        im.onerror = () => resolve(null);
        im.src = src;
    })));
    const validImgs = imgs.filter((im) => im && im.naturalWidth > 0);
    if (!validImgs.length) throw new Error("No valid video frames loaded.");

    const W = 854, H = 480, FPS = 30;
    const frameDurUs = Math.round(1_000_000 / FPS);
    // Lock total video duration to 10.0 seconds (300 encoded frames at 30fps)
    const targetDurationSec = 10.0;
    const totalFrames = Math.round(targetDurationSec * FPS);
    const framesPerShot = Math.max(4, Math.round(totalFrames / validImgs.length));
    // Crisp 0.35s cosine-eased transition while both frames share the exact same scale & center
    const fadeFrames = Math.max(6, Math.min(12, Math.round(framesPerShot * 0.22)));

    const canvas = document.createElement("canvas");
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext("2d", { alpha: false });

    const paintAt = (frameIdx) => {
        ctx.fillStyle = "#04110b";
        ctx.fillRect(0, 0, W, H);
        const globalProg = Math.min(1, frameIdx / Math.max(1, totalFrames - 1));
        const shotIdx = Math.min(validImgs.length - 1, Math.floor(frameIdx / framesPerShot));
        const localF = frameIdx - shotIdx * framesPerShot;
        drawAlignedCinemaFrame(ctx, validImgs[shotIdx], W, H, globalProg, 1.0);

        const remaining = framesPerShot - localF;
        if (shotIdx < validImgs.length - 1 && remaining <= fadeFrames) {
            const t = 1 - (remaining / fadeFrames);
            const smoothAlpha = 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, t)));
            drawAlignedCinemaFrame(ctx, validImgs[shotIdx + 1], W, H, globalProg, smoothAlpha);
        }
    };

    // Path A: True H.264 .MP4 via WebCodecs + Mp4Muxer (with duration, backpressure & avc format)
    if (typeof window.VideoEncoder !== "undefined" && typeof window.VideoFrame !== "undefined" && window.Mp4Muxer) {
        try {
            let encoderErr = null;
            const muxer = new window.Mp4Muxer.Muxer({
                target: new window.Mp4Muxer.ArrayBufferTarget(),
                video: { codec: "avc", width: W, height: H },
                fastStart: "in-memory",
                firstTimestampBehavior: "offset"
            });
            const encoder = new window.VideoEncoder({
                output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
                error: (e) => { encoderErr = e; }
            });

            const codecCandidates = ["avc1.42001f", "avc1.4d001f", "avc1.64001f"];
            let chosenCodec = null;
            for (const c of codecCandidates) {
                try {
                    const sup = await window.VideoEncoder.isConfigSupported({
                        codec: c, width: W, height: H, bitrate: 2_600_000, framerate: FPS, avc: { format: "avc" }
                    });
                    if (sup && sup.supported) { chosenCodec = c; break; }
                } catch (e) {}
            }
            if (!chosenCodec) throw new Error("No supported H.264 WebCodecs profile.");

            encoder.configure({
                codec: chosenCodec,
                width: W,
                height: H,
                bitrate: 2_600_000,
                framerate: FPS,
                avc: { format: "avc" }
            });

            for (let f = 0; f < totalFrames; f++) {
                if (encoderErr) throw encoderErr;
                while (encoder.encodeQueueSize > 8) {
                    await new Promise((r) => setTimeout(r, 8));
                }
                paintAt(f);
                const vf = new window.VideoFrame(canvas, {
                    timestamp: f * frameDurUs,
                    duration: frameDurUs
                });
                encoder.encode(vf, { keyFrame: f % FPS === 0 });
                vf.close();
                if (f % 15 === 0) {
                    if (onProgress) onProgress(Math.round((f / totalFrames) * 100));
                    await new Promise((r) => setTimeout(r, 0));
                }
            }
            await encoder.flush();
            encoder.close();
            if (encoderErr) throw encoderErr;
            muxer.finalize();
            const buf = muxer.target.buffer;
            if (buf && buf.byteLength > 4096) {
                const blob = new Blob([buf], { type: "video/mp4" });
                return { url: URL.createObjectURL(blob), ext: "mp4", mime: "video/mp4" };
            }
            throw new Error("MP4 buffer too small.");
        } catch (mp4Err) {
            console.warn("[KIZA MP4 Encoder fallback]", mp4Err);
        }
    }

    // Path B: Rock-solid MediaRecorder fallback (prefer VP8/VP9 WebM so Chrome never writes an empty MP4)
    const mimeCandidates = ["video/webm;codecs=vp8", "video/webm;codecs=vp9", "video/webm"];
    const chosenMime = mimeCandidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) || "video/webm";
    const stream = canvas.captureStream(FPS);
    const recorder = new MediaRecorder(stream, { mimeType: chosenMime, videoBitsPerSecond: 2_500_000 });
    const chunks = [];
    recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };

    return await new Promise((resolve) => {
        recorder.onstop = () => {
            const blob = new Blob(chunks, { type: chosenMime });
            resolve({ url: URL.createObjectURL(blob), ext: "webm", mime: chosenMime });
        };
        recorder.start(200);
        let f = 0;
        const step = () => {
            if (f >= totalFrames) { recorder.stop(); return; }
            paintAt(f);
            if (f % 15 === 0 && onProgress) onProgress(Math.round((f / totalFrames) * 100));
            f += 1;
            setTimeout(step, Math.round(1000 / FPS));
        };
        step();
    });
}

// ==========================================================
// 8. SESSION LOADER, BRANCHING RENDERER & INLINE MEDIA/FILE CARDS
// ==========================================================
function _renderLoadedHistoryIntoCurrentLog(sessionId, historyArr, mediaMap) {
    const logBox = document.getElementById('actionLog');
    if (!logBox) return;
    logBox.innerHTML = "";
    conversationBranches[sessionId] = {};
    activeBranchSelection[sessionId] = {};
    let turnCounter = 0;

    if (historyArr.length) {
        for (let i = 0; i < historyArr.length; i++) {
            const row = historyArr[i];
            if (String(row.role || "").toUpperCase() === "USER") {
                const next = (i + 1 < historyArr.length && String(historyArr[i + 1].role || "").toUpperCase() !== "USER") ? historyArr[i + 1] : null;
                const tIdx = turnCounter++;
                conversationBranches[sessionId][tIdx] = [{
                    userText: row.message || "",
                    assistantText: next ? (next.message || "") : "",
                    uId: row.id || null,
                    aId: next ? (next.id || null) : null,
                    mediaMap,
                    sources: [],
                    memorySuggestion: null
                }];
                activeBranchSelection[sessionId][tIdx] = 0;
                renderConversationTurn(tIdx, sessionId);
                if (next) i += 1;
            } else {
                logAction(`[KIZA]: ${row.message || ""}`);
            }
        }
        let cont = { type: null, imageBase64: null, title: "" };
        Object.values(mediaMap || {}).forEach((m) => {
            if (m?.media_type === "image" && m?.payload?.image_base64) {
                cont = { type: "image", imageBase64: m.payload.image_base64, title: m.payload.title || "" };
            } else if (m?.media_type === "video" && Array.isArray(m?.payload?.frames) && m.payload.frames.length) {
                cont = { type: "video", imageBase64: m.payload.frames[m.payload.frames.length - 1], title: m.payload.title || "" };
            }
        });
        sessionMediaContinuityMap[sessionId] = cont;
        if (currentSessionId === sessionId) lastSessionMediaContinuity = cont;
        logBox.scrollTop = logBox.scrollHeight;
    } else {
        sessionMediaContinuityMap[sessionId] = { type: null, imageBase64: null, title: "" };
        if (currentSessionId === sessionId) lastSessionMediaContinuity = { type: null, imageBase64: null, title: "" };
        logBox.innerHTML = `<div>> <b>[KIZA]:</b> Conversation loaded.</div>`;
    }
}

async function loadSessionDirectlyFromSidebar(sessionId) {
    if (!sessionId) return;
    currentSessionId = sessionId;
    toggleMobileSidebar(false);
    renderSidebarSessionsGrouped();
    syncCurrentSessionHeaderAndControls();

    const logBox = document.getElementById('actionLog');

    // FAST PATH 1: If this session is actively streaming in RAM right now (or already parsed in memory), render in 0ms!
    if (conversationBranches[sessionId] && Object.keys(conversationBranches[sessionId]).length) {
        logBox.innerHTML = "";
        const keys = Object.keys(conversationBranches[sessionId]).map(Number).sort((a, b) => a - b);
        keys.forEach((tIdx) => renderConversationTurn(tIdx, sessionId));
        lastSessionMediaContinuity = sessionMediaContinuityMap[sessionId] || { type: null, imageBase64: null, title: "" };
        logBox.scrollTop = logBox.scrollHeight;
        if (activeSessionStreams.has(sessionId)) return; // Don't clobber live streaming DOM!
    } else {
        // FAST PATH 2: Instant RAM / IndexedDB render before hitting network!
        const memRec = sessionMessagesMemCache.get(sessionId);
        if (memRec?.history) {
            _renderLoadedHistoryIntoCurrentLog(sessionId, memRec.history, memRec.media_map || {});
        } else {
            const idbRec = await KizaIDB.get("messages_cache", sessionId);
            if (currentSessionId !== sessionId) return;
            if (idbRec?.history) {
                sessionMessagesMemCache.set(sessionId, { history: idbRec.history, media_map: idbRec.media_map || {}, ts: Date.now() });
                _renderLoadedHistoryIntoCurrentLog(sessionId, idbRec.history, idbRec.media_map || {});
            } else {
                logBox.innerHTML = `<div>> <b>[KIZA]:</b> Loading conversation...</div>`;
            }
        }
    }

    // Background Stale-While-Revalidate fetch (updates only if server has different/newer message count)
    try {
        const targetU = (currentDBUser && currentDBUser !== "guest") ? currentDBUser : resolveDBUser(currentUser);
        const data = await (await fetch(`${SERVER_URL}/api/history/messages?session_id=${encodeURIComponent(sessionId)}&target_user=${encodeURIComponent(targetU)}`)).json();
        if (data.success && Array.isArray(data.history)) {
            const prevMem = sessionMessagesMemCache.get(sessionId);
            const prevLen = prevMem?.history?.length || 0;
            const prevLastId = prevLen ? prevMem.history[prevLen - 1]?.id : null;
            const newLen = data.history.length;
            const newLastId = newLen ? data.history[newLen - 1]?.id : null;

            sessionMessagesMemCache.set(sessionId, { history: data.history, media_map: data.media_map || {}, ts: Date.now() });
            KizaIDB.put("messages_cache", { session_id: sessionId, history: data.history, media_map: data.media_map || {}, updatedAt: Date.now() });

            // Re-render only if user is still viewing this chat, it's NOT actively streaming, and server data changed
            if (currentSessionId === sessionId && !activeSessionStreams.has(sessionId)) {
                if (!prevMem || prevLen !== newLen || prevLastId !== newLastId || !Object.keys(conversationBranches[sessionId] || {}).length) {
                    _renderLoadedHistoryIntoCurrentLog(sessionId, data.history, data.media_map || {});
                }
            }
        }
    } catch (e) {}
}

function renderConversationTurn(turnIdx, sid = currentSessionId) {
    if (sid !== currentSessionId) return null;
    const logBox = document.getElementById("actionLog");
    if (!logBox) return null;
    const branches = (conversationBranches[sid] || {})[turnIdx] || [];
    if (!branches.length) return null;

    const sel = Math.min(branches.length - 1, Math.max(0, (activeBranchSelection[sid] || {})[turnIdx] ?? (branches.length - 1)));
    if (!activeBranchSelection[sid]) activeBranchSelection[sid] = {};
    activeBranchSelection[sid][turnIdx] = sel;
    const active = branches[sel];
    const speaker = cleanDisplayNameOnly(currentUser).toUpperCase();

    let wrap = document.getElementById(`turn_wrap_${sid}_${turnIdx}`);
    if (!wrap) {
        wrap = document.createElement("div");
        wrap.id = `turn_wrap_${sid}_${turnIdx}`;
        wrap.style.cssText = "background:transparent !important; border:none !important; padding:0 !important; display:flex; flex-direction:column; gap:8px; white-space:normal;";
        logBox.appendChild(wrap);
    }

    const pagerHtml = branches.length > 1
        ? `<span class="branch-pager"><button type="button" onclick="switchTurnBranch(${turnIdx}, -1)">‹</button><span>${sel + 1} / ${branches.length}</span><button type="button" onclick="switchTurnBranch(${turnIdx}, 1)">›</button></span>`
        : "";

    const isPinned = safeGetJSON(getPinnedStorageKey(), []).some(p => p.text === extractFriendlyAssistantMessage(active.assistantText));

    wrap.innerHTML = `
        <div style="padding:10px 13px; border-radius:14px; background:var(--bg-surface); border:1px solid var(--card-border);">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                <span>> <b>[${escapeHtml(speaker)}]:</b></span>
                <div style="display:flex; align-items:center; gap:6px;">
                    ${pagerHtml}
                    <button type="button" class="msg-action-btn" onclick="openInlinePromptEditor(${turnIdx})">✏️ Edit</button>
                </div>
            </div>
            <div id="user_txt_${turnIdx}" style="white-space:pre-wrap;">${escapeHtml(active.userText)}</div>
            <div id="user_edit_${turnIdx}" style="display:none; flex-direction:column; gap:6px; margin-top:6px;">
                <textarea id="user_edit_inp_${turnIdx}" rows="2">${escapeHtml(active.userText)}</textarea>
                <div style="display:flex; gap:6px; justify-content:flex-end;">
                    <button type="button" class="chip-btn" style="width:auto;" onclick="cancelInlinePromptEditor(${turnIdx})">Cancel</button>
                    <button type="button" class="send-btn" onclick="submitEditedPromptBranch(${turnIdx})">↻ Send New Version</button>
                </div>
            </div>
        </div>
        <div id="kiza_bubble_${turnIdx}" style="padding:10px 13px; border-radius:14px; background:var(--bg-surface); border:1px solid ${active.isError ? 'var(--danger)' : 'var(--card-border)'};">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                <span>> <b style="color:var(--accent-primary);">[KIZA]:</b></span>
                ${pagerHtml}
            </div>
            <div id="turn_plan_${turnIdx}"></div>
            <div id="turn_body_${turnIdx}" style="white-space:normal;">${active.assistantText ? renderSafeMarkdownHtml(active.assistantText) : '<span class="streaming-cursor" style="color:var(--text-muted);">Thinking...</span>'}</div>
            <div id="turn_extras_${turnIdx}"></div>
            <div id="turn_sources_${turnIdx}"></div>
            <div id="turn_memory_${turnIdx}"></div>
            <div class="msg-action-bar">
                <button type="button" class="msg-action-btn" onclick="copyTurnAssistant(${turnIdx}, this)">📋 Copy</button>
                <button type="button" class="msg-action-btn" onclick="regenerateTurnBranch(${turnIdx})">🔄 Regenerate</button>
                <button type="button" class="msg-action-btn" onclick="speakTurnAssistant(${turnIdx})">🔊 Read Aloud</button>
                <button type="button" class="msg-action-btn ${isPinned ? 'pinned' : ''}" onclick="pinTurnAssistant(${turnIdx}, this)">${isPinned ? '📌 Pinned' : '📌 Pin'}</button>
            </div>
        </div>
    `;

    renderMathInElementSafe(wrap);
    enhanceCodeCardsInElement(wrap);
    renderTurnExtras(turnIdx, active);
    renderTurnSources(turnIdx, active.sources || []);
    if (active.memorySuggestion && !active.memoryDismissed) renderTurnMemoryChip(turnIdx, active.memorySuggestion);
    return wrap;
}

function renderTurnExtras(turnIdx, branchObj) {
    const slot = document.getElementById(`turn_extras_${turnIdx}`);
    if (!slot || !branchObj) return;
    slot.innerHTML = "";

    const midMatch = String(branchObj.assistantText || "").match(/\[MEDIA_ID:([^\]]+)\]/i);
    const saved = (midMatch && branchObj.mediaMap) ? branchObj.mediaMap[midMatch[1].trim()] : null;

    // 1. HD Picture Card
    const imgB64 = branchObj.imageBase64 || saved?.payload?.image_base64;
    if (imgB64) {
        const title = (branchObj.imageTitle || saved?.payload?.title || "Generated Image").slice(0, 60);
        const safeFname = title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "KIZA_Image";
        const card = document.createElement("div");
        card.style.cssText = "margin-top:8px; padding:11px; border-radius:14px; border:1px solid var(--card-border); background:var(--card-bg); box-shadow:0 6px 20px rgba(0,0,0,0.28);";
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px; font-size:12px;">
                <b style="color:var(--accent-primary);">🖼️ ${escapeHtml(title)}</b>
                <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
                    <button type="button" class="chip-btn" style="width:auto; padding:3px 9px; font-size:10.5px;" onclick="prefillInput('Edit this image: ')">✏️ Edit</button>
                    <button type="button" class="chip-btn" style="width:auto; padding:3px 9px; font-size:10.5px;" onclick="prefillInput('Animate this image into a video: ')">🎬 Animate</button>
                    <a class="send-btn" style="text-decoration:none; padding:4px 11px; font-size:11px;" href="${imgB64}" download="${escapeHtml(safeFname)}.jpg">⬇️ Download HD</a>
                </div>
            </div>
            <img src="${imgB64}" style="width:100%; max-height:460px; object-fit:contain; border-radius:10px; background:#020a06; cursor:zoom-in;" alt="${escapeHtml(title)}" onclick="window.open(this.src, '_blank')">
        `;
        slot.appendChild(card);
    }

    // 2. Real Playable 30fps MP4 Video Player (stitched from 6 keyframes)
    const frames = branchObj.videoFrames || saved?.payload?.frames;
    if (Array.isArray(frames) && frames.length) {
        const title = (branchObj.videoTitle || saved?.payload?.title || "Generated Video Clip").slice(0, 60);
        const safeFname = title.replace(/[^a-zA-Z0-9_-]+/g, "_") || "KIZA_Video";
        const card = document.createElement("div");
        card.style.cssText = "margin-top:8px; padding:11px; border-radius:14px; border:1.5px solid var(--accent-primary); background:var(--card-bg); box-shadow:0 8px 24px rgba(0,0,0,0.32);";
        if (frames.length < 2) {
            card.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px; font-size:12px;">
                    <b style="color:var(--warning);">⚠️ ${escapeHtml(title)} • Only 1 Keyframe Rendered</b>
                    <button type="button" class="send-btn" style="padding:4px 11px; font-size:11px;" onclick="regenerateTurnBranch(${turnIdx})">🔄 Retry Full Video</button>
                </div>
                <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:8px;">The image backend hit its rate/neuron limit after Frame 1, so full multi-frame motion could not be stitched.</div>
                <img src="${frames[0]}" style="width:100%; max-height:420px; object-fit:contain; border-radius:10px; background:#020a06;" alt="${escapeHtml(title)}">
            `;
            slot.appendChild(card);
            return;
        }
        const vidSlotId = `vid_player_slot_${turnIdx}`;
        const dlBtnId = `vid_dl_btn_${turnIdx}`;
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:8px; font-size:12px;">
                <b style="color:var(--accent-primary);">🎬 ${escapeHtml(title)} • ${frames.length}-Frame 30fps HD</b>
                <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
                    <button type="button" class="chip-btn" style="width:auto; padding:3px 9px; font-size:10.5px;" onclick="prefillInput('Continue this video: ')">↻ Continue</button>
                    <a id="${dlBtnId}" class="send-btn" style="text-decoration:none; padding:4px 12px; font-size:11px; opacity:0.6; pointer-events:none;">⏳ Encoding MP4...</a>
                </div>
            </div>
            <div id="${vidSlotId}" style="width:100%; min-height:220px; border-radius:10px; background:#020a06; display:flex; align-items:center; justify-content:center; color:var(--accent-secondary); font-size:12px; font-weight:600;">
                🎞️ Stitching ${frames.length} HD keyframes into smooth 30fps MP4...
            </div>
            <details style="margin-top:8px; font-size:11px; color:var(--text-muted);">
                <summary style="cursor:pointer; font-weight:700; color:var(--accent-secondary);">🖼️ View ${frames.length} Source Keyframe${frames.length === 1 ? "" : "s"}</summary>
                <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px; margin-top:6px;">
                    ${frames.map((f, i) => `<img src="${f}" style="width:100%; border-radius:7px; border:1px solid var(--card-border);" alt="Frame ${i + 1}">`).join("")}
                </div>
            </details>
        `;
        slot.appendChild(card);

        const mountVideo = (url, ext) => {
            const vSlot = document.getElementById(vidSlotId);
            const dlBtn = document.getElementById(dlBtnId);
            if (vSlot) {
                vSlot.innerHTML = `<video src="${url}" controls autoplay loop muted playsinline style="width:100%; max-height:420px; border-radius:10px; background:#000;"></video>`;
            }
            if (dlBtn) {
                dlBtn.href = url;
                dlBtn.download = `${safeFname}.${ext}`;
                dlBtn.innerText = `⬇️ Download .${ext.toUpperCase()}`;
                dlBtn.style.opacity = "1";
                dlBtn.style.pointerEvents = "auto";
            }
        };

        if (branchObj.videoBlobUrl) {
            mountVideo(branchObj.videoBlobUrl, branchObj.videoExt || "mp4");
        } else if (!branchObj._encodingVideo) {
            branchObj._encodingVideo = true;
            encodeKeyframesToPlayableVideo(frames, (pct) => {
                const vSlot = document.getElementById(vidSlotId);
                if (vSlot && !branchObj.videoBlobUrl) vSlot.innerText = `🎞️ Encoding smooth 30fps MP4 (${pct}%)...`;
            }).then((res) => {
                branchObj.videoBlobUrl = res.url;
                branchObj.videoExt = res.ext;
                branchObj._encodingVideo = false;
                mountVideo(res.url, res.ext);
            }).catch(() => {
                branchObj._encodingVideo = false;
                const vSlot = document.getElementById(vidSlotId);
                if (vSlot) vSlot.innerHTML = `<img src="${frames[0]}" style="width:100%; border-radius:10px;" alt="Preview">`;
            });
        }
    }

    // 3. Clean Single-Line File Download Card (never leaks raw TABLE_ROW text!)
    const fileMatch = String(branchObj.assistantText || "").match(/\[GENERATE_FILE:([^:\]\n]+):([^:\]\n]+):?([^\]\n]*)\]/i);
    if (fileMatch) {
        const extClean = fileMatch[1].trim().toUpperCase().slice(0, 6);
        const topicClean = fileMatch[2].trim().slice(0, 48);
        const themeClean = (fileMatch[3] || "vivid").trim().slice(0, 16);
        let metaSummary = themeClean;
        if (typeof parseKizaDocumentMarkup === "function") {
            try {
                const parsed = parseKizaDocumentMarkup(branchObj.assistantText);
                if (extClean === "PPTX" && parsed.slides.length) metaSummary = `${parsed.slides.length + 1} slides • ${themeClean}`;
                else if (extClean === "PDF" && parsed.sections.length) metaSummary = `${parsed.sections.length} sections • multi-color`;
                else if (extClean === "XLSX" && parsed.sheets.length) metaSummary = `${parsed.sheets.length} sheet(s) • live formulas`;
            } catch (e) {}
        }
        const iconMap = { PDF: "📕", PPTX: "📙", XLSX: "📗", DOCX: "📘", CSV: "📊" };
        const fIcon = iconMap[extClean] || "📄";

        const card = document.createElement("div");
        card.style.cssText = "margin-top:8px; padding:11px 14px; border-radius:14px; border:1.5px solid var(--accent-primary); background:var(--card-bg); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; box-shadow:0 4px 16px rgba(0,0,0,0.22);";
        card.innerHTML = `
            <div style="display:flex; align-items:center; gap:9px; min-width:0; flex:1;">
                <span style="font-size:20px;">${fIcon}</span>
                <div style="min-width:0;">
                    <div style="font-size:12.5px; font-weight:800; color:var(--text-main); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(topicClean)} (.${escapeHtml(extClean)})</div>
                    <div style="font-size:10.5px; color:var(--accent-secondary); font-weight:600;">${escapeHtml(metaSummary)}</div>
                </div>
            </div>
            <button type="button" class="send-btn" onclick="downloadTurnDocument(${turnIdx})">⬇️ Download .${escapeHtml(extClean)}</button>
        `;
        slot.appendChild(card);
    }
}

function downloadTurnDocument(turnIdx) {
    const list = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const sel = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (list.length - 1);
    const active = list[sel];
    if (!active) return;
    if (typeof exportKizaGeneratedFile === "function") { exportKizaGeneratedFile(active.assistantText); return; }
    const blob = new Blob([active.assistantText], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `KIZA_Document_${Date.now()}.txt`; a.click();
}

function renderTurnSources(turnIdx, sources) {
    const slot = document.getElementById(`turn_sources_${turnIdx}`);
    if (!slot) return;
    if (!Array.isArray(sources) || !sources.length) { slot.innerHTML = ""; return; }
    slot.innerHTML = `<div style="font-size:10.5px; color:var(--text-muted); margin-top:7px; font-weight:700;">🌐 Verified Sources</div><div class="source-chip-bar">${sources.map(s => `<a class="source-chip" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(s.title)}">🔗 ${escapeHtml(s.domain || s.title)}</a>`).join("")}</div>`;
}

function renderTurnMemoryChip(turnIdx, noteText) {
    const slot = document.getElementById(`turn_memory_${turnIdx}`);
    if (!slot || !noteText) return;
    slot.innerHTML = `<div class="memory-suggest-chip"><span>🧠 Save to Memory Vault? <b>"${escapeHtml(noteText)}"</b></span><div style="display:flex; gap:5px;"><button type="button" class="send-btn" style="padding:3px 10px; font-size:10.5px;" onclick="confirmSaveMemoryChip(${turnIdx})">Save</button><button type="button" class="chip-btn" style="width:auto; padding:3px 8px; font-size:10.5px;" onclick="dismissMemoryChip(${turnIdx})">Ignore</button></div></div>`;
}

async function confirmSaveMemoryChip(turnIdx) {
    const list = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const sel = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (list.length - 1);
    const active = list[sel];
    if (!active?.memorySuggestion) return;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/profile/append_memory`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ note: active.memorySuggestion })
        })).json();
        if (data.success) {
            active.memoryDismissed = true;
            const slot = document.getElementById(`turn_memory_${turnIdx}`);
            if (slot) slot.innerHTML = `<div style="font-size:11px; color:var(--success); margin-top:5px;">✓ ${escapeHtml(data.message)}</div>`;
        }
    } catch (e) {}
}

function dismissMemoryChip(turnIdx) {
    const list = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const sel = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (list.length - 1);
    if (list[sel]) list[sel].memoryDismissed = true;
    const slot = document.getElementById(`turn_memory_${turnIdx}`);
    if (slot) slot.innerHTML = "";
}

function openInlinePromptEditor(turnIdx) {
    document.getElementById(`user_txt_${turnIdx}`).style.display = "none";
    document.getElementById(`user_edit_${turnIdx}`).style.display = "flex";
    document.getElementById(`user_edit_inp_${turnIdx}`)?.focus();
}
function cancelInlinePromptEditor(turnIdx) {
    document.getElementById(`user_txt_${turnIdx}`).style.display = "block";
    document.getElementById(`user_edit_${turnIdx}`).style.display = "none";
}
function switchTurnBranch(turnIdx, delta) {
    const list = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    if (list.length <= 1) return;
    const cur = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? 0;
    activeBranchSelection[currentSessionId][turnIdx] = (cur + delta + list.length) % list.length;
    renderConversationTurn(turnIdx);
}
async function submitEditedPromptBranch(turnIdx) {
    const edited = (document.getElementById(`user_edit_inp_${turnIdx}`)?.value || "").trim();
    if (!edited) return;
    cancelInlinePromptEditor(turnIdx);
    const firstMsgId = ((conversationBranches[currentSessionId] || {})[turnIdx] || [])[0]?.uId || null;
    await runStreamingChatTurn(edited, { targetTurnIdx: turnIdx, replaceFromMsgId: firstMsgId });
}
async function regenerateTurnBranch(turnIdx) {
    const list = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const active = list[(activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (list.length - 1)];
    if (!active?.userText) return;
    await runStreamingChatTurn(active.userText, { targetTurnIdx: turnIdx, replaceFromMsgId: active.uId || null });
}
function copyTurnAssistant(turnIdx, btn) {
    const list = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const active = list[(activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (list.length - 1)];
    if (!active) return;
    navigator.clipboard.writeText(extractFriendlyAssistantMessage(active.assistantText));
    if (btn) { btn.innerText = "✓ Copied"; setTimeout(() => { btn.innerText = "📋 Copy"; }, 1600); }
}
function speakTurnAssistant(turnIdx) {
    const list = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const active = list[(activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (list.length - 1)];
    if (active) speakMessageDirectly(extractFriendlyAssistantMessage(active.assistantText));
}
function pinTurnAssistant(turnIdx, btn) {
    const list = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const active = list[(activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (list.length - 1)];
    if (active) togglePinMessage(extractFriendlyAssistantMessage(active.assistantText), btn);
}

async function clearCurrentActiveChatPermanently() {
    if (!currentSessionId) return;
    if (!confirm("Move this active chat to Trash? You can recover it from the Trash tab for 7 days.")) return;
    await deleteSidebarSessionItem(currentSessionId, true);
}

function startNewSession() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    currentSessionId = generateSessionId();
    lastSessionMediaContinuity = { type: null, imageBase64: null, title: "" };
    clearAllAttachedFiles();
    document.getElementById('actionLog').innerHTML = `<div>> <b>[KIZA]:</b> Fresh conversation started! Ask me anything—in English, Hindi, or Punjabi.</div>`;
    syncCurrentSessionHeaderAndControls();
    renderSidebarSessionsGrouped();
}

// ==========================================================
// 9. SPEED SWITCHER, ONE-CLICK PROMPT ENHANCER & ALL-COMMAND AUTOCOMPLETE
// ==========================================================
function setSpeedMode(mode, silent = false) {
    const clean = ["fast", "balanced", "deep"].includes(mode) ? mode : "balanced";
    userSettings.speedMode = clean;
    if (!silent) saveSettings();
    document.getElementById("speedPillFast")?.classList.toggle("active", clean === "fast");
    document.getElementById("speedPillBalanced")?.classList.toggle("active", clean === "balanced");
    document.getElementById("speedPillDeep")?.classList.toggle("active", clean === "deep");
}

async function enhanceCurrentPrompt() {
    const inp = document.getElementById("textInput");
    const btn = document.getElementById("enhancePromptBtn");
    const raw = (inp?.value || "").trim();
    if (raw.length < 2) { showNotification("Prompt Enhancer", "Type a short idea first, then tap ✨.", false, { skipStore: true }); return; }
    if (btn) { btn.disabled = true; btn.innerText = "⏳"; }
    try {
        const data = await fetchJsonWithTimeout(`${SERVER_URL}/api/prompt/enhance`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: raw })
        }, 15000);
        if (data.success && data.enhanced_prompt) {
            inp.value = data.enhanced_prompt;
            inp.focus();
            showNotification("✨ Prompt Enhanced", "Ready to send!", false, { skipStore: true });
        } else {
            showNotification("Enhancer", data.message || "Could not enhance.", true, { skipStore: true });
        }
    } catch (e) { showNotification("Enhancer Error", e.message, true, { skipStore: true }); }
    finally { if (btn) { btn.disabled = false; btn.innerText = "✨"; } }
}

const SLASH_COMMANDS_CATALOG = [
    { cmd: "/help", desc: "Open Official Guide PDF & manifest", maxRank: 5 },
    { cmd: "/logs", desc: "Open Chat History & Archives", maxRank: 5 },
    { cmd: "/logoutall ", desc: "Sign out other devices: /logoutall [pin]", maxRank: 5 },
    { cmd: "/telemetry", desc: "Real-Time Telemetry & Charts (Ranks 1–4)", maxRank: 4 },
    { cmd: "/health", desc: "Server diagnostics", maxRank: 4 },
    { cmd: "/operative", desc: "Online users", maxRank: 4 },
    { cmd: "/userdata", desc: "Registered users", maxRank: 4 },
    { cmd: "/threats", desc: "Security incidents & IP bans", maxRank: 4 },
    { cmd: "/wrongpass", desc: "Failed login attempts", maxRank: 4 },
    { cmd: "/notify ", desc: "Broadcast: /notify [all|owner|mod|admin|email] [msg]", maxRank: 4 },
    { cmd: "/lockdown ", desc: "Lockdown: /lockdown [reason]", maxRank: 4 },
    { cmd: "/banip ", desc: "Timed IP ban: /banip [ip] [15m|1h|24h|7d|perm]", maxRank: 3 },
    { cmd: "/unban ", desc: "Unban user or IP: /unban [all|email|ip]", maxRank: 3 },
    { cmd: "/giverank ", desc: "Set role: /giverank [email] [owner|mod|admin|user]", maxRank: 3 },
    { cmd: "/purgelog", desc: "View user removal logs", maxRank: 3 },
    { cmd: "/purge ", desc: "Remove user: /purge [email] | [Master_PIN]", maxRank: 3 },
    { cmd: "/whitelistip ", desc: "Whitelist Owner IP", maxRank: 2 },
    { cmd: "/removelock", desc: "Lift system lockdown", maxRank: 2 },
    { cmd: "/clearthreats", desc: "Clear all security logs", maxRank: 2 },
    { cmd: "/setpurgepin ", desc: "Change Master Purge PIN (Rank 1)", maxRank: 1 }
];

let acItems = [], acIndex = 0, acLastFetchTs = 0, acBannedCache = [];

async function ensureAcDirectoryLoaded() {
    if (currentRankNum > 4 && !isMasterOwnerUser(currentDBUser)) return;
    if (Date.now() - acLastFetchTs < 20000 && cachedOperatives.length) return;
    acLastFetchTs = Date.now();
    await fetchOperativesList();
    try {
        const s = await (await fetch(`${SERVER_URL}/api/security/logs`)).json();
        if (s.success) acBannedCache = s.banned_ips || [];
    } catch (e) {}
}

async function handleSlashAutocomplete(inputEl) {
    const val = inputEl.value, box = document.getElementById('slashAutocomplete');
    if (!box) return;
    if (!val.startsWith('/')) { box.style.display = 'none'; acItems = []; return; }

    const parts = val.trimStart().split(/\s+/);
    const hasTrail = /\s$/.test(val);
    const head = (parts[0] || "").toLowerCase();
    const out = [];

    if (parts.length === 1 && !hasTrail) {
        SLASH_COMMANDS_CATALOG.filter(c => (currentRankNum <= c.maxRank || isMasterOwnerUser(currentDBUser)) && c.cmd.toLowerCase().startsWith(head))
            .forEach(c => out.push({ label: c.cmd.trim(), desc: c.desc, apply: () => c.cmd }));
    } else if (["/purge", "/giverank", "/notify", "/unban", "/banip"].includes(head)) {
        await ensureAcDirectoryLoaded();
        const argIdx = hasTrail ? parts.length : parts.length - 1;
        const tok = hasTrail ? "" : (parts[parts.length - 1] || "").toLowerCase();

        if (head === "/giverank") {
            if (argIdx === 1) {
                cachedOperatives.filter(u => u.rank_num > 1 && (!tok || (u.email || u.username).toLowerCase().includes(tok) || u.display.toLowerCase().includes(tok))).slice(0, 8)
                    .forEach(u => { const em = u.email || u.username; out.push({ label: em, desc: `${u.display} (${u.role})`, apply: () => `/giverank ${em} ` }); });
            } else if (argIdx === 2) {
                [["owner", "Rank 2 Owner"], ["mod", "Rank 3 Moderator"], ["admin", "Rank 4 Admin"], ["user", "Rank 5 User"]]
                    .filter(([r]) => !tok || r.startsWith(tok))
                    .forEach(([r, d]) => out.push({ label: r, desc: d, apply: () => `/giverank ${parts[1]} ${r}` }));
            }
        } else if (head === "/purge" && argIdx === 1) {
            cachedOperatives.filter(u => u.rank_num > 1 && u.username.toLowerCase() !== currentDBUser.toLowerCase() && (!tok || (u.email || u.username).toLowerCase().includes(tok) || u.display.toLowerCase().includes(tok))).slice(0, 8)
                .forEach(u => { const em = u.email || u.username; out.push({ label: em, desc: `${u.display} • ${u.role}`, apply: () => `/purge ${em} | ` }); });
        } else if (head === "/notify" && argIdx === 1) {
            [["all", "Everyone"], ["owner", "Owners"], ["mod", "Moderators"], ["admin", "Admins"]]
                .filter(([t]) => !tok || t.startsWith(tok))
                .forEach(([t, d]) => out.push({ label: t, desc: d, apply: () => `/notify ${t} ` }));
            cachedOperatives.filter(u => !tok || (u.email || u.username).toLowerCase().includes(tok)).slice(0, 6)
                .forEach(u => { const em = u.email || u.username; out.push({ label: em, desc: `Direct to ${u.display}`, apply: () => `/notify ${em} ` }); });
        } else if (head === "/unban" && argIdx === 1) {
            if (!tok || "all".startsWith(tok)) out.push({ label: "all", desc: "Unban all IPs & accounts", apply: () => `/unban all` });
            acBannedCache.filter(b => !tok || String(b.ip).toLowerCase().includes(tok)).slice(0, 6)
                .forEach(b => out.push({ label: b.ip, desc: `Banned (${Math.max(1, Math.round((b.remaining_seconds || 0) / 60))}m left)`, apply: () => `/unban ${b.ip}` }));
            cachedOperatives.filter(u => !tok || (u.email || u.username).toLowerCase().includes(tok)).slice(0, 5)
                .forEach(u => { const em = u.email || u.username; out.push({ label: em, desc: `Unban ${u.display}`, apply: () => `/unban ${em}` }); });
        } else if (head === "/banip" && argIdx === 2) {
            [["15m", "15 minutes"], ["1h", "1 hour"], ["24h", "24 hours"], ["7d", "7 days"], ["perm", "Permanent"]]
                .filter(([d]) => !tok || d.startsWith(tok))
                .forEach(([d, desc]) => out.push({ label: d, desc, apply: () => `/banip ${parts[1]} ${d} ` }));
        }
    }

    acItems = out; acIndex = 0;
    if (!acItems.length) { box.style.display = 'none'; return; }
    renderSlashAcPopup(inputEl);
}

function renderSlashAcPopup(inputEl) {
    const box = document.getElementById('slashAutocomplete');
    if (!box) return;
    box.innerHTML = '';
    acItems.forEach((m, i) => {
        const div = document.createElement('div');
        div.className = `slash-item${i === acIndex ? ' selected' : ''}`;
        div.innerHTML = `<span class="slash-cmd-name">${escapeHtml(m.label)}</span><span class="slash-cmd-desc">${escapeHtml(m.desc)}</span>`;
        div.onmousedown = (e) => { e.preventDefault(); applySlashAcChoice(inputEl, i); };
        box.appendChild(div);
    });
    box.style.display = 'flex';
}

function applySlashAcChoice(inputEl, idx) {
    const chosen = acItems[idx]; if (!chosen) return;
    inputEl.value = chosen.apply();
    inputEl.focus();
    handleSlashAutocomplete(inputEl);
}

// ==========================================================
// 10. MEMORY VAULT, PERSONAS, TUTORIAL, TELEMETRY + 3 CHARTS & VISUAL ADMIN HUB
// ==========================================================
function openProfileMemoryModal() { if (isPinLocked) { openPinGate(pinGateMode); return; } toggleMobileSidebar(false); document.getElementById('profileMemoryModal').style.display = "flex"; loadUserProfileAndMemory(); }
function closeProfileMemoryModal() { document.getElementById('profileMemoryModal').style.display = "none"; }
async function loadUserProfileAndMemory() {
    const localKey = `kiza_mem_vault_${currentDBUser}`;
    const cached = safeGetJSON(localKey, { age: "", bio: "", memory_notes: "" });
    if (document.getElementById('profAgeInput')) document.getElementById('profAgeInput').value = cached.age || "";
    if (document.getElementById('profBioInput')) document.getElementById('profBioInput').value = cached.bio || "";
    if (document.getElementById('profMemoryInput')) document.getElementById('profMemoryInput').value = cached.memory_notes || "";
    if (!currentUser || currentUser === "Guest") return;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/profile`)).json();
        if (data.success && data.profile) {
            if (document.getElementById('profAgeInput')) document.getElementById('profAgeInput').value = data.profile.age || "";
            if (document.getElementById('profBioInput')) document.getElementById('profBioInput').value = data.profile.bio || "";
            if (document.getElementById('profMemoryInput')) document.getElementById('profMemoryInput').value = data.profile.memory_notes || "";
            safeSetItem(localKey, JSON.stringify(data.profile));
        }
    } catch (e) {}
}
async function saveUserProfileAndMemory() {
    const payload = {
        age: (document.getElementById('profAgeInput')?.value || "").trim(),
        bio: (document.getElementById('profBioInput')?.value || "").trim(),
        memory_notes: (document.getElementById('profMemoryInput')?.value || "").trim()
    };
    safeSetItem(`kiza_mem_vault_${currentDBUser}`, JSON.stringify(payload));
    try {
        const data = await (await fetch(`${SERVER_URL}/api/profile`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })).json();
        closeProfileMemoryModal();
        showNotification("Memory Vault Saved", data.message || "Encrypted & saved!", false, { skipStore: true });
    } catch (e) { closeProfileMemoryModal(); }
}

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

function openTutorialPromptModal() { toggleMobileSidebar(false); document.getElementById('tutorialPromptModal').style.display = "flex"; }
function closeTutorialPromptModal() { document.getElementById('tutorialPromptModal').style.display = "none"; }
function openInteractiveTutorialGuidePDF() {
    closeTutorialPromptModal();
    const logBox = document.getElementById('actionLog');
    const card = document.createElement('div');
    card.style.cssText = "background:var(--card-bg); border:1.5px solid var(--accent-primary); border-radius:14px; padding:14px; margin-top:6px; white-space:normal;";
    card.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;"><div><b>📘 KIZA Official User Guide (tutorial.pdf)</b></div><div style="display:flex; gap:6px;"><a href="tutorial.pdf" target="_blank" rel="noopener" class="chip-btn" style="width:auto; padding:6px 12px; font-size:11px; text-decoration:none;">📖 Open</a><a href="tutorial.pdf" download="KIZA_Guide.pdf" class="send-btn" style="padding:6px 13px; font-size:11px; text-decoration:none;">⬇️ Download</a></div></div><iframe src="tutorial.pdf#toolbar=0" style="width:100%; height:420px; border:1px solid var(--card-border); border-radius:10px; background:#0f172a;"></iframe>`;
    logBox.appendChild(card); logBox.scrollTop = logBox.scrollHeight;
}

// Telemetry + 3 Live Chart.js Charts
let telemetryCharts = { hourly: null, latency: null, commands: null };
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

        if (typeof Chart !== "undefined" && data.charts) {
            const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent-primary").trim() || "#10b981";
            const accent2 = getComputedStyle(document.documentElement).getPropertyValue("--accent-secondary").trim() || "#34d399";
            const opts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: "#94a3b8", font: { size: 9 } } }, y: { ticks: { color: "#94a3b8", font: { size: 9 } }, beginAtZero: true } } };
            const mount = (k, id, type, labels, values, bg) => {
                if (telemetryCharts[k]) telemetryCharts[k].destroy();
                const ctx = document.getElementById(id)?.getContext("2d"); if (!ctx) return;
                telemetryCharts[k] = new Chart(ctx, { type, data: { labels, datasets: [{ data: values, borderColor: accent, backgroundColor: bg, borderWidth: 2, tension: 0.35, fill: type === "line" }] }, options: opts });
            };
            mount("hourly", "telemetryHourlyChart", "bar", data.charts.hourly_labels, data.charts.hourly_values, accent);
            mount("latency", "telemetryLatencyChart", "line", data.charts.latency_labels, data.charts.latency_values, "rgba(16,185,129,0.18)");
            mount("commands", "telemetryCommandsChart", "bar", data.charts.command_labels, data.charts.command_values, accent2);
        }
    } catch (e) {}
}

// Visual Admin Command Dashboard (Ranks 1–3)
let activeAdminTab = "users", adminUsersList = [];
function openAdminDashboardModal() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    toggleMobileSidebar(false);
    document.getElementById("adminDashboardModal").style.display = "flex";
    switchAdminTab(activeAdminTab || "users");
}
function closeAdminDashboardModal() { document.getElementById("adminDashboardModal").style.display = "none"; }
function switchAdminTab(tab) {
    activeAdminTab = tab;
    ["users", "bans", "ratelimits", "logs"].forEach(t => {
        const cap = t.charAt(0).toUpperCase() + t.slice(1);
        document.getElementById(`adminTabBtn${cap}`)?.classList.toggle("active", t === tab);
        const pane = document.getElementById(`adminTab${cap}`);
        if (pane) pane.style.display = t === tab ? "flex" : "none";
    });
    refreshActiveAdminTab();
}
async function refreshActiveAdminTab() {
    if (activeAdminTab === "users") {
        adminUsersList = await fetchOperativesList();
        renderAdminUsersTable();
    } else if (activeAdminTab === "bans" || activeAdminTab === "logs") {
        await loadAdminSecurityTabs();
    } else if (activeAdminTab === "ratelimits") {
        await loadAdminRateLimitsTab();
    }
}
function renderAdminUsersTable() {
    const box = document.getElementById("adminUsersContainer"); if (!box) return;
    const q = (document.getElementById("adminUserSearchInput")?.value || "").trim().toLowerCase();
    const rows = adminUsersList.filter(u => !q || (u.email || "").toLowerCase().includes(q) || u.display.toLowerCase().includes(q) || u.role.toLowerCase().includes(q));
    box.innerHTML = rows.length ? "" : `<div style="text-align:center; padding:12px; color:var(--text-muted);">No matching users.</div>`;
    rows.forEach(u => {
        const isMaster = u.rank_num === 1;
        const tid = u.email || u.username;
        const rKey = u.role.includes("OWNER") ? "owner" : (u.role.includes("MOD") ? "mod" : (u.role.includes("ADMIN") ? "admin" : "user"));
        const div = document.createElement("div"); div.className = "notif-item";
        div.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <div><b>${escapeHtml(u.display)}</b> <span class="notif-tag">Rank ${u.rank_num} • ${escapeHtml(u.role)}</span> ${u.is_banned ? `<span style="color:var(--danger); font-size:10px; font-weight:700;">BANNED</span>` : ''}<div style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(tid)}</div></div>
            ${isMaster ? `<span style="font-size:11px; color:var(--accent-primary); font-weight:700;">👑 Protected</span>` : `<div style="display:flex; gap:5px; align-items:center;">
                <select style="width:auto; padding:4px 7px; font-size:10.5px;" onchange="adminInlineChangeRole('${escapeHtml(tid)}', this.value)">
                    <option value="owner" ${rKey === "owner" ? "selected" : ""}>Owner</option><option value="mod" ${rKey === "mod" ? "selected" : ""}>Mod</option><option value="admin" ${rKey === "admin" ? "selected" : ""}>Admin</option><option value="user" ${rKey === "user" ? "selected" : ""}>User</option>
                </select>
                ${u.is_banned ? `<button type="button" class="chip-btn" style="width:auto;" onclick="adminUnbanTarget('${escapeHtml(tid)}')">🔓 Unban</button>` : `<button type="button" class="chip-btn" style="width:auto; color:var(--warning);" onclick="adminQuickBanUser('${escapeHtml(tid)}')">🚫 Ban 1h</button>`}
                <button type="button" class="chip-btn" style="width:auto; color:var(--danger);" onclick="adminPurgeUserFromDashboard('${escapeHtml(tid)}')">🗑️</button>
            </div>`}
        </div>`;
        box.appendChild(div);
    });
}
async function adminInlineChangeRole(target_user, role) {
    const d = await fetchJsonWithTimeout(`${SERVER_URL}/api/admin/set_role`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target_user, role }) }, 15000);
    showNotification(d.success ? "Role Updated" : "Denied", d.message || "", !d.success, { skipStore: true });
    refreshActiveAdminTab();
}
async function adminQuickBanUser(target) {
    const d = await fetchJsonWithTimeout(`${SERVER_URL}/api/admin/ban`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target, ban_type: "user", duration: "1h", reason: "Admin Dashboard Ban" }) }, 15000);
    showNotification(d.success ? "Banned" : "Denied", d.message || "", !d.success, { skipStore: true });
    refreshActiveAdminTab();
}
async function submitAdminQuickBan() {
    const target = (document.getElementById("adminQuickBanTarget")?.value || "").trim();
    if (!target) return;
    const d = await fetchJsonWithTimeout(`${SERVER_URL}/api/admin/ban`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target, ban_type: document.getElementById("adminQuickBanType").value, duration: document.getElementById("adminQuickBanDuration").value, reason: (document.getElementById("adminQuickBanReason").value || "Admin Ban").trim() })
    }, 15000);
    showNotification(d.success ? "Ban Applied" : "Failed", d.message || "", !d.success, { skipStore: true });
    document.getElementById("adminQuickBanTarget").value = "";
    loadAdminSecurityTabs();
}
async function adminUnbanTarget(target) {
    const d = await fetchJsonWithTimeout(`${SERVER_URL}/api/admin/unban`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target }) }, 15000);
    showNotification(d.success ? "Unbanned" : "Failed", d.message || "", !d.success, { skipStore: true });
    refreshActiveAdminTab();
}
async function adminPurgeUserFromDashboard(target_user) {
    const purge_pin = prompt(`Enter Master Owner Purge PIN to permanently delete "${target_user}":`);
    if (!purge_pin) return;
    const d = await fetchJsonWithTimeout(`${SERVER_URL}/api/admin/purge_user`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target_user, purge_pin: purge_pin.trim() }) }, 15000);
    showNotification(d.success ? "Purged" : "Denied", d.message || "", !d.success, { skipStore: true });
    refreshActiveAdminTab();
}
async function loadAdminSecurityTabs() {
    try {
        const d = await (await fetch(`${SERVER_URL}/api/security/logs`)).json();
        if (!d.success) return;
        const bansBox = document.getElementById("adminBansContainer");
        if (bansBox) {
            const bans = d.banned_ips || [];
            bansBox.innerHTML = bans.length ? "" : `<div style="text-align:center; padding:12px; color:var(--text-muted);">No active bans.</div>`;
            bans.forEach(b => {
                const div = document.createElement("div"); div.className = "notif-item";
                div.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center;"><span><b>${escapeHtml(b.ip)}</b> • ${escapeHtml(b.location)} (${Math.max(1, Math.round((b.remaining_seconds || 0) / 60))}m)</span><button type="button" class="chip-btn" style="width:auto;" onclick="adminUnbanTarget('${escapeHtml(b.ip)}')">🔓 Unban</button></div>`;
                bansBox.appendChild(div);
            });
        }
        const logsBox = document.getElementById("adminLogsContainer");
        const clrBtn = document.getElementById("adminClearLogsBtn");
        if (clrBtn) clrBtn.style.display = d.can_delete ? "inline-flex" : "none";
        if (logsBox) {
            const logs = d.logs || [];
            logsBox.innerHTML = logs.length ? "" : `<div style="text-align:center; padding:12px; color:var(--text-muted);">No incidents logged.</div>`;
            logs.forEach(l => {
                const div = document.createElement("div"); div.className = "notif-item";
                div.innerHTML = `<div class="notif-header"><b style="color:var(--danger);">${escapeHtml(l.event_type)}</b><span style="font-size:10px; color:var(--text-muted);">${escapeHtml(l.timestamp)}</span></div><div style="font-size:11.5px;">${escapeHtml(l.username)} • IP: ${escapeHtml(l.ip_address)}</div><div style="font-size:11px; color:var(--text-muted);">${escapeHtml(l.details)}</div>`;
                logsBox.appendChild(div);
            });
        }
    } catch (e) {}
}
async function adminClearAllSecurityLogs() {
    if (!confirm("Clear all security logs?")) return;
    await fetch(`${SERVER_URL}/api/security/logs`, { method: "DELETE" });
    loadAdminSecurityTabs();
}
async function loadAdminRateLimitsTab() {
    const box = document.getElementById("adminRateLimitsContainer"); if (!box) return;
    try {
        const d = await (await fetch(`${SERVER_URL}/api/admin/rate_limits`)).json();
        const rows = d.rate_limits || [];
        box.innerHTML = rows.length ? "" : `<div style="text-align:center; padding:12px; color:var(--text-muted);">No active request buckets.</div>`;
        rows.forEach(r => {
            const pct = Math.min(100, Math.round((r.requests_last_min / (r.limit || 120)) * 100));
            const div = document.createElement("div"); div.className = "notif-item";
            div.innerHTML = `<div style="display:flex; justify-content:space-between; font-size:11.5px;"><b>${escapeHtml(r.ip)} ${r.whitelisted ? "🛡️" : ""}</b><span>${r.requests_last_min}/${r.limit} req/min</span></div><div style="height:6px; border-radius:99px; background:var(--card-border); overflow:hidden;"><div style="height:100%; width:${pct}%; background:${pct > 80 ? 'var(--danger)' : 'var(--accent-primary)'};"></div></div>`;
            box.appendChild(div);
        });
    } catch (e) {}
}
async function adminResetRateLimits() {
    const d = await fetchJsonWithTimeout(`${SERVER_URL}/api/admin/rate_limits/reset`, { method: "POST" }, 12000);
    showNotification("Rate Limits", d.message || "Cleared.", !d.success, { skipStore: true });
    loadAdminRateLimitsTab();
}

// ==========================================================
// 11. NOTIFICATIONS, TASKS, THREATS, BROADCAST, AUTO-UPDATES, RANKS & ARCHIVES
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
async function syncReadNotificationsToServer(ids, markAllRead = false) {
    if (currentUser === "Guest") return;
    try { await fetch(`${SERVER_URL}/api/notifications/read`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notif_ids: ids || [], mark_all_read: markAllRead }) }); } catch (e) {}
}
function reconcileNotificationsFromServer({ dismissedIds = [], readIds = [], clearAll = false, activeAlerts = null, authoritative = false } = {}) {
    if (!currentDBUser || currentDBUser === "guest") return;
    const dismissedSet = new Set((dismissedIds || []).map(String));
    const readSet = new Set((readIds || []).map(String));
    dismissedSet.forEach(id => markAlertIdAsSeen(id, currentDBUser));

    let list = clearAll ? [] : getUserNotifications(currentDBUser);
    if (dismissedSet.size) {
        list = list.filter(n => !dismissedSet.has(String(n.id)));
    }
    if (authoritative && Array.isArray(activeAlerts)) {
        const activeIdSet = new Set(activeAlerts.map(a => getAlertUniqueId(a)).filter(Boolean));
        // Prune any server notification already dismissed on another device
        list = list.filter(n => !String(n.id || "").startsWith("srv_notif_") || activeIdSet.has(String(n.id)));
        // Ensure active undismissed server alerts exist locally with synced read state
        const existingIds = new Set(list.map(n => String(n.id)));
        activeAlerts.forEach(alert => {
            const uid = getAlertUniqueId(alert);
            if (!uid || dismissedSet.has(uid) || existingIds.has(uid)) return;
            if ((alert.target === "owner" || alert.category === "security_owner") && currentRankNum > 2) return;
            const isRead = readSet.has(uid);
            markAlertIdAsSeen(uid, currentDBUser);
            list.push({
                id: uid,
                category: alert.category || "broadcast",
                title: stripSlashesFromText(alert.title || "Notification"),
                message: stripSlashesFromText(alert.message || ""),
                createdAt: alert.timestamp || Date.now(),
                read: isRead,
                readAt: isRead ? Date.now() : null
            });
            existingIds.add(uid);
        });
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    if (readSet.size) {
        list.forEach(n => {
            if (readSet.has(String(n.id)) && !n.read) {
                n.read = true;
                n.readAt = n.readAt || Date.now();
            }
        });
    }
    saveUserNotifications(list.slice(0, 120), currentDBUser);
    if (document.getElementById('notifCenterModal')?.style.display === 'flex') renderNotificationCentre();
}
async function refreshNotificationsFromServer() {
    if (!currentUser || currentUser === "Guest") return;
    try {
        const d = await (await fetch(`${SERVER_URL}/api/notifications`)).json();
        if (d.success) {
            reconcileNotificationsFromServer({
                dismissedIds: d.dismissed_ids || [],
                readIds: d.read_ids || [],
                activeAlerts: d.notifications || [],
                authoritative: Boolean(d.authoritative_sync)
            });
        }
    } catch (e) {}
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
    if (document.getElementById('notifCenterModal')?.style.display === 'flex' && targetDBUser === currentDBUser) renderNotificationCentre();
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
function openNotifCenter() { if (isPinLocked) { openPinGate(pinGateMode); return; } toggleMobileSidebar(false); document.getElementById('notifCenterModal').style.display = "flex"; document.getElementById('notifModalUserLabel').innerText = `${cleanDisplayNameOnly(currentUser)} (Rank ${currentRankNum})`; renderNotificationCentre(); refreshNotificationsFromServer(); }
function closeNotifCenter() { document.getElementById('notifCenterModal').style.display = "none"; }
function setNotifFilter(f) { currentNotifFilter = f; ['All', 'Unread', 'Lockdown', 'Error'].forEach(t => document.getElementById(`notifTab${t}`).classList.toggle('active', f === t.toLowerCase())); renderNotificationCentre(); }
function markNotificationRead(id) { let l = getUserNotifications(currentDBUser), it = l.find(n => n.id === id); if (it && !it.read) { it.read = true; it.readAt = Date.now(); markAlertIdAsSeen(id, currentDBUser); saveUserNotifications(l, currentDBUser); syncReadNotificationsToServer([id], false); renderNotificationCentre(); } }
function markAllNotificationsRead() { let l = getUserNotifications(currentDBUser), rids = l.map(n => n.id); l.forEach(n => { markAlertIdAsSeen(n.id, currentDBUser); if (!n.read) { n.read = true; n.readAt = Date.now(); } }); saveUserNotifications(l, currentDBUser); syncReadNotificationsToServer(rids, true); renderNotificationCentre(); }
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
function addSmartReminder(title, targetTimeMs) { localSmartReminders.unshift({ id: "rem_" + Date.now(), title: title || "KIZA Reminder", targetTimeMs, triggered: false }); saveSmartReminders(); renderActiveRemindersList(); }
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
                    rank_num: u.rank_num || computeRankNumber(u.role, u.username),
                    is_banned: Boolean(u.is_banned),
                    ban_remaining: Number(u.ban_remaining || 0)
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
    const assignee = document.getElementById('missionAssigneeSelect').value || "all", title = document.getElementById('missionTitleInput').value.trim();
    if (!title) return;
    try { if ((await (await fetch(`${SERVER_URL}/api/missions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assignee, title }) })).json()).success) { document.getElementById('missionTitleInput').value = ""; await fetchAndRenderMissions(); } } catch (e) {}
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
function exportSecurityReportCSV() {
    if (!cachedThreatLogs.length) return;
    const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["Timestamp", "Event", "Username", "IP", "Details"].join(","), ...cachedThreatLogs.map(l => [l.timestamp, l.event_type, l.username, l.ip_address, l.details].map(esc).join(","))];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" })); a.download = `KIZA_Threats_${Date.now()}.csv`; a.click();
}
function exportSecurityReportTXT() {
    if (!cachedThreatLogs.length) return;
    const txt = cachedThreatLogs.map(l => `[${l.timestamp}] ${l.event_type} | ${l.username} | ${l.ip_address} | ${l.details}`).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" })); a.download = `KIZA_Threats_${Date.now()}.txt`; a.click();
}
function exportSecurityReportPDF() {
    if (!cachedThreatLogs.length || !window.jspdf?.jsPDF) { exportSecurityReportTXT(); return; }
    const pdf = new window.jspdf.jsPDF({ unit: "pt", format: "a4" });
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(14); pdf.text("KIZA Security Threat Report", 40, 42);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5);
    let y = 68;
    cachedThreatLogs.slice(0, 45).forEach(l => {
        if (y > 780) { pdf.addPage(); y = 44; }
        pdf.text(`[${l.timestamp}] ${l.event_type} (${l.username} / ${l.ip_address})`, 40, y); y += 13;
        pdf.text(String(l.details || "").slice(0, 92), 48, y); y += 17;
    });
    pdf.save(`KIZA_Threats_${Date.now()}.pdf`);
}

// Broadcast, Auto-Only Updates, Rank, Purge & Archives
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
    cachedOperatives.forEach(u => { const d = cleanDisplayNameOnly(u.display); if (!q || d.toLowerCase().includes(q) || (u.email || u.username).toLowerCase().includes(q)) { let o = document.createElement('option'); o.value = u.email || u.username; o.innerText = `👤 ${d}`; sel.appendChild(o); } });
}
function filterBroadcastTargets() { renderBroadcastTargetsDropdown(document.getElementById('broadcastSearchInput').value); }
function closeBroadcastModal() { document.getElementById('broadcastModal').style.display = "none"; }
function submitBroadcastModal() { const t = document.getElementById('broadcastTargetSelect').value || "all", m = document.getElementById('broadcastMsgInput').value.trim(); if (!m) return; closeBroadcastModal(); document.getElementById('textInput').value = `/notify ${t} ${m}`; submitCommand(); }

async function openUpdatesModal() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    toggleMobileSidebar(false);
    document.getElementById('updatesModal').style.display = "flex";
    await fetchAndRenderUpdates();
}
function closeUpdatesModal() { document.getElementById('updatesModal').style.display = "none"; }
async function fetchAndRenderUpdates() {
    const c = document.getElementById('updatesListContainer');
    c.innerHTML = `<div style="text-align:center; padding:16px; color:var(--text-muted);">Loading automatic release history...</div>`;
    try {
        const d = await (await window.__kizaRawFetch(`${SERVER_URL}/api/updates`)).json();
        markWhatsNewSeen(d.current_version || KIZA_CLIENT_VERSION);
        const list = d.updates || [];
        c.innerHTML = list.length ? "" : `<div style="text-align:center; color:var(--text-muted);">No updates found.</div>`;
        list.forEach(u => {
            const div = document.createElement('div'); div.className = "update-card";
            div.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center;"><span style="font-weight:700; font-size:12.5px; color:var(--accent-primary);">[${escapeHtml(u.version || 'AUTO')}] ${escapeHtml(u.title)}</span><span style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(u.date || 'AUTO')}</span></div><div style="font-size:12.5px;">${escapeHtml(u.description)}</div><div style="font-size:10.5px; color:var(--text-muted);">Published automatically by ${escapeHtml(u.author || 'KIZA Auto-Release')}</div>`;
            c.appendChild(div);
        });
    } catch (e) { c.innerHTML = `<div style="color:var(--danger); text-align:center;">Offline.</div>`; }
}

async function openRankModal() { if (isPinLocked) { openPinGate(pinGateMode); return; } toggleMobileSidebar(false); document.getElementById('rankModal').style.display = "flex"; document.getElementById('rankSearchInput').value = ""; await fetchOperativesList(); renderRankOperativesDropdown(""); }
function renderRankOperativesDropdown(f) {
    const sel = document.getElementById('rankSearchSelect'), q = (f || "").toLowerCase().trim();
    sel.innerHTML = '<option value="">-- Select User --</option>';
    cachedOperatives.filter(u => u.rank_num > 1 && (u.display.toLowerCase().includes(q) || (u.email || u.username).toLowerCase().includes(q))).forEach(u => { let o = document.createElement('option'); o.value = u.email || u.username; o.innerText = `${cleanDisplayNameOnly(u.display)} (${u.email || u.username})`; sel.appendChild(o); });
}
function filterRankOperatives() { renderRankOperativesDropdown(document.getElementById('rankSearchInput').value); }
function closeRankModal() { document.getElementById('rankModal').style.display = "none"; }
function submitRankAssignment() { let t = document.getElementById('rankSearchSelect').value || document.getElementById('rankSearchInput').value.trim(); if (!t) return; closeRankModal(); document.getElementById('textInput').value = `/giverank ${t} ${document.getElementById('rankSelectDropdown').value}`; submitCommand(); }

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
    cachedOperatives.filter(u => u.rank_num > 1 && u.username.toLowerCase() !== currentDBUser.toLowerCase() && (isM || (u.rank_num || 5) > 4) && (!q || u.display.toLowerCase().includes(q) || (u.email || u.username).toLowerCase().includes(q))).forEach(u => {
        let o = document.createElement('option'); o.value = u.email || u.username; o.innerText = `👤 ${cleanDisplayNameOnly(u.display)} (${u.email || u.username}) [Rank ${u.rank_num || 5}]`; sel.appendChild(o);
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
    selectedLogTarget = currentDBUser;
    if (currentRankNum <= 4) { adminControls.style.display = "flex"; await fetchOperativesList(); renderArchiveOperativesDropdown(""); opSelect.value = currentDBUser; }
    else adminControls.style.display = "none";
    fetchLogSessions();
}
function renderArchiveOperativesDropdown(f) {
    const sel = document.getElementById('logOperativeSelect'), q = (f || "").toLowerCase().trim(); sel.innerHTML = '';
    [{ display: `${cleanDisplayNameOnly(currentUser)} (You)`, username: currentDBUser }, ...cachedOperatives.filter(u => u.username.toLowerCase() !== currentDBUser.toLowerCase())]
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
    try { if ((await (await fetch(`${SERVER_URL}/api/history/clear`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user: selectedLogTarget || currentUser, session_id: sid, permanent: false }) })).json()).success) { await fetchLogSessions(); refreshSidebarChatSessions(); } } catch (e) {}
}
function resumeArchive() { const sid = document.getElementById('logSessionSelect').value; if (!sid) return; closeLogsModal(); loadSessionDirectlyFromSidebar(sid); }

function exportArchiveTXT() {
    if (!currentArchiveExportData.length) return;
    const txt = currentArchiveExportData.map(r => `[${r.time}] ${r.sender}: ${r.message}`).join("\n\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" })); a.download = `KIZA_Chat_${Date.now()}.txt`; a.click();
}
function exportArchivePDF() {
    if (!currentArchiveExportData.length || !window.jspdf?.jsPDF) { exportArchiveTXT(); return; }
    const pdf = new window.jspdf.jsPDF({ unit: "pt", format: "a4" });
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(14); pdf.text("KIZA Chat Transcript", 40, 42);
    let y = 66;
    currentArchiveExportData.forEach(r => {
        const lines = pdf.splitTextToSize(`[${r.time}] ${r.sender}: ${r.message}`, 510);
        if (y + lines.length * 13 > 780) { pdf.addPage(); y = 44; }
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5);
        pdf.text(lines, 40, y); y += lines.length * 13 + 8;
    });
    pdf.save(`KIZA_Chat_${Date.now()}.pdf`);
}
function exportCurrentActiveChatTXT() {
    const txt = document.getElementById("actionLog")?.innerText || "";
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain" })); a.download = `KIZA_Active_Chat_${Date.now()}.txt`; a.click();
}
function exportCurrentActiveChatPDF() {
    const txt = document.getElementById("actionLog")?.innerText || "";
    if (!window.jspdf?.jsPDF) { exportCurrentActiveChatTXT(); return; }
    const pdf = new window.jspdf.jsPDF({ unit: "pt", format: "a4" });
    const lines = pdf.splitTextToSize(txt, 510);
    let y = 48;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
    lines.forEach(ln => { if (y > 780) { pdf.addPage(); y = 48; } pdf.text(ln, 42, y); y += 14; });
    pdf.save(`KIZA_Active_Chat_${Date.now()}.pdf`);
}

// ==========================================================
// 12. FIRST-FRAME AUTHENTICATED WEBSOCKET & LIVE CALL MINUTES
// ==========================================================
function handleServerStatusPayload(data) {
    if (!data) return;
    if (data.type === "pong" && wsLastPingSent > 0) {
        const p = document.getElementById('pingHudPill');
        if (p) p.innerText = `⚡ ${Math.max(12, Math.round(performance.now() - wsLastPingSent))}ms`;
        return;
    }
    if (data.type === "notif_sync") {
        reconcileNotificationsFromServer({
            dismissedIds: data.dismissed_ids || [],
            readIds: data.read_ids || [],
            clearAll: Boolean(data.clear_all),
            authoritative: false
        });
        return;
    }
    if (data.type === "announcement") {
        if (data.announcement) sessionStorage.removeItem("kiza_dismissed_notice_id");
        renderTopNoticeBar(data.announcement || null);
        return;
    }
    if ("announcement" in data) renderTopNoticeBar(data.announcement || null);
    if (data.version) checkWhatsNewVersionBadge(data.version);
    if (data.ip_banned) { forceLogout(); showNotification("Global IP Ban", data.reason || "IP banned.", true, { skipStore: true }); return; }
    if (data.revoked_device_id && data.revoked_device_id === CURRENT_DEVICE_ID) { forceLogout(); showNotification("Device Signed Out", "Session revoked.", true, { skipStore: true }); return; }

    const withinGrace = (Date.now() - lastLoginTimestamp) < 12000;
    if (data.force_logout_token_version && !withinGrace && data.force_logout_token_version > currentTokenVersion) { forceLogout(); showNotification("Signed Out", data.reason || "Signed out remotely.", true, { skipStore: true }); return; }
    if (data.token_version) {
        if (withinGrace || data.token_version < currentTokenVersion) { currentTokenVersion = data.token_version; safeSetItem(getTokenVerStorageKey(currentDBUser), String(currentTokenVersion)); }
        else if (data.token_version > currentTokenVersion) { forceLogout(); return; }
    }
    if (data.next_alert_idx !== undefined) { alertIndex = data.next_alert_idx; safeSetItem(getAlertIdxStorageKey(currentDBUser), String(alertIndex)); }
    if (data.role && data.role !== "LOCKED" && formatCleanRole(data.role, currentDBUser) !== currentRole) applyRoleUI(data.role);
    if (data.authoritative_sync || Array.isArray(data.dismissed_ids) || Array.isArray(data.read_ids)) {
        reconcileNotificationsFromServer({
            dismissedIds: data.dismissed_ids || [],
            readIds: data.read_ids || [],
            activeAlerts: data.authoritative_sync ? (data.new_alerts || []) : null,
            authoritative: Boolean(data.authoritative_sync)
        });
    }
    if (!data.authoritative_sync && data.new_alerts?.length) {
        const dismissedSet = new Set((data.dismissed_ids || []).map(String));
        data.new_alerts.forEach(alert => {
            const uid = getAlertUniqueId(alert);
            if (dismissedSet.has(uid) || hasUserSeenOrDeletedAlert(uid, currentDBUser)) return;
            if ((alert.target === "owner" || alert.category === "security_owner") && currentRankNum > 2) return;
            const cat = alert.category || "broadcast";
            showNotification(alert.title, alert.message, cat === "lockdown" || cat === "security_owner", { category: cat, serverId: uid, timestamp: alert.timestamp });
        });
    }
    if (data.lockdown && currentRankNum > 4 && !isMasterOwnerUser(currentDBUser)) { forceLogout(); showNotification("System Lockdown", data.reason || "Lockdown active.", true, { skipStore: true }); }
}

function initWebSocket() {
    if (currentUser === "Guest" || !currentSessionSig) return;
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
            if (ev.code !== 1008 && currentUser !== "Guest" && currentSessionSig) setTimeout(initWebSocket, 5000);
        };
        ws.onerror = () => { wsConnected = false; };
    } catch (e) { wsConnected = false; }
}

function checkAndRenderLiveCallMinutes() {
    try {
        const raw = localStorage.getItem('kiza_last_call_minutes');
        if (!raw) return;
        localStorage.removeItem('kiza_last_call_minutes');
        const minObj = JSON.parse(raw); if (!minObj) return;
        const logBox = document.getElementById('actionLog'); if (!logBox) return;
        const topicsHtml = minObj.topics?.length ? minObj.topics.map(t => `<div style="font-size:12px;">• ${escapeHtml(t)}</div>`).join('') : `<div style="font-size:12px; color:var(--text-muted);">• Voice & vision session</div>`;
        const decHtml = minObj.decisions?.length ? minObj.decisions.map(d => `<div style="font-size:12px;">✓ ${escapeHtml(d)}</div>`).join('') : `<div style="font-size:12px; color:var(--text-muted);">✓ Completed</div>`;
        const card = document.createElement('div'); card.className = "call-minutes-card";
        card.innerHTML = `<div style="font-weight:800; font-size:13px; color:var(--success); margin-bottom:8px;">📞 LIVE CALL MINUTES • Duration: ${escapeHtml(minObj.duration || '00:00')} (${escapeHtml(minObj.timestamp || '')})</div><div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px,1fr)); gap:10px;"><div><b style="font-size:10.5px; color:var(--accent-primary);">TOPICS</b>${topicsHtml}</div><div><b style="font-size:10.5px; color:var(--success);">SUMMARY</b>${decHtml}</div></div>`;
        logBox.appendChild(card); logBox.scrollTop = logBox.scrollHeight;
    } catch (e) {}
}

// ==========================================================
// 13. CHAT FEED & TRUE TOKEN-BY-TOKEN NATIVE SSE STREAMING ENGINE
// ==========================================================
function logAction(message) {
    const logBox = document.getElementById('actionLog');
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
    } else { div.innerText = `> ${cleanText}`; }
    logBox.appendChild(div);
    logBox.scrollTop = logBox.scrollHeight;
}

function setSendButtonToStopMode(isProcessing) {
    const btn = document.getElementById('mainSendBtn'); if (!btn) return;
    btn.classList.toggle('stop-mode', isProcessing);
    btn.innerHTML = isProcessing ? "⏹ Stop" : "Send";
}
function handleSendOrStop() { if (isCurrentSessionStreaming()) stopActiveKizaResponse(); else submitCommand(); }
function stopActiveKizaResponse() {
    const st = activeSessionStreams.get(currentSessionId);
    if (st && st.controller) { try { st.controller.abort(); } catch (e) {} }
    activeSessionStreams.delete(currentSessionId);
    if (currentAudio) { try { currentAudio.pause(); currentAudio = null; } catch (e) {} }
    if (window.speechSynthesis) try { window.speechSynthesis.cancel(); } catch (e) {}
    isKizaSpeaking = false;
    syncCurrentSessionHeaderAndControls();
    renderSidebarSessionsGrouped();
}

function launchLiveCallMode() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    const persona = document.getElementById('personaSelect')?.value || "helpful";
    window.location.href = `live.html?user=${encodeURIComponent(currentUser)}&persona=${encodeURIComponent(persona)}`;
}
function askTodaysNewsForMyCountry() { document.getElementById('textInput').value = "What's the news today?"; submitCommand(); }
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

async function executeZeroTrustConfirmedCommand(cmdStr) {
    await runStreamingChatTurn(cmdStr, { humanConfirmed: true });
}

async function submitCommand() {
    if (isPinLocked) { openPinGate(pinGateMode); return; }
    const inputField = document.getElementById('textInput');
    let rawText = inputField.value.trim();
    const autoBox = document.getElementById('slashAutocomplete');
    if (autoBox) autoBox.style.display = "none";

    if (!rawText && attachedFilesQueue.length) rawText = `Analyze and cross-reference these attached files: ${attachedFilesQueue.map(f => f.name).join(", ")}`;
    if (!rawText || isCurrentSessionStreaming()) return;

    if ((rawText.toLowerCase() === "/purge" || rawText.toLowerCase().startsWith("/purge ")) && !rawText.includes("|") && !/\d{4,8}$/.test(rawText.trim())) {
        const possibleTarget = rawText.slice(6).trim();
        inputField.value = "";
        await openPurgeModal();
        if (possibleTarget && possibleTarget.toLowerCase() !== "all") { document.getElementById('purgeSearchInput').value = possibleTarget; filterPurgeUsersDropdown(); }
        return;
    }

    inputField.value = "";
    if (isScanningAttachment && attachmentScanPromise) {
        document.getElementById('uiStatus').innerText = "Scanning attached files...";
        try { await attachmentScanPromise; } catch (e) {}
    }

    const intent = processNaturalVoiceIntent(rawText);
    if (intent.handledLocally) return;

    let displayPrompt = rawText.toLowerCase().startsWith("/purge ") ? rawText.split("|")[0].trim() + " [PIN]" : rawText;
    let fullCommand = intent.mappedText;
    const workspaceBlock = buildMultiFileWorkspacePayload();
    const currentAttachedImg = attachedImageBase64;
    if (attachedFilesQueue.length) {
        displayPrompt = `[📎 ${attachedFilesQueue.map(f => f.name).join(", ")}] ${displayPrompt}`;
        if (workspaceBlock && !fullCommand.startsWith("/")) {
            lastUploadedDocumentContext = workspaceBlock;
            fullCommand += workspaceBlock;
        }
        clearAllAttachedFiles();
    } else if (lastUploadedDocumentContext && /(this pdf|this doc|this word|this excel|attached|same format|edit page)/i.test(rawText)) {
        fullCommand += lastUploadedDocumentContext;
    }

    if (!fullCommand.startsWith("/") && isLocationOrLocalWeatherQuery(rawText) && cachedLat !== null && cachedLon !== null) {
        fullCommand += `\n\n[LIVE USER GPS & REAL-TIME WEATHER TELEMETRY: (${cachedLat.toFixed(4)}, ${cachedLon.toFixed(4)}) | Location = ${cachedClientCityName || 'Current GPS'} | Weather = ${cachedClientWeatherSummary || 'Clear'}]`;
    }

    await runStreamingChatTurn(displayPrompt, { fullCommand, imageBase64: currentAttachedImg, isAttachedImage: Boolean(currentAttachedImg) });
}

async function runStreamingChatTurn(displayPrompt, opts = {}) {
    const targetSessionId = currentSessionId;
    if (activeSessionStreams.has(targetSessionId)) return;

    const controller = new AbortController();
    lastUserPromptSent = displayPrompt;

    if (!conversationBranches[targetSessionId]) conversationBranches[targetSessionId] = {};
    if (!activeBranchSelection[targetSessionId]) activeBranchSelection[targetSessionId] = {};
    const existingKeys = Object.keys(conversationBranches[targetSessionId]).map(Number);
    const turnIdx = (typeof opts.targetTurnIdx === "number")
        ? opts.targetTurnIdx
        : (existingKeys.length ? Math.max(...existingKeys) + 1 : 0);
    if (!conversationBranches[targetSessionId][turnIdx]) conversationBranches[targetSessionId][turnIdx] = [];

    const branchObj = {
        userText: displayPrompt,
        assistantText: "",
        isError: false,
        uId: null, aId: null,
        sources: [],
        memorySuggestion: null, memoryDismissed: false,
        imageBase64: null, imageTitle: "",
        videoFrames: null, videoTitle: "",
        videoBlobUrl: null, videoExt: "mp4",
        mediaMap: {}
    };
    conversationBranches[targetSessionId][turnIdx].push(branchObj);
    activeBranchSelection[targetSessionId][turnIdx] = conversationBranches[targetSessionId][turnIdx].length - 1;

    const existingSess = cachedSessionsList.find(x => x.id === targetSessionId);
    const cleanPreviewTitle = existingSess ? stripChatTitlePrefix(existingSess.raw_title || existingSess.title) : "New Chat";
    activeSessionStreams.set(targetSessionId, { controller, turnIdx, branchObj, title: cleanPreviewTitle });
    syncCurrentSessionHeaderAndControls();
    renderSidebarSessionsGrouped(); // Shows ⏳ immediately on this chat!
    renderConversationTurn(turnIdx, targetSessionId);

    const logBox = document.getElementById("actionLog");
    if (logBox && currentSessionId === targetSessionId) logBox.scrollTop = logBox.scrollHeight;

    let finalVisionFrame = opts.imageBase64 || null;
    if (!finalVisionFrame && isCameraActive && cameraReady && isVisualQuestion(displayPrompt)) {
        try {
            const video = document.getElementById('webcamVideo'), canvas = document.getElementById('faceCanvas');
            canvas.width = 640; canvas.height = 480; canvas.getContext('2d').drawImage(video, 0, 0, 640, 480);
            finalVisionFrame = canvas.toDataURL('image/jpeg', 0.75);
        } catch (e) {}
    }

    const sessCont = sessionMediaContinuityMap[targetSessionId] || lastSessionMediaContinuity || { type: null, imageBase64: null };
    const reqPayload = {
        command: opts.fullCommand || displayPrompt,
        image_base64: finalVisionFrame,
        is_attached_image: Boolean(opts.isAttachedImage || finalVisionFrame),
        continuity_type: sessCont.type || null,
        continuity_image_base64: sessCont.imageBase64 || null,
        personality: document.getElementById('personaSelect')?.value || "helpful",
        session_id: targetSessionId,
        human_confirmed: Boolean(opts.humanConfirmed),
        custom_gem_name: activeCustomGem ? activeCustomGem.name : null,
        custom_gem_prompt: activeCustomGem ? activeCustomGem.prompt : null,
        client_gps: cachedClientGPS,
        client_country_code: cachedClientCountryCode || null,
        client_country_name: cachedClientCountryName || null,
        speed_mode: userSettings.speedMode || "balanced",
        replace_from_msg_id: opts.replaceFromMsgId || null
    };

    let playedAudioFromStream = false;
    let lastPaintTs = 0;

    try {
        const response = await fetch(`${SERVER_URL}/api/chat/stream`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(reqPayload), signal: controller.signal
        });

        if (response.ok && response.body) {
            const reader = response.body.getReader(), decoder = new TextDecoder("utf-8");
            let buffer = "";
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const blocks = buffer.split("\n\n");
                buffer = blocks.pop() || "";
                for (const block of blocks) {
                    const line = block.trim();
                    if (!line.startsWith("data:")) continue;
                    let evt = null;
                    try { evt = JSON.parse(line.slice(5).trim()); } catch (e) { continue; }
                    if (!evt) continue;

                    const isVisible = (currentSessionId === targetSessionId);

                    if (evt.type === "session_title" && evt.title) {
                        const newTitle = stripChatTitlePrefix(evt.title);
                        const stRef = activeSessionStreams.get(targetSessionId);
                        if (stRef) stRef.title = newTitle;
                        const existingItem = cachedSessionsList.find(x => x.id === targetSessionId);
                        if (existingItem) {
                            existingItem.raw_title = newTitle;
                            existingItem.title = newTitle;
                        } else {
                            cachedSessionsList.unshift({ id: targetSessionId, raw_title: newTitle, title: newTitle });
                        }
                        renderSidebarSessionsGrouped();
                    } else if (evt.type === "plan" && Array.isArray(evt.steps) && evt.steps.length) {
                        if (isVisible) {
                            const planEl = document.getElementById(`turn_plan_${turnIdx}`);
                            if (planEl) {
                                planEl.innerHTML = `<details class="planner-dropdown" style="margin-bottom:6px;"><summary>🧭 KIZA Plan (${evt.steps.length} steps)</summary><div class="planner-steps-body">${evt.steps.map(s => `<div>✓ ${escapeHtml(s)}</div>`).join("")}</div></details>`;
                            }
                        }
                    } else if (evt.type === "sources" && Array.isArray(evt.sources)) {
                        branchObj.sources = evt.sources;
                        if (isVisible) renderTurnSources(turnIdx, evt.sources);
                    } else if (evt.type === "memory_suggestion" && evt.note) {
                        branchObj.memorySuggestion = evt.note;
                        if (isVisible) renderTurnMemoryChip(turnIdx, evt.note);
                    } else if (evt.type === "media_image" && evt.image_base64) {
                        branchObj.imageBase64 = evt.image_base64;
                        branchObj.imageTitle = evt.title || "Generated Image";
                        const cont = { type: "image", imageBase64: evt.image_base64, title: branchObj.imageTitle };
                        sessionMediaContinuityMap[targetSessionId] = cont;
                        if (isVisible) { lastSessionMediaContinuity = cont; renderTurnExtras(turnIdx, branchObj); }
                    } else if (evt.type === "media_video" && Array.isArray(evt.frames)) {
                        branchObj.videoFrames = evt.frames;
                        branchObj.videoTitle = evt.title || "Generated Video";
                        if (evt.frames.length) {
                            const cont = { type: "video", imageBase64: evt.frames[evt.frames.length - 1], title: branchObj.videoTitle };
                            sessionMediaContinuityMap[targetSessionId] = cont;
                            if (isVisible) lastSessionMediaContinuity = cont;
                        }
                        if (isVisible) renderTurnExtras(turnIdx, branchObj);
                    } else if (evt.type === "msg_ids") {
                        branchObj.uId = evt.user_msg_id || null;
                        branchObj.aId = evt.assistant_msg_id || null;
                    } else if (evt.type === "token") {
                        if (evt.is_error) branchObj.isError = true;
                        branchObj.assistantText += (evt.text || "");
                        const now = Date.now();
                        if (isVisible && now - lastPaintTs > 35) {
                            lastPaintTs = now;
                            const bodyEl = document.getElementById(`turn_body_${turnIdx}`);
                            if (bodyEl) bodyEl.innerHTML = renderSafeMarkdownHtml(branchObj.assistantText);
                            if (logBox) logBox.scrollTop = logBox.scrollHeight;
                        }
                    } else if (evt.type === "audio" && evt.audio_base64 && isVisible) {
                        playedAudioFromStream = true;
                        playKizaAudio(evt.audio_base64, extractFriendlyAssistantMessage(branchObj.assistantText));
                    }
                }
            }
        }

        if (currentSessionId === targetSessionId) {
            if (branchObj.assistantText.includes("[PURGE_PIN_REQUIRED]")) openPurgeModal();
            executeAIActionTags(branchObj.assistantText);
            renderConversationTurn(turnIdx, targetSessionId);
            if (logBox) logBox.scrollTop = logBox.scrollHeight;
            const cleanSpoken = extractFriendlyAssistantMessage(branchObj.assistantText);
            if (!playedAudioFromStream && !branchObj.isError && voiceEnabled && cleanSpoken) speakMessageDirectly(cleanSpoken);
        }
        playTacticalSFX(branchObj.isError ? "alert" : "complete");
        // Invalidate RAM cache for targetSessionId so future reloads stay fresh
        sessionMessagesMemCache.delete(targetSessionId);
        refreshSidebarChatSessions();
    } catch (error) {
        if (error.name === "AbortError") {
            branchObj.assistantText += "\n\n🛑 Stopped.";
        } else {
            branchObj.isError = true;
            branchObj.assistantText = `[Error]: ${error.message}`;
            showNotification("Connection Error", error.message, true, { category: "error" });
        }
        if (currentSessionId === targetSessionId) renderConversationTurn(turnIdx, targetSessionId);
    } finally {
        activeSessionStreams.delete(targetSessionId);
        syncCurrentSessionHeaderAndControls();
        renderSidebarSessionsGrouped(); // Removes ⏳ hourglass cleanly once reply finishes!
    }
}

// ==========================================================
// 14. EVENT LISTENERS, DRAG-DROP & PRE-BOOT STARTUP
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
window.addEventListener('drop', (e) => {
    e.preventDefault();
    document.getElementById('dragDropOverlay').style.display = "none";
    if (!isPinLocked && currentUser !== "Guest" && e.dataTransfer?.files?.length) {
        enqueueAttachedFiles(Array.from(e.dataTransfer.files));
    }
});

window.addEventListener('DOMContentLoaded', async () => {
    registerKizaServiceWorker();
    if (typeof mermaid !== "undefined") mermaid.initialize({ startOnLoad: false, theme: 'default', securityLevel: 'loose' });
    checkUrlForSharedMiniApp();
    applySettings();
    renderCustomGemsBar();
    voiceEnabled = (userSettings.voiceDefault === 'on');
    updateVoiceUI();
    initCamera();

    const textInp = document.getElementById('textInput');
    textInp?.addEventListener("input", function () { handleSlashAutocomplete(this); });
    textInp?.addEventListener("keydown", function (e) {
        if (acItems.length) {
            if (e.key === "ArrowDown") { e.preventDefault(); acIndex = (acIndex + 1) % acItems.length; renderSlashAcPopup(this); return; }
            if (e.key === "ArrowUp") { e.preventDefault(); acIndex = (acIndex - 1 + acItems.length) % acItems.length; renderSlashAcPopup(this); return; }
            if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); applySlashAcChoice(this, acIndex); return; }
            if (e.key === "Escape") { acItems = []; document.getElementById('slashAutocomplete').style.display = "none"; return; }
        }
        if (e.key === "Enter" && !isCurrentSessionStreaming()) { e.preventDefault(); submitCommand(); }
    });

    document.getElementById('authUser')?.addEventListener("keypress", (e) => { if (e.key === "Enter") performAuth(); });
    document.getElementById('authPass')?.addEventListener("keypress", (e) => { if (e.key === "Enter") performAuth(); });
    document.getElementById('authPin')?.addEventListener("keypress", (e) => { if (e.key === "Enter") performAuth(); });
    document.getElementById('authOtpInput')?.addEventListener("keypress", (e) => { if (e.key === "Enter") verifyOtpAndCompleteSignup(); });
    document.getElementById('forgotEmailInput')?.addEventListener("keypress", (e) => { if (e.key === "Enter") sendForgotPasswordOtp(); });
    document.getElementById('forgotNewPassInput')?.addEventListener("keypress", (e) => { if (e.key === "Enter") submitForgotPasswordReset(); });
    document.getElementById('pinGateInput')?.addEventListener("keypress", (e) => { if (e.key === "Enter") submitPinGate(); });
    document.getElementById('broadcastMsgInput')?.addEventListener("keypress", (e) => { if (e.key === "Enter") submitBroadcastModal(); });

    // Launch Pre-Boot Turnstile Page Pass + Instant Parallel Boot Sequence
    await initKizaPreBootFlow();
});
