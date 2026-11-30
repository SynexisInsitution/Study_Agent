"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, FileText, X } from "lucide-react";
import api from "@/lib/axios/api";
import { Loader } from "@/components/brand/Logo";
import { PageHeader, btn, errMsg } from "@/components/teacher/classrooms";

export default function UploadDocPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  const pick = (f?: File | null) => {
    if (!f) return;
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) return setError("Only PDF files are supported.");
    setError(""); setFile(f);
  };

  const upload = async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    setProgress(0); setError("");
    try {
      const { data } = await api.post("/api/files/upload", fd, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress: (e) => setProgress(e.total ? Math.round((e.loaded / e.total) * 100) : null),
      });
      window.dispatchEvent(new Event("synexis:classrooms-changed"));
      router.push(`/teacher/docs/${data.file._id}?new=1`);
    } catch (e) {
      setError(errMsg(e, "Upload failed")); setProgress(null);
    }
  };

  return (
    <div className="w-full max-w-3xl px-5 lg:px-8 py-6 space-y-5">
      <PageHeader crumbs={[{ label: "Teacher", href: "/teacher" }, { label: "Docs", href: "/teacher/docs" }, { label: "Upload" }]} title="Upload a doc" sub="PDF textbooks, chapters or notes. Next you'll split it into sections and assign them to classrooms." />
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
        onClick={() => !file && ref.current?.click()}
        className={`card p-10 text-center border-2 border-dashed transition-colors ${drag ? "!border-rust bg-rust/5" : "border-line"} ${file ? "" : "cursor-pointer hover:border-rust/50"}`}>
        <input ref={ref} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
        {!file ? (
          <>
            <span className="w-14 h-14 rounded-2xl bg-rust/10 text-rust inline-flex items-center justify-center"><UploadCloud size={26} /></span>
            <p className="font-semibold mt-4">Drop a PDF here or click to browse</p>
            <p className="text-sm text-stone mt-1">One file at a time · duplicates are detected automatically</p>
          </>
        ) : (
          <div className="flex items-center gap-4 text-left">
            <span className="w-12 h-12 rounded-xl bg-rust/10 text-rust flex items-center justify-center shrink-0"><FileText size={22} /></span>
            <div className="min-w-0 flex-1">
              <p className="font-medium truncate">{file.name}</p>
              <p className="text-xs text-stone">{(file.size / 1048576).toFixed(1)} MB</p>
              {progress != null && <div className="h-1.5 rounded-full bg-line mt-2"><div className="h-full rounded-full bg-rust transition-all" style={{ width: `${progress}%` }} /></div>}
            </div>
            {progress == null && <button onClick={(e) => { e.stopPropagation(); setFile(null); }} aria-label="Remove file" className="w-8 h-8 rounded-lg flex items-center justify-center text-stone hover:bg-paper hover:text-rust cursor-pointer"><X size={16} /></button>}
          </div>
        )}
      </div>
      {error && <p role="alert" className="rounded-lg border border-rust/40 text-rust px-4 py-3 text-sm">{error}</p>}
      <div className="flex justify-end gap-2">
        <button onClick={() => router.back()} className={btn.ghost}>Cancel</button>
        <button onClick={upload} disabled={!file || progress != null} className={btn.primary}>
          {progress != null && <Loader size={16} />}{progress != null ? (progress < 100 ? `Uploading ${progress}%` : "Processing…") : "Upload"}
        </button>
      </div>
    </div>
  );
}
