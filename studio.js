// ==========================================================
// KIZA v12.0 — CLICK CAPTCHA, GMAIL OTP, HD MEDIA & MULTI-CHAT STUDIO
// ==========================================================
let attachedImageBase64 = null;
let attachedImageName = "";
let lastAttachedFileTopic = "";
let lastUploadedDocumentContext = "";
let attachedImageExtractedContext = "";
let isScanningAttachment = false;
let attachmentScanPromise = null;

let lastCompiledFileCache = null;
let currentSandboxCodeObj = { lang: "html", code: "", filename: "index.html" };
let generatedCodeSnippetsStore = [];
const savedChatFileCacheStore = [];
const activeChartInstances = {};
const webImageCache = {};
let isSplitStudioActive = false;

// ==========================================================
// 1. CLICK CAPTCHA (MANDATORY FOR GOOGLE SIGN-IN & GMAIL AUTH)
// ==========================================================
let kizaClickChallengeToken = "";
let kizaVerifiedCaptchaToken = "";
let kizaCaptchaMountTime = Date.now();
let kizaOtpCooldownTimer = null;

function isValidGmailAddress(emailStr) {
    return /^[a-zA-Z0-9._%+-]+@gmail\.com$/i.test(String(emailStr || "").trim());
}

function setGoogleSignInUnlocked(unlocked) {
    const lockOverlay = document.getElementById('googleCaptchaLockOverlay');
    if (lockOverlay) {
        lockOverlay.style.display = unlocked ? "none" : "flex";
    }
}

function pulseClickCaptchaPrompt() {
    const card = document.getElementById('kizaClickCaptchaCard');
    const errEl = document.getElementById('authError');
    if (errEl) {
        errEl.style.color = "var(--warning)";
        errEl.innerText = "🛡️ Please click the verification checkbox above first.";
    }
    if (card) {
        card.style.borderColor = "#f59e0b";
        card.style.transform = "scale(1.015)";
        setTimeout(() => {
            card.style.borderColor = kizaVerifiedCaptchaToken ? "#10b981" : "rgba(56,189,248,0.45)";
            card.style.transform = "scale(1)";
        }, 320);
    }
}

async function resetKizaClickCaptcha(autoLoad = true) {
    kizaClickChallengeToken = "";
    kizaVerifiedCaptchaToken = "";
    kizaCaptchaMountTime = Date.now();
    setGoogleSignInUnlocked(false);

    const box = document.getElementById('kizaClickCheckBox');
    const titleEl = document.getElementById('kizaClickCaptchaTitle');
    const subEl = document.getElementById('kizaClickCaptchaSub');
    const card = document.getElementById('kizaClickCaptchaCard');

    if (box) {
        box.innerHTML = "";
        box.style.borderColor = "#38bdf8";
        box.style.background = "rgba(15,23,42,0.7)";
    }
    if (titleEl) titleEl.innerText = "I am human — Click to verify";
    if (subEl) subEl.innerText = autoLoad ? "Preparing security challenge..." : "Click box to verify";
    if (card) card.style.borderColor = "rgba(56,189,248,0.45)";

    if (autoLoad) {
        await fetchNewClickCaptchaChallenge();
    }
}

async function fetchNewClickCaptchaChallenge() {
    const subEl = document.getElementById('kizaClickCaptchaSub');
    try {
        const base = (typeof SERVER_URL !== "undefined" && SERVER_URL) ? SERVER_URL : "https://kiza-brain.onrender.com";
        const res = await window.__kizaRawFetch(`${base}/api/captcha`, { cache: "no-store" });
        const data = await res.json();
        if (data && data.success && data.challenge_token) {
            kizaClickChallengeToken = data.challenge_token;
            kizaCaptchaMountTime = Date.now();
            if (subEl) subEl.innerText = data.prompt || "Required for Google & Gmail sign-in";
        } else if (subEl) {
            subEl.innerText = "Tap 🔄 to refresh verification";
        }
    } catch (e) {
        if (subEl) subEl.innerText = "Server waking — tap 🔄 to retry";
    }
}

async function handleClickCaptchaBoxPress(ev) {
    if (kizaVerifiedCaptchaToken) return;
    const box = document.getElementById('kizaClickCheckBox');
    const titleEl = document.getElementById('kizaClickCaptchaTitle');
    const subEl = document.getElementById('kizaClickCaptchaSub');
    const card = document.getElementById('kizaClickCaptchaCard');

    if (!kizaClickChallengeToken) {
        if (subEl) subEl.innerText = "Fetching challenge...";
        await fetchNewClickCaptchaChallenge();
        if (!kizaClickChallengeToken) return;
    }

    if (box) {
        box.innerHTML = `<span style="display:inline-block; width:14px; height:14px; border:2px solid #38bdf8; border-top-color:transparent; border-radius:50%; animation:spinRing 0.7s linear infinite;"></span>`;
    }
    if (titleEl) titleEl.innerText = "Verifying human click...";

    try {
        const base = (typeof SERVER_URL !== "undefined" && SERVER_URL) ? SERVER_URL : "https://kiza-brain.onrender.com";
        const elapsedMs = Math.max(120, Date.now() - kizaCaptchaMountTime);
        const res = await window.__kizaRawFetch(`${base}/api/captcha/verify`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                challenge_token: kizaClickChallengeToken,
                pointer_type: ev?.pointerType || "mouse",
                is_trusted: ev ? Boolean(ev.isTrusted) : true,
                elapsed_ms: elapsedMs,
                click_x: Math.round(ev?.clientX || 120),
                click_y: Math.round(ev?.clientY || 120)
            })
        });
        const data = await res.json();
        if (data && data.success && data.verified_token) {
            kizaVerifiedCaptchaToken = data.verified_token;
            if (box) {
                box.innerHTML = "✓";
                box.style.background = "#10b981";
                box.style.borderColor = "#10b981";
                box.style.color = "#ffffff";
            }
            if (titleEl) titleEl.innerText = "Verified Human";
            if (subEl) subEl.innerText = "Google Sign-In & Gmail login unlocked";
            if (card) card.style.borderColor = "#10b981";
            setGoogleSignInUnlocked(true);
            const errEl = document.getElementById('authError');
            if (errEl && errEl.innerText.includes("CAPTCHA")) errEl.innerText = "";
        } else {
            await resetKizaClickCaptcha(true);
            if (subEl) subEl.innerText = data?.message || "Verification failed — please click again";
        }
    } catch (e) {
        await resetKizaClickCaptcha(true);
        if (subEl) subEl.innerText = "Network error — click again";
    }
}

async function sendGmailOtpCode() {
    const emailInp = document.getElementById('authUser');
    const errEl = document.getElementById('authError');
    const btn = document.getElementById('sendOtpBtn');
    const email = (emailInp ? emailInp.value : "").trim().toLowerCase();

    if (!isValidGmailAddress(email)) {
        if (errEl) { errEl.style.color = "var(--danger)"; errEl.innerText = "📧 Please enter a valid @gmail.com address first."; }
        emailInp?.focus();
        return;
    }
    if (!kizaVerifiedCaptchaToken) {
        pulseClickCaptchaPrompt();
        return;
    }

    if (btn) { btn.disabled = true; btn.innerText = "Sending..."; }
    if (errEl) { errEl.style.color = "var(--accent-primary)"; errEl.innerText = `Sending 6-digit code to ${email}...`; }

    try {
        const base = (typeof SERVER_URL !== "undefined" && SERVER_URL) ? SERVER_URL : "https://kiza-brain.onrender.com";
        const res = await window.__kizaRawFetch(`${base}/api/auth/send_otp`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, captcha_token: kizaVerifiedCaptchaToken })
        });
        const data = await res.json();
        // Rotate Click CAPTCHA so the user completes a fresh verification for final account creation
        await resetKizaClickCaptcha(true);

        if (data && data.success) {
            if (errEl) { errEl.style.color = "var(--success)"; errEl.innerText = `✓ Code sent to ${email}! Check Inbox or Spam.`; }
            document.getElementById('authOtpInput')?.focus();
            let sec = 45;
            clearInterval(kizaOtpCooldownTimer);
            kizaOtpCooldownTimer = setInterval(() => {
                sec--;
                if (!btn) { clearInterval(kizaOtpCooldownTimer); return; }
                if (sec <= 0) {
                    clearInterval(kizaOtpCooldownTimer);
                    btn.disabled = false;
                    btn.innerText = "📧 Resend Code";
                } else {
                    btn.innerText = `Wait ${sec}s`;
                }
            }, 1000);
        } else {
            if (btn) { btn.disabled = false; btn.innerText = "📧 Send Code"; }
            if (errEl) { errEl.style.color = "var(--danger)"; errEl.innerText = data?.message || "Could not send code."; }
        }
    } catch (e) {
        if (btn) { btn.disabled = false; btn.innerText = "📧 Send Code"; }
        if (errEl) { errEl.style.color = "var(--danger)"; errEl.innerText = "Server error sending code. Try again."; }
    }
}

(function initClickCaptchaAndGmailGuard() {
    const rawFetch = window.fetch.bind(window);
    window.__kizaRawFetch = rawFetch;

    window.fetch = async function(input, init) {
        const urlStr = typeof input === "string" ? input : (input && input.url ? input.url : "");
        const isAuthCall = urlStr.includes("/api/auth") && !urlStr.includes("/api/auth/send_otp");
        const isGoogleCall = urlStr.includes("/api/google_auth");

        if ((isAuthCall || isGoogleCall) && init && String(init.method || "GET").toUpperCase() === "POST" && typeof init.body === "string") {
            try {
                const payload = JSON.parse(init.body);
                const errEl = document.getElementById('authError');

                if (!kizaVerifiedCaptchaToken) {
                    pulseClickCaptchaPrompt();
                    return new Response(
                        JSON.stringify({ success: false, message: "🛡️ Please click the human verification box first." }),
                        { status: 200, headers: { "Content-Type": "application/json" } }
                    );
                }

                if (isAuthCall) {
                    const gmailVal = String(payload.username || document.getElementById('authUser')?.value || "").trim().toLowerCase();
                    if (!isValidGmailAddress(gmailVal)) {
                        if (errEl) { errEl.style.color = "var(--danger)"; errEl.innerText = "📧 Only @gmail.com addresses are allowed."; }
                        return new Response(
                            JSON.stringify({ success: false, message: "📧 Only @gmail.com addresses are allowed." }),
                            { status: 200, headers: { "Content-Type": "application/json" } }
                        );
                    }
                    payload.username = gmailVal;
                    if (payload.action === "signup") {
                        payload.full_name = (document.getElementById('authFullName')?.value || "").trim();
                        payload.otp_code = (document.getElementById('authOtpInput')?.value || "").trim();
                        if (!/^\d{6}$/.test(payload.otp_code)) {
                            if (errEl) { errEl.style.color = "var(--danger)"; errEl.innerText = "📧 Enter the 6-digit verification code sent to your Gmail."; }
                            return new Response(
                                JSON.stringify({ success: false, message: "📧 Enter the 6-digit verification code sent to your Gmail." }),
                                { status: 200, headers: { "Content-Type": "application/json" } }
                            );
                        }
                    }
                }

                payload.captcha_token = kizaVerifiedCaptchaToken;
                init = { ...init, body: JSON.stringify(payload) };

                // Consume token immediately so every login/Google login requires a fresh Click CAPTCHA
                kizaVerifiedCaptchaToken = "";
                const resp = await rawFetch(input, init);
                resetKizaClickCaptcha(true);
                return resp;
            } catch (e) {}
        }
        return rawFetch(input, init);
    };

    function mountClickCaptchaWidget() {
        const slot = document.getElementById('kizaClickCaptchaSlot');
        const authModal = document.getElementById('authModal');
        if (!slot || document.getElementById('kizaClickCaptchaCard')) return;

        slot.innerHTML = `
            <div id="kizaClickCaptchaCard" style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border-radius:12px; background:var(--bg-surface, rgba(15,23,42,0.55)); border:1.5px solid rgba(56,189,248,0.45); transition:all 0.2s ease;">
                <div style="display:flex; align-items:center; gap:10px; cursor:pointer; flex:1;" onclick="handleClickCaptchaBoxPress(event)">
                    <div id="kizaClickCheckBox" style="width:24px; height:24px; border-radius:6px; border:2px solid #38bdf8; background:rgba(15,23,42,0.7); display:flex; align-items:center; justify-content:center; font-weight:900; font-size:15px; flex-shrink:0; transition:all 0.2s ease;"></div>
                    <div style="display:flex; flex-direction:column;">
                        <span id="kizaClickCaptchaTitle" style="font-size:12.5px; font-weight:700; color:var(--text-main);">I am human — Click to verify</span>
                        <span id="kizaClickCaptchaSub" style="font-size:10.5px; color:var(--text-muted);">Required for Google &amp; Gmail sign-in</span>
                    </div>
                </div>
                <button type="button" class="chip-btn" style="width:auto; padding:5px 9px; font-size:12px; flex-shrink:0;" title="New Verification Challenge" onclick="resetKizaClickCaptcha(true)">🔄</button>
            </div>
        `;

        if (authModal) {
            const obs = new MutationObserver(() => {
                if (authModal.style.display !== 'none' && !kizaClickChallengeToken && !kizaVerifiedCaptchaToken) {
                    resetKizaClickCaptcha(true);
                }
            });
            obs.observe(authModal, { attributes: true, attributeFilter: ['style', 'class'] });
        }
        resetKizaClickCaptcha(true);
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountClickCaptchaWidget);
    else mountClickCaptchaWidget();
})();

// ==========================================================
// 2. UNIFIED CONTINUITY & FORMAT-CLONING STATE
// ==========================================================
let kizaContinuityState = {
    type: null,
    title: "",
    imageBase64: null,
    videoMeta: null,
    lastPrompt: "",
    docExt: "",
    docTheme: "cyber_dark",
    docLayout: "infographic",
    docBlueprint: "",
    docRawContent: ""
};

function extractDocumentFormatBlueprint(rawText, ext = "pdf", title = "Document") {
    const clean = String(rawText || "");
    const pages = (clean.match(/^(?:PAGE|SLIDE)\s*\d+\s*:[^\n]*/gim) || []).slice(0, 15);
    const sections = (clean.match(/^SECTION\s*:[^\n]*/gim) || []).slice(0, 12);
    const sheets = (clean.match(/^SHEET\s*:[^\n]*/gim) || []).slice(0, 6);
    const headers = (clean.match(/^TABLE_HEADER\s*:[^\n]*/gim) || []).slice(0, 4);
    return [
        `FORMAT BLUEPRINT (.${String(ext).toUpperCase()} | Title: ${title})`,
        pages.length ? `Pages/Slides (${pages.length}): ${pages.map(p => p.trim()).join(' | ')}` : '',
        sections.length ? `Sections: ${sections.map(s => s.trim()).join(' | ')}` : '',
        sheets.length ? `Excel Sheets: ${sheets.map(s => s.trim()).join(' | ')}` : '',
        headers.length ? `Table Columns: ${headers.map(h => h.trim()).join(' || ')}` : '',
        `Visual Elements: KPI=${/^KPI\s*:/im.test(clean)}, Charts=${/^CHART\s*:/im.test(clean)}, Callouts=${/^CALLOUT\s*:/im.test(clean)}, Figures=${/^(?:IMAGE_QUERY|FIGURE)\s*:/im.test(clean)}`
    ].filter(Boolean).join('\n');
}

function getActiveContinuityPayload() {
    if (!kizaContinuityState.type) return { continuity_type: null, continuity_image_base64: null, continuity_doc_context: null };
    let docCtx = null;
    if (["pdf", "docx", "xlsx", "pptx", "csv", "txt"].includes(kizaContinuityState.type)) {
        docCtx = `ACTIVE CONTINUITY FILE (.${(kizaContinuityState.docExt || kizaContinuityState.type).toUpperCase()}) | TITLE: ${kizaContinuityState.title} | THEME: ${kizaContinuityState.docTheme} | LAYOUT: ${kizaContinuityState.docLayout}\n${kizaContinuityState.docBlueprint}\nCONTENT:\n${String(kizaContinuityState.docRawContent || '').slice(0, 4200)}`;
    } else if (kizaContinuityState.type === "video" && kizaContinuityState.videoMeta) {
        docCtx = `ACTIVE CONTINUITY VIDEO (${kizaContinuityState.title}) | Duration: ${kizaContinuityState.videoMeta.duration}s | Resolution: ${kizaContinuityState.videoMeta.width}x${kizaContinuityState.videoMeta.height} | Last Prompt: ${kizaContinuityState.lastPrompt}`;
    } else if (kizaContinuityState.type === "image") {
        docCtx = `ACTIVE CONTINUITY IMAGE (${kizaContinuityState.title}) | Last Prompt: ${kizaContinuityState.lastPrompt}`;
    }
    return {
        continuity_type: kizaContinuityState.type,
        continuity_image_base64: kizaContinuityState.imageBase64 || null,
        continuity_doc_context: docCtx
    };
}

