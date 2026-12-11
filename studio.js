// ==========================================================
// KIZA v13.0.0 — EMERALD EDITION: STUDIO.JS
// Inline Document Export Engine: PDF (jsPDF), Native DOCX (Pure-JS OOXML),
// Widescreen PPTX (PptxGenJS), Multi-Sheet Formula XLSX (SheetJS) & CSV
// ==========================================================

const KIZA_DOC_THEMES = {
    green: {
        name: "KIZA Emerald",
        bgHex: "04110B",
        cardHex: "0B2419",
        accentHex: "10B981",
        accent2Hex: "34D399",
        textHex: "ECFDF5",
        mutedHex: "94A3B8",
        borderHex: "1F4D3A",
        docxAccent: "059669",
        docxTint: "ECFDF5",
        isDark: true
    },
    light: {
        name: "Clean Light",
        bgHex: "FFFFFF",
        cardHex: "F1F5F9",
        accentHex: "059669",
        accent2Hex: "10B981",
        textHex: "0F172A",
        mutedHex: "475569",
        borderHex: "CBD5E1",
        docxAccent: "047857",
        docxTint: "F0FDF4",
        isDark: false
    },
    black: {
        name: "Midnight Obsidian",
        bgHex: "07080C",
        cardHex: "141720",
        accentHex: "E2E8F0",
        accent2Hex: "94A3B8",
        textHex: "F8FAFC",
        mutedHex: "94A3B8",
        borderHex: "334155",
        docxAccent: "1E293B",
        docxTint: "F1F5F9",
        isDark: true
    },
    cyber_dark: {
        name: "Cyber Dark",
        bgHex: "050B16",
        cardHex: "0E1B30",
        accentHex: "0EA5E9",
        accent2Hex: "38BDF8",
        textHex: "F0F9FF",
        mutedHex: "94A3B8",
        borderHex: "1E3A5F",
        docxAccent: "0284C7",
        docxTint: "F0F9FF",
        isDark: true
    },
    movie_theater: {
        name: "Cinema Velvet",
        bgHex: "14070B",
        cardHex: "260E16",
        accentHex: "E11D48",
        accent2Hex: "F59E0B",
        textHex: "FFF1F2",
        mutedHex: "FDA4AF",
        borderHex: "6B1D30",
        docxAccent: "BE123C",
        docxTint: "FFF1F2",
        isDark: true
    },
    gold: {
        name: "Solar Gold",
        bgHex: "120C04",
        cardHex: "241908",
        accentHex: "F59E0B",
        accent2Hex: "FBBF24",
        textHex: "FFFBEB",
        mutedHex: "D6C6A5",
        borderHex: "594014",
        docxAccent: "B45309",
        docxTint: "FFFBEB",
        isDark: true
    },
    blue: {
        name: "Ocean Navy",
        bgHex: "071324",
        cardHex: "0F2340",
        accentHex: "3B82F6",
        accent2Hex: "60A5FA",
        textHex: "EFF6FF",
        mutedHex: "93C5FD",
        borderHex: "1E40AF",
        docxAccent: "1D4ED8",
        docxTint: "EFF6FF",
        isDark: true
    },
    purple: {
        name: "Cyber Violet",
        bgHex: "0E061B",
        cardHex: "1E0F38",
        accentHex: "A855F7",
        accent2Hex: "C084FC",
        textHex: "FAF5FF",
        mutedHex: "C4B5FD",
        borderHex: "4C1D95",
        docxAccent: "7E22CE",
        docxTint: "FAF5FF",
        isDark: true
    },
    red: {
        name: "Crimson Pulse",
        bgHex: "160708",
        cardHex: "2A0E11",
        accentHex: "EF4444",
        accent2Hex: "F87171",
        textHex: "FEF2F2",
        mutedHex: "FCA5A5",
        borderHex: "7F1D1D",
        docxAccent: "B91C1C",
        docxTint: "FEF2F2",
        isDark: true
    }
};

function _hexToRgb(hex) {
    const h = String(hex || "10B981").replace("#", "");
    return [
        parseInt(h.slice(0, 2), 16) || 0,
        parseInt(h.slice(2, 4), 16) || 0,
        parseInt(h.slice(4, 6), 16) || 0
    ];
}

