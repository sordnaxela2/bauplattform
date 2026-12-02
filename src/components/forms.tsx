"use client";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { Button } from "./ui";
import type { ActionResult } from "@/app/actions/_util";

export function SubmitButton({ children, variant = "primary", size = "md", className, pendingText, disabled }: { children: ReactNode; variant?: "primary" | "secondary" | "danger" | "success" | "ghost"; size?: "sm" | "md" | "lg"; className?: string; pendingText?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending || disabled} variant={variant} size={size} className={className}>{pending ? pendingText ?? "Bitte warten …" : children}</Button>;
}

/** Formular für Server Actions mit ActionResult: zeigt Fehler/Erfolg an, optional Redirect ("{data}" wird durch das Ergebnis ersetzt). */
export function ActionForm({ action, children, className, onDone, redirectTo, resetOnSuccess, successMessage }: {
  action: (fd: FormData) => Promise<ActionResult<unknown>>; children: ReactNode; className?: string; onDone?: (r: ActionResult<unknown>) => void;
  redirectTo?: string; resetOnSuccess?: boolean; successMessage?: string;
}) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState(async (_: ActionResult<unknown> | null, fd: FormData) => action(fd), null);
  useEffect(() => {
    if (!state) return;
    onDone?.(state);
    if (state.ok) {
      if (resetOnSuccess) ref.current?.reset();
      if (redirectTo) router.push(redirectTo.replace("{data}", encodeURIComponent(String(state.data ?? ""))));
      else router.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      {state && !state.ok && <p role="alert" className="mt-3 rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      {state?.ok && (state.message || successMessage) && <p role="status" className="mt-3 rounded-md bg-ok-soft px-3 py-2 text-sm text-ok">{state.message ?? successMessage}</p>}
    </form>
  );
}

/** Kleiner Aktionsknopf (ein Klick → Server Action), mit Fehleranzeige und optionaler Bestätigung. */
export function ActionButton({ action, children, variant = "secondary", size = "sm", confirm, redirectTo }: { action: () => Promise<ActionResult<unknown>>; children: ReactNode; variant?: "primary" | "secondary" | "danger" | "success" | "ghost"; size?: "sm" | "md"; confirm?: string; redirectTo?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const run = async () => {
    setBusy(true); setErr(null);
    const r = await action();
    setBusy(false); setAsk(false);
    if (!r.ok) setErr(r.error);
    else if (redirectTo) router.push(redirectTo.replace("{data}", encodeURIComponent(String(r.data ?? ""))));
    else router.refresh();
  };
  return (
    <span className="inline-flex flex-col items-start gap-1">
      {ask ? (
        <span className="inline-flex items-center gap-2 rounded-md border border-border bg-subtle px-2 py-1 text-xs">
          {confirm}
          <Button size="sm" variant={variant === "danger" ? "danger" : "primary"} onClick={run} disabled={busy}>{busy ? "…" : "Bestätigen"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setAsk(false)}>Abbrechen</Button>
        </span>
      ) : (
        <Button type="button" variant={variant} size={size} disabled={busy} onClick={() => (confirm ? setAsk(true) : run())}>{busy ? "Bitte warten …" : children}</Button>
      )}
      {err && <span className="text-xs text-bad">{err}</span>}
    </span>
  );
}