const THEME_PALETTES = {
    movie_theater: { bgHex: "0D0205", cardHex: "1A050A", accentHex: "FBBF24", secHex: "DC2626", textHex: "FFFBEB", subHex: "FCA5A5", pdfHero: "linear-gradient(135deg, #450a0a 0%, #1a050a 50%, #78350f 100%)", pdfBar: "linear-gradient(90deg, #7f1d1d 0%, #450a0a 100%)", pdfPageBg: "#0d0205", pdfText: "#fffbeb", pdfCardBg: "#1a050a", pdfAccent: "#fbbf24", pdfSec: "#ef4444", pdfMuted: "#fca5a5" },
    black: { bgHex: "000000", cardHex: "0A0A0A", accentHex: "00F2FE", secHex: "A855F7", textHex: "FFFFFF", subHex: "94A3B8", pdfHero: "linear-gradient(135deg, #000000 0%, #111111 70%, #1e293b 100%)", pdfBar: "linear-gradient(90deg, #000000 0%, #1e293b 100%)", pdfPageBg: "#090d16", pdfText: "#f8fafc", pdfCardBg: "#111827", pdfAccent: "#38bdf8", pdfSec: "#a855f7", pdfMuted: "#94a3b8" },
    cyber_dark: { bgHex: "060A17", cardHex: "111827", accentHex: "38BDF8", secHex: "A855F7", textHex: "F8FAFC", subHex: "94A3B8", pdfHero: "linear-gradient(135deg, #090d16 0%, #0f172a 55%, #0284c7 100%)", pdfBar: "linear-gradient(90deg, #0f172a 0%, #0284c7 100%)", pdfPageBg: "#ffffff", pdfText: "#0f172a", pdfCardBg: "#f0f9ff", pdfAccent: "#0284c7", pdfSec: "#4f46e5", pdfMuted: "#64748b" },
    light: { bgHex: "F8FAFC", cardHex: "FFFFFF", accentHex: "0284C7", secHex: "2563EB", textHex: "0F172A", subHex: "475569", pdfHero: "linear-gradient(135deg, #0284c7 0%, #2563eb 100%)", pdfBar: "linear-gradient(90deg, #0284c7 0%, #2563eb 100%)", pdfPageBg: "#ffffff", pdfText: "#0f172a", pdfCardBg: "#f8fafc", pdfAccent: "#0284c7", pdfSec: "#2563eb", pdfMuted: "#64748b" },
    blue: { bgHex: "071936", cardHex: "0C264E", accentHex: "38BDF8", secHex: "60A5FA", textHex: "FFFFFF", subHex: "93C5FD", pdfHero: "linear-gradient(135deg, #071936 0%, #1d4ed8 100%)", pdfBar: "linear-gradient(90deg, #071936 0%, #1d4ed8 100%)", pdfPageBg: "#ffffff", pdfText: "#0f172a", pdfCardBg: "#eff6ff", pdfAccent: "#1d4ed8", pdfSec: "#0284c7", pdfMuted: "#475569" },
    purple: { bgHex: "130726", cardHex: "210E3D", accentHex: "C084FC", secHex: "F472B6", textHex: "FFFFFF", subHex: "D8B4FE", pdfHero: "linear-gradient(135deg, #2e1065 0%, #7e22ce 100%)", pdfBar: "linear-gradient(90deg, #3b0764 0%, #9333ea 100%)", pdfPageBg: "#ffffff", pdfText: "#0f172a", pdfCardBg: "#faf5ff", pdfAccent: "#7e22ce", pdfSec: "#c026d3", pdfMuted: "#6b21a8" },
    green: { bgHex: "041E16", cardHex: "062E22", accentHex: "10B981", secHex: "34D399", textHex: "FFFFFF", subHex: "A7F3D0", pdfHero: "linear-gradient(135deg, #064e3b 0%, #059669 100%)", pdfBar: "linear-gradient(90deg, #064e3b 0%, #059669 100%)", pdfPageBg: "#ffffff", pdfText: "#0f172a", pdfCardBg: "#ecfdf5", pdfAccent: "#059669", pdfSec: "#0d9488", pdfMuted: "#047857" },
    red: { bgHex: "28070C", cardHex: "3F0B13", accentHex: "FB7185", secHex: "F43F5E", textHex: "FFFFFF", subHex: "FDA4AF", pdfHero: "linear-gradient(135deg, #4c0519 0%, #e11d48 100%)", pdfBar: "linear-gradient(90deg, #881337 0%, #e11d48 100%)", pdfPageBg: "#ffffff", pdfText: "#0f172a", pdfCardBg: "#fff1f2", pdfAccent: "#e11d48", pdfSec: "#f43f5e", pdfMuted: "#9f1239" },
    gold: { bgHex: "1C1605", cardHex: "2E2408", accentHex: "FBBF24", secHex: "F59E0B", textHex: "FFFFFF", subHex: "FDE68A", pdfHero: "linear-gradient(135deg, #451a03 0%, #d97706 100%)", pdfBar: "linear-gradient(90deg, #78350f 0%, #d97706 100%)", pdfPageBg: "#ffffff", pdfText: "#0f172a", pdfCardBg: "#fffbeb", pdfAccent: "#b45309", pdfSec: "#d97706", pdfMuted: "#92400e" }
};

const FILE_TYPE_FORMATS = {
    pdf: [
        { value: "infographic", label: "📊 Infographic Dossier" },
        { value: "magazine", label: "📰 Editorial Magazine" },
        { value: "movie_theater", label: "🎬 Movie Theater Stage" },
        { value: "academic", label: "📚 Academic / NCERT" },
        { value: "exam_paper", label: "📝 CBSE Exam Paper" },
        { value: "lab_manual", label: "🔬 Lab Practical File" },
        { value: "minimal", label: "💼 Clean Minimalist" }
    ],
    docx: [
        { value: "docx_report", label: "📘 Executive Word Report" },
        { value: "docx_letter", label: "✉️ Formal Letter / Application" },
        { value: "docx_assignment", label: "🎓 School Assignment / Essay" },
        { value: "docx_resume", label: "📄 Resume / CV Layout" },
        { value: "docx_minutes", label: "🗒️ Meeting Minutes" }
    ],
    xlsx: [
        { value: "xlsx_budget", label: "💰 Financial Workbook (=SUM & =AVG)" },
        { value: "xlsx_marksheet", label: "🎓 Student Marksheet (=SUM & =AVG)" },
        { value: "xlsx_tracker", label: "📋 Project / Study Tracker" },
        { value: "xlsx_comparison", label: "⚖️ Comparison Matrix" }
    ],
    pptx: [
        { value: "pptx_cinematic", label: "🎬 Cinematic Widescreen" },
        { value: "pptx_pitch", label: "🚀 Startup Pitch Deck" },
        { value: "pptx_academic", label: "📚 Academic Lecture Deck" }
    ],
    csv: [{ value: "csv_raw", label: "📊 Clean Raw CSV Table" }]
};

// ==========================================================
// 3. CLEAN HD IMAGE & MULTI-SCENE VIDEO STUDIO (MULTI-CHAT SAFE)
// ==========================================================
function downloadMediaUrlHelper(mediaUrl, filename) {
    if (!mediaUrl) return;
    const a = document.createElement('a');
    a.href = mediaUrl; a.download = filename; a.target = "_blank"; a.rel = "noopener";
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
}

function resolveTargetFeedContainer(targetSessionId = null) {
    const activeLog = document.getElementById('actionLog');
    if (!targetSessionId || (typeof currentSessionId !== "undefined" && targetSessionId === currentSessionId)) {
        return { container: activeLog, isBackground: false };
    }
    if (typeof getOrCreateSessionDomBucket === "function") {
        return { container: getOrCreateSessionDomBucket(targetSessionId), isBackground: true };
    }
    return { container: activeLog, isBackground: false };
}

async function generateAndRenderFreeImageCard(promptStr, serverImageBase64 = null, editSourceBase64 = null, isFromHistory = false, targetSessionId = null) {
    const cleanPrompt = String(promptStr || "").trim();
    if (!cleanPrompt && !serverImageBase64) return;
    const { container: logBox, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!logBox) return;

    const cardId = "kiza_img_" + Date.now() + "_" + Math.floor(Math.random() * 999);
    const card = document.createElement('div');
    card.style.cssText = "background:var(--card-bg); border:1.5px solid var(--accent-primary); border-radius:14px; padding:14px; margin-top:6px; white-space:normal;";
    card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <div>
                <span style="font-size:10px; font-weight:800; color:var(--accent-primary); background:var(--chip-bg); padding:3px 9px; border-radius:6px;">🖼️ Image</span>
                <div style="font-size:12.5px; font-weight:700; margin-top:4px;">${escapeHtml(cleanPrompt.slice(0, 150))}</div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;" id="${cardId}_actions"></div>
        </div>
        <div id="${cardId}_body" style="min-height:160px; border-radius:10px; background:var(--bg-main); border:1px solid var(--card-border); display:flex; align-items:center; justify-content:center; padding:12px; text-align:center; font-size:12px; color:var(--text-muted);">
            🎨 Rendering HD picture...
        </div>
    `;
    logBox.appendChild(card);
    if (!isBackground) logBox.scrollTop = logBox.scrollHeight;

    const bodyEl = card.querySelector(`#${cardId}_body`);
    const actEl = card.querySelector(`#${cardId}_actions`);

    if (!serverImageBase64) {
        bodyEl.innerHTML = `<div style="color:var(--warning); line-height:1.5;">⚠️ Image workers are busy right now. Tap <b>🔄 Retry</b>.</div>`;
        actEl.innerHTML = `<button type="button" class="chip-btn" style="width:auto; padding:5px 11px; font-size:11px;" onclick="document.getElementById('textInput').value=${JSON.stringify('Generate a picture of ' + cleanPrompt)}; submitCommand();">🔄 Retry</button>`;
        return;
    }

    bodyEl.innerHTML = "";
    const img = document.createElement('img');
    img.src = serverImageBase64;
    img.alt = cleanPrompt;
    img.style.cssText = "max-width:100%; max-height:480px; border-radius:10px; display:block; margin:0 auto; box-shadow:0 10px 26px rgba(0,0,0,0.28);";
    bodyEl.appendChild(img);

    const saveSnap = () => {
        kizaContinuityState = { ...kizaContinuityState, type: "image", title: cleanPrompt.slice(0, 48), imageBase64: serverImageBase64, lastPrompt: cleanPrompt };
    };
    if (!isBackground) saveSnap();

    const safeName = `KIZA_Image_${cleanPrompt.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 24) || 'Art'}.png`;
    actEl.innerHTML = `
        <button type="button" class="chip-btn" style="width:auto; padding:5px 10px; font-size:11px; border-color:var(--accent-primary); color:var(--accent-primary);" id="${cardId}_edit">✏️ Edit</button>
        <button type="button" class="chip-btn" style="width:auto; padding:5px 10px; font-size:11px;" id="${cardId}_clone">📋 Copy Style</button>
        <button type="button" class="chip-btn" style="width:auto; padding:5px 10px; font-size:11px;" id="${cardId}_regen">🔄 Regen</button>
        <button type="button" class="send-btn" style="padding:5px 12px; font-size:11px;" id="${cardId}_dl">⬇️ Save PNG</button>
    `;
    card.querySelector(`#${cardId}_edit`).onclick = () => { saveSnap(); prefillInput("Edit this image: "); };
    card.querySelector(`#${cardId}_clone`).onclick = () => { saveSnap(); prefillInput("Copy this image's exact style and format for "); };
    card.querySelector(`#${cardId}_regen`).onclick = () => { document.getElementById('textInput').value = `Generate a picture of ${cleanPrompt}`; submitCommand(); };
    card.querySelector(`#${cardId}_dl`).onclick = () => downloadMediaUrlHelper(serverImageBase64, safeName);
    if (!isFromHistory && !isBackground && typeof playTacticalSFX === "function") playTacticalSFX("complete");
    if (!isBackground) logBox.scrollTop = logBox.scrollHeight;
}

async function synthesizeCinematicWebmFromFrames(frameDataUrls) {
    const imgs = await Promise.all(frameDataUrls.map(src => new Promise((res) => {
        const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src;
    }))).then(arr => arr.filter(Boolean));
    if (!imgs.length) return null;

    const W = 1024, H = 576, fps = 24, secPerShot = 2.4, fadeSec = 0.5;
    const totalFrames = Math.round(imgs.length * secPerShot * fps);
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const drawShot = (img, progress, alpha = 1, panDir = 1) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        const zoom = 1.02 + progress * 0.14;
        const baseScale = Math.max(W / (img.naturalWidth || W), H / (img.naturalHeight || H)) * zoom;
        const dw = (img.naturalWidth || W) * baseScale, dh = (img.naturalHeight || H) * baseScale;
        const shiftX = (progress - 0.5) * 34 * panDir;
        const shiftY = (progress - 0.5) * 14 * (-panDir);
        ctx.drawImage(img, (W - dw) / 2 + shiftX, (H - dh) / 2 + shiftY, dw, dh);
        ctx.restore();
    };

    if (typeof MediaRecorder === "undefined" || !canvas.captureStream) return null;
    let mime = "video/webm";
    if (MediaRecorder.isTypeSupported("video/webm;codecs=vp9")) mime = "video/webm;codecs=vp9";
    else if (MediaRecorder.isTypeSupported("video/webm;codecs=vp8")) mime = "video/webm;codecs=vp8";

    try {
        const stream = canvas.captureStream(fps);
        const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3500000 });
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
        const donePromise = new Promise(res => {
            recorder.onstop = () => res(chunks.length ? URL.createObjectURL(new Blob(chunks, { type: "video/webm" })) : null);
        });
        recorder.start();

        for (let f = 0; f < totalFrames; f++) {
            const t = f / fps;
            const shotIdx = Math.min(imgs.length - 1, Math.floor(t / secPerShot));
            const localT = t - shotIdx * secPerShot;
            const prog = Math.min(1, localT / secPerShot);
            ctx.fillStyle = "#040814"; ctx.fillRect(0, 0, W, H);
            drawShot(imgs[shotIdx], prog, 1, shotIdx % 2 === 0 ? 1 : -1);
            if (shotIdx < imgs.length - 1 && localT > (secPerShot - fadeSec)) {
                const blend = (localT - (secPerShot - fadeSec)) / fadeSec;
                drawShot(imgs[shotIdx + 1], 0, Math.min(1, Math.max(0, blend)), (shotIdx + 1) % 2 === 0 ? 1 : -1);
            }
            await new Promise(r => setTimeout(r, Math.round(1000 / fps)));
        }
        recorder.stop();
        return await donePromise;
    } catch (e) {
        return null;
    }
}

async function generateAndRenderFreeVideoCard(promptStr, framesArray = null, isFromHistory = false, targetSessionId = null) {
    const cleanPrompt = String(promptStr || "").trim();
    const { container: logBox, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!logBox) return;

    const cardId = "kiza_vid_" + Date.now() + "_" + Math.floor(Math.random() * 999);
    const card = document.createElement('div');
    card.style.cssText = "background:var(--card-bg); border:1.5px solid var(--accent-secondary); border-radius:14px; padding:14px; margin-top:6px; white-space:normal;";
    card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
            <div>
                <span style="font-size:10px; font-weight:800; color:#fff; background:linear-gradient(135deg,#4f46e5,#0284c7); padding:3px 9px; border-radius:6px;">🎬 Video</span>
                <div style="font-size:12.5px; font-weight:700; margin-top:4px;">${escapeHtml(cleanPrompt.slice(0, 150))}</div>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;" id="${cardId}_actions"></div>
        </div>
        <div id="${cardId}_body" style="min-height:190px; border-radius:10px; background:var(--bg-main); border:1px solid var(--card-border); display:flex; align-items:center; justify-content:center; padding:14px; text-align:center; font-size:12px; color:var(--text-muted);">
            🎥 Rendering HD video clip...
        </div>
    `;
    logBox.appendChild(card);
    if (!isBackground) logBox.scrollTop = logBox.scrollHeight;

    const bodyEl = card.querySelector(`#${cardId}_body`);
    const actEl = card.querySelector(`#${cardId}_actions`);

    if (!Array.isArray(framesArray) || !framesArray.length) {
        bodyEl.innerHTML = `<div style="color:var(--warning); line-height:1.5;">⚠️ Video workers are busy right now. Tap <b>🔄 Retry</b>.</div>`;
        actEl.innerHTML = `<button type="button" class="chip-btn" style="width:auto; padding:5px 11px; font-size:11px;" onclick="document.getElementById('textInput').value=${JSON.stringify('Generate a video of ' + cleanPrompt)}; submitCommand();">🔄 Retry</button>`;
        return;
    }

    const blobUrl = await synthesizeCinematicWebmFromFrames(framesArray);
    const firstFrame = framesArray[0];
    const saveVidSnap = () => {
        kizaContinuityState = { ...kizaContinuityState, type: "video", title: cleanPrompt.slice(0, 48), imageBase64: firstFrame, videoMeta: { duration: Math.round(framesArray.length * 2.4), width: 1024, height: 576 }, lastPrompt: cleanPrompt };
    };
    if (!isBackground) saveVidSnap();

    if (blobUrl) {
        bodyEl.innerHTML = "";
        const vid = document.createElement('video');
        vid.src = blobUrl; vid.controls = true; vid.loop = true; vid.autoplay = !isFromHistory; vid.muted = true; vid.playsInline = true;
        vid.style.cssText = "width:100%; max-height:440px; border-radius:10px; background:#000; display:block;";
        bodyEl.appendChild(vid);

        const safeName = `KIZA_Video_${cleanPrompt.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 22) || 'Clip'}.webm`;
        actEl.innerHTML = `
            <button type="button" class="chip-btn" style="width:auto; padding:5px 10px; font-size:11px; border-color:var(--accent-primary); color:var(--accent-primary);" id="${cardId}_edit">✏️ Edit Video</button>
            <button type="button" class="chip-btn" style="width:auto; padding:5px 10px; font-size:11px;" id="${cardId}_clone">📋 Copy Style</button>
            <button type="button" class="chip-btn" style="width:auto; padding:5px 10px; font-size:11px;" id="${cardId}_regen">🔄 Regen</button>
            <button type="button" class="send-btn" style="padding:5px 12px; font-size:11px;" id="${cardId}_dl">⬇️ Save Video</button>
        `;
        card.querySelector(`#${cardId}_edit`).onclick = () => { saveVidSnap(); prefillInput("Edit this video: "); };
        card.querySelector(`#${cardId}_clone`).onclick = () => { saveVidSnap(); prefillInput("Copy this video's style to generate a video of "); };
        card.querySelector(`#${cardId}_regen`).onclick = () => { document.getElementById('textInput').value = `Generate a video of ${cleanPrompt}`; submitCommand(); };
        card.querySelector(`#${cardId}_dl`).onclick = () => downloadMediaUrlHelper(blobUrl, safeName);
    } else {
        bodyEl.innerHTML = `<img src="${firstFrame}" style="max-width:100%; max-height:380px; border-radius:10px; margin:0 auto;">`;
        actEl.innerHTML = `<button type="button" class="send-btn" style="padding:5px 12px; font-size:11px;" onclick="downloadMediaUrlHelper(${JSON.stringify(firstFrame)}, 'KIZA_Scene.png')">⬇️ Save Frame</button>`;
    }
    if (!isFromHistory && !isBackground && typeof playTacticalSFX === "function") playTacticalSFX("complete");
    if (!isBackground) logBox.scrollTop = logBox.scrollHeight;
}

// ==========================================================
// 4. CLEAN PDF / DOCUMENT TEXT & CURRENCY SANITIZER
// ==========================================================
function sanitizePdfText(rawStr) {
    let s = String(rawStr == null ? "" : rawStr);
    const supMap = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '+': '⁺', 'n': 'ⁿ' };
    const toSup = (str) => str.split('').map(c => supMap[c] || c).join('');
    s = s.replace(/\$\s*\\\$\s*([^$\n]+?)\s*\$/g, '$$$1').replace(/\\\$/g, '$');
    s = s.replace(/\\sim\s*/g, '~').replace(/\\approx\s*/g, '≈').replace(/\\times\s*/g, '×').replace(/\\pm\s*/g, '±').replace(/\\mu\s*/g, 'µ').replace(/\\le\s*/g, '≤').replace(/\\ge\s*/g, '≥');
    s = s.replace(/\\text\{([^}]*)\}|\\mathrm\{([^}]*)\}|\\mathbf\{([^}]*)\}/g, (_, a, b, c) => a || b || c || '').replace(/~/g, ' ');
    s = s.replace(/\^\{([0-9+\-n]+)\}/g, (_, exp) => toSup(exp)).replace(/(\d+|[a-zA-Z])\^([0-9+\-]+)/g, (_, base, exp) => base + toSup(exp)).replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹])([a-zA-Z])/g, '$1 $2');
    return s.replace(/\$([^$\n]{1,70})\$/g, (_, inner) => inner.trim()).replace(/\s{2,}/g, ' ').trim();
}

