// Detect section page ranges from a PDF WITHOUT parsing content.
// 1) PDF bookmarks/outline (most reliable)
// 2) Fallback: text extraction — a heading like "Chapter 3", "Unit 2",
//    "Lesson 4" or "1. Title" in the first lines of a page starts a section.
// Returns [{ title, pageStart, pageEnd }] (1-based, non-overlapping).
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

const HEADING = /^(chapter|unit|part|module|lesson|section)\s+([0-9ivxlc]+)\b.*$/i;
const NUMBERED = /^(\d{1,2})[.)]\s+[A-Z][^.]{2,80}$/;

function toRanges(starts, numPages) {
  const sorted = starts
    .filter((s) => s.page >= 1 && s.page <= numPages)
    .sort((a, b) => a.page - b.page)
    .filter((s, i, arr) => i === 0 || s.page !== arr[i - 1].page); // one section per start page
  if (!sorted.length) return [];
  if (sorted[0].page > 1) sorted.unshift({ title: "Introduction", page: 1 });
  return sorted.map((s, i) => ({
    title: s.title.trim().slice(0, 120) || `Section ${i + 1}`,
    pageStart: s.page,
    pageEnd: i + 1 < sorted.length ? Math.max(s.page, sorted[i + 1].page - 1) : numPages,
  }));
}

async function fromOutline(pdf) {
  const outline = await pdf.getOutline().catch(() => null);
  if (!outline?.length) return [];
  const starts = [];
  for (const item of outline) { // top level only = chapters
    try {
      let dest = item.dest;
      if (typeof dest === "string") dest = await pdf.getDestination(dest);
      if (!Array.isArray(dest) || !dest[0]) continue;
      const idx = await pdf.getPageIndex(dest[0]);
      starts.push({ title: item.title || "", page: idx + 1 });
    } catch { /* skip unresolved bookmark */ }
  }
  return starts;
}

async function fromText(pdf) {
  const starts = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    // group text items into lines by y position, top of page first
    const lines = new Map();
    for (const it of tc.items) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5]);
      lines.set(y, (lines.get(y) || "") + it.str);
    }
    const top = [...lines.entries()].sort((a, b) => b[0] - a[0]).slice(0, 4).map(([, t]) => t.replace(/\s+/g, " ").trim());
    const hit = top.find((l) => HEADING.test(l) || NUMBERED.test(l));
    if (hit) starts.push({ title: hit, page: p });
  }
  return starts;
}

export async function detectSections(buffer) {
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, disableFontFace: true, verbosity: 0 }).promise;
  let source = "outline";
  let starts = await fromOutline(pdf);
  if (starts.length < 2) { source = "text"; starts = await fromText(pdf); }
  const sections = toRanges(starts, pdf.numPages);
  return { sections: sections.length >= 2 ? sections : [], source, numPages: pdf.numPages };
}