function _sanitizeFilename(name, ext) {
    const base = String(name || "KIZA_Document")
        .replace(/[^a-zA-Z0-9_\-\s]/g, "")
        .trim()
        .replace(/\s+/g, "_")
        .slice(0, 48) || "KIZA_Document";
    return `${base}.${ext}`;
}

function _stripMarkdownNoise(line) {
    return String(line || "")
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/__(.*?)__/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .trim();
}

function _studioToast(title, msg, isErr = false) {
    if (typeof showNotification === "function") {
        showNotification(title, msg, isErr, { force: true });
    }
}

function _triggerBlobDownload(blob, filename) {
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
// 1. UNIVERSAL STRUCTURED DOCUMENT PARSER (MATCHES SERVER.PY v13.0)
// ==========================================================
function parseKizaDocumentMarkup(rawText) {
    const text = String(rawText || "").replace(/\r\n/g, "\n");
    const hdrMatch = text.match(/\[GENERATE_FILE:([^:\]]+):([^:\]]+):?([^\]]*)\]/i);

    let ext = (hdrMatch ? hdrMatch[1] : "pdf").trim().toLowerCase();
    if (ext === "doc") ext = "docx";
    if (ext === "xls") ext = "xlsx";
    if (ext === "ppt") ext = "pptx";

    const topic = (hdrMatch ? hdrMatch[2] : "KIZA Document").trim();
    const rawTheme = (hdrMatch && hdrMatch[3] ? hdrMatch[3] : (ext === "docx" ? "light" : "green")).trim().toLowerCase();
    const themeKey = KIZA_DOC_THEMES[rawTheme] ? rawTheme : (ext === "docx" ? "light" : "green");
    const theme = KIZA_DOC_THEMES[themeKey];

    // Remove wrapper code fences if LLM wrapped the payload
    const body = text
        .replace(/\[GENERATE_FILE:[^\]]+\]/gi, "")
        .replace(/```[a-z]*\n?/gi, "")
        .replace(/```/g, "");

    const doc = {
        ext,
        topic,
        themeKey,
        theme,
        title: topic,
        subtitle: "Compiled by KIZA v13.0 Emerald Edition",
        kpis: [],        // { label, value, context }
        charts: [],      // { label, value }
        sections: [],    // PDF PAGEs or DOCX SECTIONs: { heading, paragraphs[], bullets[], callout, imageQuery }
        slides: [],      // PPTX SLIDEs: { title, bullets[], statValue, statLabel, notes, imageQuery }
        sheets: [],      // XLSX SHEETs: { name, headers[], rows[][] }
        tableHeaders: [],
        tableRows: []
    };

    let curSection = null;
    let curSlide = null;
    let curSheet = null;

    const ensureSection = (heading = "Overview") => {
        if (!curSection) {
            curSection = { heading, paragraphs: [], bullets: [], callout: "", imageQuery: "" };
            doc.sections.push(curSection);
        }
        return curSection;
    };

    const ensureSheet = (name = "Primary_Data") => {
        if (!curSheet) {
            curSheet = { name, headers: [], rows: [] };
            doc.sheets.push(curSheet);
        }
        return curSheet;
    };

    const lines = body.split("\n");
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        if (/^AI_INTRO\s*:/i.test(line)) continue;

        let m;
        if ((m = line.match(/^TITLE\s*:\s*(.+)$/i))) {
            doc.title = _stripMarkdownNoise(m[1]);
            continue;
        }
        if ((m = line.match(/^SUBTITLE\s*:\s*(.+)$/i))) {
            doc.subtitle = _stripMarkdownNoise(m[1]);
            continue;
        }
        if ((m = line.match(/^KPI\s*:\s*(.+)$/i))) {
            const p = m[1].split("|").map((s) => _stripMarkdownNoise(s));
            doc.kpis.push({ label: p[0] || "Metric", value: p[1] || "-", context: p[2] || "" });
            continue;
        }
        if ((m = line.match(/^CHART\s*:\s*(.+)$/i))) {
            const p = m[1].split("|").map((s) => _stripMarkdownNoise(s));
            const num = parseFloat(String(p[1] || "0").replace(/[^0-9.\-]/g, "")) || 0;
            doc.charts.push({ label: p[0] || "Metric", value: Math.max(0, Math.min(100, num)) });
            continue;
        }
        if ((m = line.match(/^PAGE\s*\d*\s*:\s*(.+)$/i)) || (m = line.match(/^SECTION\s*:\s*(.+)$/i)) || (m = line.match(/^#{1,3}\s+(.+)$/))) {
            curSection = { heading: _stripMarkdownNoise(m[1]), paragraphs: [], bullets: [], callout: "", imageQuery: "" };
            doc.sections.push(curSection);
            continue;
        }
        if ((m = line.match(/^SLIDE\s*\d*\s*:\s*(.+)$/i))) {
            curSlide = { title: _stripMarkdownNoise(m[1]), bullets: [], statValue: "", statLabel: "", notes: "", imageQuery: "" };
            doc.slides.push(curSlide);
            continue;
        }
        if ((m = line.match(/^SHEET\s*:\s*(.+)$/i))) {
            const safeName = _stripMarkdownNoise(m[1]).replace(/[:\\/?*\[\]]/g, "_").slice(0, 31) || `Sheet_${doc.sheets.length + 1}`;
            curSheet = { name: safeName, headers: [], rows: [] };
            doc.sheets.push(curSheet);
            continue;
        }
        if ((m = line.match(/^IMAGE_QUERY\s*:\s*(.+)$/i))) {
            const q = _stripMarkdownNoise(m[1]);
            if (curSlide) curSlide.imageQuery = q;
            else if (curSection) curSection.imageQuery = q;
            continue;
        }
        if ((m = line.match(/^STAT\s*:\s*(.+)$/i))) {
            const p = m[1].split("|").map((s) => _stripMarkdownNoise(s));
            if (curSlide) {
                curSlide.statValue = p[0] || "";
                curSlide.statLabel = p[1] || "";
            }
            continue;
        }
        if ((m = line.match(/^NOTES\s*:\s*(.+)$/i))) {
            if (curSlide) curSlide.notes = _stripMarkdownNoise(m[1]);
            continue;
        }
        if ((m = line.match(/^CALLOUT\s*:\s*(.+)$/i))) {
            ensureSection().callout = _stripMarkdownNoise(m[1]);
            continue;
        }
        if ((m = line.match(/^TABLE_HEADER\s*:\s*(.+)$/i))) {
            const cols = m[1].split("|").map((s) => _stripMarkdownNoise(s)).filter(Boolean);
            if (ext === "xlsx") ensureSheet().headers = cols;
            else doc.tableHeaders = cols;
            continue;
        }
        if ((m = line.match(/^TABLE_ROW\s*:\s*(.+)$/i))) {
            const cols = m[1].split("|").map((s) => _stripMarkdownNoise(s));
            if (ext === "xlsx") ensureSheet().rows.push(cols);
            else doc.tableRows.push(cols);
            continue;
        }
        if (/^[-•*]\s+/.test(line)) {
            const bulletText = _stripMarkdownNoise(line.replace(/^[-•*]\s+/, ""));
            if (ext === "pptx" && curSlide) curSlide.bullets.push(bulletText);
            else ensureSection().bullets.push(bulletText);
            continue;
        }

        // Standard prose fallback
        const cleanPara = _stripMarkdownNoise(line);
        if (ext === "pptx") {
            if (!curSlide) {
                curSlide = { title: doc.title, bullets: [], statValue: "", statLabel: "", notes: "", imageQuery: "" };
                doc.slides.push(curSlide);
            }
            curSlide.bullets.push(cleanPara);
        } else {
            ensureSection().paragraphs.push(cleanPara);
        }
    }

    return doc;
}

