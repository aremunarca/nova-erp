"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard, TextField } from "@/components/auth-card";
import { api } from "@/lib/api";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");

  return (
    <AuthCard
      title="Nueva contraseña"
      submitLabel="Guardar contraseña"
      onSubmit={async () => {
        const token = new URLSearchParams(window.location.search).get("token") ?? "";
        await api("/api/auth/reset-password", { method: "POST", json: { token, password } });
        router.replace("/login");
      }}
    >
      <TextField label="Contraseña (mínimo 10 caracteres)" type="password" minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
    </AuthCard>
  );
}