// ==========================================================
// 5. SPLIT-SCREEN STUDIO CONTROLLER
// ==========================================================
function toggleSplitStudioMode(forceState = null) {
    isSplitStudioActive = (forceState !== null) ? Boolean(forceState) : !isSplitStudioActive;
    document.body.classList.toggle('split-studio-open', isSplitStudioActive);
    document.getElementById('filePreviewModal')?.classList.toggle('split-docked', isSplitStudioActive);
    document.getElementById('codeSandboxModal')?.classList.toggle('split-docked', isSplitStudioActive);
    const label = isSplitStudioActive ? "⛶ Full View" : "◧ Split View";
    const docBtn = document.getElementById('splitDocBtn'), sandBtn = document.getElementById('splitSandboxBtn');
    if (docBtn) docBtn.innerText = label;
    if (sandBtn) sandBtn.innerText = label;
    if (isSplitStudioActive) { document.getElementById('appSidebar')?.classList.add('collapsed'); document.getElementById('textInput')?.focus(); }
}

function getActiveStudioDraftContext() {
    const fileModal = document.getElementById('filePreviewModal');
    if (fileModal && fileModal.style.display === 'flex' && isSplitStudioActive && lastCompiledFileCache && !lastCompiledFileCache.isPreRenderedAuditHtml) {
        return `ACTIVE DOCUMENT TYPE: .${lastCompiledFileCache.ext.toUpperCase()} | TOPIC: ${lastCompiledFileCache.topic} | THEME: ${lastCompiledFileCache.styleTheme}\nDRAFT:\n${lastCompiledFileCache.rawContent}`;
    }
    const sandModal = document.getElementById('codeSandboxModal');
    if (sandModal && sandModal.style.display === 'flex' && isSplitStudioActive && currentSandboxCodeObj?.code) {
        return `ACTIVE CODE SANDBOX FILE: ${currentSandboxCodeObj.filename} (${currentSandboxCodeObj.lang})\nReturn COMPLETE updated single-file HTML5 app inside \`\`\`html ... \`\`\`.\nCODE:\n${currentSandboxCodeObj.code}`;
    }
    return null;
}

function syncFormatDropdownForFileType(ext, currentLayout) {
    const sel = document.getElementById('previewLayoutFormatSelect');
    if (!sel) return currentLayout;
    const list = FILE_TYPE_FORMATS[ext] || FILE_TYPE_FORMATS.pdf;
    sel.innerHTML = list.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
    const valid = list.some(o => o.value === currentLayout) ? currentLayout : list[0].value;
    sel.value = valid;
    return valid;
}

function extractClientTopicAndStyle(rawStr) {
    let s = (rawStr || "").trim(), low = s.toLowerCase(), styleTheme = "cyber_dark", layoutFormat = "infographic";
    if (/\b(movie\s*theat(?:er|re)|cinema|imax|stage\s*production|movie\s*theme|film\s*theme|theat(?:er|re)\s*background|movie\s*background|velvet)\b/i.test(low)) {
        styleTheme = "movie_theater"; layoutFormat = "movie_theater";
    } else {
        for (const item of [
            { rx: /\b(movie|cinema|theater|theatre|film|hollywood)\b/i, theme: "movie_theater" },
            { rx: /\b(black|obsidian|onyx|pitch\s*black|dark\s*mode|dark)\b/i, theme: "black" },
            { rx: /\b(white|light|minimal|clean\s*white|bright)\b/i, theme: "light" },
            { rx: /\b(blue|navy|ocean|sky|cyan)\b/i, theme: "blue" },
            { rx: /\b(purple|violet|neon|cyberpunk|magenta)\b/i, theme: "purple" },
            { rx: /\b(green|emerald|forest|matrix)\b/i, theme: "green" },
            { rx: /\b(red|crimson|ruby)\b/i, theme: "red" },
            { rx: /\b(gold|amber|yellow|warm)\b/i, theme: "gold" }
        ]) {
            if (item.rx.test(low) && /(background|bg|theme|style|color|design|template|mode|format|with a |in a )/i.test(low)) {
                styleTheme = item.theme; if (item.theme === "movie_theater") layoutFormat = "movie_theater"; break;
            }
        }
    }
    if (/\b(letter|application)\b/i.test(low)) layoutFormat = "docx_letter";
    else if (/\b(resume|cv)\b/i.test(low)) layoutFormat = "docx_resume";
    else if (/\b(minutes|meeting)\b/i.test(low)) layoutFormat = "docx_minutes";
    else if (/\b(assignment|essay)\b/i.test(low)) layoutFormat = "docx_assignment";
    else if (/\b(marksheet|grades|marks)\b/i.test(low)) layoutFormat = "xlsx_marksheet";
    else if (/\b(tracker|timetable|schedule)\b/i.test(low)) layoutFormat = "xlsx_tracker";
    else if (/\b(exam\s*paper|question\s*paper|cbse\s*test)\b/i.test(low)) layoutFormat = "exam_paper";
    else if (/\b(lab\s*manual|practical\s*file|experiment)\b/i.test(low)) layoutFormat = "lab_manual";
    else if (/\b(academic|ncert|textbook)\b/i.test(low)) layoutFormat = "academic";
    else if (/\b(magazine|editorial)\b/i.test(low)) layoutFormat = "magazine";
    else if (/\b(minimal|clean\s*memo)\b/i.test(low)) layoutFormat = "minimal";

    s = s.replace(/\s*(?:,|and|with|using|by)?\s*\b(?:take|use|add|generate|pick|create|make\s+up|fill)\s+(?:any\s+|some\s+|random\s+|sample\s+|dummy\s+|fake\s+|your\s+|ur\s+)*data(?:\s+on\s+(?:your|ur)\s+own)?\b.*$/i, '').trim();
    s = s.replace(/\s*\bon\s+(?:your|ur)\s+own\b.*$/i, '').replace(/\s+(?:with|in|using|having|featuring|and)\s+(?:a\s+|an\s+|the\s+)?(?:[a-z]+\s+){0,3}(?:background|bg|theme|style|color|design|template|layout|mode|format)\b.*$/i, '').replace(/\s+(?:with|in|having|for|of)\s+\d+\s+(?:slides|pages|sections|points|bullets)\b.*$/i, '').replace(/^(a|an|the|topic|subject)\s+/i, '').replace(/[.,;:-]+$/, '').trim();
    return { cleanTopic: s || "KIZA Document", styleTheme, layoutFormat };
}

function detectClientSideFileIntent(rawCmd) {
    const clean = rawCmd.trim(), low = clean.toLowerCase();
    if (low.startsWith("/")) return null;
    for (const item of [
        { regex: /\b(xlsx|xls|excel\s*sheet|excel\s*workbook|excel|spreadsheet)\b/i, ext: 'xlsx' },
        { regex: /\b(docx|doc|word\s*file|word\s*document|word\s*doc)\b/i, ext: 'docx' },
        { regex: /\b(pptx|ppt|powerpoint|slide\s*deck|presentation|slides)\b/i, ext: 'pptx' },
        { regex: /\b(pdf|dossier|\d+\s*pages)\b/i, ext: 'pdf' },
        { regex: /\b(csv)\b/i, ext: 'csv' }
    ]) {
        if (item.regex.test(low)) {
            const m = clean.match(/\b(?:on|about|for|titled|called|regarding|of)\s+(.+)$/i);
            let rawTopic = m ? m[1].trim() : clean.replace(/\b(please|can\s+you|could\s+you|help\s+me|help\s+with|gen\w*|mak\w*|creat\w*|buld\w*|build\w*|export\w*|download\w*|writ\w*|prepar\w*|give\s+me|send\s+me|convert|to|into|clean|native|multi-sheet|a|an|the|file|report|pptx|ppt|powerpoint|slide\s*deck|presentation|slides|pdf|dossier|docx|doc|word|xlsx|xls|excel|workbook|spreadsheet|csv|with\s+formulas)\b/gi, ' ').replace(/\s+/g, ' ').trim();
            const parsed = extractClientTopicAndStyle(rawCmd), topicParsed = extractClientTopicAndStyle(rawTopic);
            return { ext: item.ext, topic: topicParsed.cleanTopic, styleTheme: parsed.styleTheme, layoutFormat: parsed.layoutFormat, fullRawTopic: rawTopic };
        }
    }
    return null;
}

// ==========================================================
// 6. MULTI-FILE ATTACHMENT READERS
// ==========================================================
function analyzeImageVisualTelemetry(imgEl, filename) {
    try {
        const c = document.createElement('canvas'); c.width = 64; c.height = 64;
        const ctx = c.getContext('2d'); ctx.drawImage(imgEl, 0, 0, 64, 64);
        const d = ctx.getImageData(0, 0, 64, 64).data;
        let rS = 0, gS = 0, bS = 0, br = 0, px = 4096;
        for (let i = 0; i < d.length; i += 4) { rS += d[i]; gS += d[i+1]; bS += d[i+2]; br += (d[i]+d[i+1]+d[i+2])/3; }
        const pct = Math.round((br / px / 255) * 100);
        return `Image '${filename}' (${imgEl.naturalWidth}x${imgEl.naturalHeight}px, ${pct > 65 ? "Bright" : pct < 35 ? "Dark" : "Balanced"}, RGB(${Math.round(rS/px)},${Math.round(gS/px)},${Math.round(bS/px)}))`;
    } catch (e) { return `Image '${filename}'`; }
}

async function extractTextFromUploadedPDF(file) {
    if (typeof pdfjsLib === "undefined") return "PDF attached.";
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    let extracted = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 15); p++) {
        const content = await (await pdf.getPage(p)).getTextContent();
        extracted.push(`PAGE ${p}:\n${content.items.map(i => i.str).join(" ").replace(/\s+/g, " ").trim()}`);
    }
    const fullText = extracted.join("\n\n").slice(0, 5000);
    lastUploadedDocumentContext = fullText;
    lastAttachedFileTopic = (file.name || "Uploaded_PDF").replace(/\.pdf$/i, '');
    kizaContinuityState = { ...kizaContinuityState, type: "pdf", docExt: "pdf", title: lastAttachedFileTopic, docRawContent: fullText, docBlueprint: extractDocumentFormatBlueprint(fullText, "pdf", lastAttachedFileTopic) };
    return fullText;
}

async function extractTextFromUploadedDOCX(file) {
    if (typeof mammoth === "undefined") return "Word document attached.";
    const rawText = ((await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value || "").trim().slice(0, 5000);
    lastUploadedDocumentContext = rawText;
    lastAttachedFileTopic = (file.name || "Word_Document").replace(/\.(docx|doc)$/i, '');
    kizaContinuityState = { ...kizaContinuityState, type: "docx", docExt: "docx", title: lastAttachedFileTopic, docRawContent: rawText, docBlueprint: extractDocumentFormatBlueprint(rawText, "docx", lastAttachedFileTopic) };
    return rawText;
}

async function extractTextFromUploadedXLSX(file) {
    if (typeof XLSX === "undefined") return "Excel workbook attached.";
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const combined = wb.SheetNames.slice(0, 4).map(sn => `SHEET: ${sn}\n${XLSX.utils.sheet_to_csv(wb.Sheets[sn])}`).join("\n\n").slice(0, 5000);
    lastUploadedDocumentContext = combined;
    lastAttachedFileTopic = (file.name || "Excel_Sheet").replace(/\.(xlsx|xls)$/i, '');
    kizaContinuityState = { ...kizaContinuityState, type: "xlsx", docExt: "xlsx", title: lastAttachedFileTopic, docRawContent: combined, docBlueprint: extractDocumentFormatBlueprint(combined, "xlsx", lastAttachedFileTopic) };
    return combined;
}

function processAttachedImageFileObject(file, customName = null) {
    if (!file) return;
    if (typeof playTacticalSFX === "function") playTacticalSFX("sonar");
    attachedImageName = customName || file.name || "attached_file";
    lastAttachedFileTopic = attachedImageName.replace(/\.[a-z0-9]+$/i, '');
    const lowName = attachedImageName.toLowerCase();
    const thumbEl = document.getElementById('attachmentThumb'), docIconEl = document.getElementById('attachmentDocIcon');

    if (/\.(mp4|webm|mov|m4v)$/i.test(lowName) || file.type.startsWith("video/")) {
        isScanningAttachment = true; attachedImageBase64 = null;
        if (thumbEl) thumbEl.style.display = "block";
        if (docIconEl) docIconEl.style.display = "none";
        document.getElementById('attachmentName').innerText = `🎬 ${attachedImageName}`;
        document.getElementById('attachmentOcrStatus').innerText = "🎞️ Extracting video keyframe...";
        document.getElementById('attachmentPreviewBar').style.display = "flex";
        attachmentScanPromise = new Promise((resolveScan) => {
            const vidUrl = URL.createObjectURL(file), v = document.createElement('video');
            v.muted = true; v.playsInline = true; v.preload = "auto";
            const finish = (frameUrl, metaObj) => {
                URL.revokeObjectURL(vidUrl);
                attachedImageBase64 = frameUrl;
                if (frameUrl && thumbEl) thumbEl.src = frameUrl;
                kizaContinuityState = { ...kizaContinuityState, type: "video", title: lastAttachedFileTopic, imageBase64: frameUrl, videoMeta: metaObj, lastPrompt: `Uploaded video '${attachedImageName}' (${metaObj.duration}s)` };
                attachedImageExtractedContext = `[ATTACHED VIDEO METADATA (${attachedImageName}): Duration=${metaObj.duration}s | Resolution=${metaObj.width}x${metaObj.height}]`;
                document.getElementById('attachmentOcrStatus').innerText = `✓ Video ready (${metaObj.duration}s • ${metaObj.width}x${metaObj.height})!`;
                isScanningAttachment = false; resolveScan();
            };
            const timer = setTimeout(() => finish(null, { duration: 5, width: 1280, height: 720 }), 5000);
            v.onloadeddata = () => { v.currentTime = Math.min(0.4, (v.duration || 1) / 3); };
            v.onseeked = () => {
                clearTimeout(timer);
                let frame = null;
                try {
                    const c = document.createElement('canvas'), maxW = 720, sc = Math.min(1, maxW / (v.videoWidth || 720));
                    c.width = Math.round((v.videoWidth || 720) * sc); c.height = Math.round((v.videoHeight || 405) * sc);
                    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
                    frame = c.toDataURL('image/jpeg', 0.82);
                } catch (e) {}
                finish(frame, { duration: Math.round(v.duration || 5), width: v.videoWidth || 1280, height: v.videoHeight || 720 });
            };
            v.onerror = () => { clearTimeout(timer); finish(null, { duration: 5, width: 1280, height: 720 }); };
            v.src = vidUrl;
        });
        return;
    }

    if (lowName.endsWith(".pdf") || file.type === "application/pdf") {
        isScanningAttachment = true; attachedImageBase64 = null;
        if (thumbEl) thumbEl.style.display = "none";
        if (docIconEl) { docIconEl.style.display = "inline-block"; docIconEl.innerText = "📕"; }
        document.getElementById('attachmentName').innerText = `📎 ${attachedImageName}`;
        document.getElementById('attachmentOcrStatus').innerText = "📖 Reading PDF pages...";
        document.getElementById('attachmentPreviewBar').style.display = "flex";
        attachmentScanPromise = (async () => {
            try {
                const t = await extractTextFromUploadedPDF(file);
                attachedImageExtractedContext = `[ATTACHED DOCUMENT CONTENT (${attachedImageName}):\n${t}]`;
                document.getElementById('attachmentOcrStatus').innerText = `✓ PDF ready (${t.length} chars)!`;
            } catch (e) { attachedImageExtractedContext = `[ATTACHED DOCUMENT CONTENT (${attachedImageName})]`; document.getElementById('attachmentOcrStatus').innerText = "✓ PDF ready!"; }
            isScanningAttachment = false;
        })();
        return;
    }

    if (lowName.endsWith(".docx") || lowName.endsWith(".doc")) {
        isScanningAttachment = true; attachedImageBase64 = null;
        if (thumbEl) thumbEl.style.display = "none";
        if (docIconEl) { docIconEl.style.display = "inline-block"; docIconEl.innerText = "📘"; }
        document.getElementById('attachmentName').innerText = `📎 ${attachedImageName}`;
        document.getElementById('attachmentOcrStatus').innerText = "📘 Reading Word (.docx)...";
        document.getElementById('attachmentPreviewBar').style.display = "flex";
        attachmentScanPromise = (async () => {
            try {
                const t = await extractTextFromUploadedDOCX(file);
                attachedImageExtractedContext = `[ATTACHED WORD DOCUMENT (${attachedImageName}):\n${t}]`;
                document.getElementById('attachmentOcrStatus').innerText = `✓ Word Doc loaded (${t.length} chars)!`;
            } catch (e) { attachedImageExtractedContext = `[ATTACHED WORD DOCUMENT (${attachedImageName})]`; document.getElementById('attachmentOcrStatus').innerText = "✓ Word Doc ready!"; }
            isScanningAttachment = false;
        })();
        return;
    }

    if (lowName.endsWith(".xlsx") || lowName.endsWith(".xls")) {
        isScanningAttachment = true; attachedImageBase64 = null;
        if (thumbEl) thumbEl.style.display = "none";
        if (docIconEl) { docIconEl.style.display = "inline-block"; docIconEl.innerText = "📗"; }
        document.getElementById('attachmentName').innerText = `📎 ${attachedImageName}`;
        document.getElementById('attachmentOcrStatus').innerText = "📗 Parsing Excel (.xlsx)...";
        document.getElementById('attachmentPreviewBar').style.display = "flex";
        attachmentScanPromise = (async () => {
            try {
                const t = await extractTextFromUploadedXLSX(file);
                attachedImageExtractedContext = `[ATTACHED EXCEL WORKBOOK (${attachedImageName}):\n${t}]`;
                document.getElementById('attachmentOcrStatus').innerText = "✓ Excel Workbook loaded!";
            } catch (e) { attachedImageExtractedContext = `[ATTACHED EXCEL WORKBOOK (${attachedImageName})]`; document.getElementById('attachmentOcrStatus').innerText = "✓ Excel Workbook ready!"; }
            isScanningAttachment = false;
        })();
        return;
    }

    if (/\.(txt|csv|py|js|html|css|json|md|sql|c|cpp)$/i.test(lowName) || file.type.startsWith("text/")) {
        isScanningAttachment = true; attachedImageBase64 = null;
        if (thumbEl) thumbEl.style.display = "none";
        if (docIconEl) { docIconEl.style.display = "inline-block"; docIconEl.innerText = lowName.endsWith(".py") ? "🐍" : (lowName.endsWith(".csv") ? "📊" : "📄"); }
        document.getElementById('attachmentName').innerText = `📎 ${attachedImageName}`;
        document.getElementById('attachmentOcrStatus').innerText = "🔍 Reading file...";
        document.getElementById('attachmentPreviewBar').style.display = "flex";
        attachmentScanPromise = new Promise((resolveScan) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const rawTxt = String(e.target.result || "").slice(0, 4800), extType = lowName.endsWith(".csv") ? "csv" : "txt";
                lastUploadedDocumentContext = rawTxt;
                kizaContinuityState = { ...kizaContinuityState, type: extType, docExt: extType, title: lastAttachedFileTopic, docRawContent: rawTxt, docBlueprint: extractDocumentFormatBlueprint(rawTxt, extType, lastAttachedFileTopic) };
                attachedImageExtractedContext = `[ATTACHED DOCUMENT CONTENT (${attachedImageName}):\n${rawTxt}]`;
                document.getElementById('attachmentOcrStatus').innerText = `✓ File loaded (${rawTxt.length} chars)!`;
                isScanningAttachment = false; resolveScan();
            };
            reader.onerror = () => { isScanningAttachment = false; resolveScan(); };
            reader.readAsText(file);
        });
        return;
    }

    isScanningAttachment = true;
    if (thumbEl) thumbEl.style.display = "block";
    if (docIconEl) docIconEl.style.display = "none";
    attachmentScanPromise = new Promise((resolveScan) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = async () => {
                const canvas = document.createElement('canvas'), maxDim = 1024;
                let w = img.naturalWidth || 640, h = img.naturalHeight || 480;
                if (w > maxDim || h > maxDim) { if (w > h) { h = Math.round(h * (maxDim / w)); w = maxDim; } else { w = Math.round(w * (maxDim / h)); h = maxDim; } }
                canvas.width = w; canvas.height = h; canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                attachedImageBase64 = canvas.toDataURL('image/jpeg', 0.86);
                kizaContinuityState = { ...kizaContinuityState, type: "image", title: lastAttachedFileTopic, imageBase64: attachedImageBase64, lastPrompt: `Uploaded image '${attachedImageName}'` };
                document.getElementById('attachmentThumb').src = attachedImageBase64;
                document.getElementById('attachmentName').innerText = `📎 ${attachedImageName}`;
                document.getElementById('attachmentOcrStatus').innerText = "🔍 Scanning image & OCR...";
                document.getElementById('attachmentPreviewBar').style.display = "flex";
                const visualMeta = analyzeImageVisualTelemetry(img, attachedImageName);
                attachedImageExtractedContext = `[ATTACHED IMAGE TELEMETRY: ${visualMeta}]`;
                if (typeof Tesseract !== "undefined") {
                    try {
                        const ocr = await Promise.race([Tesseract.recognize(attachedImageBase64, 'eng'), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 5000))]);
                        const txt = (ocr?.data?.text || "").replace(/\s+/g, ' ').trim();
                        if (txt.length > 1) { attachedImageExtractedContext = `[ATTACHED IMAGE TELEMETRY: ${visualMeta} | VISIBLE TEXT (OCR): "${txt.slice(0, 1200)}"]`; document.getElementById('attachmentOcrStatus').innerText = "✓ Image & handwriting ready!"; }
                        else document.getElementById('attachmentOcrStatus').innerText = "✓ Image ready!";
                    } catch (e) { document.getElementById('attachmentOcrStatus').innerText = "✓ Image ready!"; }
                } else document.getElementById('attachmentOcrStatus').innerText = "✓ Image ready!";
                isScanningAttachment = false; resolveScan();
            };
            img.onerror = () => { isScanningAttachment = false; resolveScan(); };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