// ==========================================================
// 2. PDF EXPORTER (jsPDF — MULTI-PAGE THEMED DOSSIER + KPI + CHARTS + TABLE)
// ==========================================================
function exportParsedToPDF(doc) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        _studioToast("PDF Library Loading", "jsPDF is still initializing. Try again in 2 seconds.", true);
        return false;
    }
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 42;
    const contentW = pageW - margin * 2;
    const t = doc.theme;

    const bgRgb = _hexToRgb(t.bgHex);
    const cardRgb = _hexToRgb(t.cardHex);
    const accRgb = _hexToRgb(t.accentHex);
    const acc2Rgb = _hexToRgb(t.accent2Hex);
    const txtRgb = _hexToRgb(t.textHex);
    const mutedRgb = _hexToRgb(t.mutedHex);
    const borderRgb = _hexToRgb(t.borderHex);

    const paintPageBg = () => {
        pdf.setFillColor(...bgRgb);
        pdf.rect(0, 0, pageW, pageH, "F");
        // Top accent bar
        pdf.setFillColor(...accRgb);
        pdf.rect(0, 0, pageW, 6, "F");
    };

    let y = 52;
    const ensureSpace = (needed) => {
        if (y + needed > pageH - 52) {
            pdf.addPage();
            paintPageBg();
            y = 48;
        }
    };

    paintPageBg();

    // Title Banner Card
    pdf.setFillColor(...cardRgb);
    pdf.setDrawColor(...borderRgb);
    pdf.roundedRect(margin, y - 14, contentW, 86, 10, 10, "FD");
    pdf.setTextColor(...acc2Rgb);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.text(`KIZA v13.0 • ${t.name.toUpperCase()} DOSSIER`, margin + 16, y + 4);

    pdf.setTextColor(...txtRgb);
    pdf.setFontSize(20);
    const titleLines = pdf.splitTextToSize(doc.title, contentW - 32);
    pdf.text(titleLines.slice(0, 2), margin + 16, y + 28);

    pdf.setTextColor(...mutedRgb);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10.5);
    pdf.text(pdf.splitTextToSize(doc.subtitle, contentW - 32)[0] || "", margin + 16, y + 58);
    y += 92;

    // KPI Cards Row
    if (doc.kpis.length) {
        const kpis = doc.kpis.slice(0, 3);
        const gap = 10;
        const cardW = (contentW - gap * (kpis.length - 1)) / kpis.length;
        ensureSpace(78);
        kpis.forEach((k, idx) => {
            const x = margin + idx * (cardW + gap);
            pdf.setFillColor(...cardRgb);
            pdf.setDrawColor(...accRgb);
            pdf.roundedRect(x, y, cardW, 66, 8, 8, "FD");
            pdf.setTextColor(...mutedRgb);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(8.5);
            pdf.text(String(k.label).slice(0, 26), x + 10, y + 17);
            pdf.setTextColor(...acc2Rgb);
            pdf.setFontSize(16);
            pdf.text(String(k.value).slice(0, 18), x + 10, y + 39);
            pdf.setTextColor(...txtRgb);
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(8.5);
            pdf.text(String(k.context).slice(0, 30), x + 10, y + 55);
        });
        y += 82;
    }

    // Sections / Pages
    doc.sections.forEach((sec, idx) => {
        if (idx > 0 && y > pageH - 180) {
            pdf.addPage();
            paintPageBg();
            y = 48;
        }
        ensureSpace(44);
        pdf.setTextColor(...acc2Rgb);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(14);
        pdf.text(`${idx + 1}. ${sec.heading}`, margin, y);
        pdf.setDrawColor(...borderRgb);
        pdf.line(margin, y + 5, margin + contentW, y + 5);
        y += 22;

        pdf.setTextColor(...txtRgb);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10.5);
        sec.paragraphs.forEach((p) => {
            const wrapped = pdf.splitTextToSize(p, contentW);
            ensureSpace(wrapped.length * 14 + 8);
            pdf.text(wrapped, margin, y);
            y += wrapped.length * 14 + 8;
        });

        sec.bullets.forEach((b) => {
            const wrapped = pdf.splitTextToSize(`•  ${b}`, contentW - 14);
            ensureSpace(wrapped.length * 14 + 4);
            pdf.text(wrapped, margin + 10, y);
            y += wrapped.length * 14 + 5;
        });

        if (sec.callout) {
            const cLines = pdf.splitTextToSize(`Insight: ${sec.callout}`, contentW - 28);
            const boxH = cLines.length * 13.5 + 18;
            ensureSpace(boxH + 10);
            pdf.setFillColor(...cardRgb);
            pdf.setDrawColor(...accRgb);
            pdf.roundedRect(margin, y, contentW, boxH, 7, 7, "FD");
            pdf.setFillColor(...accRgb);
            pdf.rect(margin, y, 4, boxH, "F");
            pdf.setTextColor(...acc2Rgb);
            pdf.setFont("helvetica", "bold");
            pdf.setFontSize(9.5);
            pdf.text(cLines, margin + 14, y + 16);
            y += boxH + 12;
        }
        y += 6;
    });

    // Horizontal Bar Chart
    if (doc.charts.length) {
        ensureSpace(34 + doc.charts.length * 26);
        pdf.setTextColor(...acc2Rgb);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(13);
        pdf.text("Key Metrics Overview", margin, y);
        y += 18;
        const barMaxW = contentW - 170;
        doc.charts.forEach((ch) => {
            ensureSpace(24);
            pdf.setTextColor(...txtRgb);
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(9.5);
            pdf.text(String(ch.label).slice(0, 26), margin, y + 10);
            pdf.setFillColor(...cardRgb);
            pdf.roundedRect(margin + 130, y, barMaxW, 12, 4, 4, "F");
            const fillW = Math.max(6, (ch.value / 100) * barMaxW);
            pdf.setFillColor(...accRgb);
            pdf.roundedRect(margin + 130, y, fillW, 12, 4, 4, "F");
            pdf.setTextColor(...acc2Rgb);
            pdf.setFont("helvetica", "bold");
            pdf.text(`${ch.value}%`, margin + 136 + barMaxW, y + 10);
            y += 22;
        });
        y += 10;
    }

    // Structured Table
    if (doc.tableHeaders.length) {
        const colCount = doc.tableHeaders.length;
        const colW = contentW / colCount;
        ensureSpace(48);
        pdf.setFillColor(...accRgb);
        pdf.rect(margin, y, contentW, 22, "F");
        pdf.setTextColor(4, 17, 11);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9);
        doc.tableHeaders.forEach((h, i) => {
            pdf.text(String(h).slice(0, 24), margin + i * colW + 6, y + 14);
        });
        y += 22;

        doc.tableRows.forEach((row, rIdx) => {
            ensureSpace(22);
            if (rIdx % 2 === 0) {
                pdf.setFillColor(...cardRgb);
                pdf.rect(margin, y, contentW, 20, "F");
            }
            pdf.setDrawColor(...borderRgb);
            pdf.rect(margin, y, contentW, 20, "S");
            pdf.setTextColor(...txtRgb);
            pdf.setFont("helvetica", "normal");
            pdf.setFontSize(8.8);
            for (let i = 0; i < colCount; i++) {
                pdf.text(String(row[i] || "").slice(0, 26), margin + i * colW + 6, y + 13);
            }
            y += 20;
        });
    }

    // Footer Page Numbers
    const totalPages = pdf.internal.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
        pdf.setPage(p);
        pdf.setTextColor(...mutedRgb);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8.5);
        pdf.text(`KIZA v13.0 • ${doc.title.slice(0, 48)}`, margin, pageH - 20);
        pdf.text(`Page ${p} of ${totalPages}`, pageW - margin - 52, pageH - 20);
    }

    const fname = _sanitizeFilename(doc.title, "pdf");
    pdf.save(fname);
    _studioToast("PDF Exported", `Downloaded ${fname}`);
    return true;
}

