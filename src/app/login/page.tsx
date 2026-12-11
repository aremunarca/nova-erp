"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthCard, TextField } from "@/components/auth-card";
import { api, refreshSession, setAccessToken } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [canRegister, setCanRegister] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<{ needsSetup: boolean; registrationOpen: boolean }>("/api/auth/status")
      .then((status) => {
        if (cancelled) return;
        if (status.needsSetup) {
          router.replace("/registro");
          return;
        }
        setCanRegister(status.registrationOpen);
        return refreshSession().then((session) => {
          if (!cancelled && session) router.replace("/clientes");
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <AuthCard
      title="Iniciar sesión"
      submitLabel="Entrar"
      onSubmit={async () => {
        const session = await api<{ accessToken: string }>("/api/auth/login", { method: "POST", json: { email, password } });
        setAccessToken(session.accessToken);
        router.replace("/clientes");
      }}
      footer={<>
        <Link href="/recuperar" className="hover:underline">¿Olvidaste tu contraseña?</Link>
        {canRegister && <Link href="/registro" className="hover:underline">Crear cuenta</Link>}
      </>}
    >
      <TextField label="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      <TextField label="Contraseña" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
    </AuthCard>
  );
}