function handleImageAttachment(event) { const f = event.target.files[0]; if (f) processAttachedImageFileObject(f, f.name); }
function clearImageAttachment() {
    attachedImageBase64 = null; attachedImageName = ""; attachedImageExtractedContext = ""; isScanningAttachment = false; attachmentScanPromise = null;
    const inp = document.getElementById('imageUploadInput'); if (inp) inp.value = "";
    const bar = document.getElementById('attachmentPreviewBar'); if (bar) bar.style.display = "none";
}
function triggerAttachmentQuickAction(p) { if (!attachedImageBase64 && !attachedImageExtractedContext) return; document.getElementById('textInput').value = p; submitCommand(); }
function convertHandwrittenPhotoToCleanPDF() {
    if (!attachedImageBase64 && !attachedImageExtractedContext) { showNotification("Attach Photo First", "Attach a photo of your handwritten notes first!", true, { skipStore: true }); return; }
    document.getElementById('textInput').value = `Make a clean typed PDF report on ${(lastAttachedFileTopic || "Handwritten Notes").replace(/[_-]+/g, ' ')} by transcribing all handwritten text into clear study sections.`;
    submitCommand();
}

// ==========================================================
// 7. WIKIMEDIA + THEME-MATCHED CONCEPT FIGURES
// ==========================================================
function generateCustomHighResArtworkDataUrl(queryStr, themeKey = "cyber_dark", idxHint = 0) {
    const cleanLabel = sanitizePdfText(queryStr || "Visual Diagram").replace(/[^a-zA-Z0-9\s,&:.-]/g, '').trim();
    const shortTitle = (cleanLabel.length > 52 ? cleanLabel.slice(0, 49) + "..." : cleanLabel).toUpperCase();
    const qLow = cleanLabel.toLowerCase(), pal = THEME_PALETTES[themeKey] || THEME_PALETTES.cyber_dark;
    const isDark = (themeKey === "black" || themeKey === "movie_theater");
    const bg1 = pal.pdfCardBg, bg2 = isDark ? pal.pdfPageBg : "#ffffff", p = pal.pdfAccent, s = pal.pdfSec;
    const gridCol = isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.06)";
    let artSvg = "";
    if (/lock|cyber|security|encrypt|binary|shield/.test(qLow) || idxHint % 4 === 0) {
        artSvg = `<g stroke="${p}" stroke-width="2.5" fill="none"><path d="M360 44 L415 68 V116 C415 152 390 176 360 188 C330 176 305 152 305 116 V68 Z" fill="${p}" fill-opacity="0.12"/><rect x="340" y="106" width="40" height="34" rx="5" fill="${bg2}"/><path d="M348 106 V94 A12 12 0 0 1 372 94 V106"/><circle cx="360" cy="123" r="4" fill="${s}" stroke="none"/></g>`;
    } else if (/chip|circuit|compute|satellite/.test(qLow) || idxHint % 4 === 1) {
        artSvg = `<g stroke="${p}" stroke-width="2.5" fill="none"><rect x="308" y="64" width="104" height="104" rx="14" fill="${p}" fill-opacity="0.12"/><rect x="330" y="86" width="60" height="60" rx="8" stroke="${s}"/><path d="M344 116 L356 128 L378 102" stroke="${p}" stroke-width="3.5"/></g>`;
    } else if (/chart|data|stat|graph|finance|market/.test(qLow) || idxHint % 4 === 2) {
        artSvg = `<g><line x1="210" y1="174" x2="510" y2="174" stroke="${pal.pdfMuted}" stroke-width="2"/><rect x="236" y="124" width="38" height="50" rx="5" fill="${p}" fill-opacity="0.55"/><rect x="296" y="96" width="38" height="78" rx="5" fill="${p}" fill-opacity="0.75"/><rect x="356" y="108" width="38" height="66" rx="5" fill="${s}" fill-opacity="0.75"/><rect x="416" y="64" width="38" height="110" rx="5" fill="${p}"/></g>`;
    } else {
        artSvg = `<g stroke="${p}" stroke-width="2.4" fill="none"><ellipse cx="360" cy="116" rx="135" ry="44" transform="rotate(-18 360 116)"/><ellipse cx="360" cy="116" rx="135" ry="44" transform="rotate(18 360 116)" stroke="${s}"/><circle cx="360" cy="116" r="18" fill="${p}" stroke="none"/></g>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="260" viewBox="0 0 720 260"><defs><linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/></linearGradient><pattern id="g" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="${gridCol}" stroke-width="1"/></pattern></defs><rect width="720" height="260" rx="12" fill="url(#bg)"/><rect width="720" height="260" rx="12" fill="url(#g)"/>${artSvg}<text x="360" y="220" font-family="Inter, Arial, sans-serif" font-size="13.5" font-weight="800" fill="${pal.pdfText}" text-anchor="middle" letter-spacing="1.2">${shortTitle}</text><text x="360" y="240" font-family="monospace" font-size="10" fill="${pal.pdfMuted}" text-anchor="middle">CONCEPT FIGURE • KIZA STUDIO</text></svg>`;
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

async function fetchTopicWebImageUrl(queryStr) {
    if (webImageCache[queryStr]) return webImageCache[queryStr];
    const sq = String(queryStr || "science").split(/[,;|]/)[0].replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 2).join(' ') || "technology";
    try {
        const res = await fetch(`https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(sq + " filetype:bitmap")}&gsrnamespace=6&gsrlimit=4&prop=imageinfo&iiprop=url&iiurlwidth=680&format=json&origin=*`);
        const data = await res.json();
        if (data?.query?.pages) {
            for (const p of Object.values(data.query.pages)) {
                const u = p?.imageinfo?.[0]?.thumburl || p?.imageinfo?.[0]?.url;
                if (u && /\.(jpg|jpeg|png|webp)$/i.test(u)) { webImageCache[queryStr] = { url: u, isPhoto: true }; return webImageCache[queryStr]; }
            }
        }
    } catch (e) {}
    webImageCache[queryStr] = { url: null, isPhoto: false };
    return webImageCache[queryStr];
}

async function preloadAllQueryImagesInContent(rawContent) {
    const rx = /(?:IMAGE_QUERY|FIGURE):\s*([^\n]+)/gi, qs = [];
    let m; while ((m = rx.exec(rawContent)) !== null) qs.push(m[1].trim());
    await Promise.all(qs.map(q => fetchTopicWebImageUrl(q)));
}
function getVisualAssetSync(q, themeKey, idx) {
    const c = webImageCache[q];
    return (c && c.isPhoto && c.url) ? { url: c.url, isPhoto: true } : { url: generateCustomHighResArtworkDataUrl(q, themeKey, idx), isPhoto: false };
}

