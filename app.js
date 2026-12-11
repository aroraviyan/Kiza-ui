// ==========================================================
// KIZA v13.0.0 — EMERALD EDITION: APP.JS (PART 1 OF 2)
// IndexedDB Offline Vault, PWA Service Worker + Auto "What's New" Badge,
// Instant Refresh Boot, Read-Only Share Links, Top Notice Bar (Auto-Offset),
// Sidebar Global Search + Collapsible Folders + 7-Day Trash Bin,
// and Multi-File Cross-Document Workspace (Up to 5 Files + Drag & Drop)
// ==========================================================

// Paste your Cloudflare Turnstile Site Key here if Turnstile is enabled on Render
const TURNSTILE_SITE_KEY = window.KIZA_TURNSTILE_SITE_KEY || "0x4AAAAAAB_REPLACE_WITH_YOUR_TURNSTILE_SITE_KEY";
const GOOGLE_CLIENT_ID = "966529845745-0tvmb131iufp9vvkk8df4h7angi4u8p8.apps.googleusercontent.com";
const MAX_MULTI_FILES = 5;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file

let activeSidebarView = "chats"; // "chats" | "trash"
let cachedSessionsList = [];
let cachedTrashList = [];
let collapsedFolders = safeGetJSON("kiza_collapsed_folders", {});
let sidebarSearchDebounce = null;
let activeTopAnnouncement = null;
let noticeCountdownInterval = null;
let activeCustomGem = null; // { id, emoji, name, prompt }
let voiceReplyEnabled = (userSettings.voiceDefault === "on");
let currentAudioPlayer = null;
let isSendingMessage = false;

// Conversation branching store:
// { [sessionId]: { [turnIdx]: [ { userText, assistantText, uId, aId, mediaMap, sources, memorySuggestion, ts } ] } }
let conversationBranches = {};
let activeBranchSelection = {};

// ==========================================================
// 1. INDEXEDDB OFFLINE VAULT (REPLACES 5MB LOCALSTORAGE CEILING)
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
                if (!db.objectStoreNames.contains("sessions_cache")) {
                    db.createObjectStore("sessions_cache", { keyPath: "key" });
                }
                if (!db.objectStoreNames.contains("messages_cache")) {
                    db.createObjectStore("messages_cache", { keyPath: "session_id" });
                }
                if (!db.objectStoreNames.contains("media_cache")) {
                    db.createObjectStore("media_cache", { keyPath: "media_id" });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        });
        return dbPromise;
    }

    async function put(storeName, valueObj) {
        try {
            const db = await openDB();
            if (!db) return false;
            return await new Promise((resolve) => {
                const tx = db.transaction(storeName, "readwrite");
                tx.objectStore(storeName).put(valueObj);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            });
        } catch (e) { return false; }
    }

    async function get(storeName, key) {
        try {
            const db = await openDB();
            if (!db) return null;
            return await new Promise((resolve) => {
                const tx = db.transaction(storeName, "readonly");
                const req = tx.objectStore(storeName).get(key);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => resolve(null);
            });
        } catch (e) { return null; }
    }

    async function getAll(storeName) {
        try {
            const db = await openDB();
            if (!db) return [];
            return await new Promise((resolve) => {
                const tx = db.transaction(storeName, "readonly");
                const req = tx.objectStore(storeName).getAll();
                req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
                req.onerror = () => resolve([]);
            });
        } catch (e) { return []; }
    }

    async function del(storeName, key) {
        try {
            const db = await openDB();
            if (!db) return false;
            return await new Promise((resolve) => {
                const tx = db.transaction(storeName, "readwrite");
                tx.objectStore(storeName).delete(key);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => resolve(false);
            });
        } catch (e) { return false; }
    }

    return { put, get, getAll, del };
})();

// ==========================================================
// 2. PWA SERVICE WORKER & AUTO "WHAT'S NEW" VERSION BADGE
// ==========================================================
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
    if (badge) {
        badge.style.display = (seen !== tag) ? "inline-block" : "none";
    }
}

function markWhatsNewSeen(versionTag = KIZA_CLIENT_VERSION) {
    safeSetItem("kiza_last_seen_release", String(versionTag || KIZA_CLIENT_VERSION).trim());
    const badge = document.getElementById("whatsNewBadge");
    if (badge) badge.style.display = "none";
}

// ==========================================================
// 3. TOASTS, SIDEBAR DRAWER & ACCOUNT ISOLATION HELPERS
// ==========================================================
function showNotification(title, body, isError = false, opts = {}) {
    if (!opts.force && userSettings.showNotifs === "off") return;
    const stack = document.getElementById("toastStack");
    if (!stack) return;
    const card = document.createElement("div");
    card.className = `toast-card${isError ? " error" : ""}`;
    card.innerHTML = `
        <div style="font-weight:800; font-size:12.5px; color:${isError ? 'var(--danger)' : 'var(--accent-secondary)'}; margin-bottom:2px;">${escapeHtml(title)}</div>
        <div style="font-size:12px; color:var(--text-main); word-break:break-word;">${escapeHtml(body)}</div>
    `;
    stack.appendChild(card);
    setTimeout(() => {
        card.style.opacity = "0";
        card.style.transition = "opacity 0.25s ease";
        setTimeout(() => card.remove(), 260);
    }, opts.durationMs || 3800);
}

function toggleMobileSidebar(forceOpen) {
    const sb = document.getElementById("sidebarDrawer");
    if (!sb) return;
    if (typeof forceOpen === "boolean") sb.classList.toggle("open", forceOpen);
    else sb.classList.toggle("open");
}

function syncVoiceToggleButtonUI() {
    const btn = document.getElementById("voiceToggleBtn");
    if (!btn) return;
    btn.innerText = voiceReplyEnabled ? "🔊 Voice" : "🔇 Voice";
    btn.classList.toggle("active", voiceReplyEnabled);
}

function ensureAccountIsolation() {
    const scope = (currentDBUser || "guest").toLowerCase();
    const prevScope = sessionStorage.getItem("kiza_active_scope");
    if (prevScope && prevScope !== scope) {
        currentSessionId = generateSessionId();
        conversationBranches = {};
        activeBranchSelection = {};
        activeCustomGem = null;
        const gemBadge = document.getElementById("activeGemBadge");
        if (gemBadge) gemBadge.style.display = "none";
        clearAllAttachedFiles();
        const log = document.getElementById("actionLog");
        if (log) log.innerHTML = "";
    }
    sessionStorage.setItem("kiza_active_scope", scope);
    voiceReplyEnabled = (userSettings.voiceDefault === "on");
    syncVoiceToggleButtonUI();
    if (typeof setSpeedMode === "function") setSpeedMode(userSettings.speedMode || "balanced", true);
}

function checkAndRenderLiveCallMinutes() {}
function captureSilentSecurityFrame() { return null; }
function captureFaceSnapshot() { return null; }

// ==========================================================
// 4. INSTANT REFRESH BOOT, TURNSTILE 60-MIN PASS & GOOGLE OAUTH
// ==========================================================
let turnstileWidgetId = null;

function openPreBootTurnstileGate(customMsg = "") {
    const gate = document.getElementById("turnstileGateOverlay");
    const msgEl = document.getElementById("turnstileGateMsg");
    const errEl = document.getElementById("turnstileGateError");
    if (msgEl && customMsg) msgEl.innerText = customMsg;
    if (errEl) errEl.innerText = "";
    if (gate) gate.style.display = "flex";

    let attempts = 0;
    const renderWidget = () => {
        const host = document.getElementById("turnstileWidgetHost");
        if (!host) return;
        if (!window.turnstile) {
            if (attempts++ < 10) setTimeout(renderWidget, 450);
            else if (errEl) errEl.innerText = "Cloudflare Turnstile script blocked or slow. Disable ad-blockers and refresh.";
            return;
        }
        host.innerHTML = "";
        try {
            if (turnstileWidgetId !== null) window.turnstile.remove(turnstileWidgetId);
        } catch (e) {}
        turnstileWidgetId = window.turnstile.render("#turnstileWidgetHost", {
            sitekey: TURNSTILE_SITE_KEY,
            theme: userSettings.theme === "light" ? "light" : "dark",
            callback: async (token) => {
                if (errEl) { errEl.style.color = "var(--accent-secondary)"; errEl.innerText = "Issuing 60-minute Page Pass..."; }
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
                        if (gate) gate.style.display = "none";
                    } else if (errEl) {
                        errEl.style.color = "var(--danger)";
                        errEl.innerText = data.message || "Security verification failed.";
                    }
                } catch (e) {
                    if (errEl) {
                        errEl.style.color = "var(--danger)";
                        errEl.innerText = "Network error verifying security check.";
                    }
                }
            }
        });
    };
    renderWidget();
}

function initGoogleSignInButton(retry = 0) {
    const container = document.getElementById("googleSignInContainer");
    if (!container) return;
    if (!window.google?.accounts?.id) {
        if (retry < 10) setTimeout(() => initGoogleSignInButton(retry + 1), 400);
        return;
    }
    container.innerHTML = "";
    window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredentialResponse
    });
    window.google.accounts.id.renderButton(container, {
        theme: userSettings.theme === "light" ? "outline" : "filled_black",
        size: "large",
        shape: "pill",
        width: 310
    });
}

async function bootKizaApplication() {
    registerKizaServiceWorker();
    wireMultiFileDragAndDrop();

    // 1. Public Read-Only Share Link viewer (?share=id)
    const params = new URLSearchParams(window.location.search);
    const shareId = params.get("share");
    if (shareId) {
        await openSharedChatPublicView(shareId);
        return;
    }

    // 2. Restore 60-minute IP-bound Page Pass for instant refreshes
    const cachedPass = sessionStorage.getItem("kiza_page_gate_token") || "";
    const cachedPassExp = parseInt(sessionStorage.getItem("kiza_page_gate_exp") || "0", 10);
    if (cachedPass && cachedPassExp > Date.now()) {
        window.__kizaPageGateToken = cachedPass;
    }

    // 3. Parallel boot: /health + saved session verification run simultaneously
    const savedUser = localStorage.getItem("kiza_user");
    const savedDb = localStorage.getItem("kiza_db");
    const savedSig = localStorage.getItem("kiza_sig") || (savedDb ? localStorage.getItem(getSessionSigStorageKey(savedDb)) : "");
    const savedTokVer = parseInt((savedDb && localStorage.getItem(getTokenVerStorageKey(savedDb))) || "1", 10) || 1;
    const savedFace = localStorage.getItem("kiza_face");

    const healthPromise = window.__kizaRawFetch(`${SERVER_URL}/health`)
        .then((r) => r.json())
        .catch(() => null);
    const verifyPromise = (savedUser && savedDb && savedSig)
        ? verifySessionWithServer(savedDb, savedTokVer, savedSig)
        : Promise.resolve(null);

    const [healthData, verifiedSession] = await Promise.all([healthPromise, verifyPromise]);

    if (healthData) {
        checkWhatsNewVersionBadge(healthData.version_tag || KIZA_CLIENT_VERSION);
        if (healthData.announcement) renderTopNoticeBar(healthData.announcement);
    } else {
        checkWhatsNewVersionBadge(KIZA_CLIENT_VERSION);
    }

    if (verifiedSession) {
        completeLoginAfterVerification(
            verifiedSession.username, verifiedSession.db_username, verifiedSession.role, savedFace,
            false, "", null, verifiedSession.token_version, verifiedSession.session_sig,
            Boolean(verifiedSession.has_face_embedding), Boolean(verifiedSession.require_face_on_login)
        );
        return;
    }

    // Signed-out path: only show Turnstile gate if server requires it & no valid pass cached
    if (healthData && healthData.turnstile_configured && !window.__kizaPageGateToken) {
        openPreBootTurnstileGate();
    }
    initGoogleSignInButton();
}

window.addEventListener("DOMContentLoaded", () => {
    bootKizaApplication();
});

// ==========================================================
// 5. READ-ONLY SHARE LINKS (?share=id)
// ==========================================================
async function shareCurrentChat() {
    if (!currentSessionId || currentUser === "Guest") return;
    try {
        const res = await fetch(`${SERVER_URL}/api/share/create`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: currentSessionId })
        });
        const data = await res.json();
        if (!data.success || !data.share_id) {
            showNotification("Share Failed", data.message || "Send at least one message first.", true, { force: true });
            return;
        }
        const shareUrl = `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(data.share_id)}`;
        let copied = false;
        if (navigator.clipboard?.writeText) {
            try { await navigator.clipboard.writeText(shareUrl); copied = true; } catch (e) {}
        }
        showNotification(
            copied ? "🔗 Read-Only Share Link Copied!" : "🔗 Read-Only Share Link Ready",
            shareUrl,
            false,
            { force: true, durationMs: 6500 }
        );
    } catch (e) {
        showNotification("Share Error", "Could not create share link.", true, { force: true });
    }
}

