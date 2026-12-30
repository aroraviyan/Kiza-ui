// ==========================================================
// KIZA v13.2.0 — EMERALD STUDIO EDITION: STUDIO.JS
// Multi-Color Magazine PDFs, Native Word (.DOCX), Full-Slide Multi-Color PPTX,
// Smart Formula Excel (.XLSX) & CSV Compiler
// ==========================================================

const KIZA_STUDIO_THEMES = {
    multicolor: {
        label: "KIZA Vivid Studio",
        isLightPaper: true,
        bg: "FFFFFF", card: "F8FAFC", accent: "059669", accent2: "4F46E5",
        text: "0F172A", muted: "475569", border: "CBD5E1", docAccent: "059669", docTint: "ECFDF5"
    },
    green: {
        label: "KIZA Emerald",
        isLightPaper: true,
        bg: "FFFFFF", card: "F0FDF4", accent: "059669", accent2: "10B981",
        text: "0F172A", muted: "475569", border: "BBF7D0", docAccent: "059669", docTint: "ECFDF5"
    },
    light: {
        label: "Clean Light",
        isLightPaper: true,
        bg: "FFFFFF", card: "F8FAFC", accent: "059669", accent2: "10B981",
        text: "0F172A", muted: "475569", border: "CBD5E1", docAccent: "047857", docTint: "F0FDF4"
    },
    black: {
        label: "Midnight Obsidian",
        isLightPaper: false,
        bg: "07080C", card: "141720", accent: "CBD5E1", accent2: "94A3B8",
        text: "F8FAFC", muted: "94A3B8", border: "334155", docAccent: "1E293B", docTint: "F1F5F9"
    },
    cyber_dark: {
        label: "Cyber Dark",
        isLightPaper: false,
        bg: "050B16", card: "0E1B30", accent: "0EA5E9", accent2: "38BDF8",
        text: "F0F9FF", muted: "94A3B8", border: "1E3A5F", docAccent: "0284C7", docTint: "F0F9FF"
    },
    movie_theater: {
        label: "Cinema Velvet",
        isLightPaper: false,
        bg: "14070B", card: "260E16", accent: "E11D48", accent2: "F59E0B",
        text: "FFF1F2", muted: "FDA4AF", border: "6B1D30", docAccent: "BE123C", docTint: "FFF1F2"
    },
    gold: {
        label: "Solar Gold",
        isLightPaper: true,
        bg: "FFFFFF", card: "FFFBEB", accent: "D97706", accent2: "F59E0B",
        text: "0F172A", muted: "475569", border: "FDE68A", docAccent: "B45309", docTint: "FFFBEB"
    },
    blue: {
        label: "Ocean Navy",
        isLightPaper: true,
        bg: "FFFFFF", card: "EFF6FF", accent: "2563EB", accent2: "3B82F6",
        text: "0F172A", muted: "475569", border: "BFDBFE", docAccent: "1D4ED8", docTint: "EFF6FF"
    },
    purple: {
        label: "Cyber Violet",
        isLightPaper: true,
        bg: "FFFFFF", card: "F5F3FF", accent: "7C3AED", accent2: "A855F7",
        text: "0F172A", muted: "475569", border: "DDD6FE", docAccent: "7E22CE", docTint: "FAF5FF"
    },
    red: {
        label: "Crimson Pulse",
        isLightPaper: true,
        bg: "FFFFFF", card: "FFF1F2", accent: "E11D48", accent2: "F43F5E",
        text: "0F172A", muted: "475569", border: "FECDD3", docAccent: "B91C1C", docTint: "FEF2F2"
    }
};

// 6-color magazine palette for multi-colored PDFs & PPTX decks
const KIZA_VIVID_PALETTE = [
    { main: "059669", bright: "10B981", tint: "ECFDF5", border: "A7F3D0" }, // Emerald
    { main: "4F46E5", bright: "6366F1", tint: "EEF2FF", border: "C7D2FE" }, // Royal Indigo
    { main: "D97706", bright: "F59E0B", tint: "FFFBEB", border: "FDE68A" }, // Warm Amber
    { main: "E11D48", bright: "F43F5E", tint: "FFF1F2", border: "FECDD3" }, // Rose Crimson
    { main: "0891B2", bright: "06B6D4", tint: "ECFEFF", border: "A5F3FC" }, // Ocean Cyan
    { main: "7C3AED", bright: "8B5CF6", tint: "F5F3FF", border: "DDD6FE" }  // Vivid Violet
];

function studioRgb(hex) {
    const clean = String(hex || "059669").replace("#", "");
    return [
        parseInt(clean.slice(0, 2), 16) || 0,
        parseInt(clean.slice(2, 4), 16) || 0,
        parseInt(clean.slice(4, 6), 16) || 0
    ];
}

function studioSafeName(title, ext) {
    const stem = String(title || "KIZA_Document")
        .replace(/[^a-zA-Z0-9_\-\s]/g, "")
        .trim()
        .replace(/\s+/g, "_")
        .slice(0, 48) || "KIZA_Document";
    return `${stem}.${ext}`;
}