// ==========================================================
// 8. PDF, WORD (.DOCX), EXCEL (.XLSX) & POWERPOINT (.PPTX) STUDIO
// ==========================================================
function buildDecorativeReportHTML(topicTitle, rawContent, embeddedImgBase64 = null, styleTheme = "cyber_dark", layoutFormat = "infographic") {
    const titleOverride = stripSlashesFromText(rawContent).match(/^TITLE\s*:\s*([^\n]+)/im);
    const parsedTopic = extractClientTopicAndStyle(topicTitle);
    const cleanTopic = sanitizePdfText(titleOverride ? titleOverride[1].trim() : parsedTopic.cleanTopic).toUpperCase();
    const isMovieMode = (styleTheme === "movie_theater" || layoutFormat === "movie_theater");
    const activeTheme = isMovieMode ? "movie_theater" : (THEME_PALETTES[styleTheme] ? styleTheme : parsedTopic.styleTheme);
    const activeFormat = isMovieMode ? "movie_theater" : (layoutFormat || "infographic");
    const pal = THEME_PALETTES[activeTheme] || THEME_PALETTES.cyber_dark;
    const isDarkDoc = (activeTheme === "black" || activeTheme === "movie_theater");

    const rawLines = stripSlashesFromText(rawContent).replace(/\[GENERATE_FILE:[^\]]+\]|\[GENERATING_PDF:[^\]]+\]|AI_INTRO:[^\n]*/gi, '').replace(/\*\*/g, '').split('\n');
    let subtitle = isMovieMode ? "IMAX & Stage Production Dossier" : "Executive Briefing & Technical Analysis";
    const kpis = [], charts = [], tableRows = [], bodyBlocks = [];
    let tableHeaders = [], lastSeenHeading = cleanTopic.toLowerCase(), imgCounter = 0;

    rawLines.forEach(line => {
        const t = line.trim();
        if (!t || /^(LAYOUT|SHEET|NOTES|TITLE)\s*:/i.test(t)) return;
        if (/^(SLIDE|PAGE)\s*(\d+)\s*:\s*(.*)$/i.test(t)) {
            const m = t.match(/^(SLIDE|PAGE)\s*(\d+)\s*:\s*(.*)$/i);
            const pt = sanitizePdfText((m[3] || "").trim());
            bodyBlocks.push({ type: 'page_break', pageNum: parseInt(m[2], 10), title: pt });
            if (pt) lastSeenHeading = pt.toLowerCase();
            return;
        }
        if (/^SUBTITLE:/i.test(t)) subtitle = sanitizePdfText(t.replace(/^SUBTITLE:\s*/i, '').trim());
        else if (/^(?:IMAGE_QUERY|FIGURE):/i.test(t)) {
            const q = sanitizePdfText(t.replace(/^(?:IMAGE_QUERY|FIGURE):\s*/i, '').trim());
            const asset = getVisualAssetSync(q, activeTheme, imgCounter++);
            bodyBlocks.push({ type: 'web_image', query: q, url: asset.url, isPhoto: asset.isPhoto, idx: imgCounter });
        } else if (/^KPI:/i.test(t)) {
            const p = t.replace(/^KPI:\s*/i, '').split('|').map(s => sanitizePdfText(s.trim()));
            if (p.length >= 2) kpis.push({ label: p[0], value: p[1], sub: p[2] || "Key Metric" });
        } else if (/^CHART:/i.test(t)) {
            const p = t.replace(/^CHART:\s*/i, '').split('|').map(s => sanitizePdfText(s.trim()));
            if (p.length >= 2) { const pct = parseInt(p[1].replace(/[^0-9]/g, ''), 10); charts.push({ label: p[0], pct: isNaN(pct) ? 80 : Math.min(100, Math.max(5, pct)) }); }
        } else if (/^TABLE_HEADER:/i.test(t)) tableHeaders = t.replace(/^TABLE_HEADER:\s*/i, '').split('|').map(s => sanitizePdfText(s.trim()));
        else if (/^TABLE_ROW:/i.test(t)) tableRows.push(t.replace(/^TABLE_ROW:\s*/i, '').split('|').map(s => sanitizePdfText(s.trim())));
        else if (/^SECTION:/i.test(t)) { const st = sanitizePdfText(t.replace(/^SECTION:\s*/i, '').trim()); if (st && st.toLowerCase() !== lastSeenHeading) { bodyBlocks.push({ type: 'section', text: st }); lastSeenHeading = st.toLowerCase(); } }
        else if (/^(?:CALLOUT|KEY CONCEPT):/i.test(t)) bodyBlocks.push({ type: 'callout', text: sanitizePdfText(t.replace(/^(?:CALLOUT|KEY CONCEPT):\s*/i, '').trim()) });
        else if (/^[-•*◆]\s+/.test(t)) bodyBlocks.push({ type: 'bullet', text: sanitizePdfText(t.replace(/^[-•*◆]\s+/, '').trim()) });
        else if (t.toLowerCase() !== lastSeenHeading) bodyBlocks.push({ type: 'p', text: sanitizePdfText(t) });
    });

    const kpiHtml = kpis.length ? `<div class="kiza-avoid-break" style="display:grid; grid-template-columns:repeat(${Math.min(3, kpis.length)}, minmax(0,1fr)); gap:12px; margin-bottom:16px; page-break-inside:avoid;">${kpis.slice(0,3).map((k,i) => { const c = i%2===0 ? pal.pdfAccent : pal.pdfSec; return `<div style="background:${pal.pdfCardBg}; border:1px solid ${c}55; border-top:3.5px solid ${c}; border-radius:9px; padding:10px 12px;"><div style="font-size:9.5px; font-weight:800; color:${pal.pdfMuted}; text-transform:uppercase;">${escapeHtml(k.label)}</div><div style="font-size:17px; font-weight:800; color:${c}; margin:4px 0 2px 0;">${escapeHtml(k.value)}</div><div style="font-size:10px; color:${pal.pdfMuted};">${escapeHtml(k.sub)}</div></div>`; }).join('')}</div>` : '';
    const chartHtml = charts.length ? `<div class="kiza-avoid-break" style="background:${pal.pdfCardBg}; border:1.5px solid ${pal.pdfAccent}66; border-radius:10px; padding:13px 15px; margin:12px 0; page-break-inside:avoid;"><div style="font-size:10.5px; font-weight:800; color:${pal.pdfAccent}; letter-spacing:1.2px; text-transform:uppercase; margin-bottom:9px;">DATA & BENCHMARK METRICS</div>${charts.map((ch,i) => `<div style="margin-bottom:7px;"><div style="display:flex; justify-content:space-between; font-size:11px; font-weight:700; color:${pal.pdfText}; margin-bottom:3px;"><span>${escapeHtml(ch.label)}</span><span style="color:${pal.pdfAccent};">${ch.pct}%</span></div><div style="width:100%; height:9px; background:${isDarkDoc ? '#1e293b' : '#e2e8f0'}; border-radius:999px; overflow:hidden;"><div style="width:${ch.pct}%; height:100%; background:linear-gradient(90deg, ${i%2===0 ? pal.pdfAccent : pal.pdfSec}, ${i%2===0 ? pal.pdfSec : pal.pdfAccent}); border-radius:999px;"></div></div></div>`).join('')}</div>` : '';
    const tableHtml = tableRows.length ? `<table class="kiza-avoid-break" style="width:100%; border-collapse:collapse; margin:12px 0; font-size:11px; border:1px solid ${pal.pdfAccent}55; page-break-inside:avoid;"><thead><tr style="background:${pal.pdfBar}; color:#fff; text-align:left;">${(tableHeaders.length ? tableHeaders : ['Dimension','Current','Target']).map(h => `<th style="padding:7px 10px;">${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${tableRows.map((row,rI) => `<tr style="background:${isDarkDoc ? (rI%2===0 ? '#111827' : '#1e293b') : (rI%2===0 ? '#fff' : pal.pdfCardBg)}; border-bottom:1px solid ${pal.pdfAccent}22;">${row.map((cell,cI) => `<td style="padding:7px 10px; color:${pal.pdfText}; ${cI===0 ? 'font-weight:700; color:' + pal.pdfAccent + ';' : ''}">${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
    const imgBlockHtml = embeddedImgBase64 ? `<div class="kiza-avoid-break" style="margin:10px 0 14px 0; text-align:center; background:${pal.pdfCardBg}; padding:10px; border-radius:10px; border:1px dashed ${pal.pdfAccent};"><img src="${embeddedImgBase64}" crossorigin="anonymous" style="max-width:80%; max-height:185px; border-radius:6px;"><div style="font-size:9.5px; color:${pal.pdfMuted}; margin-top:5px;">ATTACHED REFERENCE FIGURE</div></div>` : '';

    let renderedBody = "";
    bodyBlocks.forEach(b => {
        if (b.type === 'page_break') {
            renderedBody += `<div class="${b.pageNum > 1 ? 'kiza-page-break' : ''}" style="${b.pageNum > 1 ? 'page-break-before:always; break-before:page;' : ''} margin:4px 0 11px 0;"><div style="display:flex; justify-content:space-between; align-items:center; gap:12px; background:${pal.pdfBar}; color:#fff; padding:8px 14px; border-radius:8px; border-left:4px solid ${isMovieMode ? '#fbbf24' : '#fff'};"><span style="font-size:12px; font-weight:800;">${escapeHtml(b.title ? b.title.toUpperCase() : ('SECTION ' + b.pageNum))}</span><span style="font-size:10px; font-family:monospace; font-weight:700; background:rgba(0,0,0,0.32); padding:3px 9px; border-radius:99px;">PAGE ${b.pageNum}</span></div></div>`;
        } else if (b.type === 'web_image') {
            const fb = generateCustomHighResArtworkDataUrl(b.query, activeTheme, b.idx);
            renderedBody += `<div class="kiza-avoid-break" style="margin:8px 0 11px 0; text-align:center; background:${pal.pdfCardBg}; padding:8px; border-radius:10px; border:1px solid ${pal.pdfAccent}44; page-break-inside:avoid;"><img src="${b.url}" crossorigin="anonymous" style="width:100%; max-width:500px; height:164px; object-fit:${b.isPhoto ? 'cover' : 'contain'}; border-radius:6px; display:block; margin:0 auto;" onerror="this.src='${fb}'; this.style.objectFit='contain';">${b.isPhoto ? `<div style="font-size:9.5px; color:${pal.pdfMuted}; margin-top:5px; font-weight:700;">Figure ${b.idx}: ${escapeHtml(b.query)}</div>` : ''}</div>`;
        } else if (b.type === 'section') renderedBody += `<h2 style="font-size:13px; font-weight:800; color:${pal.pdfAccent}; text-transform:uppercase; border-left:3.5px solid ${pal.pdfAccent}; padding-left:9px; margin:12px 0 6px 0;">${escapeHtml(b.text)}</h2>`;
        else if (b.type === 'callout') renderedBody += `<div class="kiza-avoid-break" style="background:${pal.pdfCardBg}; border-left:3.5px solid ${pal.pdfAccent}; padding:8px 12px; border-radius:0 7px 7px 0; margin:9px 0; font-size:11.3px; font-weight:600; color:${pal.pdfText};"><b style="color:${pal.pdfAccent};">KEY INSIGHT:</b> ${escapeHtml(b.text)}</div>`;
        else if (b.type === 'bullet') renderedBody += `<div style="display:flex; align-items:flex-start; gap:7px; margin:3.5px 0 3.5px 6px; font-size:11.5px; color:${pal.pdfText};"><span style="color:${pal.pdfAccent}; font-weight:800;">◆</span><span>${escapeHtml(b.text)}</span></div>`;
        else renderedBody += `<p style="font-size:11.5px; color:${pal.pdfText}; margin:5.5px 0; line-height:1.52; text-align:justify;">${escapeHtml(b.text)}</p>`;
    });

    const headerBannerHTML = isMovieMode
        ? `<div class="kiza-avoid-break" style="background:${pal.pdfHero}; border:2px solid #fbbf24; color:#fffbeb; padding:18px 22px; border-radius:12px; margin-bottom:14px; text-align:center;"><div style="font-size:9.5px; font-weight:900; color:#fbbf24; letter-spacing:2.5px;">★ KIZA CINEMA STAGE EDITION ★</div><h1 style="margin:6px 0 4px 0; font-size:21px; font-weight:900; color:#fff;">${escapeHtml(cleanTopic)}</h1><div style="font-size:11px; color:#fde68a; font-style:italic;">${escapeHtml(subtitle)}</div></div>`
        : `<div class="kiza-avoid-break" style="background:${pal.pdfHero}; color:#fff; padding:17px 21px; border-radius:12px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; gap:12px;"><div style="flex:1;"><div style="font-size:9.5px; font-weight:700; opacity:0.85; letter-spacing:1.8px;">KIZA INTELLIGENCE DOSSIER</div><h1 style="margin:5px 0 3px 0; font-size:19.5px; font-weight:800; color:#fff;">${escapeHtml(cleanTopic)}</h1><div style="font-size:11px; opacity:0.9;">${escapeHtml(subtitle)}</div></div><div style="text-align:right; font-family:monospace; font-size:9.5px; border-left:1px solid rgba(255,255,255,0.25); padding-left:12px;"><div><b>${escapeHtml(cleanDisplayNameOnly(currentUser).toUpperCase())}</b></div><div>${new Date().toLocaleDateString('en-IN')}</div></div></div>`;

    const outerStyle = isMovieMode
        ? `font-family:'Inter', Arial, sans-serif; color:#fffbeb; background:linear-gradient(90deg, #5c0a14 0%, #881322 3%, #3b040a 6%, #0d0205 9%, #0d0205 91%, #3b040a 94%, #881322 97%, #5c0a14 100%); padding:18px 34px; border-radius:10px; border:2.5px solid #fbbf24;`
        : `font-family:'Inter', Arial, sans-serif; color:${pal.pdfText}; background:${pal.pdfPageBg}; padding:18px 24px; border-radius:8px;`;

    return {
        cleanTopic, subtitle, kpis, charts, tableHeaders, tableRows, activeTheme,
        html: `<div style="${outerStyle}">${headerBannerHTML}${kpiHtml}${imgBlockHtml}${renderedBody}<div class="kiza-avoid-break">${chartHtml}${tableHtml}<div style="margin-top:12px; border-top:1.5px solid ${pal.pdfAccent}55; padding-top:7px; font-size:9px; color:${pal.pdfMuted}; display:flex; justify-content:space-between; font-family:monospace;"><span>KIZA PRO STUDIO • ${activeFormat.toUpperCase()}</span><span>${escapeHtml(cleanDisplayNameOnly(currentUser).toUpperCase())} • ${new Date().toLocaleDateString('en-IN')}</span></div></div></div>`
    };
}

function parseStructuredWordBlocks(topicTitle, rawContent) {
    const tm = stripSlashesFromText(rawContent).match(/^TITLE\s*:\s*([^\n]+)/im);
    const finalTitle = sanitizePdfText(tm ? tm[1].trim() : extractClientTopicAndStyle(topicTitle).cleanTopic);
    const lines = stripSlashesFromText(rawContent).replace(/\[GENERATE_FILE:[^\]]+\]|AI_INTRO:[^\n]*/gi, '').replace(/\*\*/g, '').split('\n');
    let subtitle = "", activeTable = null;
    const blocks = [];
    lines.forEach(raw => {
        const t = raw.trim();
        if (!t || /^(KPI|CHART|IMAGE_QUERY|FIGURE|LAYOUT|SHEET|NOTES|TITLE):/i.test(t)) return;
        if (/^TABLE_HEADER:/i.test(t)) { activeTable = { type: 'table', headers: t.replace(/^TABLE_HEADER:\s*/i, '').split('|').map(x => sanitizePdfText(x.trim())), rows: [] }; blocks.push(activeTable); return; }
        if (/^TABLE_ROW:/i.test(t)) { const cols = t.replace(/^TABLE_ROW:\s*/i, '').split('|').map(x => sanitizePdfText(x.trim())); if (!activeTable) { activeTable = { type: 'table', headers: cols.map((_,i) => `Col ${i+1}`), rows: [] }; blocks.push(activeTable); } activeTable.rows.push(cols); return; }
        activeTable = null;
        if (/^SUBTITLE:/i.test(t)) subtitle = sanitizePdfText(t.replace(/^SUBTITLE:\s*/i, '').trim());
        else if (/^(SECTION|PAGE|SLIDE)\s*\d*\s*:/i.test(t)) blocks.push({ type: 'heading', text: sanitizePdfText(t.replace(/^(SECTION|PAGE|SLIDE)\s*\d*\s*:\s*/i, '').trim()) });
        else if (/^CALLOUT:/i.test(t)) blocks.push({ type: 'callout', text: sanitizePdfText(t.replace(/^CALLOUT:\s*/i, '').trim()) });
        else if (/^[-•*◆]\s+/.test(t)) blocks.push({ type: 'bullet', text: sanitizePdfText(t.replace(/^[-•*◆]\s+/, '').trim()) });
        else blocks.push({ type: 'p', text: sanitizePdfText(t) });
    });
    return { title: finalTitle, subtitle, blocks };
}

function buildWordDocumentHTML(topicTitle, rawContent, layoutFormat = "docx_report") {
    const docData = parseStructuredWordBlocks(topicTitle, rawContent);
    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const author = cleanDisplayNameOnly(currentUser);
    const bodyHtml = docData.blocks.map(b => {
        if (b.type === 'heading') return `<h2 style="color:#1e3a8a; border-bottom:1.5px solid #cbd5e1; padding-bottom:4px; margin-top:18px; font-size:15px;">${escapeHtml(b.text)}</h2>`;
        if (b.type === 'bullet') return `<div style="margin:4px 0 4px 16px;">• ${escapeHtml(b.text)}</div>`;
        if (b.type === 'callout') return `<div style="background:#eff6ff; border-left:4px solid #2563eb; padding:9px 13px; margin:10px 0; font-size:12.5px;"><b>Key Note:</b> ${escapeHtml(b.text)}</div>`;
        if (b.type === 'table') return `<table style="width:100%; border-collapse:collapse; margin:14px 0; font-size:12px; border:1px solid #cbd5e1;"><thead><tr style="background:#1e3a8a; color:#fff;">${b.headers.map(h => `<th style="padding:7px 10px; text-align:left;">${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r,i) => `<tr style="background:${i%2===0 ? '#fff' : '#f8fafc'};">${b.headers.map((_,ci) => `<td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(r[ci] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        return `<p style="margin:8px 0; line-height:1.65;">${escapeHtml(b.text)}</p>`;
    }).join('');
    return `<div style="background:#fff; color:#0f172a; padding:34px 40px; font-family:'Calibri','Inter',sans-serif; border:1px solid #cbd5e1;"><div style="border-bottom:2px solid #1e3a8a; padding-bottom:10px; margin-bottom:18px;"><div style="font-size:10px; font-weight:800; color:#1e3a8a;">NATIVE WORD DOCUMENT (.DOCX) • ${layoutFormat.toUpperCase()}</div><h1 style="margin:5px 0 2px 0; font-size:22px;">${escapeHtml(docData.title)}</h1>${docData.subtitle ? `<div style="font-size:12px; color:#475569;">${escapeHtml(docData.subtitle)}</div>` : ''}<div style="font-size:11.5px; color:#64748b;">Prepared by ${escapeHtml(author)} • ${today}</div></div><div style="font-size:13px;">${bodyHtml}</div></div>`;
}

async function compileAndDownloadNativeDOCX(topicTitle, rawContent, layoutFormat = "docx_report") {
    const docData = parseStructuredWordBlocks(topicTitle, rawContent);
    const safeTopic = (docData.title || "KIZA_Document").replace(/[^a-zA-Z0-9]/g, '_').slice(0, 32);
    const author = cleanDisplayNameOnly(currentUser), today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    if (typeof window.docx === "undefined") {
        const blob = new Blob(['\ufeff', `<html><body>${document.getElementById('filePreviewViewport').innerHTML}</body></html>`], { type: 'application/msword' });
        const url = URL.createObjectURL(blob); downloadMediaUrlHelper(url, `KIZA_${safeTopic}.docx`); URL.revokeObjectURL(url); return;
    }
    const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType, ShadingType, Footer, PageNumber } = window.docx;
    const children = [
        new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: docData.title, bold: true, color: "1E3A8A", size: 42 })], spacing: { after: 100 } }),
        new Paragraph({ children: [new TextRun({ text: `Prepared by ${author} • ${today}`, color: "64748B", size: 20 })], spacing: { after: 240 } })
    ];
    docData.blocks.forEach(b => {
        if (b.type === 'heading') children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: b.text, bold: true, color: "1E3A8A", size: 28 })], spacing: { before: 220, after: 100 } }));
        else if (b.type === 'bullet') children.push(new Paragraph({ text: b.text, bullet: { level: 0 }, spacing: { after: 70 } }));
        else if (b.type === 'callout') children.push(new Paragraph({ shading: { type: ShadingType.CLEAR, fill: "EFF6FF" }, children: [new TextRun({ text: "Key Note: ", bold: true, color: "1D4ED8" }), new TextRun({ text: b.text, color: "0F172A" })], spacing: { before: 100, after: 120 } }));
        else if (b.type === 'table' && b.headers.length) {
            const hr = new TableRow({ tableHeader: true, children: b.headers.map(h => new TableCell({ shading: { type: ShadingType.CLEAR, fill: "1E3A8A" }, children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, color: "FFFFFF", size: 20 })] })] })) });
            const drs = b.rows.map((r, ri) => new TableRow({ children: b.headers.map((_, ci) => new TableCell({ shading: ri % 2 === 1 ? { type: ShadingType.CLEAR, fill: "F8FAFC" } : undefined, children: [new Paragraph({ children: [new TextRun({ text: String(r[ci] || ""), size: 20 })] })] })) }));
            children.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [hr, ...drs] }));
            children.push(new Paragraph({ text: "", spacing: { after: 120 } }));
        } else children.push(new Paragraph({ children: [new TextRun({ text: b.text, size: 22 })], spacing: { after: 120 } }));
    });
    const doc = new Document({ creator: author, title: docData.title, sections: [{ footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `KIZA Pro Studio • ${author} • Page `, color: "64748B", size: 18 }), new TextRun({ children: [PageNumber.CURRENT], color: "64748B", size: 18 })] })] }) }, children }] });
    const url = URL.createObjectURL(await Packer.toBlob(doc));
    downloadMediaUrlHelper(url, `KIZA_${safeTopic}.docx`);
    URL.revokeObjectURL(url);
    showNotification("📘 Native .DOCX Saved", `Downloaded KIZA_${safeTopic}.docx!`, false, { skipStore: true });
}

function parseMultiSheetExcelData(topicTitle, rawContent) {
    const lines = stripSlashesFromText(rawContent).replace(/\[GENERATE_FILE:[^\]]+\]|AI_INTRO:[^\n]*/gi, '').split('\n');
    const sheets = []; let cur = null;
    const ensure = (n = "Primary_Data") => { if (!cur) { cur = { name: n, headers: [], rows: [] }; sheets.push(cur); } return cur; };
    lines.forEach(raw => {
        const t = raw.trim(); if (!t || /^TITLE\s*:/i.test(t)) return;
        if (/^SHEET\s*:/i.test(t)) { cur = { name: t.replace(/^SHEET\s*:\s*/i, '').replace(/[\[\]:*?/\\]/g, '').trim().slice(0, 28) || `Sheet_${sheets.length+1}`, headers: [], rows: [] }; sheets.push(cur); }
        else if (/^TABLE_HEADER\s*:/i.test(t)) ensure().headers = t.replace(/^TABLE_HEADER\s*:\s*/i, '').split('|').map(x => sanitizePdfText(x.trim()));
        else if (/^TABLE_ROW\s*:/i.test(t)) ensure().rows.push(t.replace(/^TABLE_ROW\s*:\s*/i, '').split('|').map(x => sanitizePdfText(x.trim())));
    });
    const valid = sheets.filter(s => s.headers.length || s.rows.length);
    return valid.length ? valid : [{ name: "KIZA_Data", headers: ["Row", "Details"], rows: lines.map(l => l.trim()).filter(Boolean).slice(0, 12).map((l, i) => [`Row ${i+1}`, sanitizePdfText(l)]) }];
}

function evaluateExcelFormulaForPreview(formulaStr, sheets) {
    const m = String(formulaStr || "").trim().match(/^=(SUM|AVERAGE|AVG|MIN|MAX|COUNT)\(\s*(?:([A-Za-z0-9_]+)!)?([A-Z]+)(\d+)\s*:\s*([A-Z]+)(\d+)\s*\)$/i);
    if (!m) return null;
    const fn = m[1].toUpperCase(), sh = m[2] ? (sheets.find(s => s.name.toLowerCase() === m[2].toLowerCase()) || sheets[0]) : sheets[0];
    if (!sh?.rows) return null;
    const c1 = m[3].toUpperCase().charCodeAt(0) - 65, r1 = Math.max(0, parseInt(m[4], 10) - 2), c2 = m[5].toUpperCase().charCodeAt(0) - 65, r2 = Math.max(0, parseInt(m[6], 10) - 2);
    const nums = [];
    for (let r = r1; r <= Math.min(r2, sh.rows.length - 1); r++) {
        for (let c = c1; c <= c2; c++) { const raw = String(sh.rows[r]?.[c] ?? "").replace(/[%$,₹,\s]/g, ''); const v = Number(raw); if (raw !== "" && !isNaN(v)) nums.push(v); }
    }
    if (!nums.length) return null;
    let res = fn === "SUM" ? nums.reduce((a,b) => a+b, 0) : (fn === "MIN" ? Math.min(...nums) : (fn === "MAX" ? Math.max(...nums) : (fn === "COUNT" ? nums.length : nums.reduce((a,b) => a+b, 0)/nums.length)));
    return Number.isInteger(res) ? res.toLocaleString('en-IN') : Number(res.toFixed(2)).toLocaleString('en-IN');
}

function recalculateExcelPreviewFormulasFromDOM() {
    const tbls = Array.from(document.querySelectorAll('#filePreviewViewport table.excel-preview-table'));
    if (!tbls.length) return;
    const live = tbls.map(t => ({ name: t.getAttribute('data-sheet-name') || "Sheet", rows: Array.from(t.querySelectorAll('tbody tr')).map(tr => Array.from(tr.querySelectorAll('td')).map(td => td.innerText.trim())) }));
    document.querySelectorAll('#filePreviewViewport td[data-formula]').forEach(td => { const v = evaluateExcelFormulaForPreview(td.getAttribute('data-formula'), live); if (v !== null) td.innerText = v; });
}

function switchExcelPreviewTab(idx) {
    document.querySelectorAll('#filePreviewViewport .excel-sheet-panel').forEach((p, i) => { p.style.display = (idx === -1 || i === idx) ? "block" : "none"; });
    document.querySelectorAll('#filePreviewViewport .excel-tab-btn').forEach(b => { const act = Number(b.getAttribute('data-tab-idx')) === idx; b.style.background = act ? "#059669" : "#f1f5f9"; b.style.color = act ? "#fff" : "#0f172a"; });
}

