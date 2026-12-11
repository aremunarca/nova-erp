"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { errorMessage } from "@/lib/api";
import { Logo } from "@/components/logo";

export function AuthCard({ title, submitLabel, onSubmit, children, footer }: {
  title: string;
  submitLabel: string;
  onSubmit: () => Promise<void>;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSubmit();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="card flex w-full max-w-sm flex-col gap-3 p-6">
        <Logo />
        <h1 className="text-lg font-semibold">{title}</h1>
        {children}
        {error && <p role="alert" className="text-sm text-critical">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? "Procesando…" : submitLabel}</button>
        {footer && <div className="flex justify-between gap-2 text-sm text-ink-2">{footer}</div>}
      </form>
    </main>
  );
}

export function TextField({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="text-sm">
      {label}
      <input required className="field mt-1" {...props} />
    </label>
  );
}