// ==========================================================
// 3. NATIVE MICROSOFT WORD (.DOCX) EXPORTER (ZERO-DEPENDENCY OOXML ZIP)
// ==========================================================
function _xmlEsc(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

const _CRC32_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        tbl[i] = c >>> 0;
    }
    return tbl;
})();

function _crc32(u8) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) crc = _CRC32_TABLE[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

function _buildZipStoreBlob(fileMap, mimeType) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const [name, content] of Object.entries(fileMap)) {
        const nameBytes = enc.encode(name);
        const dataBytes = (content instanceof Uint8Array) ? content : enc.encode(String(content));
        const crc = _crc32(dataBytes);

        const lh = new ArrayBuffer(30 + nameBytes.length);
        const lv = new DataView(lh);
        lv.setUint32(0, 0x04034B50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0, true);
        lv.setUint16(8, 0, true); // Store
        lv.setUint16(10, 0, true);
        lv.setUint16(12, 0, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, dataBytes.length, true);
        lv.setUint32(22, dataBytes.length, true);
        lv.setUint16(26, nameBytes.length, true);
        lv.setUint16(28, 0, true);
        new Uint8Array(lh, 30).set(nameBytes);

        localParts.push(new Uint8Array(lh), dataBytes);

        const ch = new ArrayBuffer(46 + nameBytes.length);
        const cv = new DataView(ch);
        cv.setUint32(0, 0x02014B50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, 0, true);
        cv.setUint16(14, 0, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, dataBytes.length, true);
        cv.setUint32(24, dataBytes.length, true);
        cv.setUint16(28, nameBytes.length, true);
        cv.setUint16(30, 0, true);
        cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true);
        cv.setUint16(36, 0, true);
        cv.setUint32(38, 0, true);
        cv.setUint32(42, offset, true);
        new Uint8Array(ch, 46).set(nameBytes);

        centralParts.push(new Uint8Array(ch));
        offset += lh.byteLength + dataBytes.length;
    }

    const centralSize = centralParts.reduce((s, a) => s + a.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, centralParts.length, true);
    ev.setUint16(10, centralParts.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: mimeType });
}

