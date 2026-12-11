"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Logo } from "@/components/logo";

export default function SuperAdminLoginPage() {
  const router = useRouter();
  const [needsSetup, setNeedsSetup] = useState(false);
  const [checking, setChecking] = useState(true);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/superadmin/auth/status", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.authenticated) {
          router.replace("/superadmin");
          return;
        }
        setNeedsSetup(Boolean(data.needsSetup));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const endpoint = needsSetup ? "/api/superadmin/auth/setup" : "/api/superadmin/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(needsSetup ? { fullName, email, password } : { email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "No se pudo iniciar sesión.");
      router.replace("/superadmin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de autenticación.");
    } finally {
      setBusy(false);
    }
  }

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center p-4 text-sm text-ink-2">
        Cargando consola SuperAdmin…
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={onSubmit} className="card flex w-full max-w-sm flex-col gap-3 p-6">
        <Logo />
        <div>
          <p className="eyebrow" style={{ color: "var(--purple)", fontSize: "10px", fontWeight: 700, letterSpacing: "0.08em" }}>
            CONSOLA SUPERADMIN
          </p>
          <h1 className="text-lg font-semibold">
            {needsSetup ? "Configurar SuperAdmin inicial" : "Acceso SuperAdmin"}
          </h1>
        </div>
        {needsSetup && (
          <label className="text-sm">
            Nombre completo
            <input
              required
              minLength={2}
              className="field mt-1"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </label>
        )}
        <label className="text-sm">
          Correo
          <input
            required
            type="email"
            autoComplete="email"
            className="field mt-1"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="text-sm">
          {needsSetup ? "Contraseña (mínimo 10 caracteres)" : "Contraseña"}
          <input
            required
            type="password"
            minLength={needsSetup ? 10 : 1}
            autoComplete={needsSetup ? "new-password" : "current-password"}
            className="field mt-1"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-critical">
            {error}
          </p>
        )}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? "Procesando…" : needsSetup ? "Crear SuperAdmin" : "Entrar a Consola"}
        </button>
      </form>
    </main>
  );
}