function buildExcelSheetPreviewHTML(topicTitle, rawContent, layoutFormat = "xlsx_budget") {
    const tm = stripSlashesFromText(rawContent).match(/^TITLE\s*:\s*([^\n]+)/im);
    const title = sanitizePdfText(tm ? tm[1].trim() : extractClientTopicAndStyle(topicTitle).cleanTopic);
    const sheets = parseMultiSheetExcelData(topicTitle, rawContent);
    const hdrBg = { xlsx_budget: "#059669", xlsx_marksheet: "#2563eb", xlsx_tracker: "#7c3aed", xlsx_comparison: "#0f766e" }[layoutFormat] || "#059669";
    const tabs = `<div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px;" contenteditable="false"><button type="button" class="excel-tab-btn" data-tab-idx="-1" onclick="switchExcelPreviewTab(-1)" style="border:1px solid #cbd5e1; background:#059669; color:#fff; font-size:11px; font-weight:700; padding:5px 11px; border-radius:999px; cursor:pointer;">📑 All Tabs (${sheets.length})</button>${sheets.map((sh, i) => `<button type="button" class="excel-tab-btn" data-tab-idx="${i}" onclick="switchExcelPreviewTab(${i})" style="border:1px solid #cbd5e1; background:#f1f5f9; color:#0f172a; font-size:11px; font-weight:700; padding:5px 11px; border-radius:999px; cursor:pointer;">${escapeHtml(sh.name.replace(/_/g, ' '))}</button>`).join('')}</div>`;
    const body = sheets.map((sh, i) => {
        const hdrs = sh.headers.length ? sh.headers : ["Item", "Value", "Notes"];
        return `<div class="excel-sheet-panel" style="margin-bottom:16px;"><div contenteditable="false" style="display:inline-block; background:${hdrBg}; color:#fff; font-size:11px; font-weight:800; padding:4px 12px; border-radius:8px 8px 0 0;">📑 Tab ${i+1}: ${escapeHtml(sh.name.replace(/_/g,' '))}</div><table class="excel-preview-table" data-sheet-name="${escapeHtml(sh.name)}"><thead><tr>${hdrs.map(h => `<th contenteditable="true" style="background:${hdrBg};">${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${sh.rows.map(r => `<tr>${hdrs.map((_,ci) => { const rv = String(r[ci] ?? '').trim(); if (rv.startsWith('=')) { const cv = evaluateExcelFormulaForPreview(rv, sheets); return `<td contenteditable="true" data-formula="${escapeHtml(rv)}" title="${escapeHtml(rv)}" oninput="this.removeAttribute('data-formula')" style="font-weight:700; color:#047857; background:#ecfdf5;">${escapeHtml(cv !== null ? cv : rv)}</td>`; } return `<td contenteditable="true" oninput="recalculateExcelPreviewFormulasFromDOM()">${escapeHtml(rv)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
    }).join('');
    return `<div contenteditable="false" style="background:#fff; padding:20px; border-radius:12px; color:#0f172a;"><div style="border-bottom:2px solid ${hdrBg}; padding-bottom:8px; margin-bottom:12px;"><span style="font-size:10px; font-weight:800; color:${hdrBg};">📗 MULTI-SHEET EXCEL WORKBOOK • CLICK ANY CELL TO EDIT</span><h2 contenteditable="true" style="margin:3px 0 0 0; font-size:18px;">${escapeHtml(title)}</h2></div>${tabs}${body}</div>`;
}

function compileAndDownloadXLSX(topicTitle, rawContent) {
    const tm = stripSlashesFromText(rawContent).match(/^TITLE\s*:\s*([^\n]+)/im);
    const safeTopic = (tm ? tm[1].trim() : extractClientTopicAndStyle(topicTitle).cleanTopic || "KIZA_Workbook").replace(/[^a-zA-Z0-9]/g, '_').slice(0, 30);
    if (typeof XLSX === "undefined") { triggerTextDownload(`${safeTopic}.csv`, rawContent); return; }
    try {
        const wb = XLSX.utils.book_new(), domTbls = Array.from(document.querySelectorAll('#filePreviewViewport table.excel-preview-table')), used = new Set();
        const uniq = (n, i) => { let b = String(n || `Sheet_${i+1}`).replace(/[\[\]:*?/\\]/g, '').trim().slice(0, 28) || `Sheet_${i+1}`, f = b, k = 2; while (used.has(f)) f = `${b.slice(0,25)}_${k++}`; used.add(f); return f; };
        const parseCell = (txt, fAttr = "") => { const fs = fAttr.startsWith('=') ? fAttr : (txt.startsWith('=') ? txt : ""); if (fs) return { t: 'n', f: fs.slice(1) }; const c = txt.replace(/[₹$,%\s,]/g, ''), n = Number(c); return (c !== "" && !isNaN(n) && /^[0-9.,%₹$\s-]+$/.test(txt)) ? n : txt; };
        const addAoa = (name, aoa) => { if (!aoa.length) return; const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!cols'] = aoa[0].map((_, ci) => ({ wch: Math.min(34, Math.max(14, ...aoa.map(r => String(r[ci]?.f || r[ci] || "").length)) + 4) })); XLSX.utils.book_append_sheet(wb, ws, name); };
        if (domTbls.length) {
            domTbls.forEach((tbl, idx) => {
                const aoa = [], ths = Array.from(tbl.querySelectorAll('thead th')).map(th => th.innerText.trim());
                if (ths.length) aoa.push(ths);
                tbl.querySelectorAll('tbody tr').forEach(tr => { const tds = Array.from(tr.querySelectorAll('td')).map(td => parseCell(td.innerText.trim(), td.getAttribute('data-formula') || "")); if (tds.some(v => v !== "")) aoa.push(tds); });
                addAoa(uniq(tbl.getAttribute('data-sheet-name'), idx), aoa);
            });
        } else {
            parseMultiSheetExcelData(topicTitle, rawContent).forEach((sh, idx) => addAoa(uniq(sh.name, idx), [sh.headers.length ? sh.headers : ["Item","Value"], ...sh.rows.map(r => r.map(v => parseCell(String(v).trim())))]));
        }
        XLSX.writeFile(wb, `KIZA_${safeTopic}.xlsx`);
        showNotification("📗 Multi-Sheet Excel Saved", `Downloaded KIZA_${safeTopic}.xlsx (${wb.SheetNames.length} tabs)!`, false, { skipStore: true });
    } catch (e) { triggerTextDownload(`${safeTopic}.csv`, rawContent); }
}

function parseSlideBlocksFromContent(rawContent) {
    const cleanBody = stripSlashesFromText(rawContent).replace(/\[GENERATE_FILE:[^\]]+\]|AI_INTRO:[^\n]*/gi, '').replace(/\*/g, '').trim();
    const rx = /(?:SLIDE|PAGE)\s*\d+\s*:\s*([^\n]+)\n([\s\S]*?)(?=(?:SLIDE|PAGE)\s*\d+\s*:|$)/gi, slides = [];
    let m, idx = 0;
    while ((m = rx.exec(cleanBody)) !== null) {
        idx++; let imageQuery = "", statValue = `0${idx}`, statLabel = "KEY METRIC", notes = ""; const bullets = [];
        m[2].trim().split(/\n+/).map(l => l.trim()).filter(Boolean).forEach(l => {
            if (/^(LAYOUT|TITLE|SUBTITLE):/i.test(l)) return;
            if (/^IMAGE_QUERY:/i.test(l)) imageQuery = sanitizePdfText(l.replace(/^IMAGE_QUERY:\s*/i, '').trim());
            else if (/^NOTES:/i.test(l)) notes = sanitizePdfText(l.replace(/^NOTES:\s*/i, '').trim());
            else if (/^STAT:/i.test(l)) { const sp = l.replace(/^STAT:\s*/i, '').split('|').map(x => sanitizePdfText(x.trim())); if (sp[0]) statValue = sp[0]; if (sp[1]) statLabel = sp[1]; }
            else bullets.push(sanitizePdfText(l.replace(/^[-•*\d.)\s]+/, '').trim()));
        });
        slides.push({ idx, title: sanitizePdfText(m[1].trim()), imageQuery, statValue, statLabel, bullets, notes });
    }
    return slides;
}

function buildPPTXSlidePreviewHTML(topicTitle, rawContent, embeddedImgBase64 = null, styleTheme = "cyber_dark") {
    const tm = stripSlashesFromText(rawContent).match(/^TITLE\s*:\s*([^\n]+)/im), sm = stripSlashesFromText(rawContent).match(/^SUBTITLE\s*:\s*([^\n]+)/im);
    const parsed = extractClientTopicAndStyle(topicTitle), cleanTopic = sanitizePdfText(tm ? tm[1].trim() : parsed.cleanTopic).toUpperCase();
    const activeTheme = THEME_PALETTES[styleTheme] ? styleTheme : parsed.styleTheme, pal = THEME_PALETTES[activeTheme] || THEME_PALETTES.cyber_dark;
    const slides = parseSlideBlocksFromContent(rawContent);
    const cards = slides.map(s => {
        const asset = s.imageQuery ? getVisualAssetSync(s.imageQuery, activeTheme, s.idx) : null;
        const right = asset ? `<div style="flex:1; min-width:180px; background:#${pal.cardHex}; border:1.5px solid #${pal.secHex}; border-radius:8px; padding:8px; text-align:center;"><img src="${asset.url}" crossorigin="anonymous" style="width:100%; height:135px; object-fit:${asset.isPhoto ? 'cover' : 'contain'}; border-radius:6px;" onerror="this.src='${generateCustomHighResArtworkDataUrl(s.imageQuery, activeTheme, s.idx)}'"></div>` : `<div style="flex:1; min-width:130px; background:#${pal.cardHex}; border:2px solid #${pal.secHex}; border-radius:8px; padding:12px; display:flex; flex-direction:column; align-items:center; justify-content:center;"><div style="font-size:26px; font-weight:800; color:#${pal.accentHex};">${escapeHtml(s.statValue)}</div><div style="font-size:10px; color:#${pal.subHex};">${escapeHtml(s.statLabel)}</div></div>`;
        return `<div class="ppt-slide-preview" style="background:#${pal.bgHex}; color:#${pal.textHex}; border:2px solid #${pal.accentHex};"><div style="font-size:10px; color:#${pal.accentHex}; font-family:monospace;">SLIDE 0${s.idx}</div><div style="font-size:18px; font-weight:800; margin:4px 0 12px 0; border-bottom:1px solid #${pal.accentHex}44; padding-bottom:8px;">${escapeHtml(s.title.toUpperCase())}</div><div style="display:flex; gap:14px; flex-wrap:wrap;"><div style="flex:2; min-width:220px; background:#${pal.cardHex}; border-radius:8px; padding:12px;">${s.bullets.map(b => `<div style="margin-bottom:7px; font-size:12.5px;">▸ ${escapeHtml(b)}</div>`).join('')}</div>${right}</div>${s.notes ? `<div style="margin-top:9px; font-size:10.5px; color:#${pal.subHex}; font-style:italic;">🎤 ${escapeHtml(s.notes)}</div>` : ''}</div>`;
    }).join('');
    return `<div style="padding:10px;"><div class="ppt-slide-preview" style="background:#${pal.bgHex}; color:#${pal.textHex}; border:2px solid #${pal.accentHex};"><div style="font-size:10px; color:#${pal.accentHex}; font-family:monospace;">COVER SLIDE</div><div style="font-size:24px; font-weight:800; margin:10px 0 4px 0;">${escapeHtml(cleanTopic)}</div>${sm ? `<div style="font-size:13px; color:#${pal.subHex};">${escapeHtml(sanitizePdfText(sm[1].trim()))}</div>` : ''}</div>${cards}</div>`;
}

function compileAndDownloadPPTX(topicTitle, rawContent, embeddedImgBase64 = null, styleTheme = "cyber_dark") {
    const tm = stripSlashesFromText(rawContent).match(/^TITLE\s*:\s*([^\n]+)/im), sm = stripSlashesFromText(rawContent).match(/^SUBTITLE\s*:\s*([^\n]+)/im);
    const parsed = extractClientTopicAndStyle(topicTitle), cleanTopic = sanitizePdfText(tm ? tm[1].trim() : parsed.cleanTopic).toUpperCase();
    const pal = THEME_PALETTES[THEME_PALETTES[styleTheme] ? styleTheme : parsed.styleTheme] || THEME_PALETTES.cyber_dark;
    if (typeof PptxGenJS === "undefined") { triggerTextDownload(`KIZA_Deck_${Date.now()}.txt`, rawContent); return; }
    try {
        const pptx = new PptxGenJS(); pptx.layout = "LAYOUT_16x9"; pptx.author = cleanDisplayNameOnly(currentUser); pptx.title = cleanTopic;
        let tSlide = pptx.addSlide(); tSlide.background = { color: pal.bgHex };
        tSlide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.22, h: 5.625, fill: { color: pal.accentHex } });
        tSlide.addText(cleanTopic, { x: 0.75, y: 1.5, w: 8.5, h: 1.6, fontSize: 32, color: pal.textHex, bold: true });
        if (sm) tSlide.addText(sanitizePdfText(sm[1].trim()), { x: 0.75, y: 3.15, w: 8.5, h: 0.7, fontSize: 15, color: pal.subHex });
        const slides = parseSlideBlocksFromContent(rawContent);
        slides.forEach(s => {
            let sl = pptx.addSlide(); sl.background = { color: pal.bgHex };
            sl.addText(`0${s.idx}  |  ${s.title.toUpperCase()}`, { x: 0.5, y: 0.32, w: 9.0, h: 0.55, fontSize: 20, color: pal.accentHex, bold: true });
            if (s.bullets.length) sl.addText(s.bullets.map(b => ({ text: b, options: { bullet: true, color: pal.textHex, fontSize: 14, breakLine: true, paraSpaceAfter: 10 } })), { x: 0.65, y: 1.2, w: 6.0, h: 3.6, valign: "top" });
            sl.addText(String(s.statValue), { x: 7.0, y: 2.0, w: 2.4, h: 0.9, fontSize: 34, color: pal.accentHex, bold: true, align: "center" });
            sl.addText(String(s.statLabel).toUpperCase(), { x: 7.0, y: 2.95, w: 2.4, h: 0.8, fontSize: 11, color: pal.subHex, align: "center" });
            if (s.notes) sl.addNotes(s.notes);
        });
        pptx.writeFile({ fileName: `KIZA_${cleanTopic.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 28)}.pptx` });
        showNotification("📙 PowerPoint Saved", `Downloaded ${slides.length + 1}-slide deck!`, false, { skipStore: true });
    } catch (e) { triggerTextDownload(`KIZA_Deck_${Date.now()}.txt`, rawContent); }
}

// ==========================================================
// 9. STUDIO MODAL CONTROLLER & PER-CARD SAVED FILE REPLAY
// ==========================================================
async function prepareAndPreviewUniversalFile(ext, topic, rawContent, embeddedImgBase64 = null, styleTheme = "cyber_dark", layoutFormat = "infographic", targetSessionId = null) {
    let cleanExt = (ext || "pdf").toLowerCase().trim();
    if (cleanExt === "doc") cleanExt = "docx";
    if (cleanExt === "xls") cleanExt = "xlsx";
    const parsed = extractClientTopicAndStyle(topic);
    const finalTheme = (styleTheme && styleTheme !== "cyber_dark") ? styleTheme : parsed.styleTheme;
    const finalLayout = (finalTheme === "movie_theater" || layoutFormat === "movie_theater") ? "movie_theater" : (layoutFormat || parsed.layoutFormat || "infographic");
    if (cleanExt === "pdf" || cleanExt === "pptx") await preloadAllQueryImagesInContent(rawContent);

    const isCurrentChat = !targetSessionId || (typeof currentSessionId !== "undefined" && targetSessionId === currentSessionId);
    renderInChatVisualFileCard(cleanExt, parsed.cleanTopic, rawContent, embeddedImgBase64, finalTheme, finalLayout, targetSessionId);

    if (isCurrentChat) {
        lastCompiledFileCache = { ext: cleanExt, topic: parsed.cleanTopic, rawContent, embeddedImgBase64, styleTheme: finalTheme, layoutFormat: finalLayout, isPreRenderedAuditHtml: false };
        kizaContinuityState = { ...kizaContinuityState, type: cleanExt, docExt: cleanExt, title: parsed.cleanTopic, docTheme: finalTheme, docLayout: finalLayout, docRawContent: rawContent, docBlueprint: extractDocumentFormatBlueprint(rawContent, cleanExt, parsed.cleanTopic) };
        const td = document.getElementById('previewThemeSelect'); if (td && Array.from(td.options).some(o => o.value === finalTheme)) td.value = finalTheme;
        syncFormatDropdownForFileType(cleanExt, finalLayout);
        const ed = document.getElementById('previewExportTypeSelect'); if (ed && Array.from(ed.options).some(o => o.value === cleanExt)) ed.value = cleanExt;
        if (typeof playTacticalSFX === "function") playTacticalSFX("complete");
        openFilePreviewModal();
    }
}

function openSavedChatFileCard(idx, autoDownload = false, openSplit = false) {
    const item = savedChatFileCacheStore[idx];
    if (!item) return;
    lastCompiledFileCache = { ...item, isPreRenderedAuditHtml: false };
    kizaContinuityState = {
        ...kizaContinuityState,
        type: item.ext,
        docExt: item.ext,
        title: item.topic,
        docTheme: item.styleTheme,
        docLayout: item.layoutFormat,
        docRawContent: item.rawContent,
        docBlueprint: extractDocumentFormatBlueprint(item.rawContent, item.ext, item.topic)
    };
    openFilePreviewModal();
    if (openSplit) toggleSplitStudioMode(true);
    if (autoDownload) setTimeout(() => confirmAndDownloadPreviewedFile(), 250);
}

function switchPreviewExportFormat(newExt) {
    if (!lastCompiledFileCache) return;
    const cleanExt = newExt.toLowerCase();
    lastCompiledFileCache.ext = cleanExt;
    lastCompiledFileCache.layoutFormat = syncFormatDropdownForFileType(cleanExt, lastCompiledFileCache.layoutFormat);
    if (!lastCompiledFileCache.isPreRenderedAuditHtml) { kizaContinuityState.type = cleanExt; kizaContinuityState.docExt = cleanExt; kizaContinuityState.docLayout = lastCompiledFileCache.layoutFormat; }
    openFilePreviewModal();
}

function openAuditOrChatInPreviewStudio(ext, titleStr, rawTextOrHtml, isHtmlPreview = false) {
    lastCompiledFileCache = { ext: ext.toLowerCase(), topic: titleStr, rawContent: rawTextOrHtml, embeddedImgBase64: null, styleTheme: "cyber_dark", layoutFormat: "infographic", isPreRenderedAuditHtml: isHtmlPreview };
    openFilePreviewModal();
}

function changePreviewLayoutOrTheme() {
    if (!lastCompiledFileCache) return;
    lastCompiledFileCache.layoutFormat = document.getElementById('previewLayoutFormatSelect')?.value || "infographic";
    lastCompiledFileCache.styleTheme = document.getElementById('previewThemeSelect')?.value || "cyber_dark";
    if (!lastCompiledFileCache.isPreRenderedAuditHtml) { kizaContinuityState.docLayout = lastCompiledFileCache.layoutFormat; kizaContinuityState.docTheme = lastCompiledFileCache.styleTheme; }
    openFilePreviewModal();
}

function openFilePreviewModal() {
    if (!lastCompiledFileCache) return;
    const { ext, topic, rawContent, embeddedImgBase64, styleTheme, isPreRenderedAuditHtml } = lastCompiledFileCache;
    const layoutFormat = syncFormatDropdownForFileType(ext, lastCompiledFileCache.layoutFormat);
    lastCompiledFileCache.layoutFormat = layoutFormat;
    const tm = stripSlashesFromText(rawContent).match(/^TITLE\s*:\s*([^\n]+)/im);
    const title = sanitizePdfText(tm ? tm[1].trim() : extractClientTopicAndStyle(topic).cleanTopic);

    document.getElementById('filePreviewModalTitle').innerText = `🎨 KIZA Pro Studio • ${title} (.${ext.toUpperCase()})`;
    document.getElementById('confirmDownloadBtn').innerText = `⬇️ Download .${ext.toUpperCase()}`;
    const vp = document.getElementById('filePreviewViewport'), sb = document.getElementById('previewLayoutThemeSelectors');
    vp.spellcheck = false;

    if (isPreRenderedAuditHtml) { if (sb) sb.style.display = "none"; vp.contentEditable = "false"; vp.innerHTML = rawContent; }
    else if (ext === "xlsx" || ext === "xls") { if (sb) sb.style.display = "flex"; vp.contentEditable = "false"; vp.innerHTML = buildExcelSheetPreviewHTML(title, rawContent, layoutFormat); }
    else if (ext === "docx" || ext === "doc") { if (sb) sb.style.display = "flex"; vp.contentEditable = "true"; vp.innerHTML = buildWordDocumentHTML(title, rawContent, layoutFormat); }
    else if (ext === "pptx" || ext === "ppt") { if (sb) sb.style.display = "flex"; vp.contentEditable = "true"; vp.innerHTML = buildPPTXSlidePreviewHTML(title, rawContent, embeddedImgBase64, styleTheme); }
    else if (ext === "pdf") { if (sb) sb.style.display = "flex"; vp.contentEditable = "true"; vp.innerHTML = buildDecorativeReportHTML(title, rawContent, embeddedImgBase64, styleTheme, layoutFormat || "infographic").html; }
    else { if (sb) sb.style.display = "none"; vp.contentEditable = "true"; vp.innerHTML = `<pre style="background:#0f172a; color:#f8fafc; padding:18px; border-radius:10px; font-family:monospace; font-size:12px;">${escapeHtml(sanitizePdfText(stripSlashesFromText(rawContent).replace(/\[GENERATE_FILE:[^\]]+\]|AI_INTRO:[^\n]*/gi, '').trim()))}</pre>`; }
    renderMathInElementSafe(vp);
    const modal = document.getElementById('filePreviewModal');
    modal.classList.toggle('split-docked', isSplitStudioActive);
    modal.style.display = "flex";
}

function closeFilePreviewModal() {
    document.getElementById('filePreviewModal').style.display = "none";
    if (isSplitStudioActive && document.getElementById('codeSandboxModal')?.style.display !== 'flex') toggleSplitStudioMode(false);
}

async function confirmAndDownloadPreviewedFile() {
    if (!lastCompiledFileCache) return;
    const { ext, topic, rawContent, embeddedImgBase64, styleTheme, layoutFormat } = lastCompiledFileCache;
    const cleanExt = (ext || "pdf").toLowerCase().trim();
    const tm = stripSlashesFromText(rawContent).match(/^TITLE\s*:\s*([^\n]+)/im);
    const safeTopic = (tm ? tm[1].trim() : topic || "KIZA_Export").replace(/[^a-zA-Z0-9]/g, '_').slice(0, 32);

    if (cleanExt === "xlsx" || cleanExt === "xls") { compileAndDownloadXLSX(topic, rawContent); return; }
    if (cleanExt === "doc" || cleanExt === "docx") { await compileAndDownloadNativeDOCX(topic, rawContent, layoutFormat); return; }
    if (cleanExt === "pptx" || cleanExt === "ppt") { compileAndDownloadPPTX(topic, rawContent, embeddedImgBase64, styleTheme); return; }
    if (cleanExt === "pdf") {
        const vp = document.getElementById('filePreviewViewport');
        html2pdf().set({
            margin: [8, 8, 8, 8], filename: `KIZA_${safeTopic}.pdf`,
            image: { type: 'jpeg', quality: 0.96 }, html2canvas: { scale: 2, useCORS: true, logging: false },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
            pagebreak: { mode: ['avoid-all', 'css', 'legacy'], before: '.kiza-page-break', avoid: ['.kiza-avoid-break', 'tr', 'table'] }
        }).from(vp.firstElementChild || vp).save();
        return;
    }
    triggerTextDownload(`KIZA_${safeTopic}.${cleanExt}`, sanitizePdfText(stripSlashesFromText(rawContent).replace(/\[GENERATE_FILE:[^\]]+\]|AI_INTRO:[^\n]*/gi, '').trim()));
}