async function openSharedChatPublicView(shareId) {
    const overlay = document.getElementById("shareViewerOverlay");
    const authOv = document.getElementById("authOverlay");
    const titleEl = document.getElementById("shareViewerTitle");
    const metaEl = document.getElementById("shareViewerMeta");
    const bodyEl = document.getElementById("shareViewerBody");
    if (authOv) authOv.style.display = "none";
    if (overlay) overlay.style.display = "flex";
    if (bodyEl) bodyEl.innerHTML = `<div style="text-align:center; padding:24px; color:var(--text-muted);">Loading shared conversation...</div>`;

    try {
        const res = await window.__kizaRawFetch(`${SERVER_URL}/api/share/${encodeURIComponent(shareId)}`);
        const data = await res.json();
        if (!data.success || !data.share) {
            if (bodyEl) bodyEl.innerHTML = `<div style="color:var(--danger); text-align:center; padding:24px;">${escapeHtml(data.message || "Shared link not found.")}</div>`;
            return;
        }
        const sh = data.share;
        if (titleEl) titleEl.innerText = `🔗 ${sh.title || "Shared KIZA Chat"}`;
        if (metaEl) metaEl.innerText = `Shared by ${sh.shared_by || "KIZA User"} • ${sh.created || ""} • Read-Only`;
        if (bodyEl) {
            bodyEl.innerHTML = "";
            (sh.messages || []).forEach((m) => {
                const isUser = String(m.role || "").toUpperCase() === "USER";
                const card = document.createElement("div");
                card.className = `msg-row ${isUser ? "user" : "kiza"}`;
                const rendered = typeof renderRichMessageHtml === "function"
                    ? renderRichMessageHtml(m.message || "")
                    : `<div style="white-space:pre-wrap;">${escapeHtml(m.message || "")}</div>`;
                card.innerHTML = `<div class="msg-bubble"><div class="msg-head"><span>${isUser ? "👤 USER" : "⚡ KIZA"}</span><span>${escapeHtml(m.timestamp || "")}</span></div><div>${rendered}</div></div>`;
                bodyEl.appendChild(card);
            });
            if (typeof enhanceRenderedCodeCards === "function") enhanceRenderedCodeCards(bodyEl);
            if (window.renderMathInElement) {
                try {
                    window.renderMathInElement(bodyEl, {
                        delimiters: [
                            { left: "$$", right: "$$", display: true },
                            { left: "$", right: "$", display: false }
                        ],
                        throwOnError: false
                    });
                } catch (e) {}
            }
        }
    } catch (e) {
        if (bodyEl) bodyEl.innerHTML = `<div style="color:var(--danger); text-align:center; padding:24px;">Failed to load shared conversation.</div>`;
    }
}

function exitShareViewer() {
    const cleanUrl = `${window.location.origin}${window.location.pathname}`;
    window.history.replaceState({}, "", cleanUrl);
    const overlay = document.getElementById("shareViewerOverlay");
    if (overlay) overlay.style.display = "none";
    const authOv = document.getElementById("authOverlay");
    if (authOv && currentUser === "Guest") authOv.style.display = "flex";
    bootKizaApplication();
}

// ==========================================================
// 6. SCHEDULED ANNOUNCEMENTS & TOP NOTICE BAR (AUTO LAYOUT OFFSET)
// ==========================================================
function syncTopNoticeShellOffset(visible) {
    const bar = document.getElementById("topNoticeBar");
    const shell = document.getElementById("appShell");
    if (!shell) return;
    if (visible && bar) {
        requestAnimationFrame(() => {
            shell.style.paddingTop = `${bar.offsetHeight || 36}px`;
        });
    } else {
        shell.style.paddingTop = "0px";
    }
}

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
    if (noticeCountdownInterval) { clearInterval(noticeCountdownInterval); noticeCountdownInterval = null; }
    if (!bar || !txt) return;

    if (!notice || !notice.message) {
        activeTopAnnouncement = null;
        bar.style.display = "none";
        syncTopNoticeShellOffset(false);
        return;
    }
    const dismissedId = sessionStorage.getItem("kiza_dismissed_notice_id");
    if (dismissedId && String(notice.id) === dismissedId) {
        bar.style.display = "none";
        syncTopNoticeShellOffset(false);
        return;
    }

    activeTopAnnouncement = notice;
    bar.classList.remove("notice-info", "notice-warn", "notice-urgent");
    bar.classList.add(`notice-${notice.level || "info"}`);
    txt.innerText = `📢 ${notice.message}`;
    bar.style.display = "flex";
    syncTopNoticeShellOffset(true);

    if (cd) {
        if (notice.expires_at) {
            const updateCd = () => {
                const rem = Math.max(0, Math.floor(notice.expires_at - Date.now() / 1000));
                if (rem <= 0) {
                    clearInterval(noticeCountdownInterval);
                    noticeCountdownInterval = null;
                    bar.style.display = "none";
                    syncTopNoticeShellOffset(false);
                    return;
                }
                const hrs = Math.floor(rem / 3600);
                const mins = Math.floor((rem % 3600) / 60);
                const secs = rem % 60;
                cd.style.display = "inline-block";
                cd.innerText = hrs > 0
                    ? `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`
                    : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
            };
            updateCd();
            noticeCountdownInterval = setInterval(updateCd, 1000);
        } else {
            cd.style.display = "none";
        }
    }
}

function dismissTopNoticeBar() {
    if (activeTopAnnouncement?.id) {
        sessionStorage.setItem("kiza_dismissed_notice_id", String(activeTopAnnouncement.id));
    }
    const bar = document.getElementById("topNoticeBar");
    if (bar) bar.style.display = "none";
    syncTopNoticeShellOffset(false);
}

function openNoticePublisherModal() {
    const m = document.getElementById("noticePublisherModal");
    if (m) m.style.display = "flex";
}

function closeNoticePublisherModal() {
    const m = document.getElementById("noticePublisherModal");
    if (m) m.style.display = "none";
}

async function publishTopAnnouncement() {
    const message = (document.getElementById("noticeMsgInput")?.value || "").trim();
    const level = document.getElementById("noticeLevelSelect")?.value || "info";
    const duration_minutes = parseInt(document.getElementById("noticeDurationSelect")?.value || "60", 10);
    if (!message) { showNotification("Required", "Enter an announcement message.", true, { force: true }); return; }
    try {
        const res = await fetch(`${SERVER_URL}/api/announcements`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message, level, duration_minutes })
        });
        const data = await res.json();
        if (data.success) {
            sessionStorage.removeItem("kiza_dismissed_notice_id");
            renderTopNoticeBar(data.announcement);
            const inp = document.getElementById("noticeMsgInput");
            if (inp) inp.value = "";
            closeNoticePublisherModal();
            showNotification("Notice Bar Live", data.message, false, { force: true });
        } else {
            showNotification("Denied", data.message || "Could not publish notice.", true, { force: true });
        }
    } catch (e) {
        showNotification("Network Error", "Could not push announcement.", true, { force: true });
    }
}

async function clearTopAnnouncement() {
    try {
        const res = await fetch(`${SERVER_URL}/api/announcements`, { method: "DELETE" });
        const data = await res.json();
        if (data.success) {
            renderTopNoticeBar(null);
            closeNoticePublisherModal();
            showNotification("Cleared", data.message, false, { force: true });
        }
    } catch (e) {}
}

// ==========================================================
// 7. SIDEBAR GLOBAL SEARCH (ONLINE + OFFLINE IDB), FOLDERS & 7-DAY TRASH BIN
// ==========================================================
function switchSidebarView(viewName) {
    activeSidebarView = viewName === "trash" ? "trash" : "chats";
    const searchInp = document.getElementById("sidebarGlobalSearch");
    if (searchInp) searchInp.value = "";
    const resEl = document.getElementById("sidebarSearchResults");
    const foldEl = document.getElementById("sidebarFoldersContainer");
    const trashEl = document.getElementById("sidebarTrashContainer");
    if (resEl) resEl.style.display = "none";
    if (foldEl) foldEl.style.display = (activeSidebarView === "chats") ? "flex" : "none";
    if (trashEl) trashEl.style.display = (activeSidebarView === "trash") ? "flex" : "none";
    document.getElementById("sidebarTabChats")?.classList.toggle("active", activeSidebarView === "chats");
    document.getElementById("sidebarTabTrash")?.classList.toggle("active", activeSidebarView === "trash");
    refreshSidebarChatSessions();
}

async function refreshSidebarChatSessions() {
    if (!currentDBUser || currentDBUser === "guest") return;
    const isTrash = activeSidebarView === "trash";
    const cacheKey = `${currentDBUser.toLowerCase()}_${isTrash ? "trash" : "active"}`;

    try {
        const url = `${SERVER_URL}/api/history/sessions?target_user=${encodeURIComponent(currentDBUser)}&include_trash=${isTrash}`;
        const res = await fetch(url);
        const data = await res.json();
        if (data.success) {
            const list = data.sessions || [];
            if (isTrash) cachedTrashList = list;
            else cachedSessionsList = list;
            await KizaIDB.put("sessions_cache", { key: cacheKey, sessions: list, updatedAt: Date.now() });
            if (isTrash) renderSidebarTrashList();
            else renderSidebarFolders();
            return;
        }
    } catch (e) {}

    // Offline IndexedDB fallback
    const offline = await KizaIDB.get("sessions_cache", cacheKey);
    if (offline?.sessions) {
        if (isTrash) { cachedTrashList = offline.sessions; renderSidebarTrashList(); }
        else { cachedSessionsList = offline.sessions; renderSidebarFolders(); }
    }
}

function toggleSidebarFolder(folderName) {
    collapsedFolders[folderName] = !collapsedFolders[folderName];
    safeSetItem("kiza_collapsed_folders", JSON.stringify(collapsedFolders));
    renderSidebarFolders();
}

function renderSidebarFolders() {
    const container = document.getElementById("sidebarFoldersContainer");
    if (!container) return;
    const folders = ["General", "Coding", "Studies", "Admin"];
    const grouped = { General: [], Coding: [], Studies: [], Admin: [] };

    cachedSessionsList.forEach((s) => {
        const f = folders.includes(s.folder) ? s.folder : "General";
        grouped[f].push(s);
    });

    const folderIcons = { General: "💬", Coding: "💻", Studies: "📚", Admin: "🛡️" };
    container.innerHTML = "";

    folders.forEach((fname) => {
        const items = grouped[fname];
        const isCollapsed = Boolean(collapsedFolders[fname]);
        const grp = document.createElement("div");
        grp.className = `folder-group${isCollapsed ? " collapsed" : ""}`;
        grp.innerHTML = `
            <button type="button" class="folder-header" onclick="toggleSidebarFolder('${fname}')">
                <span>${folderIcons[fname]} ${fname} (${items.length})</span>
                <span>${isCollapsed ? "▸" : "▾"}</span>
            </button>
            <div class="folder-items"></div>
        `;
        const listDiv = grp.querySelector(".folder-items");
        if (!items.length) {
            listDiv.innerHTML = `<div style="font-size:11px; color:var(--text-muted); padding:4px 8px;">Empty folder</div>`;
        } else {
            items.forEach((s) => {
                const row = document.createElement("div");
                row.className = `session-item${s.id === currentSessionId ? " active" : ""}`;
                row.onclick = () => loadChatSession(s.id, s.folder, s.raw_title || s.title);
                row.innerHTML = `
                    <span class="session-title" title="${escapeHtml(s.title)}">${escapeHtml(s.raw_title || s.title)}</span>
                    <div class="session-mini-actions" onclick="event.stopPropagation()">
                        <button type="button" class="mini-icon-btn" title="Move to Trash (7-day undo)" onclick="softDeleteChatSession('${escapeHtml(s.id)}')">🗑️</button>
                    </div>
                `;
                listDiv.appendChild(row);
            });
        }
        container.appendChild(grp);
    });
}

function renderSidebarTrashList() {
    const container = document.getElementById("sidebarTrashContainer");
    if (!container) return;
    container.innerHTML = "";

    if (!cachedTrashList.length) {
        container.innerHTML = `<div style="text-align:center; padding:20px; font-size:12px; color:var(--text-muted);">Trash is empty. Deleted chats stay recoverable here for 7 days.</div>`;
        return;
    }

    const topBar = document.createElement("div");
    topBar.style.cssText = "display:flex; justify-content:space-between; align-items:center; padding:2px 4px;";
    topBar.innerHTML = `<span style="font-size:11px; color:var(--text-muted);">${cachedTrashList.length} item(s) • Auto-purges in 7d</span>
        <button type="button" class="chip-btn" style="color:var(--danger); padding:3px 8px; font-size:10.5px;" onclick="emptyTrashBin()">Empty Trash</button>`;
    container.appendChild(topBar);

    cachedTrashList.forEach((s) => {
        const row = document.createElement("div");
        row.className = "session-item";
        row.innerHTML = `
            <div style="flex:1; min-width:0;">
                <div class="session-title">${escapeHtml(s.raw_title || s.title)}</div>
                <div style="font-size:10px; color:var(--warn);">⏳ ${s.days_left || 7}d left</div>
            </div>
            <div class="session-mini-actions">
                <button type="button" class="chip-btn" style="padding:2px 7px; font-size:10.5px;" onclick="restoreTrashedSession('${escapeHtml(s.id)}')" title="Restore chat">♻️ Restore</button>
                <button type="button" class="mini-icon-btn" style="color:var(--danger);" onclick="permanentlyDeleteTrashedSession('${escapeHtml(s.id)}')" title="Delete forever">✕</button>
            </div>
        `;
        container.appendChild(row);
    });
}

async function changeActiveChatFolder(newFolder) {
    if (!currentSessionId || currentUser === "Guest") return;
    try {
        await fetch(`${SERVER_URL}/api/history/folder`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: currentSessionId, folder: newFolder })
        });
        refreshSidebarChatSessions();
        showNotification("Moved to Folder", `Chat moved to ${newFolder}`, false, { skipStore: true });
    } catch (e) {}
}