function exportParsedToDOCX(doc) {
    const accent = doc.theme.docxAccent || "059669";
    const tint = doc.theme.docxTint || "ECFDF5";
    const bodyXml = [];

    const pXml = (text, opts = {}) => {
        const color = opts.color ? `<w:color w:val="${opts.color}"/>` : "";
        const sz = opts.size ? `<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>` : `<w:sz w:val="22"/><w:szCs w:val="22"/>`;
        const bold = opts.bold ? "<w:b/>" : "";
        const italic = opts.italic ? "<w:i/>" : "";
        const shd = opts.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.fill}"/>` : "";
        const ind = opts.indent ? `<w:ind w:left="${opts.indent}"/>` : "";
        const spacing = `<w:spacing w:before="${opts.before ?? 60}" w:after="${opts.after ?? 120}"/>`;
        return `<w:p><w:pPr>${spacing}${shd}${ind}</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>${bold}${italic}${color}${sz}</w:rPr><w:t xml:space="preserve">${_xmlEsc(text)}</w:t></w:r></w:p>`;
    };

    // Title & Subtitle
    bodyXml.push(pXml(doc.title, { size: 44, bold: true, color: accent, before: 40, after: 80 }));
    bodyXml.push(pXml(doc.subtitle, { size: 22, italic: true, color: "475569", before: 0, after: 220 }));

    // Sections
    doc.sections.forEach((sec) => {
        bodyXml.push(pXml(sec.heading, { size: 30, bold: true, color: accent, before: 220, after: 100 }));
        sec.paragraphs.forEach((p) => bodyXml.push(pXml(p, { size: 22, color: "0F172A" })));
        sec.bullets.forEach((b) => bodyXml.push(pXml(`•  ${b}`, { size: 22, color: "1E293B", indent: 360, after: 70 })));
        if (sec.callout) {
            bodyXml.push(pXml(`Key Takeaway: ${sec.callout}`, { size: 21, bold: true, color: accent, fill: tint, indent: 180, before: 120, after: 160 }));
        }
    });

    // Optional Word Table
    if (doc.tableHeaders.length) {
        const makeRow = (cells, isHeader = false) => {
            const tds = cells.map((cell) => {
                const tcPr = `<w:tcPr>${isHeader ? `<w:shd w:val="clear" w:color="auto" w:fill="${accent}"/>` : ""}<w:tcMar><w:top w:w="90" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar></w:tcPr>`;
                const txt = pXml(cell, { size: 20, bold: isHeader, color: isHeader ? "FFFFFF" : "0F172A", before: 20, after: 20 });
                return `<w:tc>${tcPr}${txt}</w:tc>`;
            }).join("");
            return `<w:tr>${tds}</w:tr>`;
        };
        const tblBorders = `<w:tblBorders><w:top w:val="single" w:sz="6" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="6" w:color="CBD5E1"/><w:left w:val="single" w:sz="6" w:color="CBD5E1"/><w:right w:val="single" w:sz="6" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/></w:tblBorders>`;
        const rowsXml = [makeRow(doc.tableHeaders, true), ...doc.tableRows.map((r) => makeRow(r, false))].join("");
        bodyXml.push(`<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>${tblBorders}</w:tblPr>${rowsXml}</w:tbl>`);
    }

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

    const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyXml.join("\n")}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>
  </w:body>