function renderInChatVisualFileCard(ext, topic, rawContent, embeddedImgBase64 = null, styleTheme = "cyber_dark", layoutFormat = "infographic", targetSessionId = null) {
    let cleanExt = (ext || "pdf").toLowerCase().trim();
    if (cleanExt === "doc") cleanExt = "docx";
    if (cleanExt === "xls") cleanExt = "xlsx";
    const parsed = buildDecorativeReportHTML(topic, rawContent, embeddedImgBase64, styleTheme, layoutFormat);
    const fIdx = savedChatFileCacheStore.length;
    savedChatFileCacheStore.push({ ext: cleanExt, topic: parsed.cleanTopic, rawContent, embeddedImgBase64, styleTheme, layoutFormat });

    const { container: logBox, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!logBox) return;
    const card = document.createElement('div');
    card.style.cssText = "background:var(--card-bg); border:1.5px solid var(--accent-primary); border-radius:14px; padding:14px; margin-top:6px; white-space:normal;";
    card.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--card-border); padding-bottom:8px; margin-bottom:8px; flex-wrap:wrap; gap:6px;"><div><span style="font-size:10.5px; font-weight:700; color:var(--accent-primary); background:var(--chip-bg); padding:3px 9px; border-radius:6px;">🎨 ${cleanExt.toUpperCase()} Ready</span><div style="font-weight:700; font-size:13.5px; margin-top:5px;">${escapeHtml(parsed.cleanTopic)}</div></div><div style="display:flex; gap:6px; flex-wrap:wrap;"><button type="button" class="chip-btn" style="width:auto; padding:6px 11px; font-size:11px;" onclick="openSavedChatFileCard(${fIdx}, false, false)">👁️ View &amp; Edit</button><button type="button" class="chip-btn" style="width:auto; padding:6px 11px; font-size:11px;" onclick="openSavedChatFileCard(${fIdx}, false, false); closeFilePreviewModal(); prefillInput('Copy this file format and make a new one on ')">📋 Copy Format</button><button type="button" class="chip-btn" style="width:auto; padding:6px 11px; font-size:11px; border-color:var(--accent-primary); color:var(--accent-primary);" onclick="openSavedChatFileCard(${fIdx}, false, true)">◧ Split View</button><button type="button" class="send-btn" style="padding:6px 13px; font-size:11px;" onclick="openSavedChatFileCard(${fIdx}, true, false)">⬇️ Download .${cleanExt.toUpperCase()}</button></div></div><div style="font-size:11.5px; color:var(--text-muted);">Edit in place, copy this exact format, or open Split View!</div>`;
    logBox.appendChild(card);
    if (!isBackground) logBox.scrollTop = logBox.scrollHeight;
}

// ==========================================================
// 10. CODE SANDBOX, KATEX, MERMAID, CHARTS, QUIZ & FORENSIC PDF
// ==========================================================
function renderMathInElementSafe(el) {
    if (!el || typeof renderMathInElement !== "function") return;
    try { renderMathInElement(el, { delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }], ignoredTags: ["script","noscript","style","textarea","pre","code","b"], throwOnError: false }); } catch (e) {}
}

async function extractAndRenderMermaidBlocks(rawText, targetSessionId = null) {
    const rx = /```mermaid\s*\n([\s\S]*?)(?:```|$)/gi;
    const { container: logBox, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!logBox) return;
    let m; while ((m = rx.exec(rawText)) !== null) {
        const g = m[1].trim(); if (!g) continue;
        const id = "m_svg_" + Date.now() + "_" + Math.floor(Math.random() * 9999), card = document.createElement('div');
        card.className = "mermaid-diagram-card";
        card.innerHTML = `<div style="display:flex; justify-content:space-between; margin-bottom:8px;"><span style="font-size:12px; font-weight:700; color:var(--accent-primary);">🔀 Diagram</span></div><div class="mermaid-svg-container" id="${id}_w">Rendering...</div>`;
        logBox.appendChild(card);
        if (typeof mermaid !== "undefined") {
            try { const { svg } = await mermaid.render(id, g); const w = card.querySelector(`#${id}_w`); if (w) w.innerHTML = svg; }
            catch (e) { const w = card.querySelector(`#${id}_w`); if (w) w.innerHTML = `<pre style="font-size:11px;">${escapeHtml(g)}</pre>`; }
        }
    }
    if (!isBackground) logBox.scrollTop = logBox.scrollHeight;
}

function extractAndRenderChartBlocks(rawText, targetSessionId = null) {
    if (typeof Chart === "undefined") return;
    const rx = /\[CHART_DATA\]([\s\S]*?)\[\/CHART_DATA\]/gi;
    const { container: logBox, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!logBox) return;
    let m; while ((m = rx.exec(rawText)) !== null) {
        try {
            const cfg = JSON.parse(m[1].trim()); if (!Array.isArray(cfg?.labels) || !Array.isArray(cfg?.values)) continue;
            const id = "k_ch_" + Date.now() + "_" + Math.floor(Math.random() * 9999), card = document.createElement('div');
            card.className = "chart-widget-card";
            card.innerHTML = `<div style="display:flex; justify-content:space-between; margin-bottom:10px; flex-wrap:wrap;"><span style="font-size:12.5px; font-weight:800; color:var(--accent-primary);">📊 ${escapeHtml(cfg.title || 'Chart')}</span><div style="display:flex; gap:5px;"><button type="button" class="chip-btn" style="width:auto; padding:2px 9px; font-size:10px;" onclick="switchChartWidgetType('${id}','bar')">📊 Bar</button><button type="button" class="chip-btn" style="width:auto; padding:2px 9px; font-size:10px;" onclick="switchChartWidgetType('${id}','line')">📈 Line</button><button type="button" class="chip-btn" style="width:auto; padding:2px 9px; font-size:10px;" onclick="switchChartWidgetType('${id}','pie')">🥧 Pie</button></div></div><div style="height:240px;"><canvas id="${id}"></canvas></div>`;
            logBox.appendChild(card);
            const pal = ['#0284c7','#4f46e5','#10b981','#f59e0b','#ec4899','#8b5cf6'];
            const cvs = card.querySelector(`#${id}`);
            if (cvs) {
                activeChartInstances[id] = { instance: new Chart(cvs.getContext('2d'), { type: (cfg.type || 'bar').toLowerCase(), data: { labels: cfg.labels, datasets: [{ label: cfg.datasetLabel || 'Value', data: cfg.values, backgroundColor: cfg.labels.map((_,i) => pal[i%pal.length]+'CC'), borderColor: cfg.labels.map((_,i) => pal[i%pal.length]), borderWidth: 2 }] }, options: { responsive: true, maintainAspectRatio: false } }), config: cfg, palette: pal };
            }
        } catch (e) {}
    }
    if (!isBackground) logBox.scrollTop = logBox.scrollHeight;
}
function switchChartWidgetType(id, t) {
    const e = activeChartInstances[id]; if (!e) return;
    try { e.instance.destroy(); e.instance = new Chart(document.getElementById(id).getContext('2d'), { type: t, data: { labels: e.config.labels, datasets: [{ label: e.config.datasetLabel || 'Value', data: e.config.values, backgroundColor: e.config.labels.map((_,i) => e.palette[i%e.palette.length]+'CC'), borderColor: e.config.labels.map((_,i) => e.palette[i%e.palette.length]), borderWidth: 2 }] }, options: { responsive: true, maintainAspectRatio: false } }); } catch (err) {}
}