async function softDeleteChatSession(sessionId) {
    try {
        const res = await fetch(`${SERVER_URL}/api/history/clear`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: sessionId, permanent: false })
        });
        const data = await res.json();
        if (data.success) {
            if (sessionId === currentSessionId) startNewChat();
            refreshSidebarChatSessions();
            showNotification("Moved to Trash", "Recoverable for 7 days in Trash (7d).", false, { force: true });
        }
    } catch (e) {}
}

async function restoreTrashedSession(sessionId) {
    try {
        const res = await fetch(`${SERVER_URL}/api/history/restore`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: sessionId })
        });
        const data = await res.json();
        if (data.success) {
            refreshSidebarChatSessions();
            showNotification("Restored", data.message, false, { force: true });
        }
    } catch (e) {}
}

async function permanentlyDeleteTrashedSession(sessionId) {
    if (!confirm("Permanently delete this chat forever? This cannot be undone.")) return;
    try {
        await fetch(`${SERVER_URL}/api/history/clear`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ session_id: sessionId, permanent: true })
        });
        await KizaIDB.del("messages_cache", sessionId);
        refreshSidebarChatSessions();
    } catch (e) {}
}

async function emptyTrashBin() {
    if (!confirm("Permanently delete ALL chats in Trash? This cannot be undone.")) return;
    try {
        const res = await fetch(`${SERVER_URL}/api/history/clear`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ empty_trash: true })
        });
        const data = await res.json();
        if (data.success) {
            refreshSidebarChatSessions();
            showNotification("Trash Emptied", data.message, false, { skipStore: true });
        }
    } catch (e) {}
}

function renderSidebarSearchHits(hits, resBox, foldBox) {
    if (!resBox) return;
    if (!hits.length) {
        resBox.innerHTML = `<div style="font-size:11.5px; color:var(--text-muted); padding:12px;">No matching messages found.</div>`;
        return;
    }
    resBox.innerHTML = "";
    hits.forEach((h) => {
        const item = document.createElement("div");
        item.className = "notif-item";
        item.style.cursor = "pointer";
        item.onclick = () => {
            const inp = document.getElementById("sidebarGlobalSearch");
            if (inp) inp.value = "";
            resBox.style.display = "none";
            if (foldBox) foldBox.style.display = "flex";
            loadChatSession(h.session_id, h.folder || "General", h.title || "Chat");
        };
        item.innerHTML = `
            <div style="display:flex; justify-content:space-between; font-size:11px; gap:6px;">
                <b style="color:var(--accent-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(h.title)}</b>
                <span style="color:var(--text-muted); flex-shrink:0;">📁 ${escapeHtml(h.folder || "General")}</span>
            </div>
            <div style="font-size:11px; color:var(--text-muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(h.snippet)}</div>
        `;
        resBox.appendChild(item);
    });
}

function handleSidebarGlobalSearch(rawQuery) {
    if (sidebarSearchDebounce) clearTimeout(sidebarSearchDebounce);
    const q = (rawQuery || "").trim();
    const resBox = document.getElementById("sidebarSearchResults");
    const foldBox = document.getElementById("sidebarFoldersContainer");
    const trashBox = document.getElementById("sidebarTrashContainer");

    if (q.length < 2) {
        if (resBox) resBox.style.display = "none";
        if (foldBox) foldBox.style.display = (activeSidebarView === "chats") ? "flex" : "none";
        if (trashBox) trashBox.style.display = (activeSidebarView === "trash") ? "flex" : "none";
        return;
    }

    if (foldBox) foldBox.style.display = "none";
    if (trashBox) trashBox.style.display = "none";
    if (resBox) {
        resBox.style.display = "flex";
        resBox.innerHTML = `<div style="font-size:11.5px; color:var(--text-muted); padding:10px;">Searching messages across all chats...</div>`;
    }

    sidebarSearchDebounce = setTimeout(async () => {
        try {
            const res = await fetch(`${SERVER_URL}/api/history/search?q=${encodeURIComponent(q)}`);
            const data = await res.json();
            if (data.success) {
                renderSidebarSearchHits(data.results || [], resBox, foldBox);
                return;
            }
        } catch (e) {}

        // Offline IndexedDB fallback search across cached conversations
        const qLow = q.toLowerCase();
        const cachedAll = await KizaIDB.getAll("messages_cache");
        const offlineHits = [];
        const metaMap = Object.fromEntries(cachedSessionsList.map((s) => [s.id, s]));
        for (const rec of cachedAll) {
            const meta = metaMap[rec.session_id];
            const foundMsg = (rec.history || []).find((m) => String(m.message || "").toLowerCase().includes(qLow));
            if (foundMsg || (meta && String(meta.title || "").toLowerCase().includes(qLow))) {
                const text = foundMsg ? String(foundMsg.message) : (meta?.title || "");
                const idx = text.toLowerCase().indexOf(qLow);
                const snippet = idx >= 0 ? text.slice(Math.max(0, idx - 30), idx + 85).replace(/\n/g, " ") : text.slice(0, 100);
                offlineHits.push({
                    session_id: rec.session_id,
                    title: meta?.raw_title || meta?.title || "Cached Chat",
                    folder: meta?.folder || "General",
                    snippet
                });
            }
            if (offlineHits.length >= 20) break;
        }
        renderSidebarSearchHits(offlineHits, resBox, foldBox);
    }, 260);
}

function startNewChat() {
    currentSessionId = generateSessionId();
    const log = document.getElementById("actionLog");
    if (log) log.innerHTML = "";
    const titleEl = document.getElementById("activeChatTitle");
    if (titleEl) titleEl.innerText = "New Conversation";
    const folderSel = document.getElementById("activeChatFolderSelect");
    if (folderSel) folderSel.value = "General";
    clearAllAttachedFiles();
    renderSidebarFolders();
    toggleMobileSidebar(false);
}

async function loadChatSession(sessionId, folder = "General", title = "Conversation") {
    currentSessionId = sessionId;
    const titleEl = document.getElementById("activeChatTitle");
    if (titleEl) titleEl.innerText = title;
    const folderSel = document.getElementById("activeChatFolderSelect");
    if (folderSel && ["General", "Coding", "Studies", "Admin"].includes(folder)) folderSel.value = folder;
    toggleMobileSidebar(false);
    renderSidebarFolders();

    const log = document.getElementById("actionLog");
    if (!log) return;
    log.innerHTML = `<div style="text-align:center; padding:18px; color:var(--text-muted);">Loading conversation...</div>`;

    try {
        const res = await fetch(`${SERVER_URL}/api/history/messages?session_id=${encodeURIComponent(sessionId)}&target_user=${encodeURIComponent(currentDBUser)}`);
        const data = await res.json();
        if (data.success) {
            await KizaIDB.put("messages_cache", {
                session_id: sessionId,
                history: data.history || [],
                media_map: data.media_map || {},
                updatedAt: Date.now()
            });
            renderLoadedSessionMessages(data.history || [], data.media_map || {});
            return;
        }
    } catch (e) {}

    // Offline IndexedDB fallback
    const offline = await KizaIDB.get("messages_cache", sessionId);
    if (offline?.history) {
        renderLoadedSessionMessages(offline.history, offline.media_map || {});
        showNotification("Offline Vault", "Loaded conversation from IndexedDB.", false, { skipStore: true });
    } else {
        log.innerHTML = `<div style="text-align:center; padding:18px; color:var(--danger);">Unable to load this chat while offline.</div>`;
    }
}

function renderLoadedSessionMessages(historyRows, mediaMap = {}) {
    const log = document.getElementById("actionLog");
    if (!log) return;
    log.innerHTML = "";
    conversationBranches[currentSessionId] = {};
    activeBranchSelection[currentSessionId] = {};
    let turnCounter = 0;

    for (let i = 0; i < historyRows.length; i++) {
        const row = historyRows[i];
        const isUser = String(row.role || "").toUpperCase() === "USER";
        if (isUser) {
            const nextRow = (i + 1 < historyRows.length && String(historyRows[i + 1].role || "").toUpperCase() !== "USER")
                ? historyRows[i + 1]
                : null;
            const turnIdx = turnCounter++;
            conversationBranches[currentSessionId][turnIdx] = [{
                userText: row.message || "",
                assistantText: nextRow ? (nextRow.message || "") : "",
                uId: row.id || null,
                aId: nextRow ? (nextRow.id || null) : null,
                mediaMap,
                sources: [],
                memorySuggestion: null,
                ts: Date.now()
            }];
            activeBranchSelection[currentSessionId][turnIdx] = 0;
            if (typeof appendConversationTurnToFeed === "function") {
                appendConversationTurnToFeed(turnIdx);
            }
            if (nextRow) i += 1;
        } else if (typeof appendSingleMessageBubble === "function") {
            appendSingleMessageBubble("kiza", row.message || "", { msgId: row.id, mediaMap });
        }
    }
    log.scrollTop = log.scrollHeight;
}

// ==========================================================
// 8. MULTI-FILE CROSS-DOCUMENT WORKSPACE (UP TO 5 FILES + DRAG & DROP)
// ==========================================================
function wireMultiFileDragAndDrop() {
    const stage = document.querySelector(".main-stage");
    if (!stage) return;
    stage.addEventListener("dragover", (e) => {
        e.preventDefault();
        stage.style.outline = "2px dashed var(--accent-primary)";
    });
    stage.addEventListener("dragleave", () => {
        stage.style.outline = "none";
    });
    stage.addEventListener("drop", async (e) => {
        e.preventDefault();
        stage.style.outline = "none";
        const files = Array.from(e.dataTransfer?.files || []);
        if (files.length) await enqueueWorkspaceFiles(files);
    });
}

async function handleMultiFileAttachment(event) {
    const files = Array.from(event.target?.files || []);
    if (!files.length) return;
    event.target.value = "";
    await enqueueWorkspaceFiles(files);
}

async function enqueueWorkspaceFiles(files) {
    const remainingSlots = Math.max(0, MAX_MULTI_FILES - attachedFilesQueue.length);
    if (remainingSlots <= 0) {
        showNotification("File Limit Reached", `You can attach up to ${MAX_MULTI_FILES} files at once.`, true, { force: true });
        return;
    }

    const batch = files.slice(0, remainingSlots);
    isScanningAttachment = true;
    renderMultiFileBar();

    for (const file of batch) {
        if (file.size > MAX_SINGLE_FILE_BYTES) {
            showNotification("File Too Large", `${file.name} exceeds the 10 MB limit.`, true, { force: true });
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
            showNotification("File Read Error", `${file.name}: ${err.message || "Could not parse"}`, true, { force: true });
        }
    }

    isScanningAttachment = false;
    renderMultiFileBar();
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

    if (ext === "pdf") {
        if (!window.pdfjsLib) throw new Error("PDF parser still loading — try again in a second.");
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
        const buf = await file.arrayBuffer();
        const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
        const maxPages = Math.min(pdf.numPages, 15);
        let fullText = "";
        for (let p = 1; p <= maxPages; p++) {
            const page = await pdf.getPage(p);
            const tc = await page.getTextContent();
            fullText += `\n--- Page ${p} ---\n` + tc.items.map((it) => it.str).join(" ");
        }
        return { name, ext, kind: "doc", text: (fullText.trim() || "[Scanned/empty PDF]").slice(0, 7500) };
    }

    if (ext === "docx" || ext === "doc") {
        if (!window.mammoth) throw new Error("Word parser still loading — try again in a second.");
        const buf = await file.arrayBuffer();
        const res = await window.mammoth.extractRawText({ arrayBuffer: buf });
        return { name, ext, kind: "doc", text: (res.value || "").trim().slice(0, 7500) };
    }

    if (ext === "xlsx" || ext === "xls" || ext === "csv") {
        if (window.XLSX) {
            const buf = await file.arrayBuffer();
            const wb = window.XLSX.read(buf, { type: "array" });
            let out = "";
            wb.SheetNames.slice(0, 4).forEach((sh) => {
                const csv = window.XLSX.utils.sheet_to_csv(wb.Sheets[sh]);
                out += `\n--- Sheet: ${sh} ---\n${csv}`;
            });
            return { name, ext, kind: "sheet", text: out.trim().slice(0, 7500) };
        }
        const rawCsv = await file.text();
        return { name, ext, kind: "sheet", text: rawCsv.trim().slice(0, 7500) };
    }

    const txt = await file.text();
    return { name, ext, kind: "text", text: txt.trim().slice(0, 7500) };
}

function renderMultiFileBar() {
    const bar = document.getElementById("multiFileBar");
    const clearBtn = document.getElementById("clearAllAttachmentsBtn");
    if (!bar) return;

    if (!attachedFilesQueue.length && !isScanningAttachment) {
        bar.style.display = "none";
        bar.innerHTML = "";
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
        chip.innerHTML = `${icon} <span>${escapeHtml(f.name)}</span> <button type="button" class="mini-icon-btn" style="padding:0 3px;" onclick="removeAttachedFileAt(${idx})">✕</button>`;
        bar.appendChild(chip);
    });

    if (isScanningAttachment) {
        const spin = document.createElement("span");
        spin.className = "attached-file-chip";
        spin.innerText = "⏳ Parsing file...";
        bar.appendChild(spin);
    }
}

function removeAttachedFileAt(index) {
    const removed = attachedFilesQueue.splice(index, 1)[0];
    if (removed && removed.imageBase64 === attachedImageBase64) {
        const nextImg = attachedFilesQueue.find((f) => f.imageBase64);
        attachedImageBase64 = nextImg ? nextImg.imageBase64 : null;
        attachedImageName = nextImg ? nextImg.name : "";
    }
    renderMultiFileBar();
}

function clearAllAttachedFiles() {
    attachedFilesQueue = [];
    attachedImageBase64 = null;
    attachedImageName = "";
    attachedImageExtractedContext = "";
    renderMultiFileBar();
}

