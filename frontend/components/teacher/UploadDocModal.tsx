"use client";

// Upload a PDF in a modal, optionally assigning it straight to classrooms.
// Opened anywhere via: window.dispatchEvent(new CustomEvent("open-upload-doc", { detail: { classId } }))
// TeacherShell also turns any link to /teacher/docs/upload(?class=id) into this modal.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, FileText, X } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { btn, errMsg, notifyClassroomsChanged } from "./classrooms";

export const openUploadDoc = (classId?: string, opts?: { stay?: boolean }) =>
  window.dispatchEvent(new CustomEvent("open-upload-doc", { detail: { classId, stay: opts?.stay } }));

export default function UploadDocModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [classId, setClassId] = useState<string | undefined>(undefined);
  const [stay, setStay] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const o = (e: Event) => {
      const detail = (e as CustomEvent).detail as { classId?: string; stay?: boolean } | undefined;
      setFile(null); setProgress(null); setStep(""); setError("");
      setClassId(detail?.classId);
      setStay(!!detail?.stay);
      setOpen(true);
    };
    window.addEventListener("open-upload-doc", o);
    return () => window.removeEventListener("open-upload-doc", o);
  }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && progress == null && setOpen(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, progress]);
  if (!open) return null;

  const pick = (f?: File | null) => {
    if (!f) return;
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) return setError("Only PDF files are supported.");
    setError(""); setFile(f);
  };

  const upload = async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    setProgress(0); setError(""); setStep("");
    try {
      const { data } = await api.post("/api/files/upload", fd, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (e) => setProgress(e.total ? Math.round((e.loaded / e.total) * 100) : null),
      });
      const fid: string = data.file._id;
      if (classId) {
        setStep("Adding to classroom…");
        await api.put(`/api/teacher/docs/${fid}/classes/${classId}`, { sections: [] });
      }
      notifyClassroomsChanged();
      window.dispatchEvent(new Event("synexis:docs-changed"));
      setOpen(false);
      if (!stay) router.push(`/teacher/docs/${fid}?new=1`);
    } catch (e) {
      setError(errMsg(e, "Upload failed")); setProgress(null); setStep("");
    }
  };

  const busy = progress != null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[8vh] bg-char/40 animate-[fadeIn_.15s_ease]" onMouseDown={(e) => e.target === e.currentTarget && !busy && setOpen(false)}>
      <div className="card modal-panel w-full max-w-lg max-h-[84vh] flex flex-col overflow-hidden animate-[popIn_.18s_ease]">
        <header className="px-5 py-4 border-b border-line flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><UploadCloud size={17} /></span>
          <div className="flex-1">
            <h2 className="font-semibold">Upload a doc</h2>
            <p className="text-xs text-stone">PDF textbooks, chapters or notes.</p>
          </div>
          <button onClick={() => !busy && setOpen(false)} aria-label="Close" className="p-1.5 rounded-lg text-stone hover:bg-paper cursor-pointer"><X size={16} /></button>
        </header>

        <div className="p-5 space-y-5 overflow-y-auto">
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
            onClick={() => !file && ref.current?.click()}
            className={`rounded-xl p-6 text-center border-2 border-dashed transition-colors ${drag ? "border-rust bg-rust/5" : "border-line"} ${file ? "" : "cursor-pointer hover:border-rust/50"}`}>
            <input ref={ref} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
            {!file ? (
              <>
                <span className="w-11 h-11 rounded-xl bg-rust/10 text-rust inline-flex items-center justify-center"><UploadCloud size={20} /></span>
                <p className="font-medium mt-3 text-sm">Drop a PDF here or click to browse</p>
              </>
            ) : (
              <div className="flex items-center gap-3 text-left">
                <span className="w-10 h-10 rounded-lg bg-rust/10 text-rust flex items-center justify-center shrink-0"><FileText size={18} /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate text-sm">{file.name}</p>
                  <p className="text-xs text-stone">{(file.size / 1048576).toFixed(1)} MB</p>
                  {busy && <div className="h-1.5 rounded-full bg-line mt-2"><div className="h-full rounded-full bg-rust transition-all" style={{ width: `${progress}%` }} /></div>}
                </div>
                {!busy && <button onClick={(e) => { e.stopPropagation(); setFile(null); }} aria-label="Remove file" className="w-8 h-8 rounded-lg flex items-center justify-center text-stone hover:bg-paper hover:text-rust cursor-pointer"><X size={15} /></button>}
              </div>
            )}
          </div>

          {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-3 py-2 text-sm">{error}</p>}
        </div>

        <footer className="px-5 py-4 border-t border-line bg-paper/60 flex items-center justify-end gap-2">
          {step && <span className="text-xs text-stone mr-auto">{step}</span>}
          <button onClick={() => setOpen(false)} disabled={busy} className={btn.ghost}>Cancel</button>
          <button onClick={upload} disabled={!file || busy} className={btn.primary}>
            {busy && <Loader size={16} />}
            {busy ? (progress! < 100 ? `Uploading ${progress}%` : "Processing…") : "Upload"}
          </button>
        </footer>
      </div>
    </div>
  );
}