function shareCurrentSandboxMiniAppUrl() {
    if (!currentSandboxCodeObj?.code) return;
    try { navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#kiza_app=${btoa(unescape(encodeURIComponent(currentSandboxCodeObj.code)))}`); showNotification("🔗 App Link Copied!", "Shareable Mini-App URL copied!", false, { skipStore: true }); } catch (e) {}
}
function checkUrlForSharedMiniApp() {
    if ((window.location.hash || "").startsWith("#kiza_app=")) {
        try { const h = decodeURIComponent(escape(atob(window.location.hash.replace("#kiza_app=", "").trim()))); if (h) { generatedCodeSnippetsStore.push({ lang: "html", code: h, filename: "shared_mini_app.html" }); setTimeout(() => openCodeSandboxByIndex(generatedCodeSnippetsStore.length - 1), 600); } } catch (e) {}
    }
}

function extractAndRenderCodeBlocks(rawText, targetSessionId = null) {
    const rx = /```([a-zA-Z0-9_-]*)\s*\n([\s\S]*?)(?:```|$)/g;
    const { container: logBox, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!logBox) return;
    let m; while ((m = rx.exec(rawText)) !== null) {
        let lang = (m[1] || "").toLowerCase().trim(); if (lang === "mermaid") continue;
        let code = m[2].replace(/https:\s*•\s*/g, 'https://').replace(/http:\s*•\s*/g, 'http://').trim(); if (!code) continue;
        if (!lang) lang = /<!doctype|<html|<body|<div|<canvas|<style/i.test(code) ? "html" : (/\bdef\s+\w+\(|import\s+\w+/i.test(code) ? "python" : "javascript");
        const fn = `index.${{ html: "html", htm: "html", javascript: "js", js: "js", css: "css", python: "py", py: "py", json: "json", svg: "svg" }[lang] || "txt"}`;
        const idx = generatedCodeSnippetsStore.length; generatedCodeSnippetsStore.push({ lang, code, filename: fn });
        const run = ["html","htm","javascript","js","svg"].includes(lang), card = document.createElement('div');
        card.className = "code-block-card";
        card.innerHTML = `<div class="code-block-header"><div style="display:flex; align-items:center; gap:8px;"><span style="background:rgba(56,189,248,0.15); color:#38bdf8; padding:3px 8px; border-radius:6px; font-weight:700;">${escapeHtml(lang.toUpperCase())}</span><span style="color:#e2e8f0;">${escapeHtml(fn)}</span></div><div style="display:flex; gap:6px; flex-wrap:wrap;">${run ? `<button type="button" class="chip-btn" style="width:auto; padding:4px 11px; font-size:11px; background:#10b981; color:#fff; border:none;" onclick="openCodeSandboxByIndex(${idx})">▶ Run Live</button><button type="button" class="chip-btn" style="width:auto; padding:4px 11px; font-size:11px; background:#0284c7; color:#fff; border:none;" onclick="openCodeSandboxByIndex(${idx}); toggleSplitStudioMode(true);">◧ Split</button>` : ''}<button type="button" class="chip-btn" style="width:auto; padding:4px 11px; font-size:11px; background:#334155; color:#f8fafc;" onclick="copyCodeSnippetByIndex(${idx})">📋 Copy</button><button type="button" class="chip-btn" style="width:auto; padding:4px 11px; font-size:11px; background:#0284c7; color:#fff; border:none;" onclick="downloadCodeSnippetByIndex(${idx})">⬇️ Save</button></div></div><pre class="code-block-pre"><code>${escapeHtml(code)}</code></pre>`;
        logBox.appendChild(card);
        if (!isBackground) logBox.scrollTop = logBox.scrollHeight;
    }
}

function openCodeSandboxByIndex(idx) {
    const item = generatedCodeSnippetsStore[idx]; if (!item) return;
    currentSandboxCodeObj = item;
    document.getElementById('codeSandboxTitle').innerText = `💻 KIZA Isolated Sandbox • ${item.filename}`;
    let h = item.code;
    if (item.lang === "javascript" || item.lang === "js") h = `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:20px;background:#0f172a;color:#f8fafc;"><pre id="out"></pre><script>console.log=(...a)=>document.getElementById('out').innerText+=a.join(' ')+'\\n'; try{${item.code}}catch(e){document.getElementById('out').innerText+=e.message}<\/script></body></html>`;
    const hook = `<script>window.onerror=(m,s,l)=>window.parent.postMessage({type:'kiza_sandbox_error',message:m+' (Line '+l+')'},'*');<\/script>`;
    document.getElementById('codeSandboxIframe').srcdoc = h.includes("<head>") ? h.replace("<head>", "<head>" + hook) : (hook + h);
    const modal = document.getElementById('codeSandboxModal'); modal.classList.toggle('split-docked', isSplitStudioActive); modal.style.display = "flex";
}
window.addEventListener('message', (e) => { if (e.data?.type === 'kiza_sandbox_error') { const b = document.getElementById('sandboxDiagnosticBanner'), t = document.getElementById('sandboxDiagnosticText'); if (b && t) { t.innerText = `⚠️ Runtime Error: ${e.data.message}`; b.style.display = "flex"; } } });
function reloadCurrentSandboxIframe() { const i = document.getElementById('codeSandboxIframe'); if (i?.srcdoc) { const d = i.srcdoc; i.srcdoc = ""; setTimeout(() => { i.srcdoc = d; }, 40); } }
function autoFixCurrentSandboxCode() { if (!currentSandboxCodeObj?.code) return; closeCodeSandboxModal(); document.getElementById('textInput').value = `Fix and complete this single-file HTML5 app:\n${currentSandboxCodeObj.code.slice(0, 700)}`; submitCommand(); }
function closeCodeSandboxModal() { document.getElementById('codeSandboxModal').style.display = "none"; document.getElementById('codeSandboxIframe').srcdoc = ""; if (isSplitStudioActive && document.getElementById('filePreviewModal')?.style.display !== 'flex') toggleSplitStudioMode(false); }
function copyCodeSnippetByIndex(i) { const x = generatedCodeSnippetsStore[i]; if (x) { navigator.clipboard.writeText(x.code); showNotification("Copied", `Copied ${x.filename}`, false, { skipStore: true }); } }
function downloadCodeSnippetByIndex(i) { const x = generatedCodeSnippetsStore[i]; if (x) triggerTextDownload(x.filename, x.code); }
function copyCurrentSandboxCode() { if (currentSandboxCodeObj?.code) { navigator.clipboard.writeText(currentSandboxCodeObj.code); showNotification("Copied", "Code copied!", false, { skipStore: true }); } }
function downloadCurrentSandboxCode() { if (currentSandboxCodeObj?.code) triggerTextDownload(currentSandboxCodeObj.filename, currentSandboxCodeObj.code); }

function extractAndRenderInteractiveQuiz(rawText, targetSessionId = null) {
    const qm = rawText.match(/\[QUIZ_DATA\]([\s\S]*?)\[\/QUIZ_DATA\]/i); if (!qm) return;
    try {
        const qs = JSON.parse(qm[1].trim()); if (!Array.isArray(qs) || !qs.length) return;
        const { container: logBox, isBackground } = resolveTargetFeedContainer(targetSessionId);
        if (!logBox) return;
        const qid = 'q_' + Date.now(); let score = 0;
        const card = document.createElement('div'); card.className = "quiz-card";
        card.innerHTML = `<div style="display:flex; justify-content:space-between;"><span style="font-size:13px; font-weight:700; color:var(--accent-primary);">📝 Interactive Quiz (${qs.length})</span><span id="${qid}_s" style="font-size:12px; font-weight:700; color:var(--success);">Score: 0 / ${qs.length}</span></div>`;
        qs.forEach((q, qi) => {
            const qb = document.createElement('div'); qb.className = "quiz-question-box";
            qb.innerHTML = `<div style="font-weight:700; font-size:13px;">${qi+1}. ${escapeHtml(q.q)}</div>`;
            const oc = document.createElement('div'); oc.style.cssText = "display:flex; flex-direction:column; gap:6px;";
            const eb = document.createElement('div'); eb.style.cssText = "display:none; font-size:11.5px; color:var(--text-muted);";
            (q.options || []).forEach((opt, oi) => {
                const btn = document.createElement('button'); btn.type = "button"; btn.className = "quiz-opt-btn"; btn.innerText = `${["A","B","C","D"][oi]||oi+1}. ${opt}`;
                btn.onclick = () => {
                    const all = oc.querySelectorAll('.quiz-opt-btn'); all.forEach(b => b.disabled = true);
                    if (oi === Number(q.answer)) { btn.classList.add('correct'); score++; playTacticalSFX("complete"); }
                    else { btn.classList.add('wrong'); if (all[Number(q.answer)]) all[Number(q.answer)].classList.add('correct'); playTacticalSFX("alert"); }
                    const scEl = card.querySelector(`#${qid}_s`);
                    if (scEl) scEl.innerText = `Score: ${score} / ${qs.length}`;
                    if (q.explanation) { eb.innerText = `💡 ${q.explanation}`; eb.style.display = "block"; }
                };
                oc.appendChild(btn);
            });
            qb.appendChild(oc); qb.appendChild(eb); card.appendChild(qb);
        });
        logBox.appendChild(card); renderMathInElementSafe(card);
        if (!isBackground) logBox.scrollTop = logBox.scrollHeight;
    } catch (e) {}
}

function renderWebSearchBadgeInFeed(q, targetSessionId = null) {
    if (typeof playTacticalSFX === "function") playTacticalSFX("sonar");
    const { container: lb, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!lb) return;
    const d = document.createElement('div'); d.innerHTML = `<span class="web-search-pill">🌐 Live News &amp; Web Search: "${escapeHtml(q)}"</span>`;
    lb.appendChild(d);
    if (!isBackground) lb.scrollTop = lb.scrollHeight;
}

function renderTaskPlannerQueueInFeed(steps, targetSessionId = null) {
    if (!Array.isArray(steps) || !steps.length) return;
    const { container: lb, isBackground } = resolveTargetFeedContainer(targetSessionId);
    if (!lb) return;
    const el = document.createElement('details'); el.className = "planner-dropdown";
    el.innerHTML = `<summary><span>🧠 Step-by-Step Plan (${steps.length} Steps)</span></summary><div class="planner-steps-body">${steps.map((s,i) => `<div><span style="color:var(--success); font-weight:800;">✓</span> <b>Step ${i+1}:</b> ${escapeHtml(s)}</div>`).join('')}</div>`;
    lb.appendChild(el);
    if (!isBackground) lb.scrollTop = lb.scrollHeight;
}
function triggerTextDownload(fn, txt) { const url = URL.createObjectURL(new Blob([txt], { type: "text/plain;charset=utf-8" })); downloadMediaUrlHelper(url, fn); URL.revokeObjectURL(url); }

function collectActiveChatMessagesFromDOM() {
    const items = [];
    Array.from(document.getElementById('actionLog').children).forEach(el => {
        if (el.id === 'chatIndicator' || el.tagName === 'DETAILS') return;
        const c = el.cloneNode(true); c.querySelector('.msg-action-bar')?.remove();
        const txt = (c.innerText || "").replace(/^>\s*/, '').trim();
        if (txt) items.push({ time: new Date().toLocaleTimeString('en-IN', { hour12: false }), sender: txt.startsWith("[KIZA]") ? "KIZA" : cleanDisplayNameOnly(currentUser).toUpperCase(), message: txt });
    });
    return items;
}
function exportCurrentActiveChatTXT() { const m = collectActiveChatMessagesFromDOM(); if (m.length) openAuditOrChatInPreviewStudio("txt", "Live_Chat", m.map(x => `[${x.time}] ${x.message}`).join("\n"), false); }
function exportCurrentActiveChatPDF() { const m = collectActiveChatMessagesFromDOM(); if (m.length) openAuditOrChatInPreviewStudio("pdf", `Chat_${cleanDisplayNameOnly(currentUser)}`, `<div style="font-family:'Inter',sans-serif; background:#fff; color:#0f172a; padding:24px;"><h2 style="color:#0284c7;">KIZA Chat Export</h2>${m.map(x => `<div class="kiza-avoid-break" style="margin-bottom:10px; padding:10px 14px; border-left:4px solid ${x.sender==='KIZA'?'#0284c7':'#4f46e5'}; background:#f8fafc;"><b>[${x.time}]</b> ${escapeHtml(x.message)}</div>`).join("")}</div>`, true); }
function exportArchiveTXT() { if (currentArchiveExportData.length) openAuditOrChatInPreviewStudio("txt", "Saved_Archive", currentArchiveExportData.map(m => `[${m.time}] [${m.sender}]: ${m.message}`).join("\n"), false); }
function exportArchivePDF() { if (currentArchiveExportData.length) openAuditOrChatInPreviewStudio("pdf", "Saved_Archive", `<div style="font-family:'Inter',sans-serif; padding:22px; background:#fff; color:#0f172a;"><h2 style="color:#0284c7;">KIZA Saved Chat Archive</h2>${currentArchiveExportData.map(m => `<div class="kiza-avoid-break" style="margin-bottom:8px; padding:8px 12px; border-left:3px solid #0284c7; background:#f8fafc;"><b>[${m.time}] ${escapeHtml(m.sender)}:</b> ${escapeHtml(m.message)}</div>`).join("")}</div>`, true); }
function exportSecurityReportCSV() { if (cachedThreatLogs.length) openAuditOrChatInPreviewStudio("csv", "Security_Audit", ["ID,Timestamp,Event,User,IP,Details", ...cachedThreatLogs.map(t => `${t.id},"${t.timestamp}","${t.event_type}","${t.username}","${t.ip_address}","${String(t.details || '').replace(/"/g, '""')}"`)].join("\n"), false); }
function exportSecurityReportTXT() { if (cachedThreatLogs.length) openAuditOrChatInPreviewStudio("txt", "Security_Audit", cachedThreatLogs.map(t => `[${t.timestamp}] ${t.event_type} | ${t.username} | ${t.ip_address} | ${t.details}`).join("\n"), false); }

// ==========================================================
// 11. OFFICIAL KIZA SECURITY MANAGEMENT FORENSIC RECORD PDF
// ==========================================================
function exportSecurityReportPDF() {
    if (!cachedThreatLogs || !cachedThreatLogs.length) {
        showNotification("No Records", "No security incidents available to export.", true, { skipStore: true });
        return;
    }
    const nowIst = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
    const reportId = `KSM-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Date.now()).slice(-4)}`;
    const officerName = cleanDisplayNameOnly(currentUser || "Viyan Arora").toUpperCase();
    const officerRank = `RANK ${typeof currentRankNum !== "undefined" ? currentRankNum : 1} • ${(typeof currentRole !== "undefined" ? currentRole : "MASTER OWNER").toUpperCase()}`;

    const critSet = new Set(["BRUTE_FORCE_LOCKOUT", "HACKING_ATTEMPT_BLOCKED", "MANUAL_IP_BAN", "BIOMETRIC_SPOOF_BLOCKED", "UNAUTHORIZED_PURGE_PIN_CHANGE"]);
    const highSet = new Set(["WRONG_PASSWORD", "WRONG_SECURITY_PIN", "WRONG_PURGE_PIN", "INAPPROPRIATE_CONTENT", "UNAUTHORIZED_REMOTE_LOGOUT"]);
    const uniqueIps = new Set(cachedThreatLogs.map(t => t.ip_address).filter(Boolean));
    const critCount = cachedThreatLogs.filter(t => critSet.has(String(t.event_type || "").toUpperCase())).length;
    const evCount = cachedThreatLogs.filter(t => Boolean(t.mugshot)).length;
    const liveBanBanner = (document.getElementById('threatsBannedBanner')?.innerText || "").trim();

    const parseSec = (raw) => {
        const str = String(raw || "Security event logged.");
        let reason = str, location = "Not resolved", isp = "Not recorded", gps = "Unavailable";
        const gm = str.match(/\[GPS:\s*([^\]]+)\]/i); if (gm) gps = gm[1].trim();
        const im = str.match(/\(ISP:\s*([^)]+)\)/i); if (im) isp = im[1].trim();
        const lp = str.split(/•\s*📍|📍/);
        if (lp.length > 1) { reason = lp[0].replace(/•\s*$/, '').trim(); location = lp[1].replace(/\[GPS:[^\]]+\]|\(ISP:[^)]+\)/gi, '').replace(/\s{2,}/g, ' ').trim() || "Tracked Network"; }
        return { reason: reason || str, location, isp, gps };
    };

    const cardsHtml = cachedThreatLogs.map((t, idx) => {
        const ev = String(t.event_type || "SECURITY_EVENT").toUpperCase();
        const isC = critSet.has(ev), isH = highSet.has(ev);
        const sev = isC ? "CRITICAL" : (isH ? "HIGH" : "AUDIT"), col = isC ? "#dc2626" : (isH ? "#d97706" : "#0284c7"), bg = isC ? "#fef2f2" : (isH ? "#fffbeb" : "#f0f9ff");
        const parsed = parseSec(t.details);
        const picBox = t.mugshot
            ? `<div style="width:128px; flex-shrink:0; background:#0f172a; border:1.5px solid ${col}; border-radius:8px; padding:5px; text-align:center;"><img src="${t.mugshot}" style="width:116px; height:88px; object-fit:cover; border-radius:5px; display:block; margin:0 auto;"><div style="font-size:8px; font-weight:800; color:#fca5a5; font-family:monospace; margin-top:4px;">CAMERA CAPTURE</div></div>`
            : `<div style="width:128px; flex-shrink:0; background:#f1f5f9; border:1px dashed #94a3b8; border-radius:8px; padding:10px 6px; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;"><div style="font-size:18px;">🛡️</div><div style="font-size:8px; font-weight:800; color:#475569; font-family:monospace; margin-top:5px;">NO SNAPSHOT</div></div>`;
        return `<div class="kiza-avoid-break" style="border:1px solid #cbd5e1; border-left:4px solid ${col}; border-radius:9px; background:#fff; margin-bottom:12px; overflow:hidden; page-break-inside:avoid;"><div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:${bg}; padding:7px 12px; border-bottom:1px solid #e2e8f0; flex-wrap:wrap;"><div style="display:flex; align-items:center; gap:7px;"><span style="font-family:monospace; font-size:10px; font-weight:800; color:#0f172a; background:#fff; border:1px solid #cbd5e1; padding:2px 6px; border-radius:4px;">INC-${String(t.id || (cachedThreatLogs.length - idx)).padStart(4, '0')}</span><span style="font-size:9.5px; font-weight:800; color:#fff; background:${col}; padding:2px 7px; border-radius:4px;">${sev}</span><span style="font-size:11px; font-weight:800; color:#0f172a;">${escapeHtml(ev)}</span></div><span style="font-family:monospace; font-size:10px; font-weight:700; color:#334155;">${escapeHtml(t.timestamp || nowIst)}</span></div><div style="display:flex; gap:12px; padding:10px 12px;">${picBox}<div style="flex:1; min-width:0; display:flex; flex-direction:column; gap:5px; font-size:11px; color:#0f172a;"><div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;"><div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:5px 8px;"><div style="font-size:8.5px; font-weight:800; color:#64748b;">TARGET ACCOUNT</div><div style="font-size:11.5px; font-weight:800;">${escapeHtml(t.username || "UNKNOWN")}</div></div><div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:5px 8px;"><div style="font-size:8.5px; font-weight:800; color:#64748b;">SOURCE IP ADDRESS</div><div style="font-family:monospace; font-size:11.5px; font-weight:800; color:${col};">${escapeHtml(t.ip_address || "unknown")}</div></div></div><div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:6px 8px;"><div style="font-size:8.5px; font-weight:800; color:#64748b;">INCIDENT DETAILS</div><div style="font-size:11px; font-weight:600; color:#1e293b;">${escapeHtml(parsed.reason)}</div></div><div style="display:flex; flex-wrap:wrap; gap:10px; font-size:10px; color:#334155;"><span><b>Location:</b> ${escapeHtml(parsed.location)}</span><span><b>ISP:</b> ${escapeHtml(parsed.isp)}</span><span><b>GPS:</b> ${escapeHtml(parsed.gps)}</span></div></div></div></div>`;
    }).join("");

    const dossier = `<div style="font-family:'Inter',Arial,sans-serif; background:#fff; color:#0f172a; padding:22px 26px; border-radius:10px; border:1px solid #cbd5e1;"><div class="kiza-avoid-break" style="background:linear-gradient(135deg,#090d16 0%,#1e293b 70%,#450a0a 100%); color:#fff; padding:18px 22px; border-radius:10px; border-bottom:4px solid #dc2626; margin-bottom:16px;"><div style="display:flex; justify-content:space-between; border-bottom:1px solid rgba(255,255,255,0.18); padding-bottom:8px; margin-bottom:10px;"><span style="font-family:monospace; font-size:9px; font-weight:800; color:#fca5a5; letter-spacing:2px;">CONFIDENTIAL • INTERNAL SECURITY RECORD • RANKS 1–4</span><span style="font-family:monospace; font-size:9px; font-weight:800; background:#dc2626; padding:2px 8px; border-radius:4px;">OFFICIAL AUDIT</span></div><div style="display:flex; justify-content:space-between; align-items:flex-end; gap:14px; flex-wrap:wrap;"><div><div style="font-size:21px; font-weight:900; letter-spacing:1.2px; color:#fff;">KIZA SECURITY MANAGEMENT</div><div style="font-size:11px; color:#cbd5e1; margin-top:4px;">Forensic Intrusion Ledger, IP Geolocation &amp; Evidence Record</div></div><div style="text-align:right; font-family:monospace; font-size:9.5px; color:#e2e8f0; border-left:1px solid rgba(255,255,255,0.22); padding-left:12px;"><div><b>RECORD ID:</b> ${escapeHtml(reportId)}</div><div><b>OFFICER:</b> ${escapeHtml(officerName)} (${escapeHtml(officerRank)})</div><div><b>ISSUED:</b> ${escapeHtml(nowIst)} IST</div></div></div></div><div class="kiza-avoid-break" style="display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; margin-bottom:14px;"><div style="background:#f8fafc; border:1px solid #cbd5e1; border-top:3px solid #0f172a; border-radius:8px; padding:9px 10px;"><div style="font-size:8.5px; font-weight:800; color:#64748b;">TOTAL INCIDENTS</div><div style="font-size:19px; font-weight:900;">${cachedThreatLogs.length}</div></div><div style="background:#fef2f2; border:1px solid #fecaca; border-top:3px solid #dc2626; border-radius:8px; padding:9px 10px;"><div style="font-size:8.5px; font-weight:800; color:#991b1b;">CRITICAL THREATS</div><div style="font-size:19px; font-weight:900; color:#dc2626;">${critCount}</div></div><div style="background:#eff6ff; border:1px solid #bfdbfe; border-top:3px solid #1d4ed8; border-radius:8px; padding:9px 10px;"><div style="font-size:8.5px; font-weight:800; color:#1e40af;">UNIQUE SOURCE IPs</div><div style="font-size:19px; font-weight:900; color:#1d4ed8;">${uniqueIps.size}</div></div><div style="background:#ecfdf5; border:1px solid #a7f3d0; border-top:3px solid #059669; border-radius:8px; padding:9px 10px;"><div style="font-size:8.5px; font-weight:800; color:#065f46;">VISUAL EVIDENCE</div><div style="font-size:19px; font-weight:900; color:#059669;">${evCount}</div></div></div>${liveBanBanner ? `<div class="kiza-avoid-break" style="background:#fef2f2; border:1px solid #fca5a5; border-left:4px solid #b91c1c; border-radius:8px; padding:9px 12px; margin-bottom:14px; font-size:10.5px; color:#7f1d1d;"><b>ACTIVE ENFORCEMENT ROSTER:</b> ${escapeHtml(liveBanBanner)}</div>` : ''}<div style="font-size:11px; font-weight:800; border-bottom:2px solid #0f172a; padding-bottom:5px; margin-bottom:12px;">CHRONOLOGICAL INCIDENT &amp; EVIDENCE LOG (${cachedThreatLogs.length})</div>${cardsHtml}<div class="kiza-avoid-break" style="margin-top:14px; padding-top:10px; border-top:2px solid #0f172a; display:flex; justify-content:space-between; font-family:monospace; font-size:9px; color:#475569;"><span><b>KIZA SECURITY MANAGEMENT</b> • RECORD ${escapeHtml(reportId)} • DO NOT DISTRIBUTE</span><span>AUTHORIZED: ${escapeHtml(officerName)} • ${escapeHtml(nowIst)} IST</span></div></div>`;
    openAuditOrChatInPreviewStudio("pdf", "Security_Management_Record", dossier, true);
}