</w:document>`;

    const blob = _buildZipStoreBlob(
        {
            "[Content_Types].xml": contentTypes,
            "_rels/.rels": rels,
            "word/document.xml": documentXml
        },
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    const fname = _sanitizeFilename(doc.title, "docx");
    _triggerBlobDownload(blob, fname);
    _studioToast("Word Document Exported", `Downloaded native ${fname}`);
    return true;
}

// ==========================================================
// 4. WIDESCREEN POWERPOINT (.PPTX) EXPORTER (PptxGenJS 16:9)
// ==========================================================
async function exportParsedToPPTX(doc) {
    if (typeof window.PptxGenJS === "undefined") {
        _studioToast("PPTX Library Loading", "PptxGenJS is still loading. Try again in 2 seconds.", true);
        return false;
    }
    const pptx = new window.PptxGenJS();
    pptx.layout = "LAYOUT_WIDE";
    pptx.title = doc.title;
    pptx.author = "KIZA v13.0 Emerald Edition";
    const t = doc.theme;

    // Cover Slide
    const cover = pptx.addSlide();
    cover.background = { color: t.bgHex };
    cover.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 0.16, fill: { color: t.accentHex } });
    cover.addShape(pptx.ShapeType.roundRect, {
        x: 0.8, y: 1.5, w: 11.73, h: 4.3,
        fill: { color: t.cardHex }, line: { color: t.accentHex, width: 1.5 }, rectRadius: 0.18
    });
    cover.addText(`KIZA v13.0 • ${t.name.toUpperCase()}`, {
        x: 1.2, y: 1.85, w: 10.9, h: 0.4, fontSize: 12, bold: true, color: t.accent2Hex, fontFace: "Calibri"
    });
    cover.addText(doc.title, {
        x: 1.2, y: 2.35, w: 10.9, h: 1.5, fontSize: 34, bold: true, color: t.textHex, fontFace: "Calibri"
    });
    cover.addText(doc.subtitle, {
        x: 1.2, y: 4.05, w: 10.9, h: 1.0, fontSize: 17, color: t.mutedHex, fontFace: "Calibri"
    });

    // Content Slides (fallback to sections if SLIDE tags weren't present)
    const slidesSource = doc.slides.length
        ? doc.slides
        : doc.sections.map((s) => ({ title: s.heading, bullets: [...s.paragraphs, ...s.bullets], statValue: "", statLabel: "", notes: s.callout || "" }));

    slidesSource.forEach((sl, idx) => {
        const slide = pptx.addSlide();
        slide.background = { color: t.bgHex };
        slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: t.accentHex } });
        slide.addText(sl.title || `Slide ${idx + 1}`, {
            x: 0.65, y: 0.45, w: 10.5, h: 0.7, fontSize: 26, bold: true, color: t.accent2Hex, fontFace: "Calibri"
        });
        slide.addText(`${idx + 1} / ${slidesSource.length}`, {
            x: 11.4, y: 0.52, w: 1.3, h: 0.45, fontSize: 12, bold: true, align: "right", color: t.mutedHex, fontFace: "Calibri"
        });

        const hasStat = Boolean(sl.statValue);
        const bulletW = hasStat ? 7.8 : 11.9;
        const bulletItems = (sl.bullets || []).slice(0, 6).map((b) => ({
            text: b,
            options: { bullet: { indent: 18 }, breakLine: true, paraSpaceAfter: 10 }
        }));

        if (bulletItems.length) {
            slide.addText(bulletItems, {
                x: 0.7, y: 1.45, w: bulletW, h: 5.1,
                fontSize: 16.5, color: t.textHex, valign: "top", fontFace: "Calibri"
            });
        }

        if (hasStat) {
            slide.addShape(pptx.ShapeType.roundRect, {
                x: 8.85, y: 1.65, w: 3.85, h: 3.5,
                fill: { color: t.cardHex }, line: { color: t.accentHex, width: 1.5 }, rectRadius: 0.18
            });
            slide.addText(sl.statValue, {
                x: 9.05, y: 2.2, w: 3.45, h: 1.2,
                fontSize: 36, bold: true, align: "center", color: t.accent2Hex, fontFace: "Calibri"
            });
            slide.addText(sl.statLabel || "Key Metric", {
                x: 9.05, y: 3.55, w: 3.45, h: 1.1,
                fontSize: 14, align: "center", color: t.mutedHex, fontFace: "Calibri"
            });
        }

        if (sl.notes) {
            slide.addNotes(sl.notes);
        }
    });

    const fname = _sanitizeFilename(doc.title, "pptx");
    await pptx.writeFile({ fileName: fname });
    _studioToast("Presentation Exported", `Downloaded ${fname}`);
    return true;
}

// ==========================================================
// 5. MULTI-SHEET FORMULA EXCEL (.XLSX) & CSV EXPORTERS (SheetJS)
// ==========================================================
function _parseCellValueForSheet(rawVal) {
    const s = String(rawVal ?? "").trim();
    if (!s) return "";
    if (s.startsWith("=")) return { t: "n", f: s.slice(1) };
    // Convert plain numeric strings (including commas like 48,000) into true numbers for SUM/AVERAGE
    const cleanedNum = s.replace(/,/g, "");
    if (/^-?\d+(\.\d+)?$/.test(cleanedNum)) return Number(cleanedNum);
    return s;
}

function exportParsedToXLSX(doc) {
    if (!window.XLSX) {
        _studioToast("Excel Library Loading", "SheetJS is still loading. Try again in 2 seconds.", true);
        return false;
    }
    const wb = window.XLSX.utils.book_new();
    const sheets = doc.sheets.length
        ? doc.sheets
        : [{ name: "Data", headers: doc.tableHeaders, rows: doc.tableRows }];

    sheets.forEach((sh, idx) => {
        const aoa = [];
        if (sh.headers && sh.headers.length) aoa.push(sh.headers);
        (sh.rows || []).forEach((r) => aoa.push(r.map(_parseCellValueForSheet)));
        if (!aoa.length) aoa.push([doc.title]);

        const ws = window.XLSX.utils.aoa_to_sheet(aoa);
        // Auto-fit column widths
        const maxCols = Math.max(...aoa.map((r) => r.length));
        const colWidths = [];
        for (let c = 0; c < maxCols; c++) {
            let maxLen = 12;
            for (const row of aoa) {
                const cell = row[c];
                const txt = (cell && typeof cell === "object" && cell.f) ? `=${cell.f}` : String(cell ?? "");
                maxLen = Math.max(maxLen, Math.min(36, txt.length + 3));
            }
            colWidths.push({ wch: maxLen });
        }
        ws["!cols"] = colWidths;

        const tabName = (sh.name || `Sheet_${idx + 1}`).replace(/[:\\/?*\[\]]/g, "_").slice(0, 31);
        window.XLSX.utils.book_append_sheet(wb, ws, tabName);
    });

    const fname = _sanitizeFilename(doc.title, "xlsx");
    window.XLSX.writeFile(wb, fname);
    _studioToast("Excel Workbook Exported", `Downloaded ${fname} with live formulas`);
    return true;
}

function exportParsedToCSV(doc) {
    const escCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [];
    if (doc.tableHeaders.length) rows.push(doc.tableHeaders.map(escCsv).join(","));
    doc.tableRows.forEach((r) => rows.push(r.map(escCsv).join(",")));
    if (!rows.length && doc.sheets.length) {
        const s0 = doc.sheets[0];
        if (s0.headers.length) rows.push(s0.headers.map(escCsv).join(","));
        s0.rows.forEach((r) => rows.push(r.map(escCsv).join(",")));
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const fname = _sanitizeFilename(doc.title, "csv");
    _triggerBlobDownload(blob, fname);
    _studioToast("CSV Exported", `Downloaded ${fname}`);
    return true;
}

// ==========================================================
// 6. MAIN ENTRYPOINT CALLED BY APP.JS v13.0 INLINE CARDS
// ==========================================================
async function exportKizaGeneratedFile(rawAssistantText, overrideExt = null) {
    try {
        const parsed = parseKizaDocumentMarkup(rawAssistantText);
        const targetExt = (overrideExt || parsed.ext || "pdf").toLowerCase();

        if (targetExt === "pdf") return exportParsedToPDF(parsed);
        if (targetExt === "docx" || targetExt === "doc") return exportParsedToDOCX(parsed);
        if (targetExt === "pptx" || targetExt === "ppt") return await exportParsedToPPTX(parsed);
        if (targetExt === "xlsx" || targetExt === "xls") return exportParsedToXLSX(parsed);
        if (targetExt === "csv") return exportParsedToCSV(parsed);

        // Plain text fallback
        const blob = new Blob([String(rawAssistantText || "")], { type: "text/plain;charset=utf-8;" });
        _triggerBlobDownload(blob, _sanitizeFilename(parsed.title, "txt"));
        return true;
    } catch (err) {
        console.error("[KIZA Studio Export Error]", err);
        _studioToast("Export Failed", err.message || "Could not build document.", true);
        return false;
    }
}

window.parseKizaDocumentMarkup = parseKizaDocumentMarkup;
window.exportKizaGeneratedFile = exportKizaGeneratedFile;
