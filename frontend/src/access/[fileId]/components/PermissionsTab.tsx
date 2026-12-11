"use client";
import { useUrlState } from "@/components/teacher/useUrlState";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Loader2, School, Wand2, Merge, X, FolderInput, Search, Check } from "lucide-react";
import api from "@/lib/axios/api";
import Link from "next/link";
import { SectionStatus } from "./SectionStatus";
import { useConfirm } from "@/components/teacher/ConfirmDialog";
import { useServerPage } from "@/components/ui/Pager";
import { PermissionsMatrix } from "./PermissionsMatrix";
import { buildGraph, createSection, deleteSection, importSections, mergeSections, reparseSection } from "../services";
import Dropdown from "@/components/ui/Dropdown";
import type { GrantByEmail, Section } from "../types";

export function PermissionsTab({
  fileId, assignedTo, sections, grantByEmail, reload, setError,
}: {
  fileId: string;
  assignedTo: string[];
  sections: Section[];
  grantByEmail: GrantByEmail;
  reload: () => Promise<void>;
  setError: (e: string | null) => void;
}) {
  const [confirm, confirmDialog] = useConfirm();
  const [nsTitle, setNsTitle] = useState("");
  const [nsStart, setNsStart] = useState("");
  const [nsEnd, setNsEnd] = useState("");
  const [savingSection, setSavingSection] = useState(false);

  // Class-wise access: which classroom studies which section
  type Cls = { _id: string; name: string; sections: { sectionId: string; mode: string }[] };
  const [classes, setClasses] = useState<Cls[] | null>(null);
  const [allClassrooms, setAllClassrooms] = useState<{ _id: string; name: string }[]>([]);
  const [unassignedTarget, setUnassignedTarget] = useState("");
  // Keep typed page numbers inside 1..totalPages.
  const clampPage = (v: string) => {
    if (v === "") return "";
    let n = Math.floor(Number(v));
    if (!Number.isFinite(n) || n < 1) n = 1;
    if (totalPages && n > totalPages) n = totalPages;
    return String(n);
  };
  const [totalPages, setTotalPages] = useState<number | null>(null);
  const [newFor, setNewFor] = useState<Set<string>>(new Set());
  const [tab, setTab] = useUrlState<string>("class", ""); // active classroom id
  // Auto-select the first classroom once classes load (no "All sections" tab)
  useEffect(() => {
    if (!classes || classes.length === 0) return;
    if (!tab || tab === "all" || !classes.some((c) => c._id === tab)) {
      setTab(classes[0]._id);
    }
  }, [classes, tab, setTab]);
  // Table rows: GET /api/teacher/docs/:id/sections?page&limit=20[&classId] — refetches when any section changes
  // refetch only when sections are added/removed/renamed/re-ranged — live parse status is merged in from `sections`
  // below, so progress polling doesn't reset the infinite list to page 1
  const sectionsKey = sections.map((x) => `${x._id}:${x.title}:${x.pageStart}-${x.pageEnd}`).join("|");
  const liveById = new Map(sections.map((x) => [x._id, x]));
  const secPage = useServerPage(async (page) => {
    if (classes && classes.length > 0 && (!tab || tab === "all")) return { items: [] as Section[] };
    const { data } = await api.get(`/api/teacher/docs/${fileId}/sections`, { params: { page, limit: 20, ...(tab && tab !== "all" ? { classId: tab } : {}) } });
    return { items: data.sections as Section[], pagination: data.pagination };
  }, [fileId, tab, sectionsKey, classes?.length]);
  const [toggling, setToggling] = useState("");
  const loadClasses = useCallback(() => api.get(`/api/teacher/docs/${fileId}`, { params: { sections: "0" } }).then((r) => {
    setTotalPages(r.data.doc?.pages || null);
    // Only classrooms this doc is assigned to (Assigned classrooms tab on the doc page).
    setClasses((r.data.classes || []) as Cls[]);
    const rms = (r.data.classrooms || []) as { _id: string; name: string }[];
    setAllClassrooms(rms);
    if (rms.length) setUnassignedTarget((prev) => prev || rms[0]._id);
  }).catch(() => setClasses([])), [fileId]);
  useEffect(() => { loadClasses(); }, [loadClasses]);
  const setFor = async (c: Cls, next: { sectionId: string; mode: string }[]) => {
    // Always PUT (even empty) so removing a section never unassigns the doc from the class.
    await api.put(`/api/teacher/docs/${fileId}/classes/${c._id}`, { sections: next });
  };
  const toggle = async (c: Cls, sid: string) => {
    const on = c.sections.some((x) => x.sectionId === sid);
    setToggling(`${c._id}:${sid}`);
    try { await setFor(c, on ? c.sections.filter((x) => x.sectionId !== sid) : [...c.sections, { sectionId: sid, mode: "assign" }]); await loadClasses(); }
    catch { setError("Couldn't update the class"); } finally { setToggling(""); }
  };

  // Set one classroom's access to one section ("" = "none" / No access while keeping it in the class).
  const setMode = async (c: Cls, sid: string, mode: string) => {
    setToggling(`${c._id}:${sid}`);
    try {
      const rest = c.sections.filter((x) => x.sectionId !== sid);
      await setFor(c, [...rest, { sectionId: sid, mode: mode || "none" }]);
      await loadClasses();
    } catch { setError("Couldn't update access"); } finally { setToggling(""); }
  };

  const [buildingGraph, setBuildingGraph] = useState(false);
  const [graphMsg, setGraphMsg] = useState<string | null>(null);
  const [globalReadBusy, setGlobalReadBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importPicked, setImportPicked] = useState<Set<string>>(new Set());
  const [importSource, setImportSource] = useState<string>("all");
  const [importSearch, setImportSearch] = useState("");
  const [importingExisting, setImportingExisting] = useState(false);

  useEffect(() => {
    setImportOpen(false);
    setImportPicked(new Set());
    setImportSource("all");
    setImportSearch("");
  }, [tab]);

  const activeClass = tab !== "all" && classes ? classes.find((x) => x._id === tab) || null : null;
  const fallbackClassroom = !activeClass && classes?.length === 0 ? allClassrooms.find((x) => x._id === unassignedTarget) || allClassrooms[0] : null;
  const importTargetClass: Cls | null = activeClass || (fallbackClassroom ? { _id: fallbackClassroom._id, name: fallbackClassroom.name, sections: [] } : null);
  const unusedForActive = (() => {
    if (!importTargetClass) return [];
    const activeIds = new Set(importTargetClass.sections.map((y) => y.sectionId));
    const coveredPages = new Set<number>();
    for (const s of sections) {
      if (!activeIds.has(s._id)) continue;
      for (let p = s.pageStart; p <= s.pageEnd; p++) coveredPages.add(p);
    }
    return sections.filter((x) => {
      if (activeIds.has(x._id)) return false;
      for (let p = x.pageStart; p <= x.pageEnd; p++) {
        if (!coveredPages.has(p)) return true;
      }
      return false;
    });
  })();

  const handleImportExisting = async () => {
    if (!importTargetClass || importPicked.size === 0) return;
    setImportingExisting(true);
    try {
      const existingIds = new Set(importTargetClass.sections.map((s) => s.sectionId));
      const toAdd = [...importPicked]
        .filter((sid) => !existingIds.has(sid))
        .map((sid) => ({ sectionId: sid, mode: "none" }));
      await setFor(importTargetClass, [...importTargetClass.sections, ...toAdd]);
      setTab(importTargetClass._id);
      await loadClasses();
      setImportOpen(false);
      setImportPicked(new Set());
    } catch {
      setError("Couldn't import sections into this class");
    } finally {
      setImportingExisting(false);
    }
  };

  const parsedSecs = sections.filter((s) => s.parseStatus === "parsed");
  const targetClasses = tab === "all" ? (classes || []) : (classes || []).filter((c) => c._id === tab);
  const globalReadOn =
    parsedSecs.length > 0 &&
    targetClasses.length > 0 &&
    targetClasses.every((c) => parsedSecs.every((s) => c.sections.find((x) => x.sectionId === s._id)?.mode === "full"));

  const toggleGlobalRead = async () => {
    if (!parsedSecs.length || !targetClasses.length) return;
    setGlobalReadBusy(true);
    const nextMode = globalReadOn ? "assign" : "full";
    try {
      const parsedIds = new Set(parsedSecs.map((s) => s._id));
      for (const c of targetClasses) {
        const keptUnparsed = c.sections.filter((x) => !parsedIds.has(x.sectionId));
        const next = [...keptUnparsed, ...parsedSecs.map((s) => ({ sectionId: s._id, mode: nextMode }))];
        await setFor(c, next);
      }
      await loadClasses();
    } catch {
      setError("Couldn't update book read permission");
    } finally {
      setGlobalReadBusy(false);
    }
  };

  async function addSection(e: React.FormEvent) {
    e.preventDefault();
    if (!nsTitle || !nsStart || !nsEnd) return;
    if (Number(nsStart) < 1 || Number(nsEnd) < Number(nsStart)) { setError("'To page' must be the same as or after 'From page'"); return; }
    if (totalPages && Number(nsEnd) > totalPages) { setError(`This PDF has only ${totalPages} pages`); return; }
    setSavingSection(true);
    try {
      const r = await createSection(fileId, { title: nsTitle, pageStart: Number(nsStart), pageEnd: Number(nsEnd), order: sections.length });
      const sid = r?.section?._id;
      const targets = tab !== "all" ? [tab] : [...newFor];
      if (sid) for (const t of targets) { const c = (classes || []).find((x) => x._id === t); if (c) await setFor(c, [...c.sections, { sectionId: sid, mode: r?.section?.parseStatus === "parsed" ? "assign" : "see" }]); }
      setNsTitle(""); setNsStart(""); setNsEnd(""); setNewFor(new Set());
      await loadClasses();
      await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Could not add section");
    } finally {
      setSavingSection(false);
    }
  }

  async function removeSection(id: string) {
    try {
      await deleteSection(fileId, id);
      await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Could not delete section");
    }
  }

  async function reparse(id: string) {
    try {
      await reparseSection(fileId, id);
      await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Could not re-parse section");
    }
  }

  // ── Selection: merge continuous unparsed sections / bulk delete ──
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [mergeTitle, setMergeTitle] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkMode, setBulkMode] = useState<string>("see");
  const [bulkParse, setBulkParse] = useState(false);
  const toggleSel = (id: string) => setSelected((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const picked = sections.filter((s) => selected.has(s._id)).sort((a, b) => a.pageStart - b.pageStart);
  const unparsedPicked = picked.filter((s) => s.parseStatus !== "parsed");

  async function onBulkApply() {
    if (!activeClass || !picked.length) return;
    if (!bulkParse && (bulkMode === "assign" || bulkMode === "full") && unparsedPicked.length > 0) {
      setError("Enable Parse to grant Chat access to unparsed sections, or choose Outline only / No access.");
      return;
    }
    setBulkBusy(true);
    try {
      if (bulkParse && unparsedPicked.length > 0) {
        for (const s of unparsedPicked) await reparseSection(fileId, s._id);
      }
      const pickedIds = new Set(picked.map((s) => s._id));
      const rest = activeClass.sections.filter((x) => !pickedIds.has(x.sectionId));
      const next = [...rest, ...picked.map((s) => ({ sectionId: s._id, mode: bulkMode || "none" }))];
      await setFor(activeClass, next);
      await loadClasses();
      if (bulkParse && unparsedPicked.length > 0) await reload();
      setSelected(new Set());
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Couldn't update selected sections");
    } finally { setBulkBusy(false); }
  }

  async function onBulkRemoveFromClass() {
    if (!activeClass || !picked.length) return;
    setBulkBusy(true);
    try {
      const pickedIds = new Set(picked.map((s) => s._id));
      const next = activeClass.sections.filter((x) => !pickedIds.has(x.sectionId));
      await setFor(activeClass, next);
      await loadClasses();
      setSelected(new Set());
    } catch {
      setError("Couldn't remove selected sections from class");
    } finally { setBulkBusy(false); }
  }
  const mergeBlock = picked.length < 2 ? "Select 2 or more sections"
    : picked.some((s) => (s.parseStatus || "unparsed") !== "unparsed") ? "Only unparsed sections can be merged"
    : picked.some((s, i) => i > 0 && s.pageStart > picked[i - 1].pageEnd + 1) ? "Sections must be continuous (no page gap)"
    : "";
  async function onMerge() {
    if (mergeBlock) return;
    setBulkBusy(true);
    try {
      await mergeSections(fileId, picked.map((s) => s._id), mergeTitle.trim() || undefined);
      setSelected(new Set()); setMergeTitle("");
      await loadClasses(); await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Couldn't merge sections");
    } finally { setBulkBusy(false); }
  }
  async function onBulkDelete() {
    if (!picked.length) return;
    const ok = await confirm({
      title: `Delete ${picked.length} section${picked.length > 1 ? "s" : ""}?`,
      message: <>{picked.map((s) => s.title).join(", ")}. Their topics are deleted and classrooms lose access. This can&apos;t be undone.</>,
      confirmLabel: "Delete", tone: "danger", icon: "delete",
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      for (const s of picked) await deleteSection(fileId, s._id);
      setSelected(new Set());
      await loadClasses(); await reload();
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Couldn't delete sections");
    } finally { setBulkBusy(false); }
  }

  const [importing, setImporting] = useState(false);
  async function onImport() {
    setImporting(true);
    try {
      await importSections(fileId);
      await reload();
      if (activeClass) {
        setImportPicked(new Set());
        setImportSource("all");
        setImportSearch("");
        setImportOpen(true);
      }
    } catch (err: unknown) {
      setError((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Couldn't import sections");
    } finally {
      setImporting(false);
    }
  }

  async function onBuildGraph() {
    setBuildingGraph(true);
    setGraphMsg(null);
    try {
      const data = await buildGraph(fileId, false);
      const st = data?.stats;
      setGraphMsg(`Graph built: ${st?.edges ?? 0} prerequisite links across ${st?.nodes ?? 0} concepts.`);
    } catch (err: unknown) {
      setGraphMsg((err as { response?: { data?: { error?: string } } })?.response?.data?.error || "Graph build failed");
    } finally {
      setBuildingGraph(false);
    }
  }

  return (
    <div className="space-y-6">
      {confirmDialog}
      {/* Sections */}
      <section className="rounded-xl border border-line bg-paper-2 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">Sections (page ranges)</h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={globalReadOn}
              onClick={toggleGlobalRead}
              disabled={globalReadBusy || !targetClasses.length || !parsedSecs.length}
              title={!targetClasses.length ? "Assign this doc to a classroom first" : globalReadOn ? "Turn off PDF reading for parsed sections (revert to Chat only)" : "Allow students to read all parsed sections inside the app"}
              className="inline-flex items-center gap-2 text-xs font-label text-char cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <span>Allow Book Read</span>
              <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${globalReadOn ? "bg-[#2f6f6a]" : "bg-line"}`}>
                <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${globalReadOn ? "translate-x-4.5" : "translate-x-1"}`} />
              </span>
              {globalReadBusy && <Loader2 size={12} className="animate-spin text-stone" />}
            </button>
            <span className="font-label text-xs text-stone">{totalPages ? `Total pages: ${totalPages}` : "Total pages: …"}</span>
          </div>
        </div>

        {classes === null || (sections.length > 0 && secPage.items === null) ? (
          <div className="space-y-4 py-2 animate-pulse" aria-label="Loading sections">
            <div className="flex gap-2 border-b border-line pb-2.5">
              <div className="h-7 w-24 rounded-lg bg-line/60" />
              <div className="h-7 w-28 rounded-lg bg-line/40" />
            </div>
            <div className="h-10 w-full rounded-xl bg-line/40" />
            <div className="space-y-2.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="flex items-center justify-between gap-4 py-2.5 border-b border-line/60">
                  <div className="flex items-center gap-3 flex-1">
                    <div className="h-4 w-4 rounded bg-line/60" />
                    <div className="h-4 w-56 rounded bg-line/60" />
                  </div>
                  <div className="h-4 w-12 rounded bg-line/50" />
                  <div className="h-7 w-28 rounded-lg bg-line/50" />
                  <div className="h-7 w-20 rounded-lg bg-line/50" />
                </div>
              ))}
            </div>
          </div>
        ) : (
        <>
        {sections.length === 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-[#2f6f6a]/30 bg-[#2f6f6a]/10 px-4 py-3">
            <Wand2 size={18} className="text-[#2f6f6a] shrink-0" />
            <div className="flex-1 min-w-[220px]">
              <p className="text-sm font-medium text-char">You can start by importing sections</p>
              <p className="text-xs text-stone">We read the PDF&apos;s chapters and headings to create page ranges. Nothing is parsed yet — you choose what to parse after.</p>
            </div>
            <button onClick={onImport} disabled={importing}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#2f6f6a] px-3 py-1.5 text-sm text-white hover:opacity-90 disabled:opacity-50 cursor-pointer">
              {importing ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} Import sections
            </button>
          </div>
        )}

        {classes && classes.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1 border-b border-line">
            {classes.map((c) => (
              <button key={c._id} onClick={() => setTab(c._id)}
                className={`px-3 py-2 -mb-px border-b-2 text-sm inline-flex items-center gap-1.5 cursor-pointer transition-colors ${tab === c._id ? "border-rust text-rust font-medium" : "border-transparent text-stone hover:text-char"}`}>
                <School size={13} />{c.name}<span className="font-label text-[10px] opacity-70">{c.sections.length}</span>
              </button>
            ))}
          </div>
        )}
        {importTargetClass && unusedForActive.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper px-3 py-2.5 text-xs">
            <span className="text-stone">
              <strong className="text-char">{unusedForActive.length}</strong> existing {unusedForActive.length === 1 ? "section" : "sections"} not yet in <strong className="text-char">{importTargetClass.name}</strong>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {!activeClass && allClassrooms.length > 0 && (
                <Dropdown
                  value={importTargetClass._id}
                  onChange={setUnassignedTarget}
                  label="Choose classroom"
                  align="right"
                  className="w-44"
                  options={allClassrooms.map((c) => ({
                    value: c._id,
                    label: c.name,
                    icon: <School size={13} />,
                  }))}
                />
              )}
              <button
                type="button"
                onClick={() => { setImportPicked(new Set()); setImportSource("all"); setImportSearch(""); setImportOpen(true); }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2f6f6a] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 cursor-pointer"
              >
                <FolderInput size={14} /> Import existing sections
              </button>
            </div>
          </div>
        )}
        {activeClass && !activeClass.sections.length && (
          <p className="mb-3 text-sm text-stone">
            This classroom has no sections of this doc yet. {unusedForActive.length > 0 ? "Import existing sections above or create a new one below." : "Add one below."}
          </p>
        )}
        {sections.length > 0 && (tab === "all" || classes?.find((x) => x._id === tab)?.sections.length) && (
          <>
          {activeClass && selected.size > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2.5 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-xs animate-[popIn_.15s_ease-out]">
              <span className="font-semibold text-char">{selected.size} selected</span>
              <Dropdown
                value={bulkMode}
                onChange={setBulkMode}
                label="Bulk access mode"
                className="w-40"
                options={[
                  { value: "none", label: "No access" },
                  { value: "see", label: "Outline only" },
                  { value: "assign", label: "Chat" },
                  { value: "full", label: "Chat + read PDF" },
                ]}
              />
              {unparsedPicked.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBulkParse((p) => !p)}
                  aria-pressed={bulkParse}
                  title={bulkParse ? "Click to skip parsing (change access only)" : "Click to also parse selected unparsed sections"}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    bulkParse
                      ? "border-rust bg-rust/10 text-rust"
                      : "border-line bg-paper-2 text-stone hover:text-char"
                  }`}
                >
                  {bulkParse ? <Check size={12} /> : <X size={12} />}
                  <span className={bulkParse ? "" : "line-through"}>Parse ({unparsedPicked.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={onBulkApply}
                disabled={bulkBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2f6f6a] px-3.5 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                {bulkBusy && <Loader2 size={12} className="animate-spin" />}
                Apply
              </button>
              <button
                type="button"
                onClick={onBulkRemoveFromClass}
                disabled={bulkBusy}
                className="inline-flex items-center gap-1 rounded-xl border border-line bg-paper-2 px-3 py-2 text-xs text-stone hover:text-rust hover:border-rust/50 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 size={12} /> Remove
              </button>
              <button type="button" onClick={() => setSelected(new Set())} className="ml-auto text-stone hover:text-char cursor-pointer" title="Clear selection">
                <X size={15} />
              </button>
            </div>
          )}
          {tab === "all" && selected.size > 0 && (
            <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-line bg-paper px-3 py-2 text-sm">
              <span className="font-medium">{selected.size} selected</span>
              <input value={mergeTitle} onChange={(e) => setMergeTitle(e.target.value)} placeholder={picked[0] ? `Merged name (default: ${picked[0].title})` : "Merged name"}
                className="min-w-[220px] flex-1 rounded-md border border-line bg-paper-2 px-2 py-1 text-sm" />
              <button onClick={onMerge} disabled={!!mergeBlock || bulkBusy} title={mergeBlock || "Merge into one section"}
                className="inline-flex items-center gap-1 rounded-md bg-[#2f6f6a] px-3 py-1 text-white disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed">
                {bulkBusy ? <Loader2 size={13} className="animate-spin" /> : <Merge size={13} />} Merge
              </button>
              <button onClick={onBulkDelete} disabled={bulkBusy}
                className="inline-flex items-center gap-1 rounded-md border border-rust/50 px-3 py-1 text-rust hover:bg-rust hover:text-paper-2 disabled:opacity-40 cursor-pointer">
                <Trash2 size={13} /> Delete
              </button>
              <button onClick={() => setSelected(new Set())} className="text-stone hover:text-char cursor-pointer" title="Clear selection"><X size={15} /></button>
              {mergeBlock && picked.length > 0 && <span className="w-full text-xs text-stone">{mergeBlock}</span>}
            </div>
          )}
          <div className="mb-4 overflow-x-auto">
            <table className="w-full text-sm [&_th]:whitespace-nowrap">
              <thead className="text-left text-[11px] font-label uppercase tracking-[0.08em] text-stone border-b border-line">
                <tr><th className="py-2 pr-2 w-6"><input type="checkbox" aria-label="Select all"
                  checked={(secPage.items || []).length > 0 && (secPage.items || []).every((s) => selected.has(s._id))}
                  onChange={(e) => {
                    const items = secPage.items || [];
                    setSelected(e.target.checked ? new Set(items.map((s) => s._id)) : new Set());
                  }} className="cursor-pointer" /></th><th className="py-2 pr-3 font-normal">Section</th><th className="py-2 pr-3 font-normal">Pages</th><th className="py-2 pr-3 font-normal">Created</th><th className="py-2 pr-3 font-normal">{tab === "all" ? "Classroom access" : "Access"}</th><th className="py-2 pr-3 font-normal">Status</th><th /></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(secPage.items || []).map((row) => ({ ...row, ...(liveById.get(row._id) || {}) })).map((s) => (
                  <tr key={s._id} className={`align-middle ${selected.has(s._id) ? "bg-[#2f6f6a]/5" : ""}`}>
                    <td className="py-2.5 pr-2"><input type="checkbox" checked={selected.has(s._id)} onChange={() => toggleSel(s._id)} aria-label={`Select ${s.title}`} className="cursor-pointer" /></td>
                    <td className="py-2.5 pr-3 font-medium">
                      <Link href={`/teacher/docs/${fileId}/sections/${s._id}`} className="hover:text-rust underline-offset-4 hover:underline" title="Topics & tags in this section">{s.title} →</Link>
                    </td>
                    <td className="py-2.5 pr-3 text-stone whitespace-nowrap">{s.pageStart}–{s.pageEnd}</td>
                    <td className="py-2.5 pr-3 text-stone whitespace-nowrap" title={s.createdAt ? new Date(s.createdAt).toLocaleString() : ""}>{s.createdAt ? new Date(s.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                    <td className="py-2.5 pr-3">
                      {classes === null ? <Loader2 size={12} className="animate-spin text-stone" />
                        : !classes.length ? <Link href={`/teacher/docs/${fileId}`} className="text-[11px] text-stone hover:text-rust">Assign the doc to a classroom first</Link>
                        : (
                          <div className="flex flex-col gap-1">
                            {(tab === "all" ? classes : classes.filter((c) => c._id === tab)).map((c) => {
                              const rawMode = c.sections.find((x) => x.sectionId === s._id)?.mode ?? "";
                              const mode = rawMode === "none" ? "" : rawMode;
                              const busy = toggling === `${c._id}:${s._id}`;
                              const isParsed = s.parseStatus === "parsed";
                              return (
                                <div key={c._id} className="flex items-center gap-2 text-xs">
                                  {tab === "all" && <span className="w-36 truncate text-stone" title={c.name}>{c.name}</span>}
                                  <div title={!isParsed ? "Parse this section first before granting chat access" : undefined}>
                                    <Dropdown
                                      value={mode}
                                      disabled={busy}
                                      onChange={(v) => setMode(c, s._id, v)}
                                      label={`Access for ${s.title}`}
                                      className="w-44"
                                      options={[
                                        { value: "", label: "No access" },
                                        { value: "see", label: "Outline only" },
                                        { value: "assign", label: `Chat${!isParsed ? " (parse first)" : ""}`, disabled: !isParsed },
                                        { value: "full", label: `Chat + read PDF${!isParsed ? " (parse first)" : ""}`, disabled: !isParsed },
                                      ]}
                                    />
                                  </div>
                                  {!isParsed && !mode && <span className="text-[11px] text-stone">Parse first</span>}
                                  {busy && <Loader2 size={11} className="animate-spin text-stone" />}
                                </div>
                              );
                            })}
                          </div>
                        )}
                    </td>
                    <td className="py-2.5 pr-3"><SectionStatus section={s} onReparse={() => reparse(s._id)} /></td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {tab === "all"
                        ? <button onClick={() => confirm({
                          title: `Delete “${s.title}”?`,
                          message: <>Pages {s.pageStart}–{s.pageEnd}. Its topics are deleted and classrooms lose access to it. This can&apos;t be undone.</>,
                          confirmLabel: "Delete section", tone: "danger", icon: "delete",
                          onConfirm: () => removeSection(s._id),
                        })} className="text-stone hover:text-rust" aria-label="Delete section" title="Delete section"><Trash2 size={16} /></button>
                        : <button onClick={() => { const c = classes?.find((x) => x._id === tab); if (c) toggle(c, s._id); }} className="text-xs text-stone hover:text-rust cursor-pointer">Remove from class</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {secPage.pager}
          </div>
          </>
        )}

        <form onSubmit={addSection} className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[160px]">
            <label className="block text-xs text-stone">Name</label>
            <input value={nsTitle} onChange={(e) => setNsTitle(e.target.value)} placeholder="Section 1"
              className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm" />
          </div>
          <div className="w-20">
            <label className="block text-xs text-stone">From page</label>
            <input type="number" min={1} max={totalPages ?? undefined} value={nsStart} onChange={(e) => { const v = clampPage(e.target.value); e.target.value = v; setNsStart(v); }}
              className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm" />
          </div>
          <div className="w-20">
            <label className="block text-xs text-stone">To page{totalPages ? ` (max ${totalPages})` : ""}</label>
            <input type="number" min={nsStart ? Number(nsStart) : 1} max={totalPages ?? undefined} value={nsEnd} onChange={(e) => { const v = clampPage(e.target.value); e.target.value = v; setNsEnd(v); }}
              className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm" />
          </div>
          {tab === "all" && classes && classes.length > 0 && (
            <div className="w-56">
              <label className="block text-xs text-stone">Assign to classroom</label>
              <div className="relative group">
                {(() => {
                  const picked = classes.filter((c) => newFor.has(c._id));
                  return (
                    <div tabIndex={0} className="w-full rounded-md border border-line bg-paper px-2 py-1 text-sm cursor-pointer flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{picked.length ? picked[0].name : "Don't assign yet"}</span>
                      {picked.length > 1 && <span className="shrink-0 rounded bg-[#2f6f6a]/15 text-[#2f6f6a] px-1.5 text-[11px] font-medium" title={picked.slice(1).map((c) => c.name).join(", ")}>+{picked.length - 1}</span>}
                    </div>
                  );
                })()}
                {/* opens on hover (and keyboard focus); pt-1 keeps the hover bridge */}
                <div className="absolute z-20 left-0 top-full w-full min-w-[220px] pt-1 hidden group-hover:block group-focus-within:block">
                  <div className="rounded-md border border-line bg-paper shadow-lg py-1">
                    {classes.map((c) => (
                      <label key={c._id} className="flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-paper-2 cursor-pointer">
                        <input type="checkbox" checked={newFor.has(c._id)}
                          onChange={() => setNewFor((prev) => { const n = new Set(prev); if (n.has(c._id)) n.delete(c._id); else n.add(c._id); return n; })} />
                        <span className="truncate">{c.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
          <button type="submit" disabled={savingSection}
            className="inline-flex items-center gap-1 rounded-md bg-rust px-3 py-1.5 text-sm hover:bg-rust-dark disabled:opacity-50">
            {savingSection ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />} {tab === "all" ? (newFor.size ? "Add & assign" : "Add") : "Add to class"}
          </button>
        </form>
        </>
        )}
      </section>

      {/* Import Existing Sections Modal */}
      {importOpen && importTargetClass && (() => {
        const otherClasses = (classes || []).filter((c) => c._id !== importTargetClass._id);
        const classNamesFor = (sid: string) =>
          otherClasses.filter((c) => c.sections.some((x) => x.sectionId === sid)).map((c) => c.name);
        const unassigned = unusedForActive.filter((s) => classNamesFor(s._id).length === 0);

        const q = importSearch.trim().toLowerCase();
        const filtered = unusedForActive.filter((s) => {
          if (importSource === "unassigned" && classNamesFor(s._id).length > 0) return false;
          if (importSource !== "all" && importSource !== "unassigned") {
            const srcClass = otherClasses.find((c) => c._id === importSource);
            if (!srcClass || !srcClass.sections.some((x) => x.sectionId === s._id)) return false;
          }
          if (q) {
            const pageText = `${s.pageStart}-${s.pageEnd} p.${s.pageStart} p.${s.pageEnd}`;
            return s.title.toLowerCase().includes(q) || pageText.includes(q);
          }
          return true;
        });

        const selectable = filtered;
        const allSelectablePicked = selectable.length > 0 && selectable.every((s) => importPicked.has(s._id));

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" onClick={() => setImportOpen(false)}>
            <div
              className="modal-panel w-full max-w-2xl rounded-2xl border border-line bg-paper-2 shadow-xl flex flex-col max-h-[85vh] animate-[popIn_.18s_ease-out]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
                <div>
                  <p className="font-label text-[10px] uppercase tracking-[0.18em] text-[#2f6f6a]">Reuse without re-parsing</p>
                  <h3 className="font-semibold text-base text-char mt-0.5">Import existing sections into {importTargetClass.name}</h3>
                  <p className="text-xs text-stone mt-0.5">Pick sections from other classes or unassigned sections whose pages are not yet added to this batch.</p>
                </div>
                <button type="button" onClick={() => setImportOpen(false)} className="p-1 text-stone hover:text-char cursor-pointer">
                  <X size={18} />
                </button>
              </div>

              <div className="px-5 py-3 border-b border-line space-y-2.5 bg-paper">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setImportSource("all")}
                    className={`rounded-full px-2.5 py-1 text-xs cursor-pointer border ${importSource === "all" ? "border-[#2f6f6a] bg-[#2f6f6a]/12 text-[#2f6f6a] font-medium" : "border-line text-stone hover:text-char"}`}
                  >
                    All unused ({unusedForActive.length})
                  </button>
                  {otherClasses.map((oc) => {
                    const count = unusedForActive.filter((s) => oc.sections.some((x) => x.sectionId === s._id)).length;
                    if (count === 0) return null;
                    return (
                      <button
                        key={oc._id}
                        type="button"
                        onClick={() => setImportSource(oc._id)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs cursor-pointer border ${importSource === oc._id ? "border-[#2f6f6a] bg-[#2f6f6a]/12 text-[#2f6f6a] font-medium" : "border-line text-stone hover:text-char"}`}
                      >
                        <School size={11} /> {oc.name} ({count})
                      </button>
                    );
                  })}
                  {unassigned.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setImportSource("unassigned")}
                      className={`rounded-full px-2.5 py-1 text-xs cursor-pointer border ${importSource === "unassigned" ? "border-[#2f6f6a] bg-[#2f6f6a]/12 text-[#2f6f6a] font-medium" : "border-line text-stone hover:text-char"}`}
                    >
                      Not in any class ({unassigned.length})
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-[180px] flex items-center gap-2 rounded-md border border-line bg-paper-2 px-2.5 py-1.5">
                    <Search size={13} className="text-stone" />
                    <input
                      value={importSearch}
                      onChange={(e) => setImportSearch(e.target.value)}
                      placeholder="Filter by section name or page number…"
                      className="w-full bg-transparent text-xs outline-none text-char"
                    />
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-line px-5">
                {filtered.length === 0 ? (
                  <p className="py-10 text-center text-sm text-stone">No matching unused sections found.</p>
                ) : (
                  filtered.map((s) => {
                    const isParsed = s.parseStatus === "parsed";
                    const checked = importPicked.has(s._id);
                    const usedIn = classNamesFor(s._id);
                    return (
                      <label
                        key={s._id}
                        className="flex items-center justify-between gap-3 py-3 cursor-pointer hover:bg-paper/60"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setImportPicked((prev) => {
                                const next = new Set(prev);
                                if (next.has(s._id)) next.delete(s._id);
                                else next.add(s._id);
                                return next;
                              });
                            }}
                            className="mt-1 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-char truncate">{s.title}</p>
                            <p className="text-xs text-stone mt-0.5">
                              Pages {s.pageStart}–{s.pageEnd}
                              {usedIn.length > 0 ? ` · Used in: ${usedIn.join(", ")}` : " · Not in any class yet"}
                            </p>
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${isParsed ? "bg-[#2f6f6a]/12 text-[#2f6f6a]" : "bg-paper border border-line text-stone"}`}>
                          {isParsed ? `Parsed · ${s.topicsCreated ?? 0} topics` : "Not parsed yet"}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-3 bg-paper">
                <button
                  type="button"
                  disabled={selectable.length === 0}
                  onClick={() => {
                    setImportPicked((prev) => {
                      const next = new Set(prev);
                      if (allSelectablePicked) selectable.forEach((s) => next.delete(s._id));
                      else selectable.forEach((s) => next.add(s._id));
                      return next;
                    });
                  }}
                  className="text-xs text-[#2f6f6a] hover:underline disabled:opacity-40 cursor-pointer"
                >
                  {allSelectablePicked ? "Deselect all" : `Select all ready (${selectable.length})`}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportOpen(false)}
                    className="rounded-md border border-line px-3 py-1.5 text-xs text-stone hover:text-char cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={importPicked.size === 0 || importingExisting}
                    onClick={handleImportExisting}
                    className="inline-flex items-center gap-1.5 rounded-md bg-rust px-4 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40 cursor-pointer"
                  >
                    {importingExisting ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                    Import {importPicked.size > 0 ? `(${importPicked.size})` : "selected"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
}
