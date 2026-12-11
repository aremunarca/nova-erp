"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthCard, TextField } from "@/components/auth-card";
import { api, setAccessToken } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ fullName: "", email: "", password: "" });
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    api<{ needsSetup: boolean }>("/api/auth/status").then((status) => setNeedsSetup(status.needsSetup));
  }, []);

  return (
    <AuthCard
      title={needsSetup ? "Crea la cuenta de administrador" : "Crear cuenta"}
      submitLabel="Crear cuenta"
      onSubmit={async () => {
        const session = await api<{ accessToken: string }>("/api/auth/register", { method: "POST", json: form });
        setAccessToken(session.accessToken);
        router.replace("/clientes");
      }}
      footer={<Link href="/login" className="hover:underline">Ya tengo cuenta</Link>}
    >
      <TextField label="Nombre" autoComplete="name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
      <TextField label="Correo" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      <TextField label="Contraseña (mínimo 10 caracteres)" type="password" minLength={10} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
    </AuthCard>
  );
}