function buildMultiFileWorkspacePayload() {
    if (!attachedFilesQueue.length) return "";
    const docs = attachedFilesQueue.filter((f) => f.text);
    if (!docs.length) return "";
    const header = `\n\n[MULTI-FILE WORKSPACE (${docs.length} ATTACHED FILE${docs.length > 1 ? "S" : ""}) — CROSS-REFERENCE, COMPARE & ANSWER USING ALL FILES BELOW]`;
    const body = docs.map((d, i) => `\n=== FILE ${i + 1}: ${d.name} (.${d.ext.toUpperCase()}) ===\n${d.text}`).join("\n");
    return `${header}${body}`;
}

// === END OF PART 1 OF 2 (app.js v13.0.0 Emerald) — PASTE PART 2 DIRECTLY BELOW THIS LINE ===
// ==========================================================
// 9. WEBSOCKET ENGINE, SPEED SWITCHER, VOICE & PROMPT ENHANCER
// ==========================================================
let wsReconnectTimer = null;
let cachedNotificationsList = [];
let telemetryChartInstances = { hourly: null, latency: null, commands: null };
let activeAdminTab = "users";
let adminUsersCache = [];
let adminSecurityCache = { logs: [], banned_ips: [], whitelisted_ips: [], can_delete: false };
let adminRateLimitsCache = [];
let cachedGemsList = [];

function updateWsIndicator(online, labelText) {
    const dot = document.getElementById("wsStatusDot");
    const txt = document.getElementById("wsStatusText");
    if (dot) dot.classList.toggle("online", Boolean(online));
    if (txt) txt.innerText = labelText || (online ? "Live • Connected" : "Reconnecting...");
}

function initWebSocket() {
    if (!currentSessionSig || currentUser === "Guest") return;
    if (ws) { try { ws.onclose = null; ws.close(); } catch (e) {} ws = null; }
    if (wsPingTimer) { clearInterval(wsPingTimer); wsPingTimer = null; }
    if (wsReconnectTimer) { clearTimeout(wsReconnectTimer); wsReconnectTimer = null; }

    try {
        ws = new WebSocket(`${WS_URL}?token=${encodeURIComponent(currentSessionSig)}`);
    } catch (e) {
        updateWsIndicator(false, "Offline Mode");
        return;
    }

    ws.onopen = () => {
        wsConnected = true;
        updateWsIndicator(true, `Live • ${KIZA_CLIENT_VERSION}`);
        wsPingTimer = setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                wsLastPingSent = Date.now();
                ws.send("ping");
            }
        }, 25000);
    };

    ws.onmessage = (ev) => {
        let msg = null;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (!msg) return;

        if (msg.type === "pong") {
            const rtt = Math.max(1, Date.now() - wsLastPingSent);
            updateWsIndicator(true, `Live • ${rtt}ms`);
            return;
        }
        if (msg.type === "announcement") {
            if (msg.announcement) sessionStorage.removeItem("kiza_dismissed_notice_id");
            renderTopNoticeBar(msg.announcement || null);
            return;
        }
        if (msg.revoked_device_id && msg.revoked_device_id === CURRENT_DEVICE_ID) {
            showNotification("Device Revoked", "This device was signed out remotely.", true, { force: true });
            forceLogout();
            return;
        }
        if (msg.force_logout_token_version && Number(msg.force_logout_token_version) > Number(currentTokenVersion)) {
            showNotification("Session Updated", msg.reason || "Please sign in again.", true, { force: true });
            forceLogout();
            return;
        }
        if (msg.ip_banned) {
            showNotification("Access Restricted", msg.reason || "Temporarily banned.", true, { force: true });
            forceLogout();
            return;
        }
        if (msg.role) applyRoleUI(msg.role);
        if (msg.version) checkWhatsNewVersionBadge(msg.version);
        if ("announcement" in msg) renderTopNoticeBar(msg.announcement || null);
        if (Array.isArray(msg.new_alerts) && msg.new_alerts.length) {
            mergeIncomingNotifications(msg.new_alerts);
        }
    };

    ws.onclose = () => {
        wsConnected = false;
        if (wsPingTimer) { clearInterval(wsPingTimer); wsPingTimer = null; }
        updateWsIndicator(false, "Reconnecting...");
        if (currentUser !== "Guest" && currentSessionSig) {
            wsReconnectTimer = setTimeout(initWebSocket, 4500);
        }
    };
}

function setSpeedMode(mode, silent = false) {
    const clean = ["fast", "balanced", "deep"].includes(mode) ? mode : "balanced";
    userSettings.speedMode = clean;
    if (!silent) persistUserSettings();
    document.getElementById("speedPillFast")?.classList.toggle("active", clean === "fast");
    document.getElementById("speedPillBalanced")?.classList.toggle("active", clean === "balanced");
    document.getElementById("speedPillDeep")?.classList.toggle("active", clean === "deep");
}

function toggleVoiceReply() {
    voiceReplyEnabled = !voiceReplyEnabled;
    if (!voiceReplyEnabled && currentAudioPlayer) {
        try { currentAudioPlayer.pause(); } catch (e) {}
        currentAudioPlayer = null;
    }
    syncVoiceToggleButtonUI();
}

function playServerAudioBase64(b64) {
    if (!b64 || !voiceReplyEnabled) return;
    try {
        if (currentAudioPlayer) currentAudioPlayer.pause();
        currentAudioPlayer = new Audio(`data:audio/mp3;base64,${b64}`);
        currentAudioPlayer.play().catch(() => {});
    } catch (e) {}
}

async function enhanceCurrentPrompt() {
    const inp = document.getElementById("commandInput");
    const btn = document.getElementById("enhancePromptBtn");
    if (!inp) return;
    const raw = inp.value.trim();
    if (raw.length < 2) {
        showNotification("Prompt Enhancer", "Type a short idea first, then tap ✨.", false, { skipStore: true });
        return;
    }
    if (btn) { btn.disabled = true; btn.innerText = "⏳"; }
    try {
        const res = await fetch(`${SERVER_URL}/api/prompt/enhance`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ prompt: raw })
        });
        const data = await res.json();
        if (data.success && data.enhanced_prompt) {
            inp.value = data.enhanced_prompt;
            autoResizeComposer(inp);
            inp.focus();
            showNotification("✨ Prompt Enhanced", "Ready to send — tweak or press Enter.", false, { skipStore: true });
        } else {
            showNotification("Enhancer", data.message || "Could not enhance prompt.", true, { skipStore: true });
        }
    } catch (e) {
        showNotification("Enhancer Error", "Could not reach server.", true, { skipStore: true });
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = "✨"; }
    }
}

// ==========================================================
// 10. LIVE GMAIL, ROLE & DURATION AUTOCOMPLETE ON ALL ADMIN COMMANDS
// ==========================================================
const SLASH_COMMANDS_CATALOG = [
    { cmd: "/help", desc: "Show KIZA command & feature guide", minRank: 5 },
    { cmd: "/telemetry", desc: "Open real-time telemetry & charts", minRank: 4 },
    { cmd: "/health", desc: "Run server diagnostic check", minRank: 4 },
    { cmd: "/userdata", desc: "List all registered users", minRank: 4 },
    { cmd: "/operative", desc: "List currently online users", minRank: 4 },
    { cmd: "/threats", desc: "View recent security threat logs", minRank: 4 },
    { cmd: "/wrongpass", desc: "Filter failed logins & lockouts", minRank: 4 },
    { cmd: "/notify ", desc: "Send alert: /notify [all|owner|mod|admin|email] [msg]", minRank: 4 },
    { cmd: "/giverank ", desc: "Set rank: /giverank [email] [owner|mod|admin|user]", minRank: 3 },
    { cmd: "/purge ", desc: "Remove user: /purge [email] | [Master_PIN]", minRank: 3 },
    { cmd: "/banip ", desc: "Ban IP: /banip [ip] [15m|1h|24h|7d|perm] [reason]", minRank: 3 },
    { cmd: "/unban ", desc: "Unban user or IP: /unban [all|email|ip]", minRank: 3 },
    { cmd: "/purgelog", desc: "View account removal audit trail", minRank: 3 },
    { cmd: "/lockdown ", desc: "Lock non-admin access globally", minRank: 4 },
    { cmd: "/removelock", desc: "Lift system lockdown", minRank: 2 },
    { cmd: "/whitelistip ", desc: "Permanently whitelist an IP", minRank: 2 },
    { cmd: "/clearthreats", desc: "Clear all security incident logs", minRank: 2 },
    { cmd: "/logoutall ", desc: "Sign out all other devices: /logoutall [PIN]", minRank: 5 }
];

const ROLE_AUTOCOMPLETE_PILLS = [
    { value: "owner", label: "owner", desc: "Rank 2 • Owner" },
    { value: "mod", label: "mod", desc: "Rank 3 • Moderator" },
    { value: "admin", label: "admin", desc: "Rank 4 • Admin" },
    { value: "user", label: "user", desc: "Rank 5 • Standard User" }
];

const DURATION_AUTOCOMPLETE_PILLS = [
    { value: "15m", label: "15m", desc: "15-minute cooldown ban" },
    { value: "1h", label: "1h", desc: "1-hour timed ban" },
    { value: "24h", label: "24h", desc: "24-hour timed ban" },
    { value: "7d", label: "7d", desc: "7-day extended ban" },
    { value: "perm", label: "perm", desc: "Permanent ban (10 years)" }
];

let acItemsActive = [];
let acSelectedIndex = 0;
let acUsersLastFetched = 0;

async function ensureAdminAutocompleteDataLoaded() {
    if (currentRankNum > 4 && !isMasterOwnerUser(currentDBUser)) return;
    if (Date.now() - acUsersLastFetched < 20000 && cachedOperatives.length) return;
    acUsersLastFetched = Date.now();
    try {
        const [uRes, sRes] = await Promise.all([
            fetch(`${SERVER_URL}/api/admin/users`).then((r) => r.json()).catch(() => null),
            fetch(`${SERVER_URL}/api/security/logs`).then((r) => r.json()).catch(() => null)
        ]);
        if (uRes?.success && Array.isArray(uRes.users)) {
            cachedOperatives = uRes.users;
            adminUsersCache = uRes.users;
        }
        if (sRes?.success) {
            adminSecurityCache = {
                logs: sRes.logs || [],
                banned_ips: sRes.banned_ips || [],
                whitelisted_ips: sRes.whitelisted_ips || [],
                can_delete: Boolean(sRes.can_delete)
            };
        }
    } catch (e) {}
}

function autoResizeComposer(el) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
}

async function handleComposerInput(el) {
    autoResizeComposer(el);
    const val = el.value || "";
    if (!val.startsWith("/")) {
        hideSlashAutocomplete();
        return;
    }
    await updateSlashAutocomplete(val);
}

