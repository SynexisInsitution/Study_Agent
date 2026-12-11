"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Archive, ArchiveRestore, Trash2, AlertTriangle, X } from "lucide-react";
import { Loader } from "@/components/brand/Logo";

type Tone = "danger" | "warning" | "neutral";
type Icon = "archive" | "restore" | "delete" | "alert";
export type ConfirmOptions = {
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: Tone;
  icon?: Icon;
  /** Optional async work to run while the dialog shows a spinner. Throwing shows the error in the dialog. */
  onConfirm?: () => Promise<unknown>;
  /** Optional middle action (e.g. "Unlink only"). Runs, then closes. */
  alt?: { label: string; onClick: () => Promise<unknown> };
};

const ICONS = { archive: Archive, restore: ArchiveRestore, delete: Trash2, alert: AlertTriangle };
const TONES: Record<Tone, { icon: string; button: string }> = {
  danger: { icon: "bg-red-500/10 text-red-500", button: "bg-red-600 text-white hover:bg-red-700" },
  warning: { icon: "bg-[#d9a441]/15 text-[#8a6417]", button: "bg-char text-paper hover:opacity-90" },
  neutral: { icon: "bg-paper text-char", button: "bg-char text-paper hover:opacity-90" },
};

/**
 * Promise-based confirm modal.
 *   const [confirm, dialog] = useConfirm();
 *   if (await confirm({ title, message })) …
 *   return <>{dialog} … </>
 */
export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const resolver = useRef<(v: boolean) => void>(() => {});
  const confirmBtn = useRef<HTMLButtonElement>(null);

  const confirm = useCallback((o: ConfirmOptions) => {
    setOpts(o); setError(""); setBusy(false);
    return new Promise<boolean>((resolve) => { resolver.current = resolve; });
  }, []);

  const close = useCallback((result: boolean) => {
    if (busy) return;
    setOpts(null);
    resolver.current(result);
  }, [busy]);

  const accept = async () => {
    if (!opts) return;
    if (!opts.onConfirm) return close(true);
    setBusy(true); setError("");
    try {
      await opts.onConfirm();
      setBusy(false); setOpts(null); resolver.current(true);
    } catch (e) {
      setBusy(false);
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message || "Something went wrong. Try again.");
    }
  };

  useEffect(() => {
    if (!opts) return;
    confirmBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opts, close]);

  const tone = TONES[opts?.tone || "neutral"];
  const IconC = ICONS[opts?.icon || "alert"];

  const dialog = opts ? (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <button aria-label="Close" onClick={() => close(false)} className="absolute inset-0 bg-black/50 backdrop-blur-sm animate-[fadeIn_.15s_ease-out] cursor-default" />
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-msg"
        className={`relative w-full ${opts.alt ? "max-w-lg" : "max-w-md"} card modal-panel shadow-[0_24px_60px_rgba(28,26,23,0.25)] animate-[popIn_.18s_ease-out]`}>
        <button onClick={() => close(false)} aria-label="Close" className="absolute top-3 right-3 w-8 h-8 rounded-lg flex items-center justify-center text-stone hover:bg-paper hover:text-char cursor-pointer">
          <X size={16} />
        </button>
        <div className="p-6 flex gap-4">
          <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${tone.icon}`}><IconC size={20} /></span>
          <div className="min-w-0 pt-0.5">
            <h2 id="confirm-title" className="font-semibold text-lg leading-snug pr-6">{opts.title}</h2>
            <div id="confirm-msg" className="text-sm text-stone mt-2 leading-relaxed">{opts.message}</div>
            {error && <p role="alert" className="mt-3 text-sm text-rust">{error}</p>}
          </div>
        </div>
        <div className="px-6 py-4 border-t border-line bg-paper/60 rounded-b-[14px] flex flex-wrap items-center justify-end gap-2 [&>button]:whitespace-nowrap">
          <button onClick={() => close(false)} disabled={busy}
            className={opts.alt
              ? "mr-auto font-label text-sm text-stone hover:text-char px-1 py-2.5 disabled:opacity-40 cursor-pointer"
              : "font-label text-sm rounded-lg border border-line bg-paper-2 px-4 py-2.5 hover:border-char/30 disabled:opacity-40 cursor-pointer"}>
            {opts.cancelLabel || "Cancel"}
          </button>
          {opts.alt && (
            <button onClick={async () => { try { await opts.alt!.onClick(); close(false); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong"); } }} disabled={busy}
              className="font-label text-sm rounded-lg border border-line bg-paper-2 px-4 py-2.5 hover:border-rust hover:text-rust disabled:opacity-40 cursor-pointer">
              {opts.alt.label}
            </button>
          )}
          <button ref={confirmBtn} onClick={accept} disabled={busy}
            className={`font-label text-sm rounded-lg px-4 py-2.5 inline-flex items-center gap-2 disabled:opacity-70 cursor-pointer ${tone.button}`}>
            {busy && <Loader size={16} className="text-current" />}{opts.confirmLabel || "Confirm"}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return [confirm, dialog] as const;
}