function studioScrubPdfSafeText(raw) {
    let s = String(raw || "");
    // Scrub LaTeX commands & math delimiters so PDF/PPTX never garble symbols
    s = s
        .replace(/\\sim\b|\\approx\b/g, "~")
        .replace(/\\times\b|\\cdot\b/g, "x")
        .replace(/\\pm\b/g, "+/-")
        .replace(/\\leq?\b/g, "<=")
        .replace(/\\geq?\b/g, ">=")
        .replace(/\\mu\b/g, "u")
        .replace(/\\deg\b|\\circ\b/g, " deg")
        .replace(/\\odot\b/g, " Sun")
        .replace(/\\%/g, "%")
        .replace(/\$([^$\n]{1,90})\$/g, "$1")
        .replace(/\{([^{}]{1,24})\}/g, "$1")
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/__(.*?)__/g, "$1")
        .replace(/`([^`]+)`/g, "$1");

    // Replace non-WinAnsi Unicode chars (including non-breaking hyphen \u2011 and superscripts ² ³) BEFORE ASCII filtering
    s = s
        .replace(/[\u00A0\u202F\u2009]/g, " ")
        .replace(/[≈∼]/g, "~")
        .replace(/[×·]/g, "x")
        .replace(/±/g, "+/-")
        .replace(/≤/g, "<=")
        .replace(/≥/g, ">=")
        .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212−–—]/g, "-")
        .replace(/²/g, "^2")
        .replace(/³/g, "^3")
        .replace(/¹/g, "^1")
        .replace(/⁰/g, "^0")
        .replace(/⁴/g, "^4")
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/…/g, "...")
        .replace(/•/g, "-")
        .replace(/µ/g, "u")
        .replace(/°/g, " deg")
        .replace(/[^\x20-\x7E\n]/g, "");

    return s.replace(/\s{2,}/g, " ").trim();
}

function studioCleanLine(line) {
    return studioScrubPdfSafeText(line);
}

function studioNotify(title, msg, isErr = false) {
    if (typeof showNotification === "function") {
        showNotification(title, msg, isErr, { skipStore: true });
    }
}

function studioDownloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
}

// ==========================================================
// 1. ROBUST PARSER FOR STRUCTURED SERVER MARKUP
// ==========================================================
function parseKizaDocumentMarkup(rawText) {
    const rawStr = String(rawText || "").replace(/\r\n/g, "\n");
    // Restrict tag match to a single line so it never swallows the whole document
    const tagMatch = rawStr.match(/\[GENERATE_FILE:([^:\]\n]+):([^:\]\n]+):?([^\]\n]*)\]/i);

    let ext = (tagMatch ? tagMatch[1] : "pdf").trim().toLowerCase();
    if (ext === "doc") ext = "docx";
    if (ext === "xls") ext = "xlsx";
    if (ext === "ppt") ext = "pptx";

    const topic = studioCleanLine(tagMatch ? tagMatch[2] : "KIZA Document").slice(0, 60) || "KIZA Document";
    const rawTheme = (tagMatch && tagMatch[3] ? tagMatch[3] : (ext === "pdf" || ext === "pptx" ? "multicolor" : "green")).trim().toLowerCase();
    const themeKey = KIZA_STUDIO_THEMES[rawTheme] ? rawTheme : (ext === "pdf" || ext === "pptx" ? "multicolor" : "green");
    const theme = KIZA_STUDIO_THEMES[themeKey];

    // Normalize collapsed directives & strip markdown wrappers around structural tags
    let body = rawStr
        .replace(/\[GENERATE_FILE:[^\]\n]+\]/gi, "")
        .replace(/```[a-z]*\n?/gi, "")
        .replace(/```/g, "")
        .replace(/^\s*(?:#+\s*|\*\*\s*)((?:AI_INTRO|TITLE|SUBTITLE|PALETTE|KPI|PAGE\s*\d*|SLIDE\s*\d*|SECTION|SHEET|IMAGE_QUERY|STAT|CALLOUT|CHART|TABLE_HEADER|TABLE_ROW|NOTES)\s*[:\-])/gim, "$1")
        .replace(/^\s*[-*_]{3,}\s*$/gm, "")
        .replace(/([^\n])\s+(AI_INTRO:|TITLE:|SUBTITLE:|PALETTE:|KPI:|PAGE\s+\d+:|SLIDE\s+\d+:|SECTION:|SHEET:|IMAGE_QUERY:|STAT:|CALLOUT:|CHART:|TABLE_HEADER:|TABLE_ROW:|NOTES:)/g, "$1\n$2");

    const doc = {
        ext, topic, themeKey, theme,
        isMulticolor: themeKey === "multicolor" || themeKey === "green" || themeKey === "light",
        title: topic,
        subtitle: "Generated by KIZA v13.2 Emerald Studio",
        kpis: [],
        charts: [],
        sections: [],
        slides: [],
        sheets: [],
        tableHeaders: [],
        tableRows: []
    };

    let curSec = null;
    let curSlide = null;
    let curSheet = null;

    const getSec = (heading = "Overview") => {
        if (!curSec) {
            curSec = { heading, paragraphs: [], bullets: [], callout: "" };
            doc.sections.push(curSec);
        }
        return curSec;
    };

    const getSheet = (name = "Primary_Data") => {
        if (!curSheet) {
            curSheet = { name, headers: [], rows: [] };
            doc.sheets.push(curSheet);
        }
        return curSheet;
    };

    for (const rawLine of body.split("\n")) {
        const line = rawLine.trim();
        if (!line || /^AI_INTRO\s*:/i.test(line) || /^PALETTE\s*:/i.test(line) || /^IMAGE_QUERY\s*:/i.test(line)) continue;

        let m;
        if ((m = line.match(/^TITLE\s*:\s*(.+)$/i))) { doc.title = studioCleanLine(m[1]); continue; }
        if ((m = line.match(/^SUBTITLE\s*:\s*(.+)$/i))) { doc.subtitle = studioCleanLine(m[1]); continue; }
        if ((m = line.match(/^KPI\s*:\s*(.+)$/i))) {
            const p = m[1].split("|").map(studioCleanLine);
            doc.kpis.push({ label: p[0] || "Metric", value: p[1] || "-", context: p[2] || "" });
            continue;
        }
        if ((m = line.match(/^CHART\s*:\s*(.+)$/i))) {
            const p = m[1].split("|").map(studioCleanLine);
            const val = parseFloat(String(p[1] || "0").replace(/[^0-9.\-]/g, "")) || 0;
            doc.charts.push({ label: p[0] || "Metric", value: Math.max(5, Math.min(100, Math.round(val))) });
            continue;
        }
        if ((m = line.match(/^PAGE\s*\d*\s*[:\-]\s*(.+)$/i)) || (m = line.match(/^SECTION\s*[:\-]\s*(.+)$/i)) || (ext !== "pptx" && (m = line.match(/^#{1,3}\s+(.+)$/)))) {
            curSec = { heading: studioCleanLine(m[1]), paragraphs: [], bullets: [], callout: "" };
            doc.sections.push(curSec);
            continue;
        }
        if ((m = line.match(/^SLIDE\s*\d*\s*[:\-\.]\s*(.+)$/i)) || (ext === "pptx" && (m = line.match(/^#{1,3}\s+(.+)$/)))) {
            curSlide = { title: studioCleanLine(m[1]), bullets: [], statValue: "", statLabel: "", notes: "" };
            doc.slides.push(curSlide);
            continue;
        }
        if ((m = line.match(/^SHEET\s*:\s*(.+)$/i))) {
            const name = studioCleanLine(m[1]).replace(/[:\\/?*\[\]]/g, "_").slice(0, 31) || `Sheet_${doc.sheets.length + 1}`;
            curSheet = { name, headers: [], rows: [] };
            doc.sheets.push(curSheet);
            continue;
        }
        if ((m = line.match(/^STAT\s*:\s*(.+)$/i))) {
            const p = m[1].split("|").map(studioCleanLine);
            if (curSlide) { curSlide.statValue = p[0] || ""; curSlide.statLabel = p[1] || ""; }
            continue;
        }
        if ((m = line.match(/^NOTES\s*:\s*(.+)$/i))) {
            if (curSlide) curSlide.notes = studioCleanLine(m[1]);
            continue;
        }
        if ((m = line.match(/^CALLOUT\s*:\s*(.+)$/i))) {
            getSec().callout = studioCleanLine(m[1]);
            continue;
        }
        if ((m = line.match(/^TABLE_HEADER\s*:\s*(.+)$/i))) {
            const cols = m[1].split("|").map(studioCleanLine).filter(Boolean);
            if (ext === "xlsx") getSheet().headers = cols;
            else doc.tableHeaders = cols;
            continue;
        }
        if ((m = line.match(/^TABLE_ROW\s*:\s*(.+)$/i))) {
            const cols = m[1].split("|").map((c) => c.trim().startsWith("=") ? c.trim() : studioCleanLine(c));
            if (ext === "xlsx") getSheet().rows.push(cols);
            else doc.tableRows.push(cols);
            continue;
        }
        // Fallback: parse raw Markdown table rows if LLM emitted `| A | B |`
        if (/^\|.+\|$/.test(line) && !/^\|[\s\-:|]+\|$/.test(line)) {
            const cols = line.slice(1, -1).split("|").map((c) => c.trim().startsWith("=") ? c.trim() : studioCleanLine(c));
            if (ext === "xlsx") {
                const sh = getSheet();
                if (!sh.headers.length) sh.headers = cols; else sh.rows.push(cols);
            } else {
                if (!doc.tableHeaders.length) doc.tableHeaders = cols; else doc.tableRows.push(cols);
            }
            continue;
        }
        if (/^[-•*]\s+/.test(line)) {
            const bullet = studioCleanLine(line.replace(/^[-•*]\s+/, ""));
            if (ext === "pptx" && curSlide) curSlide.bullets.push(bullet);
            else getSec().bullets.push(bullet);
            continue;
        }

        const prose = studioCleanLine(line);
        if (!prose) continue;
        if (ext === "pptx") {
            if (!curSlide) {
                curSlide = { title: doc.title, bullets: [], statValue: "", statLabel: "", notes: "" };
                doc.slides.push(curSlide);
            }
            curSlide.bullets.push(prose);
        } else {
            getSec().paragraphs.push(prose);
        }
    }

    return doc;
}

// ==========================================================
// 2. MULTI-COLOR MAGAZINE-GRADE PDF EXPORTER (jsPDF Vector)
// ==========================================================
function exportParsedToPDF(doc) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        studioNotify("PDF Engine Loading", "jsPDF is still loading. Try again in 2 seconds.", true);
        return false;
    }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    const m = 40;
    const cw = pw - m * 2;
    const t = doc.theme;
    const isLight = t.isLightPaper !== false;
    const useMulti = doc.isMulticolor || isLight;

    const bgRgb = isLight ? [255, 255, 255] : studioRgb(t.bg);
    const bodyTextRgb = isLight ? [30, 41, 59] : studioRgb(t.text);
    const mutedRgb = isLight ? [100, 116, 139] : studioRgb(t.muted);
    const borderRgb = isLight ? [226, 232, 240] : studioRgb(t.border);

    const drawRainbowBar = (xPos, yPos, width, height) => {
        const segW = width / KIZA_VIVID_PALETTE.length;
        KIZA_VIVID_PALETTE.forEach((pal, i) => {
            pdf.setFillColor(...studioRgb(pal.bright));
            pdf.rect(xPos + i * segW, yPos, segW + 0.5, height, "F");
        });
    };

    const paintPageBg = () => {
        pdf.setFillColor(...bgRgb);
        pdf.rect(0, 0, pw, ph, "F");
        if (useMulti) {
            drawRainbowBar(0, 0, pw, 5);
        } else {
            pdf.setFillColor(...studioRgb(t.accent));
            pdf.rect(0, 0, pw, 5, "F");
        }
    };

    let y = 28;
    const ensureSpace = (needed) => {
        if (y + needed > ph - 52) {
            pdf.addPage();
            paintPageBg();
            y = 42;
        }
    };

    paintPageBg();

    // --- HERO HEADER BANNER ---
    const titleLines = pdf.splitTextToSize(doc.title, cw - 44).slice(0, 2);
    const subLines = pdf.splitTextToSize(doc.subtitle, cw - 44).slice(0, 2);
    const heroH = 54 + titleLines.length * 24 + subLines.length * 14;

    // Rich deep navy-emerald banner card
    pdf.setFillColor(11, 31, 42);
    pdf.roundedRect(m, y, cw, heroH, 12, 12, "F");
    // Sleek strictly-contained right geometric accent bars (zero border overflow!)
    pdf.setFillColor(16, 185, 129);
    pdf.roundedRect(m + cw - 16, y + 14, 6, heroH - 30, 3, 3, "F");
    pdf.setFillColor(99, 102, 241);
    pdf.roundedRect(m + cw - 28, y + 24, 5, heroH - 50, 2.5, 2.5, "F");
    pdf.setFillColor(245, 158, 11);
    pdf.roundedRect(m + cw - 39, y + 34, 4, Math.max(18, heroH - 70), 2, 2, "F");

    // Top badge pill
    pdf.setFillColor(16, 185, 129);
    pdf.roundedRect(m + 18, y + 14, 152, 16, 8, 8, "F");
    pdf.setTextColor(4, 21, 14);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.text("KIZA v13.2  |  STUDIO REPORT", m + 28, y + 25);

    // Title & Subtitle
    pdf.setTextColor(255, 255, 255);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(20);
    pdf.text(titleLines, m + 18, y + 52);

    pdf.setTextColor(186, 230, 253);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    pdf.text(subLines, m + 18, y + 52 + titleLines.length * 23);

    // Multi-color rainbow underline under hero
    drawRainbowBar(m + 8, y + heroH - 4, cw - 16, 4);
    y += heroH + 18;

    // --- MULTI-COLOR KPI DASHBOARD CARDS (AUTO-WRAPPED, ZERO CLIPPING) ---
    if (doc.kpis.length) {
        const list = doc.kpis.slice(0, 3);
        const gap = 10;
        const cardW = (cw - gap * (list.length - 1)) / list.length;

        const prepared = list.map((k, idx) => {
            const pal = KIZA_VIVID_PALETTE[idx % KIZA_VIVID_PALETTE.length];
            pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.2);
            const lblL = pdf.splitTextToSize(k.label, cardW - 20).slice(0, 2);
            pdf.setFont("helvetica", "bold"); pdf.setFontSize(14.5);
            const valL = pdf.splitTextToSize(k.value, cardW - 20).slice(0, 2);
            pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.2);
            const ctxL = pdf.splitTextToSize(k.context, cardW - 20).slice(0, 2);
            const h = 24 + lblL.length * 11 + valL.length * 17 + ctxL.length * 11;
            return { pal, lblL, valL, ctxL, h };
        });
        const cardH = Math.max(76, ...prepared.map((p) => p.h));
        ensureSpace(cardH + 14);

        prepared.forEach((p, idx) => {
            const x = m + idx * (cardW + gap);
            const mainRgb = studioRgb(p.pal.main);
            const tintRgb = isLight ? studioRgb(p.pal.tint) : studioRgb(t.card);
            const bdrRgb = isLight ? studioRgb(p.pal.border) : mainRgb;

            pdf.setFillColor(...tintRgb);
            pdf.setDrawColor(...bdrRgb);
            pdf.setLineWidth(1);
            pdf.roundedRect(x, y, cardW, cardH, 9, 9, "FD");
            // Colored top bar
            pdf.setFillColor(...mainRgb);
            pdf.roundedRect(x, y, cardW, 5, 3, 3, "F");

            let cy = y + 18;
            pdf.setTextColor(...mutedRgb);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(8.2);
            pdf.text(p.lblL, x + 10, cy);
            cy += p.lblL.length * 11 + 8;

            pdf.setTextColor(...mainRgb);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(14.5);
            pdf.text(p.valL, x + 10, cy);
            cy += p.valL.length * 16 + 4;

            pdf.setTextColor(...bodyTextRgb);
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(8.2);
            pdf.text(p.ctxL, x + 10, cy);
        });
        y += cardH + 18;
    }

    // --- MULTI-COLOR SECTIONS (SMART KEEP-TOGETHER PAGINATION — ZERO ORPHAN BULLETS) ---
    doc.sections.forEach((sec, idx) => {
        const pal = KIZA_VIVID_PALETTE[idx % KIZA_VIVID_PALETTE.length];
        const mainRgb = studioRgb(pal.main);
        const brightRgb = studioRgb(pal.bright);
        const tintRgb = isLight ? studioRgb(pal.tint) : studioRgb(t.card);
        const bdrRgb = isLight ? studioRgb(pal.border) : mainRgb;

        // Pre-measure section height so whole section stays together on one page whenever it fits
        let estH = 38;
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10.2);
        sec.paragraphs.forEach((p) => { estH += pdf.splitTextToSize(p, cw - 6).length * 14 + 8; });
        pdf.setFontSize(9.9);
        sec.bullets.forEach((b) => { estH += pdf.splitTextToSize(b, cw - 24).length * 13.5 + 5; });
        if (sec.callout) {
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(9.5);
            estH += pdf.splitTextToSize(`KEY INSIGHT: ${sec.callout}`, cw - 28).length * 13.5 + 30;
        }
        estH += 6;
        if (estH <= ph - 104) {
            ensureSpace(estH);
        } else {
            ensureSpace(120);
        }

        // Colored Section Header Pill + Number Circle
        pdf.setFillColor(...tintRgb);
        pdf.setDrawColor(...bdrRgb);
        pdf.roundedRect(m, y, cw, 28, 7, 7, "FD");
        pdf.setFillColor(...mainRgb);
        pdf.circle(m + 16, y + 14, 9.5, "F");
        pdf.setTextColor(255, 255, 255);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(10);
        pdf.text(String(idx + 1), m + 16, y + 17.5, { align: "center" });

        pdf.setTextColor(...mainRgb);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(12.5);
        const headLine = pdf.splitTextToSize(sec.heading, cw - 42)[0] || sec.heading;
        pdf.text(headLine, m + 32, y + 18);
        y += 38;

        // Paragraphs
        pdf.setTextColor(...bodyTextRgb);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10.2);
        sec.paragraphs.forEach((p) => {
            const lines = pdf.splitTextToSize(p, cw - 6);
            ensureSpace(lines.length * 14 + 8);
            pdf.text(lines, m + 3, y);
            y += lines.length * 14 + 8;
        });

        // Colored Bullet Points
        sec.bullets.forEach((b) => {
            const lines = pdf.splitTextToSize(b, cw - 24);
            ensureSpace(lines.length * 13.5 + 5);
            pdf.setFillColor(...brightRgb);
            pdf.circle(m + 10, y - 3.2, 2.8, "F");
            pdf.setTextColor(...bodyTextRgb);
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(9.9);
            pdf.text(lines, m + 19, y);
            y += lines.length * 13.5 + 5;
        });

        // Pastel Left-Accented Callout / Insight Box
        if (sec.callout) {
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(9.5);
            const lines = pdf.splitTextToSize(`KEY INSIGHT: ${sec.callout}`, cw - 28);
            const boxH = lines.length * 13.5 + 18;
            ensureSpace(boxH + 10);
            pdf.setFillColor(...tintRgb);
            pdf.setDrawColor(...bdrRgb);
            pdf.roundedRect(m, y, cw, boxH, 7, 7, "FD");
            pdf.setFillColor(...mainRgb);
            pdf.rect(m, y, 4.5, boxH, "F");
            pdf.setTextColor(...mainRgb);
            pdf.text(lines, m + 14, y + 15);
            y += boxH + 12;
        }
        y += 6;
    });

    // --- VIBRANT MULTI-COLOR HORIZONTAL BAR CHART ---
    if (doc.charts.length) {
        ensureSpace(44 + doc.charts.length * 26);
        pdf.setTextColor(15, 23, 42);
        if (!isLight) pdf.setTextColor(...bodyTextRgb);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(12.5);
        pdf.text("Visual Metrics Breakdown", m, y);
        pdf.setDrawColor(...borderRgb);
        pdf.line(m, y + 5, m + cw, y + 5);
        y += 20;

        const labelW = 148;
        const pctW = 38;
        const trackW = cw - labelW - pctW - 10;

        doc.charts.forEach((ch, idx) => {
            const pal = KIZA_VIVID_PALETTE[idx % KIZA_VIVID_PALETTE.length];
            const mainRgb = studioRgb(pal.main);
            const brightRgb = studioRgb(pal.bright);
            const trackBg = isLight ? [241, 245, 249] : studioRgb(t.card);

            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(9);
            const lbl = pdf.splitTextToSize(ch.label, labelW - 8).slice(0, 2);
            const rowH = Math.max(22, lbl.length * 11 + 8);
            ensureSpace(rowH + 4);

            pdf.setTextColor(...bodyTextRgb);
            pdf.text(lbl, m, y + 10);

            pdf.setFillColor(...trackBg);
            pdf.roundedRect(m + labelW, y + 1, trackW, 13, 5, 5, "F");

            const fillW = Math.max(10, (Math.min(100, Math.max(5, ch.value)) / 100) * trackW);
            pdf.setFillColor(...brightRgb);
            pdf.roundedRect(m + labelW, y + 1, fillW, 13, 5, 5, "F");

            pdf.setTextColor(...mainRgb);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(9.5);
            pdf.text(`${ch.value}%`, m + labelW + trackW + 8, y + 11);

            y += rowH + 4;
        });
        y += 10;
    }

    // --- AUTO-WRAPPED ZEBRA DATA TABLE (ZERO OVERLAP) ---
    if (doc.tableHeaders.length) {
        const cols = doc.tableHeaders.length;
        const colW = cw / cols;

        const drawTableHeader = () => {
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(8.8);
            const hdrWrapped = doc.tableHeaders.map((h) => pdf.splitTextToSize(String(h || ""), colW - 10).slice(0, 2));
            const maxHdrLines = Math.max(1, ...hdrWrapped.map((l) => l.length));
            const hdrH = maxHdrLines * 11.5 + 12;
            ensureSpace(hdrH + 26);

            pdf.setFillColor(15, 23, 42);
            pdf.roundedRect(m, y, cw, hdrH, 4, 4, "F");
            pdf.setTextColor(255, 255, 255);
            hdrWrapped.forEach((lines, i) => {
                pdf.text(lines, m + i * colW + 6, y + 14);
            });
            y += hdrH;
        };

        // Pre-measure full table height so short/medium tables NEVER split awkwardly into an almost-empty last page
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8.8);
        const preHdrLines = Math.max(1, ...doc.tableHeaders.map((h) => pdf.splitTextToSize(String(h || ""), colW - 10).slice(0, 2).length));
        let estTableH = 14 + (preHdrLines * 11.5 + 12);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8.6);
        doc.tableRows.forEach((row) => {
            let maxL = 1;
            for (let i = 0; i < cols; i++) {
                maxL = Math.max(maxL, pdf.splitTextToSize(String(row[i] || "-"), colW - 10).slice(0, 4).length);
            }
            estTableH += maxL * 11.5 + 12;
        });
        if (estTableH <= ph - 104) {
            ensureSpace(estTableH + 8);
        } else {
            ensureSpace(84);
        }
        pdf.setTextColor(...(isLight ? [15, 23, 42] : bodyTextRgb));
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(12.5);
        pdf.text("Structured Comparison Summary", m, y);
        y += 14;
        drawTableHeader();

        doc.tableRows.forEach((row, rIdx) => {
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(8.6);
            const wrappedCells = [];
            for (let i = 0; i < cols; i++) {
                wrappedCells.push(pdf.splitTextToSize(String(row[i] || "-"), colW - 10).slice(0, 4));
            }
            const maxLines = Math.max(1, ...wrappedCells.map((l) => l.length));
            const rowH = maxLines * 11.5 + 12;

            if (y + rowH > ph - 52) {
                pdf.addPage();
                paintPageBg();
                y = 42;
                drawTableHeader();
            }

            if (rIdx % 2 === 0) {
                pdf.setFillColor(...(isLight ? [248, 250, 252] : studioRgb(t.card)));
                pdf.rect(m, y, cw, rowH, "F");
            }
            pdf.setDrawColor(...borderRgb);
            pdf.setLineWidth(0.6);
            pdf.rect(m, y, cw, rowH, "S");

            wrappedCells.forEach((lines, i) => {
                if (i === 0) {
                    pdf.setFont("helvetica", "bold");
                    pdf.setTextColor(...studioRgb(KIZA_VIVID_PALETTE[rIdx % KIZA_VIVID_PALETTE.length].main));
                } else {
                    pdf.setFont("helvetica", "normal");
                    pdf.setTextColor(...bodyTextRgb);
                }
                pdf.text(lines, m + i * colW + 6, y + 13);
            });
            y += rowH;
        });
    }

    // --- RUNNING FOOTERS ---
    const total = pdf.internal.getNumberOfPages();
    for (let p = 1; p <= total; p++) {
        pdf.setPage(p);
        pdf.setDrawColor(...borderRgb);
        pdf.setLineWidth(0.7);
        pdf.line(m, ph - 32, pw - m, ph - 32);
        pdf.setTextColor(...mutedRgb);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8.3);
        pdf.text(`KIZA v13.2 Studio  |  ${doc.title.slice(0, 56)}`, m, ph - 18);
        pdf.setFont("helvetica", "bold");
        pdf.text(`Page ${p} of ${total}`, pw - m, ph - 18, { align: "right" });
    }

    const fname = studioSafeName(doc.title, "pdf");
    pdf.save(fname);
    studioNotify("Multi-Color PDF Exported", `Downloaded ${fname}`);
    return true;
}

// ==========================================================
// 3. NATIVE WORD (.DOCX) EXPORTER
// ==========================================================
async function exportParsedToDOCX(doc) {
    if (!window.docx || !window.docx.Document) {
        studioNotify("Word Library Loading", "docx engine is still loading. Try again in 2 seconds.", true);
        return false;
    }
    const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle } = window.docx;
    const accent = doc.theme.docAccent || "059669";
    const tint = doc.theme.docTint || "ECFDF5";
    const children = [];

    children.push(new Paragraph({
        spacing: { after: 100 },
        children: [new TextRun({ text: doc.title, bold: true, size: 42, color: accent, font: "Calibri" })]
    }));
    children.push(new Paragraph({
        spacing: { after: 240 },
        children: [new TextRun({ text: doc.subtitle, italics: true, size: 22, color: "475569", font: "Calibri" })]
    }));

    doc.sections.forEach((sec, idx) => {
        const secColor = KIZA_VIVID_PALETTE[idx % KIZA_VIVID_PALETTE.length].main;
        const secTint = KIZA_VIVID_PALETTE[idx % KIZA_VIVID_PALETTE.length].tint;
        children.push(new Paragraph({
            spacing: { before: 220, after: 100 },
            children: [new TextRun({ text: `${idx + 1}. ${sec.heading}`, bold: true, size: 30, color: secColor, font: "Calibri" })]
        }));
        sec.paragraphs.forEach((p) => {
            children.push(new Paragraph({
                spacing: { after: 120 },
                children: [new TextRun({ text: p, size: 22, color: "0F172A", font: "Calibri" })]
            }));
        });
        sec.bullets.forEach((b) => {
            children.push(new Paragraph({
                indent: { left: 360 },
                spacing: { after: 70 },
                children: [new TextRun({ text: `•  ${b}`, size: 22, color: "1E293B", font: "Calibri" })]
            }));
        });
        if (sec.callout) {
            children.push(new Paragraph({
                spacing: { before: 100, after: 160 },
                indent: { left: 160 },
                shading: { type: ShadingType.CLEAR, color: "auto", fill: secTint || tint },
                children: [new TextRun({ text: `Key Takeaway: ${sec.callout}`, bold: true, size: 21, color: secColor, font: "Calibri" })]
            }));
        }
    });

    if (doc.tableHeaders.length) {
        const borderCfg = { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" };
        const makeRow = (cells, isHeader) => new TableRow({
            children: cells.map((cell) => new TableCell({
                shading: isHeader ? { type: ShadingType.CLEAR, color: "auto", fill: accent } : undefined,
                borders: { top: borderCfg, bottom: borderCfg, left: borderCfg, right: borderCfg },
                children: [new Paragraph({
                    spacing: { before: 40, after: 40 },
                    children: [new TextRun({ text: String(cell || ""), bold: isHeader, size: 20, color: isHeader ? "FFFFFF" : "0F172A", font: "Calibri" })]
                })]
            }))
        });
        children.push(new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [makeRow(doc.tableHeaders, true), ...doc.tableRows.map((r) => makeRow(r, false))]
        }));
    }

    const wordDoc = new Document({ sections: [{ children }] });
    const blob = await Packer.toBlob(wordDoc);
    const fname = studioSafeName(doc.title, "docx");
    studioDownloadBlob(blob, fname);
    studioNotify("Word Document Exported", `Downloaded ${fname}`);
    return true;
}

// ==========================================================
// 4. FULL-SLIDE MULTI-COLOR WIDESCREEN POWERPOINT (.PPTX) EXPORTER
// ==========================================================
async function exportParsedToPPTX(doc) {
    if (typeof window.PptxGenJS === "undefined") {
        studioNotify("PPTX Engine Loading", "PptxGenJS is still loading. Try again in 2 seconds.", true);
        return false;
    }
    const pptx = new window.PptxGenJS();
    pptx.layout = "LAYOUT_WIDE";
    pptx.title = doc.title;
    pptx.author = "KIZA v13.2 Emerald Studio";

    // Sleek dark obsidian-emerald cover with multi-color top bar
    const cover = pptx.addSlide();
    cover.background = { color: "061510" };
    const barW = 13.33 / KIZA_VIVID_PALETTE.length;
    KIZA_VIVID_PALETTE.forEach((p, i) => {
        cover.addShape(pptx.ShapeType.rect, { x: i * barW, y: 0, w: barW + 0.02, h: 0.16, fill: { color: p.bright } });
    });
    cover.addShape(pptx.ShapeType.roundRect, {
        x: 0.85, y: 1.45, w: 11.63, h: 4.5,
        fill: { color: "0C241B" }, line: { color: "10B981", width: 1.5 }, rectRadius: 0.18
    });
    cover.addText("KIZA v13.2  |  PRESENTATION STUDIO", {
        x: 1.25, y: 1.85, w: 10.8, h: 0.4, fontSize: 12, bold: true, color: "34D399", fontFace: "Calibri"
    });
    cover.addText(doc.title, {
        x: 1.25, y: 2.38, w: 10.8, h: 1.6, fontSize: 36, bold: true, color: "FFFFFF", fontFace: "Calibri", fit: "shrink"
    });
    cover.addText(doc.subtitle, {
        x: 1.25, y: 4.15, w: 10.8, h: 1.1, fontSize: 18, color: "CBD5E1", fontFace: "Calibri", fit: "shrink"
    });

    const slidesSrc = doc.slides.length
        ? doc.slides
        : doc.sections.map((s) => ({ title: s.heading, bullets: [...s.paragraphs, ...s.bullets], statValue: "", statLabel: "", notes: s.callout || "" }));

    slidesSrc.forEach((sl, idx) => {
        const pal = KIZA_VIVID_PALETTE[idx % KIZA_VIVID_PALETTE.length];
        const slide = pptx.addSlide();
        slide.background = { color: "071318" };

        // Top colored accent bar + left vertical stripe
        slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 0.14, fill: { color: pal.bright } });
        slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0.14, w: 0.12, h: 7.36, fill: { color: pal.main } });

        // Slide badge + Title + Progress counter
        slide.addShape(pptx.ShapeType.roundRect, { x: 0.65, y: 0.42, w: 1.35, h: 0.34, fill: { color: pal.main }, rectRadius: 0.15 });
        slide.addText(`SLIDE ${idx + 1}`, { x: 0.65, y: 0.44, w: 1.35, h: 0.3, fontSize: 10.5, bold: true, align: "center", color: "FFFFFF", fontFace: "Calibri" });
        slide.addText(`${idx + 1} / ${slidesSrc.length}`, { x: 11.4, y: 0.44, w: 1.3, h: 0.35, fontSize: 12, bold: true, align: "right", color: "94A3B8", fontFace: "Calibri" });

        slide.addText(sl.title || `Slide ${idx + 1}`, {
            x: 0.65, y: 0.88, w: 11.9, h: 0.75, fontSize: 28, bold: true, color: "FFFFFF", fontFace: "Calibri", fit: "shrink"
        });

        const hasStat = Boolean(sl.statValue);
        const items = (sl.bullets || []).slice(0, 6).map((b) => ({
            text: b,
            options: { bullet: { indent: 18 }, breakLine: true, paraSpaceAfter: 12 }
        }));

        if (items.length) {
            slide.addShape(pptx.ShapeType.roundRect, {
                x: 0.65, y: 1.78, w: hasStat ? 8.0 : 12.0, h: 5.0,
                fill: { color: "0F1F29" }, line: { color: pal.main, width: 1 }, rectRadius: 0.15
            });
            slide.addText(items, {
                x: 0.9, y: 2.0, w: hasStat ? 7.5 : 11.5, h: 4.6,
                fontSize: 16.5, color: "F1F5F9", valign: "top", fontFace: "Calibri", fit: "shrink"
            });
        }

        if (hasStat) {
            slide.addShape(pptx.ShapeType.roundRect, {
                x: 8.95, y: 1.78, w: 3.72, h: 3.7,
                fill: { color: "102733" }, line: { color: pal.bright, width: 1.8 }, rectRadius: 0.18
            });
            slide.addShape(pptx.ShapeType.rect, { x: 8.95, y: 1.78, w: 3.72, h: 0.12, fill: { color: pal.bright } });
            slide.addText(sl.statValue, {
                x: 9.15, y: 2.35, w: 3.32, h: 1.25, fontSize: 34, bold: true, align: "center", color: pal.bright, fontFace: "Calibri", fit: "shrink"
            });
            slide.addText(sl.statLabel || "Key Highlight", {
                x: 9.15, y: 3.75, w: 3.32, h: 1.2, fontSize: 14.5, align: "center", color: "CBD5E1", fontFace: "Calibri", fit: "shrink"
            });
        }

        // Bottom subtle footer
        slide.addText(`KIZA v13.2  •  ${doc.title.slice(0, 50)}`, {
            x: 0.65, y: 7.02, w: 10.0, h: 0.3, fontSize: 10, color: "64748B", fontFace: "Calibri"
        });
        if (sl.notes) slide.addNotes(sl.notes);
    });

    const fname = studioSafeName(doc.title, "pptx");
    await pptx.writeFile({ fileName: fname });
    studioNotify("Presentation Exported", `Downloaded ${fname} (${slidesSrc.length + 1} slides)`);
    return true;
}

// ==========================================================
// 5. MULTI-SHEET SMART FORMULA EXCEL (.XLSX) & CSV EXPORTERS
// ==========================================================
function studioCellValue(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return "";
    // Do NOT force t:"n" on formulas so BOTH numeric (=SUM) and text (=IF(...,"Pass","Fail")) formulas work!
    if (s.startsWith("=")) return { f: s.slice(1) };
    const cleanNum = s.replace(/,/g, "");
    if (/^-?\d+(\.\d+)?$/.test(cleanNum)) return Number(cleanNum);
    return s;
}

function exportParsedToXLSX(doc) {
    if (!window.XLSX) {
        studioNotify("Excel Library Loading", "SheetJS is still loading. Try again in 2 seconds.", true);
        return false;
    }
    const wb = window.XLSX.utils.book_new();
    const sheets = doc.sheets.length ? doc.sheets : [{ name: "Data", headers: doc.tableHeaders, rows: doc.tableRows }];

    sheets.forEach((sh, idx) => {
        const aoa = [];
        if (sh.headers?.length) aoa.push(sh.headers);
        (sh.rows || []).forEach((r) => aoa.push(r.map(studioCellValue)));
        if (!aoa.length) aoa.push([doc.title]);

        const ws = window.XLSX.utils.aoa_to_sheet(aoa);
        const colCount = Math.max(...aoa.map((r) => r.length));
        const widths = [];
        for (let c = 0; c < colCount; c++) {
            let maxLen = 14;
            for (const row of aoa) {
                const cell = row[c];
                const txt = (cell && typeof cell === "object" && cell.f) ? `=${cell.f}` : String(cell ?? "");
                maxLen = Math.max(maxLen, Math.min(34, txt.length + 4));
            }
            widths.push({ wch: maxLen });
        }
        ws["!cols"] = widths;
        const tab = (sh.name || `Sheet_${idx + 1}`).replace(/[:\\/?*\[\]]/g, "_").slice(0, 31);
        window.XLSX.utils.book_append_sheet(wb, ws, tab);
    });

    const fname = studioSafeName(doc.title, "xlsx");
    window.XLSX.writeFile(wb, fname);
    studioNotify("Excel Exported", `Downloaded ${fname} with live formulas`);
    return true;
}

function exportParsedToCSV(doc) {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [];
    if (doc.tableHeaders.length) rows.push(doc.tableHeaders.map(esc).join(","));
    doc.tableRows.forEach((r) => rows.push(r.map(esc).join(",")));
    if (!rows.length && doc.sheets.length) {
        const s0 = doc.sheets[0];
        if (s0.headers?.length) rows.push(s0.headers.map(esc).join(","));
        (s0.rows || []).forEach((r) => rows.push(r.map(esc).join(",")));
    }
    const fname = studioSafeName(doc.title, "csv");
    studioDownloadBlob(new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" }), fname);
    studioNotify("CSV Exported", `Downloaded ${fname}`);
    return true;
}

// ==========================================================
// 6. MAIN ENTRYPOINT CALLED BY APP.JS v13.2.0
// ==========================================================
async function exportKizaGeneratedFile(rawAssistantText, overrideExt = null) {
    try {
        const parsed = parseKizaDocumentMarkup(rawAssistantText);
        const ext = (overrideExt || parsed.ext || "pdf").toLowerCase();

        if (ext === "pdf") return exportParsedToPDF(parsed);
        if (ext === "docx" || ext === "doc") return await exportParsedToDOCX(parsed);
        if (ext === "pptx" || ext === "ppt") return await exportParsedToPPTX(parsed);
        if (ext === "xlsx" || ext === "xls") return exportParsedToXLSX(parsed);
        if (ext === "csv") return exportParsedToCSV(parsed);

        studioDownloadBlob(new Blob([String(rawAssistantText || "")], { type: "text/plain;charset=utf-8;" }), studioSafeName(parsed.title, "txt"));
        return true;
    } catch (err) {
        console.error("[KIZA Studio Error]", err);
        studioNotify("Export Failed", err.message || "Could not compile file.", true);
        return false;
    }
}

window.parseKizaDocumentMarkup = parseKizaDocumentMarkup;
window.exportKizaGeneratedFile = exportKizaGeneratedFile;