async function updateSlashAutocomplete(rawVal) {
    const popup = document.getElementById("slashAutocompletePopup");
    if (!popup) return;

    const trimmedStart = rawVal.trimStart();
    const parts = trimmedStart.split(/\s+/);
    const hasTrailingSpace = /\s$/.test(rawVal);
    const cmdHead = (parts[0] || "").toLowerCase();
    const suggestions = [];

    // Stage 1: Command name autocomplete
    if (parts.length === 1 && !hasTrailingSpace) {
        SLASH_COMMANDS_CATALOG
            .filter((c) => currentRankNum <= c.minRank || isMasterOwnerUser(currentDBUser))
            .filter((c) => c.cmd.toLowerCase().startsWith(cmdHead))
            .forEach((c) => {
                suggestions.push({
                    title: c.cmd.trim(),
                    subtitle: c.desc,
                    badge: `Rank <= ${c.minRank}`,
                    apply: () => c.cmd
                });
            });
    } else if (["/purge", "/giverank", "/notify", "/unban", "/banip"].includes(cmdHead)) {
        await ensureAdminAutocompleteDataLoaded();
        const argIndex = hasTrailingSpace ? parts.length : parts.length - 1;
        const currentToken = hasTrailingSpace ? "" : (parts[parts.length - 1] || "").toLowerCase();

        // /giverank [email] [role]
        if (cmdHead === "/giverank") {
            if (argIndex === 1) {
                cachedOperatives
                    .filter((u) => u.rank_num > 1)
                    .filter((u) => !currentToken || (u.email || "").toLowerCase().includes(currentToken) || (u.display || "").toLowerCase().includes(currentToken))
                    .slice(0, 8)
                    .forEach((u) => {
                        const targetEmail = u.email || u.username;
                        suggestions.push({
                            title: targetEmail,
                            subtitle: `${u.display} • Currently ${u.role}`,
                            badge: `Rank ${u.rank_num}`,
                            apply: () => `/giverank ${targetEmail} `
                        });
                    });
            } else if (argIndex === 2) {
                const chosenEmail = parts[1];
                ROLE_AUTOCOMPLETE_PILLS
                    .filter((r) => !currentToken || r.value.startsWith(currentToken))
                    .forEach((r) => {
                        suggestions.push({
                            title: r.label,
                            subtitle: r.desc,
                            badge: "ROLE",
                            apply: () => `/giverank ${chosenEmail} ${r.value}`
                        });
                    });
            }
        }

        // /purge [email] | [PIN]
        if (cmdHead === "/purge" && argIndex === 1) {
            cachedOperatives
                .filter((u) => u.rank_num > 1 && u.username.toLowerCase() !== currentDBUser.toLowerCase())
                .filter((u) => !currentToken || (u.email || "").toLowerCase().includes(currentToken) || (u.display || "").toLowerCase().includes(currentToken))
                .slice(0, 8)
                .forEach((u) => {
                    const targetEmail = u.email || u.username;
                    suggestions.push({
                        title: targetEmail,
                        subtitle: `${u.display} • ${u.role}`,
                        badge: "PURGE",
                        apply: () => `/purge ${targetEmail} | `
                    });
                });
        }

        // /notify [all|owner|mod|admin|email] [message]
        if (cmdHead === "/notify" && argIndex === 1) {
            const targetPresets = [
                { val: "all", desc: "Broadcast to every user" },
                { val: "owner", desc: "Owners (Ranks 1–2)" },
                { val: "mod", desc: "Top 3 Ranks (Owners + Mods)" },
                { val: "admin", desc: "Admins & Owners" }
            ];
            targetPresets
                .filter((t) => !currentToken || t.val.startsWith(currentToken))
                .forEach((t) => {
                    suggestions.push({ title: t.val, subtitle: t.desc, badge: "GROUP", apply: () => `/notify ${t.val} ` });
                });
            cachedOperatives
                .filter((u) => !currentToken || (u.email || "").toLowerCase().includes(currentToken) || (u.display || "").toLowerCase().includes(currentToken))
                .slice(0, 6)
                .forEach((u) => {
                    const targetEmail = u.email || u.username;
                    suggestions.push({ title: targetEmail, subtitle: `Direct alert to ${u.display}`, badge: "EMAIL", apply: () => `/notify ${targetEmail} ` });
                });
        }

        // /unban [all|email|banned_ip]
        if (cmdHead === "/unban" && argIndex === 1) {
            if (!currentToken || "all".startsWith(currentToken)) {
                suggestions.push({ title: "all", subtitle: "Unban all active IP & account bans", badge: "GLOBAL", apply: () => `/unban all` });
            }
            (adminSecurityCache.banned_ips || [])
                .filter((b) => !currentToken || String(b.ip || "").toLowerCase().includes(currentToken))
                .slice(0, 6)
                .forEach((b) => {
                    suggestions.push({
                        title: b.ip,
                        subtitle: `${b.location || "Active ban"} • ${Math.max(1, Math.round((b.remaining_seconds || 0) / 60))}m left`,
                        badge: "BANNED",
                        apply: () => `/unban ${b.ip}`
                    });
                });
            cachedOperatives
                .filter((u) => !currentToken || (u.email || "").toLowerCase().includes(currentToken))
                .slice(0, 5)
                .forEach((u) => {
                    const targetEmail = u.email || u.username;
                    suggestions.push({ title: targetEmail, subtitle: `Clear bans/strikes for ${u.display}`, badge: "USER", apply: () => `/unban ${targetEmail}` });
                });
        }

        // /banip [ip] [duration] [reason]
        if (cmdHead === "/banip" && argIndex === 2) {
            const targetIp = parts[1];
            DURATION_AUTOCOMPLETE_PILLS
                .filter((d) => !currentToken || d.value.startsWith(currentToken))
                .forEach((d) => {
                    suggestions.push({
                        title: d.label,
                        subtitle: d.desc,
                        badge: "DURATION",
                        apply: () => `/banip ${targetIp} ${d.value} `
                    });
                });
        }
    }

    if (!suggestions.length) {
        hideSlashAutocomplete();
        return;
    }

    acItemsActive = suggestions;
    acSelectedIndex = 0;
    renderSlashAutocompletePopup();
}

function renderSlashAutocompletePopup() {
    const popup = document.getElementById("slashAutocompletePopup");
    if (!popup) return;
    popup.innerHTML = "";
    acItemsActive.forEach((item, idx) => {
        const div = document.createElement("div");
        div.className = `ac-item${idx === acSelectedIndex ? " selected" : ""}`;
        div.onmousedown = (e) => {
            e.preventDefault();
            applyAutocompleteSelection(idx);
        };
        div.innerHTML = `
            <div style="min-width:0;">
                <div style="font-weight:700; color:var(--accent-secondary);">${escapeHtml(item.title)}</div>
                <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(item.subtitle)}</div>
            </div>
            <span class="chip-btn" style="padding:2px 7px; font-size:10px; pointer-events:none;">${escapeHtml(item.badge || "")}</span>
        `;
        popup.appendChild(div);
    });
    popup.style.display = "flex";
}

function applyAutocompleteSelection(idx) {
    const item = acItemsActive[idx];
    const inp = document.getElementById("commandInput");
    if (!item || !inp) return;
    inp.value = item.apply();
    autoResizeComposer(inp);
    inp.focus();
    updateSlashAutocomplete(inp.value);
}

function hideSlashAutocomplete() {
    const popup = document.getElementById("slashAutocompletePopup");
    if (popup) popup.style.display = "none";
    acItemsActive = [];
    acSelectedIndex = 0;
}

function handleComposerKeydown(event) {
    if (acItemsActive.length) {
        if (event.key === "ArrowDown") {
            event.preventDefault();
            acSelectedIndex = (acSelectedIndex + 1) % acItemsActive.length;
            renderSlashAutocompletePopup();
            return;
        }
        if (event.key === "ArrowUp") {
            event.preventDefault();
            acSelectedIndex = (acSelectedIndex - 1 + acItemsActive.length) % acItemsActive.length;
            renderSlashAutocompletePopup();
            return;
        }
        if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) {
            event.preventDefault();
            applyAutocompleteSelection(acSelectedIndex);
            return;
        }
        if (event.key === "Escape") {
            hideSlashAutocomplete();
            return;
        }
    }
    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendCommand();
    }
}

// ==========================================================
// 11. SYNTAX-HIGHLIGHTED CODE CARDS + LIVE SANDBOX RUNNER
// ==========================================================
const SANDBOX_CODE_REGISTRY = {};
let codeBlockSeq = 0;

function renderRichMessageHtml(rawText) {
    let cleaned = String(rawText || "");

    // Zero-Trust confirmation banner
    let ztHtml = "";
    const ztMatch = cleaned.match(/\[ZERO_TRUST_CONFIRM:([^\]]+)\]/i);
    if (ztMatch) {
        const ztCmd = ztMatch[1].trim();
        cleaned = cleaned.replace(ztMatch[0], "").trim();
        ztHtml = `<div class="memory-suggest-chip" style="border-color:var(--warn);">
            <span>🛡️ Confirm sensitive command: <code>${escapeHtml(ztCmd)}</code></span>
            <button type="button" class="btn-primary" style="padding:5px 10px; font-size:11.5px;" onclick="executeConfirmedCommand('${escapeHtml(ztCmd).replace(/'/g, "\\'")}')">✓ Confirm & Execute</button>
        </div>`;
    }

    // Strip internal tags from visible prose
    cleaned = cleaned
        .replace(/\[(?:MEDIA_ID|MEDIA_TITLE|ACTION):[^\]]+\]/gi, "")
        .replace(/\[CONTINUITY_EDIT\]/gi, "")
        .replace(/\[(?:GENERATE_IMAGE|GENERATE_VIDEO):[^\]]+\]/gi, "")
        .replace(/\[GENERATE_FILE:[^\]]+\]/gi, "")
        .replace(/^AI_INTRO:\s*/gim, "")
        .trim();

    let html = "";
    if (window.marked) {
        try {
            html = window.marked.parse(cleaned, { breaks: true, gfm: true });
        } catch (e) {
            html = `<div style="white-space:pre-wrap;">${escapeHtml(cleaned)}</div>`;
        }
    } else {
        html = `<div style="white-space:pre-wrap;">${escapeHtml(cleaned)}</div>`;
    }

    return ztHtml + html;
}

function enhanceRenderedCodeCards(rootEl) {
    if (!rootEl) return;
    const pres = rootEl.querySelectorAll("pre");
    pres.forEach((pre) => {
        if (pre.closest(".code-card")) return;
        const codeEl = pre.querySelector("code");
        const rawCode = codeEl ? codeEl.textContent : pre.textContent;
        const classStr = codeEl ? (codeEl.className || "") : "";
        const langMatch = classStr.match(/language-([a-z0-9_+-]+)/i);
        const lang = (langMatch ? langMatch[1] : "text").toLowerCase();
        const blockId = `kcode_${++codeBlockSeq}`;
        SANDBOX_CODE_REGISTRY[blockId] = { code: rawCode, lang };

        let highlightedHtml = "";
        if (window.hljs) {
            try {
                highlightedHtml = (lang !== "text" && window.hljs.getLanguage(lang))
                    ? window.hljs.highlight(rawCode, { language: lang }).value
                    : window.hljs.highlightAuto(rawCode).value;
            } catch (e) {
                highlightedHtml = escapeHtml(rawCode);
            }
        } else {
            highlightedHtml = escapeHtml(rawCode);
        }

        const lines = highlightedHtml.replace(/\n$/, "").split("\n");
        const linesHtml = lines.map((ln, idx) =>
            `<div class="code-line"><span class="code-line-num">${idx + 1}</span><span class="code-line-text">${ln || " "}</span></div>`
        ).join("");

        const isRunnable = ["html", "htm", "svg", "javascript", "js"].includes(lang) || /<html|<body|<script/i.test(rawCode);
        const card = document.createElement("div");
        card.className = "code-card";
        card.innerHTML = `
            <div class="code-card-header">
                <span class="code-lang-badge">${escapeHtml(lang)} • ${lines.length} lines</span>
                <div class="code-card-tools">
                    <button type="button" class="chip-btn" style="padding:3px 7px; font-size:10.5px;" onclick="toggleCodeCardWrap('${blockId}')">↩ Wrap</button>
                    <button type="button" class="chip-btn" style="padding:3px 7px; font-size:10.5px;" onclick="copyCodeCard('${blockId}', this)">📋 Copy</button>
                    ${isRunnable ? `<button type="button" class="chip-btn" style="padding:3px 7px; font-size:10.5px; border-color:var(--accent-primary);" onclick="openSandboxWithCode('${blockId}')">▶ Run in Sandbox</button>` : ""}
                </div>
            </div>
            <div id="${blockId}_body" class="code-card-body">${linesHtml}</div>
        `;
        pre.replaceWith(card);
    });
}

function toggleCodeCardWrap(blockId) {
    const body = document.getElementById(`${blockId}_body`);
    if (body) body.classList.toggle("wrap-lines");
}

async function copyCodeCard(blockId, btn) {
    const entry = SANDBOX_CODE_REGISTRY[blockId];
    if (!entry) return;
    try {
        await navigator.clipboard.writeText(entry.code);
        if (btn) {
            const old = btn.innerText;
            btn.innerText = "✓ Copied";
            setTimeout(() => { btn.innerText = old; }, 1400);
        }
    } catch (e) {}
}

function openSandboxWithCode(blockId) {
    const entry = SANDBOX_CODE_REGISTRY[blockId];
    if (!entry) return;
    const modal = document.getElementById("sandboxModal");
    const frame = document.getElementById("sandboxFrame");
    const title = document.getElementById("sandboxTitle");
    if (!modal || !frame) return;

    let docHtml = entry.code;
    if (entry.lang === "js" || entry.lang === "javascript") {
        docHtml = `<!DOCTYPE html><html><body style="font-family:monospace;padding:16px;background:#0f172a;color:#e2e8f0;"><pre id="out"></pre><script>
            const out = document.getElementById('out');
            const origLog = console.log;
            console.log = (...a) => { out.textContent += a.map(x => typeof x === 'object' ? JSON.stringify(x, null, 2) : String(x)).join(' ') + '\\n'; origLog(...a); };
            try { ${entry.code} } catch (err) { out.textContent += 'ERROR: ' + err.message; }
        <\/script></body></html>`;
    }
    if (title) title.innerText = `▶ Live Sandbox (${entry.lang.toUpperCase()})`;
    frame.srcdoc = docHtml;
    modal.style.display = "flex";
}

function closeSandboxModal() {
    const modal = document.getElementById("sandboxModal");
    const frame = document.getElementById("sandboxFrame");
    if (frame) frame.srcdoc = "";
    if (modal) modal.style.display = "none";
}

// ==========================================================
// 12. EDIT PROMPT & CONVERSATION BRANCHING (< 1 / 2 >) + RENDERING
// ==========================================================
function logAction(text) {
    appendSingleMessageBubble("kiza", String(text || "").replace(/^\[KIZA\]:\s*/i, ""));
}

function appendSingleMessageBubble(role, text, opts = {}) {
    const log = document.getElementById("actionLog");
    if (!log) return null;
    const row = document.createElement("div");
    row.className = `msg-row ${role}${opts.isError ? " error" : ""}`;
    row.innerHTML = `
        <div class="msg-bubble">
            <div class="msg-head"><span>${role === "user" ? `👤 ${escapeHtml(currentUser)}` : "⚡ KIZA"}</span></div>
            <div class="msg-body">${renderRichMessageHtml(text)}</div>
        </div>
    `;
    log.appendChild(row);
    enhanceRenderedCodeCards(row);
    log.scrollTop = log.scrollHeight;
    return row;
}

