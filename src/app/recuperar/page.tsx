"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthCard, TextField } from "@/components/auth-card";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  return (
    <AuthCard
      title="Recuperar contraseña"
      submitLabel="Enviar enlace"
      onSubmit={async () => {
        await api("/api/auth/forgot-password", { method: "POST", json: { email } });
        setSent(true);
      }}
      footer={<Link href="/login" className="hover:underline">Volver</Link>}
    >
      <TextField label="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      {sent && <p role="status" className="text-sm text-ink-2">Si el correo está registrado, recibirás un enlace válido por 1 hora.</p>}
    </AuthCard>
  );
}