function appendConversationTurnToFeed(turnIdx) {
    const log = document.getElementById("actionLog");
    if (!log) return null;
    const branches = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    if (!branches.length) return null;

    const sel = Math.min(branches.length - 1, Math.max(0, (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (branches.length - 1)));
    if (!activeBranchSelection[currentSessionId]) activeBranchSelection[currentSessionId] = {};
    activeBranchSelection[currentSessionId][turnIdx] = sel;
    const active = branches[sel];

    let turnWrap = document.getElementById(`turn_wrap_${currentSessionId}_${turnIdx}`);
    if (!turnWrap) {
        turnWrap = document.createElement("div");
        turnWrap.id = `turn_wrap_${currentSessionId}_${turnIdx}`;
        turnWrap.style.cssText = "display:flex; flex-direction:column; gap:var(--msg-gap);";
        log.appendChild(turnWrap);
    }

    const pagerHtml = branches.length > 1
        ? `<span class="branch-pager">
            <button type="button" onclick="switchTurnBranch(${turnIdx}, -1)" title="Previous version">‹</button>
            <span>${sel + 1} / ${branches.length}</span>
            <button type="button" onclick="switchTurnBranch(${turnIdx}, 1)" title="Next version">›</button>
           </span>`
        : "";

    turnWrap.innerHTML = `
        <div class="msg-row user">
            <div class="msg-bubble">
                <div class="msg-head">
                    <span>👤 ${escapeHtml(currentUser)}</span>
                    <div style="display:flex; align-items:center; gap:6px;">
                        ${pagerHtml}
                        <button type="button" class="mini-icon-btn" onclick="openInlinePromptEditor(${turnIdx})" title="Edit prompt & branch response">✏️ Edit</button>
                    </div>
                </div>
                <div id="user_text_${turnIdx}" style="white-space:pre-wrap;">${escapeHtml(active.userText)}</div>
                <div id="user_edit_box_${turnIdx}" style="display:none; flex-direction:column; gap:6px; margin-top:6px;">
                    <textarea id="user_edit_input_${turnIdx}" class="kiza-textarea" rows="2">${escapeHtml(active.userText)}</textarea>
                    <div style="display:flex; gap:6px; justify-content:flex-end;">
                        <button type="button" class="btn-ghost" style="padding:4px 10px; font-size:11.5px;" onclick="cancelInlinePromptEditor(${turnIdx})">Cancel</button>
                        <button type="button" class="btn-primary" style="padding:4px 10px; font-size:11.5px;" onclick="submitEditedPromptBranch(${turnIdx})">↻ Send New Version</button>
                    </div>
                </div>
            </div>
        </div>
        <div class="msg-row kiza${active.isError ? " error" : ""}">
            <div class="msg-bubble">
                <div class="msg-head">
                    <span>⚡ KIZA</span>
                    ${pagerHtml}
                </div>
                <div id="turn_plan_${turnIdx}"></div>
                <div id="turn_body_${turnIdx}" class="msg-body">${active.assistantText ? renderRichMessageHtml(active.assistantText) : '<span style="color:var(--text-muted);">Thinking...</span>'}</div>
                <div id="turn_media_${turnIdx}"></div>
                <div id="turn_sources_${turnIdx}"></div>
                <div id="turn_memory_${turnIdx}"></div>
                <div class="msg-actions">
                    <button type="button" class="chip-btn" style="padding:3px 8px; font-size:11px;" onclick="copyTurnAssistantText(${turnIdx}, this)">📋 Copy</button>
                    <button type="button" class="chip-btn" style="padding:3px 8px; font-size:11px;" onclick="regenerateTurnBranch(${turnIdx})">↻ Regenerate</button>
                </div>
            </div>
        </div>
    `;

    enhanceRenderedCodeCards(turnWrap);
    renderTurnMediaExtras(turnIdx, active);
    renderTurnSourcesBar(turnIdx, active.sources || []);
    if (active.memorySuggestion && !active.memoryDismissed) {
        renderTurnMemorySuggestionChip(turnIdx, active.memorySuggestion);
    }
    if (window.renderMathInElement) {
        try {
            window.renderMathInElement(turnWrap, {
                delimiters: [
                    { left: "$$", right: "$$", display: true },
                    { left: "$", right: "$", display: false }
                ],
                throwOnError: false
            });
        } catch (e) {}
    }
    return turnWrap;
}

function renderTurnMediaExtras(turnIdx, branchObj) {
    const slot = document.getElementById(`turn_media_${turnIdx}`);
    if (!slot || !branchObj) return;
    slot.innerHTML = "";

    // Persisted media loaded from DB mediaMap
    const midMatch = String(branchObj.assistantText || "").match(/\[MEDIA_ID:([^\]]+)\]/i);
    const savedMedia = (midMatch && branchObj.mediaMap) ? branchObj.mediaMap[midMatch[1].trim()] : null;

    const imgB64 = branchObj.imageBase64 || savedMedia?.payload?.image_base64;
    if (imgB64) {
        const title = branchObj.imageTitle || savedMedia?.payload?.title || "Generated Image";
        const card = document.createElement("div");
        card.className = "inline-media-card";
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; font-size:11.5px;">
                <b>🖼️ ${escapeHtml(title)}</b>
                <a class="chip-btn" href="${imgB64}" download="${escapeHtml(title.replace(/\s+/g, '_'))}.jpg" style="text-decoration:none; padding:3px 8px;">⬇ Download</a>
            </div>
            <img src="${imgB64}" alt="${escapeHtml(title)}" />
        `;
        slot.appendChild(card);
    }

    const frames = branchObj.videoFrames || savedMedia?.payload?.frames;
    if (Array.isArray(frames) && frames.length) {
        const title = branchObj.videoTitle || savedMedia?.payload?.title || "Generated Storyboard Clip";
        const card = document.createElement("div");
        card.className = "inline-media-card";
        card.innerHTML = `
            <div style="font-size:11.5px; font-weight:700; margin-bottom:6px;">🎬 ${escapeHtml(title)} (${frames.length} Keyframes)</div>
            <div style="display:grid; grid-template-columns:repeat(2, 1fr); gap:6px;">
                ${frames.map((f, i) => `<img src="${f}" alt="Frame ${i + 1}" style="border-radius:8px;" />`).join("")}
            </div>
        `;
        slot.appendChild(card);
    }

    // Inline generated file card hook (works with studio.js if present)
    const fileMatch = String(branchObj.assistantText || "").match(/\[GENERATE_FILE:([^:\]]+):([^:\]]+):?([^\]]*)\]/i);
    if (fileMatch) {
        const [, ext, topic, theme] = fileMatch;
        const card = document.createElement("div");
        card.className = "inline-file-card";
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <span style="font-size:12px; font-weight:700;">📄 ${escapeHtml(topic)} (.${escapeHtml(ext.toUpperCase())}) • ${escapeHtml(theme || "emerald")}</span>
                <button type="button" class="btn-primary" style="padding:5px 11px; font-size:11.5px;" onclick="downloadGeneratedDocumentFromTurn(${turnIdx})">⬇ Download .${escapeHtml(ext.toUpperCase())}</button>
            </div>
        `;
        slot.appendChild(card);
    }
}

function downloadGeneratedDocumentFromTurn(turnIdx) {
    const branches = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const sel = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (branches.length - 1);
    const active = branches[sel];
    if (!active) return;
    if (typeof exportKizaGeneratedFile === "function") {
        exportKizaGeneratedFile(active.assistantText);
        return;
    }
    const blob = new Blob([active.assistantText], { type: "text/plain;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `KIZA_Document_${Date.now()}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function renderTurnSourcesBar(turnIdx, sources) {
    const slot = document.getElementById(`turn_sources_${turnIdx}`);
    if (!slot) return;
    if (!Array.isArray(sources) || !sources.length) { slot.innerHTML = ""; return; }
    slot.innerHTML = `<div style="font-size:11px; color:var(--text-muted); margin-top:8px; font-weight:700;">🌐 Verified Sources</div>
        <div class="source-chip-bar">${sources.map((s) =>
            `<a class="source-chip" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(s.title)}">🔗 ${escapeHtml(s.domain || s.title)}</a>`
        ).join("")}</div>`;
}

function renderTurnMemorySuggestionChip(turnIdx, noteText) {
    const slot = document.getElementById(`turn_memory_${turnIdx}`);
    if (!slot || !noteText) return;
    slot.innerHTML = `
        <div class="memory-suggest-chip">
            <span>🧠 Save to Memory Vault? <b>"${escapeHtml(noteText)}"</b></span>
            <div style="display:flex; gap:6px;">
                <button type="button" class="btn-primary" style="padding:4px 10px; font-size:11px;" onclick="confirmSaveMemorySuggestion(${turnIdx})">Save</button>
                <button type="button" class="btn-ghost" style="padding:4px 8px; font-size:11px;" onclick="dismissMemorySuggestion(${turnIdx})">Ignore</button>
            </div>
        </div>
    `;
}

async function confirmSaveMemorySuggestion(turnIdx) {
    const branches = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const sel = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (branches.length - 1);
    const active = branches[sel];
    if (!active?.memorySuggestion) return;
    try {
        const res = await fetch(`${SERVER_URL}/api/profile/append_memory`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ note: active.memorySuggestion })
        });
        const data = await res.json();
        if (data.success) {
            active.memoryDismissed = true;
            const slot = document.getElementById(`turn_memory_${turnIdx}`);
            if (slot) slot.innerHTML = `<div style="font-size:11.5px; color:var(--success); margin-top:6px;">✓ ${escapeHtml(data.message)}</div>`;
        }
    } catch (e) {}
}

function dismissMemorySuggestion(turnIdx) {
    const branches = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const sel = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (branches.length - 1);
    if (branches[sel]) branches[sel].memoryDismissed = true;
    const slot = document.getElementById(`turn_memory_${turnIdx}`);
    if (slot) slot.innerHTML = "";
}

function openInlinePromptEditor(turnIdx) {
    const txt = document.getElementById(`user_text_${turnIdx}`);
    const box = document.getElementById(`user_edit_box_${turnIdx}`);
    const inp = document.getElementById(`user_edit_input_${turnIdx}`);
    if (txt) txt.style.display = "none";
    if (box) box.style.display = "flex";
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
}

function cancelInlinePromptEditor(turnIdx) {
    const txt = document.getElementById(`user_text_${turnIdx}`);
    const box = document.getElementById(`user_edit_box_${turnIdx}`);
    if (txt) txt.style.display = "block";
    if (box) box.style.display = "none";
}

function switchTurnBranch(turnIdx, delta) {
    const branches = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    if (branches.length <= 1) return;
    const cur = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? 0;
    const next = (cur + delta + branches.length) % branches.length;
    activeBranchSelection[currentSessionId][turnIdx] = next;
    appendConversationTurnToFeed(turnIdx);
}

async function submitEditedPromptBranch(turnIdx) {
    const inp = document.getElementById(`user_edit_input_${turnIdx}`);
    const edited = (inp?.value || "").trim();
    if (!edited) return;
    cancelInlinePromptEditor(turnIdx);
    const existingBranches = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const firstMsgId = existingBranches[0]?.uId || null;
    await executeStreamingChatTurn(edited, { targetTurnIdx: turnIdx, replaceFromMsgId: firstMsgId });
}

async function regenerateTurnBranch(turnIdx) {
    const branches = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const sel = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (branches.length - 1);
    const active = branches[sel];
    if (!active?.userText) return;
    await executeStreamingChatTurn(active.userText, { targetTurnIdx: turnIdx, replaceFromMsgId: active.uId || null });
}

async function copyTurnAssistantText(turnIdx, btn) {
    const branches = (conversationBranches[currentSessionId] || {})[turnIdx] || [];
    const sel = (activeBranchSelection[currentSessionId] || {})[turnIdx] ?? (branches.length - 1);
    const active = branches[sel];
    if (!active?.assistantText) return;
    try {
        await navigator.clipboard.writeText(active.assistantText);
        if (btn) {
            const old = btn.innerText;
            btn.innerText = "✓ Copied";
            setTimeout(() => { btn.innerText = old; }, 1400);
        }
    } catch (e) {}
}

// ==========================================================
// 13. TRUE TOKEN-BY-TOKEN SSE STREAMING CHAT ENGINE
// ==========================================================
async function executeConfirmedCommand(cmdStr) {
    await executeStreamingChatTurn(cmdStr, { humanConfirmed: true });
}

async function sendCommand() {
    const inp = document.getElementById("commandInput");
    if (!inp || isSendingMessage) return;
    hideSlashAutocomplete();
    const rawUserText = inp.value.trim();
    if (!rawUserText && !attachedFilesQueue.length) return;

    const displayPrompt = rawUserText || `Analyze attached file(s): ${attachedFilesQueue.map((f) => f.name).join(", ")}`;
    const workspaceBlock = buildMultiFileWorkspacePayload();
    const fullCommand = displayPrompt + workspaceBlock;
    const refImg = attachedImageBase64;
    const hasAttachedImg = Boolean(refImg);

    inp.value = "";
    autoResizeComposer(inp);
    clearAllAttachedFiles();

    await executeStreamingChatTurn(displayPrompt, {
        fullCommand,
        imageBase64: refImg,
        isAttachedImage: hasAttachedImg
    });
}

async function executeStreamingChatTurn(displayPrompt, opts = {}) {
    if (isSendingMessage) return;
    isSendingMessage = true;
    const sendBtn = document.getElementById("sendBtn");
    if (sendBtn) { sendBtn.disabled = true; sendBtn.innerText = "⏳"; }

    if (!conversationBranches[currentSessionId]) conversationBranches[currentSessionId] = {};
    if (!activeBranchSelection[currentSessionId]) activeBranchSelection[currentSessionId] = {};

    const existingKeys = Object.keys(conversationBranches[currentSessionId]).map(Number);
    const turnIdx = (typeof opts.targetTurnIdx === "number")
        ? opts.targetTurnIdx
        : (existingKeys.length ? Math.max(...existingKeys) + 1 : 0);

    if (!conversationBranches[currentSessionId][turnIdx]) {
        conversationBranches[currentSessionId][turnIdx] = [];
    }

    const branchObj = {
        userText: displayPrompt,
        assistantText: "",
        isError: false,
        uId: null,
        aId: null,
        sources: [],
        memorySuggestion: null,
        memoryDismissed: false,
        imageBase64: null,
        imageTitle: "",
        videoFrames: null,
        videoTitle: "",
        ts: Date.now()
    };
    conversationBranches[currentSessionId][turnIdx].push(branchObj);
    activeBranchSelection[currentSessionId][turnIdx] = conversationBranches[currentSessionId][turnIdx].length - 1;
    appendConversationTurnToFeed(turnIdx);

    const log = document.getElementById("actionLog");
    if (log) log.scrollTop = log.scrollHeight;

    const bodyPayload = {
        command: opts.fullCommand || displayPrompt,
        image_base64: opts.imageBase64 || null,
        is_attached_image: Boolean(opts.isAttachedImage),
        personality: document.getElementById("personalitySelect")?.value || "helpful",
        session_id: currentSessionId,
        human_confirmed: Boolean(opts.humanConfirmed),
        custom_gem_name: activeCustomGem?.name || null,
        custom_gem_prompt: activeCustomGem?.prompt || null,
        client_gps: cachedClientGPS,
        client_country_code: cachedClientCountryCode,
        client_country_name: cachedClientCountryName,
        speed_mode: userSettings.speedMode || "balanced",
        replace_from_msg_id: opts.replaceFromMsgId || null
    };

    try {
        const resp = await fetch(`${SERVER_URL}/api/chat/stream`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(bodyPayload)
        });

        if (!resp.ok || !resp.body) {
            throw new Error(`Server responded ${resp.status}`);
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let sseBuffer = "";
        let lastRenderTs = 0;

        const paintStreamingText = (forceFinal = false) => {
            const now = Date.now();
            if (!forceFinal && now - lastRenderTs < 35) return;
            lastRenderTs = now;
            const bodyEl = document.getElementById(`turn_body_${turnIdx}`);
            if (bodyEl) {
                bodyEl.innerHTML = renderRichMessageHtml(branchObj.assistantText);
                if (forceFinal) enhanceRenderedCodeCards(bodyEl);
            }
            if (log) log.scrollTop = log.scrollHeight;
        };

        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            sseBuffer += decoder.decode(value, { stream: true });
            const chunks = sseBuffer.split("\n\n");
            sseBuffer = chunks.pop() || "";

            for (const rawEvent of chunks) {
                const line = rawEvent.trim();
                if (!line.startsWith("data:")) continue;
                let evt = null;
                try { evt = JSON.parse(line.slice(5).trim()); } catch (e) { continue; }
                if (!evt) continue;

                if (evt.type === "plan" && Array.isArray(evt.steps) && evt.steps.length) {
                    const planEl = document.getElementById(`turn_plan_${turnIdx}`);
                    if (planEl) {
                        planEl.innerHTML = `<div class="plan-box">${evt.steps.map((s) => `<div>✓ ${escapeHtml(s)}</div>`).join("")}</div>`;
                    }
                } else if (evt.type === "sources" && Array.isArray(evt.sources)) {
                    branchObj.sources = evt.sources;
                    renderTurnSourcesBar(turnIdx, evt.sources);
                } else if (evt.type === "memory_suggestion" && evt.note) {
                    branchObj.memorySuggestion = evt.note;
                    renderTurnMemorySuggestionChip(turnIdx, evt.note);
                } else if (evt.type === "media_image" && evt.image_base64) {
                    branchObj.imageBase64 = evt.image_base64;
                    branchObj.imageTitle = evt.title || "Generated Image";
                    renderTurnMediaExtras(turnIdx, branchObj);
                } else if (evt.type === "media_video" && Array.isArray(evt.frames)) {
                    branchObj.videoFrames = evt.frames;
                    branchObj.videoTitle = evt.title || "Generated Clip";
                    renderTurnMediaExtras(turnIdx, branchObj);
                } else if (evt.type === "msg_ids") {
                    branchObj.uId = evt.user_msg_id || null;
                    branchObj.aId = evt.assistant_msg_id || null;
                } else if (evt.type === "token") {
                    branchObj.assistantText += (evt.text || "");
                    if (evt.is_error) branchObj.isError = true;
                    paintStreamingText(false);
                } else if (evt.type === "audio" && evt.audio_base64) {
                    playServerAudioBase64(evt.audio_base64);
                }
            }
        }

        // Handle special server action tags after stream finishes
        if (/\[ACTION:OPEN_TELEMETRY\]/i.test(branchObj.assistantText)) {
            openTelemetryModal();
        }
        if (/\[PURGE_PIN_REQUIRED\]/i.test(branchObj.assistantText)) {
            const pin = prompt("Enter Master Owner Purge PIN to confirm user removal:");
            if (pin && /^\d{4,8}$/.test(pin.trim())) {
                isSendingMessage = false;
                await executeStreamingChatTurn(`${displayPrompt} | ${pin.trim()}`, { targetTurnIdx: turnIdx });
                return;
            }
        }

        appendConversationTurnToFeed(turnIdx);
        refreshSidebarChatSessions();
    } catch (err) {
        branchObj.isError = true;
        branchObj.assistantText = `⚠️ Connection error: ${err.message || "Could not reach KIZA backend."}`;
        appendConversationTurnToFeed(turnIdx);
    } finally {
        isSendingMessage = false;
        if (sendBtn) { sendBtn.disabled = false; sendBtn.innerText = "Send"; }
    }
}

// ==========================================================
// 14. VISUAL ADMIN COMMAND DASHBOARD (USERS, BANS, RATE LIMITS, LOGS)
// ==========================================================
function openAdminDashboardModal() {
    const m = document.getElementById("adminDashboardModal");
    if (m) m.style.display = "flex";
    switchAdminTab(activeAdminTab || "users");
}

function closeAdminDashboardModal() {
    const m = document.getElementById("adminDashboardModal");
    if (m) m.style.display = "none";
}

function switchAdminTab(tabName) {
    activeAdminTab = tabName;
    ["users", "bans", "ratelimits", "logs"].forEach((t) => {
        const cap = t.charAt(0).toUpperCase() + t.slice(1);
        const btn = document.getElementById(`adminTabBtn${cap}`);
        const pane = document.getElementById(`adminTab${cap}`);
        if (btn) btn.classList.toggle("active", t === tabName);
        if (pane) pane.style.display = (t === tabName) ? "flex" : "none";
    });
    refreshActiveAdminTab();
}

async function refreshActiveAdminTab() {
    if (activeAdminTab === "users") await loadAdminUsersTab();
    else if (activeAdminTab === "bans" || activeAdminTab === "logs") await loadAdminSecurityTabs();
    else if (activeAdminTab === "ratelimits") await loadAdminRateLimitsTab();
}

async function loadAdminUsersTab() {
    const box = document.getElementById("adminUsersContainer");
    if (box) box.innerHTML = `<div style="padding:14px; color:var(--text-muted);">Loading users...</div>`;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/admin/users`)).json();
        if (data.success) {
            adminUsersCache = data.users || [];
            cachedOperatives = adminUsersCache;
            renderAdminUsersTable();
        } else if (box) {
            box.innerHTML = `<div style="color:var(--danger);">${escapeHtml(data.message || "Unauthorized")}</div>`;
        }
    } catch (e) {}
}

function renderAdminUsersTable() {
    const box = document.getElementById("adminUsersContainer");
    if (!box) return;
    const q = (document.getElementById("adminUserSearchInput")?.value || "").trim().toLowerCase();
    const rows = adminUsersCache.filter((u) =>
        !q || (u.email || "").toLowerCase().includes(q) || (u.display || "").toLowerCase().includes(q) || (u.role || "").toLowerCase().includes(q)
    );
    if (!rows.length) {
        box.innerHTML = `<div style="padding:14px; color:var(--text-muted);">No matching users.</div>`;
        return;
    }
    box.innerHTML = "";
    rows.forEach((u) => {
        const isMasterRow = u.rank_num === 1;
        const targetId = u.email || u.username;
        const roleKey = u.role.includes("OWNER") ? "owner" : (u.role.includes("MOD") ? "mod" : (u.role.includes("ADMIN") ? "admin" : "user"));
        const card = document.createElement("div");
        card.className = "notif-item";
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div style="min-width:180px;">
                    <b style="font-size:12.5px;">${escapeHtml(u.display)}</b>
                    <span class="chip-btn" style="padding:1px 6px; font-size:10px; margin-left:6px;">Rank ${u.rank_num} • ${escapeHtml(u.role)}</span>
                    ${u.is_banned ? `<span class="chip-btn" style="padding:1px 6px; font-size:10px; color:var(--danger); border-color:var(--danger);">BANNED (${Math.max(1, Math.round(u.ban_remaining / 60))}m)</span>` : ""}
                    <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(targetId)}</div>
                </div>
                ${isMasterRow ? `<span style="font-size:11px; color:var(--accent-secondary); font-weight:700;">👑 Protected</span>` : `
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <select class="kiza-select" style="width:auto; padding:4px 8px; font-size:11px;" onchange="adminInlineChangeRole('${escapeHtml(targetId)}', this.value)">
                        <option value="owner" ${roleKey === "owner" ? "selected" : ""}>Owner (R2)</option>
                        <option value="mod" ${roleKey === "mod" ? "selected" : ""}>Mod (R3)</option>
                        <option value="admin" ${roleKey === "admin" ? "selected" : ""}>Admin (R4)</option>
                        <option value="user" ${roleKey === "user" ? "selected" : ""}>User (R5)</option>
                    </select>
                    ${u.is_banned
                        ? `<button type="button" class="chip-btn" onclick="adminUnbanTarget('${escapeHtml(targetId)}')">🔓 Unban</button>`
                        : `<button type="button" class="chip-btn" style="color:var(--warn);" onclick="adminQuickBanUser('${escapeHtml(targetId)}')">🚫 Ban 1h</button>`
                    }
                    <button type="button" class="chip-btn" style="color:var(--danger);" onclick="adminPurgeUserFromDashboard('${escapeHtml(targetId)}')">🗑️ Purge</button>
                </div>`}
            </div>
        `;
        box.appendChild(card);
    });
}

async function adminInlineChangeRole(targetUser, role) {
    try {
        const data = await (await fetch(`${SERVER_URL}/api/admin/set_role`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ target_user: targetUser, role })
        })).json();
        showNotification(data.success ? "Role Updated" : "Denied", data.message || "", !data.success, { force: true });
        loadAdminUsersTab();
    } catch (e) {}
}

async function adminQuickBanUser(targetUser) {
    try {
        const data = await (await fetch(`${SERVER_URL}/api/admin/ban`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ target: targetUser, ban_type: "user", duration: "1h", reason: "Admin Dashboard 1-Click Ban" })
        })).json();
        showNotification(data.success ? "User Banned" : "Denied", data.message || "", !data.success, { force: true });
        loadAdminUsersTab();
    } catch (e) {}
}

async function submitAdminQuickBan() {
    const target = (document.getElementById("adminQuickBanTarget")?.value || "").trim();
    const ban_type = document.getElementById("adminQuickBanType")?.value || "user";
    const duration = document.getElementById("adminQuickBanDuration")?.value || "1h";
    const reason = (document.getElementById("adminQuickBanReason")?.value || "").trim() || "Admin Dashboard Ban";
    if (!target) return;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/admin/ban`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ target, ban_type, duration, reason })
        })).json();
        showNotification(data.success ? "Ban Applied" : "Failed", data.message || "", !data.success, { force: true });
        document.getElementById("adminQuickBanTarget").value = "";
        loadAdminSecurityTabs();
    } catch (e) {}
}

async function adminUnbanTarget(target) {
    try {
        const data = await (await fetch(`${SERVER_URL}/api/admin/unban`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ target })
        })).json();
        showNotification(data.success ? "Unbanned" : "Failed", data.message || "", !data.success, { force: true });
        refreshActiveAdminTab();
    } catch (e) {}
}

async function adminPurgeUserFromDashboard(targetUser) {
    const pin = prompt(`Enter Master Owner Purge PIN to permanently delete "${targetUser}":`);
    if (!pin) return;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/admin/purge_user`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ target_user: targetUser, purge_pin: pin.trim() })
        })).json();
        showNotification(data.success ? "Account Purged" : "Denied", data.message || "", !data.success, { force: true });
        loadAdminUsersTab();
    } catch (e) {}
}

async function loadAdminSecurityTabs() {
    try {
        const data = await (await fetch(`${SERVER_URL}/api/security/logs`)).json();
        if (!data.success) return;
        adminSecurityCache = data;

        const bansBox = document.getElementById("adminBansContainer");
        if (bansBox) {
            const bans = data.banned_ips || [];
            bansBox.innerHTML = bans.length ? "" : `<div style="padding:14px; color:var(--text-muted);">No active IP or account bans.</div>`;
            bans.forEach((b) => {
                const row = document.createElement("div");
                row.className = "notif-item";
                row.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                    <span><b>${escapeHtml(b.ip)}</b> • ${escapeHtml(b.location)} • <small style="color:var(--warn);">${Math.max(1, Math.round((b.remaining_seconds || 0) / 60))}m left</small></span>
                    <button type="button" class="chip-btn" onclick="adminUnbanTarget('${escapeHtml(b.ip)}')">🔓 Unban</button>
                </div>`;
                bansBox.appendChild(row);
            });
        }

        const logsBox = document.getElementById("adminLogsContainer");
        const clearBtn = document.getElementById("adminClearLogsBtn");
        if (clearBtn) clearBtn.style.display = data.can_delete ? "inline-flex" : "none";
        if (logsBox) {
            const logs = data.logs || [];
            logsBox.innerHTML = logs.length ? "" : `<div style="padding:14px; color:var(--text-muted);">No security incidents logged.</div>`;
            logs.forEach((l) => {
                const row = document.createElement("div");
                row.className = "notif-item";
                row.innerHTML = `
                    <div class="notif-header">
                        <b style="color:var(--danger); font-size:12px;">${escapeHtml(l.event_type)}</b>
                        <span style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(l.timestamp)}</span>
                    </div>
                    <div style="font-size:11.5px;">User: <b>${escapeHtml(l.username)}</b> • IP: <b>${escapeHtml(l.ip_address)}</b></div>
                    <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(l.details)}</div>
                `;
                logsBox.appendChild(row);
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
    const box = document.getElementById("adminRateLimitsContainer");
    if (!box) return;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/admin/rate_limits`)).json();
        const rows = data.rate_limits || [];
        box.innerHTML = rows.length ? "" : `<div style="padding:14px; color:var(--text-muted);">No active request buckets in the last 60 seconds.</div>`;
        rows.forEach((r) => {
            const pct = Math.min(100, Math.round((r.requests_last_min / (r.limit || 120)) * 100));
            const row = document.createElement("div");
            row.className = "notif-item";
            row.innerHTML = `
                <div style="display:flex; justify-content:space-between; font-size:12px;">
                    <b>${escapeHtml(r.ip)} ${r.whitelisted ? "🛡️" : ""}</b>
                    <span>${r.requests_last_min} / ${r.limit} req/min (${pct}%)</span>
                </div>
                <div style="height:6px; border-radius:999px; background:rgba(255,255,255,0.08); overflow:hidden; margin-top:4px;">
                    <div style="height:100%; width:${pct}%; background:${pct > 80 ? 'var(--danger)' : 'var(--accent-primary)'};"></div>
                </div>
            `;
            box.appendChild(row);
        });
    } catch (e) {}
}

async function adminResetRateLimits() {
    const data = await (await fetch(`${SERVER_URL}/api/admin/rate_limits/reset`, { method: "POST" })).json();
    showNotification("Rate Limits", data.message || "Cleared.", !data.success, { skipStore: true });
    loadAdminRateLimitsTab();
}

// ==========================================================
// 15. TELEMETRY & LIVE TRAFFIC CHARTS (CHART.JS)
// ==========================================================
function openTelemetryModal() {
    const m = document.getElementById("telemetryModal");
    if (m) m.style.display = "flex";
    refreshTelemetryData();
}

function closeTelemetryModal() {
    const m = document.getElementById("telemetryModal");
    if (m) m.style.display = "none";
}

async function refreshTelemetryData() {
    const kpiGrid = document.getElementById("telemetryKpiGrid");
    if (kpiGrid) kpiGrid.innerHTML = `<div style="color:var(--text-muted); font-size:12px;">Loading live telemetry...</div>`;
    try {
        const data = await (await fetch(`${SERVER_URL}/api/telemetry`)).json();
        if (!data.success) {
            if (kpiGrid) kpiGrid.innerHTML = `<div style="color:var(--danger);">${escapeHtml(data.message || "Access denied")}</div>`;
            return;
        }
        const upMins = Math.floor((data.uptime_seconds || 0) / 60);
        const kpis = [
            { lbl: "Total Requests", val: data.total_requests },
            { lbl: "Groq Latency", val: `${data.groq_latency_ms} ms` },
            { lbl: "Online Users", val: data.online_users },
            { lbl: "Active WS", val: data.active_ws },
            { lbl: "Registered Users", val: data.registered_users },
            { lbl: "Active Bans", val: data.active_ip_bans },
            { lbl: "Threats Logged", val: data.blocked_threats },
            { lbl: "Uptime", val: `${upMins}m` }
        ];
        if (kpiGrid) {
            kpiGrid.innerHTML = kpis.map((k) =>
                `<div class="telemetry-kpi-card"><div class="telemetry-kpi-val">${escapeHtml(String(k.val))}</div><div class="telemetry-kpi-lbl">${escapeHtml(k.lbl)}</div></div>`
            ).join("");
        }

        if (window.Chart && data.charts) {
            const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent-primary").trim() || "#10b981";
            const accent2 = getComputedStyle(document.documentElement).getPropertyValue("--accent-secondary").trim() || "#34d399";
            const commonOpts = {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { ticks: { color: "#94a3b8", font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.05)" } },
                    y: { ticks: { color: "#94a3b8", font: { size: 10 } }, grid: { color: "rgba(255,255,255,0.06)" }, beginAtZero: true }
                }
            };

            const mountChart = (key, canvasId, type, labels, values, bgColor) => {
                if (telemetryChartInstances[key]) { telemetryChartInstances[key].destroy(); }
                const ctx = document.getElementById(canvasId)?.getContext("2d");
                if (!ctx) return;
                telemetryChartInstances[key] = new window.Chart(ctx, {
                    type,
                    data: {
                        labels,
                        datasets: [{
                            data: values,
                            borderColor: accent,
                            backgroundColor: bgColor,
                            borderWidth: 2,
                            tension: 0.35,
                            fill: type === "line"
                        }]
                    },
                    options: commonOpts
                });
            };

            mountChart("hourly", "telemetryHourlyChart", "bar", data.charts.hourly_labels, data.charts.hourly_values, accent);
            mountChart("latency", "telemetryLatencyChart", "line", data.charts.latency_labels, data.charts.latency_values, "rgba(16,185,129,0.18)");
            mountChart("commands", "telemetryCommandsChart", "bar", data.charts.command_labels, data.charts.command_values, accent2);
        }
    } catch (e) {}
}

// ==========================================================
// 16. PROFILE VAULT, AUTO-ONLY UPDATES, PERSONAS (GEMS) & NOTIFICATIONS
// ==========================================================
async function openProfileMemoryModal() {
    const m = document.getElementById("profileMemoryModal");
    if (m) m.style.display = "flex";
    try {
        const data = await (await fetch(`${SERVER_URL}/api/profile`)).json();
        const p = data.profile || {};
        document.getElementById("profEmailInput").value = p.email || "";
        document.getElementById("profAgeInput").value = p.age || "";
        document.getElementById("profBioInput").value = p.bio || "";
        document.getElementById("profMemoryNotesInput").value = p.memory_notes || "";
    } catch (e) {}
}

function closeProfileMemoryModal() {
    const m = document.getElementById("profileMemoryModal");
    if (m) m.style.display = "none";
}

async function saveProfileMemoryVault() {
    try {
        const data = await (await fetch(`${SERVER_URL}/api/profile`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email: document.getElementById("profEmailInput")?.value || "",
                age: document.getElementById("profAgeInput")?.value || "",
                bio: document.getElementById("profBioInput")?.value || "",
                memory_notes: document.getElementById("profMemoryNotesInput")?.value || ""
            })
        })).json();
        showNotification(data.success ? "Memory Vault Saved" : "Error", data.message || "", !data.success, { force: true });
        if (data.success) closeProfileMemoryModal();
    } catch (e) {}
}

async function openUpdatesModal() {
    const m = document.getElementById("updatesModal");
    const c = document.getElementById("updatesListContainer");
    if (m) m.style.display = "flex";
    if (c) c.innerHTML = `<div style="padding:16px; color:var(--text-muted);">Loading automatic release history...</div>`;
    try {
        const data = await (await window.__kizaRawFetch(`${SERVER_URL}/api/updates`)).json();
        markWhatsNewSeen(data.current_version || KIZA_CLIENT_VERSION);
        const list = data.updates || [];
        if (c) {
            c.innerHTML = list.length ? "" : `<div style="color:var(--text-muted);">No release notes yet.</div>`;
            list.forEach((u) => {
                const div = document.createElement("div");
                div.className = "notif-item";
                div.innerHTML = `
                    <div class="notif-header">
                        <b style="color:var(--accent-secondary); font-size:13px;">${escapeHtml(u.version)} — ${escapeHtml(u.title)}</b>
                        <span style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(u.date || "")}</span>
                    </div>
                    <div style="font-size:12px; color:var(--text-main); line-height:1.5;">${escapeHtml(u.description)}</div>
                    <div style="font-size:10.5px; color:var(--text-muted);">Published automatically by ${escapeHtml(u.author || "KIZA Auto-Release")}</div>
                `;
                c.appendChild(div);
            });
        }
    } catch (e) {}
}

function closeUpdatesModal() {
    const m = document.getElementById("updatesModal");
    if (m) m.style.display = "none";
}

function openGemsModal() {
    const m = document.getElementById("gemsModal");
    if (m) m.style.display = "flex";
    syncUserGemsWithServer();
}

function closeGemsModal() {
    const m = document.getElementById("gemsModal");
    if (m) m.style.display = "none";
}

async function syncUserGemsWithServer() {
    try {
        const data = await (await fetch(`${SERVER_URL}/api/gems`)).json();
        cachedGemsList = data.gems || [];
        const c = document.getElementById("gemsListContainer");
        if (!c) return;
        c.innerHTML = cachedGemsList.length ? "" : `<div style="font-size:12px; color:var(--text-muted);">No custom personas yet.</div>`;
        cachedGemsList.forEach((g) => {
            const div = document.createElement("div");
            div.className = "notif-item";
            div.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                    <b>${escapeHtml(g.emoji)} ${escapeHtml(g.name)}</b>
                    <div style="display:flex; gap:6px;">
                        <button type="button" class="chip-btn" onclick="activateGem('${escapeHtml(g.id)}')">Use</button>
                        <button type="button" class="chip-btn" style="color:var(--danger);" onclick="deleteGem('${escapeHtml(g.id)}')">✕</button>
                    </div>
                </div>
                <div style="font-size:11.5px; color:var(--text-muted);">${escapeHtml(g.prompt)}</div>
            `;
            c.appendChild(div);
        });
    } catch (e) {}
}

async function saveNewGem() {
    const emoji = (document.getElementById("gemEmojiInput")?.value || "💎").trim();
    const name = (document.getElementById("gemNameInput")?.value || "").trim();
    const promptTxt = (document.getElementById("gemPromptInput")?.value || "").trim();
    if (!name || !promptTxt) { showNotification("Required", "Enter persona name and prompt.", true, { skipStore: true }); return; }
    const gem_id = `gem_${Date.now().toString(36)}`;
    const data = await (await fetch(`${SERVER_URL}/api/gems`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gem_id, emoji, name, prompt: promptTxt })
    })).json();
    if (data.success) {
        document.getElementById("gemNameInput").value = "";
        document.getElementById("gemPromptInput").value = "";
        syncUserGemsWithServer();
    }
}

function activateGem(gemId) {
    const found = cachedGemsList.find((g) => g.id === gemId);
    if (!found) return;
    activeCustomGem = found;
    const badge = document.getElementById("activeGemBadge");
    if (badge) { badge.innerText = `${found.emoji} ${found.name} ✕`; badge.style.display = "inline-flex"; }
    closeGemsModal();
    showNotification("Persona Active", `${found.emoji} ${found.name} enabled for this chat.`, false, { skipStore: true });
}

function clearActiveGem() {
    activeCustomGem = null;
    const badge = document.getElementById("activeGemBadge");
    if (badge) badge.style.display = "none";
}

async function deleteGem(gemId) {
    await fetch(`${SERVER_URL}/api/gems?gem_id=${encodeURIComponent(gemId)}`, { method: "DELETE" });
    if (activeCustomGem?.id === gemId) clearActiveGem();
    syncUserGemsWithServer();
}

function mergeIncomingNotifications(alerts) {
    const seen = new Set(cachedNotificationsList.map((a) => a.server_id));
    alerts.forEach((a) => {
        if (!seen.has(a.server_id)) {
            cachedNotificationsList.unshift(a);
            seen.add(a.server_id);
        }
    });
    const cnt = document.getElementById("notifUnreadCount");
    if (cnt) cnt.innerText = String(cachedNotificationsList.length);
}

async function openNotificationsModal() {
    const m = document.getElementById("notificationsModal");
    const c = document.getElementById("notificationsListContainer");
    if (m) m.style.display = "flex";
    try {
        const data = await (await fetch(`${SERVER_URL}/api/notifications`)).json();
        cachedNotificationsList = data.notifications || [];
        const cnt = document.getElementById("notifUnreadCount");
        if (cnt) cnt.innerText = String(cachedNotificationsList.length);
        if (c) {
            c.innerHTML = cachedNotificationsList.length ? "" : `<div style="text-align:center; padding:18px; color:var(--text-muted);">No unread notifications.</div>`;
            cachedNotificationsList.forEach((n) => {
                const div = document.createElement("div");
                div.className = "notif-item";
                div.innerHTML = `<b style="font-size:12.5px; color:var(--accent-secondary);">${escapeHtml(n.title)}</b><div style="font-size:12px;">${escapeHtml(n.message)}</div>`;
                c.appendChild(div);
            });
        }
    } catch (e) {}
}

function closeNotificationsModal() {
    const m = document.getElementById("notificationsModal");
    if (m) m.style.display = "none";
}

async function clearAllNotifications() {
    await fetch(`${SERVER_URL}/api/notifications/dismiss`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clear_all_for_user: true })
    });
    cachedNotificationsList = [];
    const cnt = document.getElementById("notifUnreadCount");
    if (cnt) cnt.innerText = "0";
    openNotificationsModal();
}
