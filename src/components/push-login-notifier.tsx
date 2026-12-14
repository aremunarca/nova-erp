"use client";

import { BellRing, X } from "lucide-react";
import { useEffect, useState } from "react";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushLoginNotifier({ userId }: { userId: string }) {
  const [showPrompt, setShowPrompt] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const supported =
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;
    if (!supported) return;

    const sessionKey = `nova_login_push_${userId}`;
    const dismissKey = `nova_push_dismiss_${userId}`;

    async function syncAndNotify() {
      try {
        const res = await fetch("/api/notifications/subscribe", { credentials: "include" });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const key = data.vapidPublicKey || "";
        if (!key || cancelled) return;
        setVapidPublicKey(key);

        if (Notification.permission === "granted") {
          const reg = await navigator.serviceWorker.register("/sw.js");
          await navigator.serviceWorker.ready;
          let sub = await reg.pushManager.getSubscription();
          if (!sub) {
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(key),
            });
          }
          const json = sub.toJSON();
          await fetch("/api/notifications/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              endpoint: sub.endpoint,
              keys: {
                p256dh: json.keys?.p256dh || "",
                auth: json.keys?.auth || "",
              },
            }),
          });

          if (!sessionStorage.getItem(sessionKey)) {
            sessionStorage.setItem(sessionKey, "1");
            await fetch("/api/notifications/login-summary", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify({ endpoint: sub.endpoint }),
            });
          }
        } else if (Notification.permission === "default" && !sessionStorage.getItem(dismissKey)) {
          setShowPrompt(true);
        }
      } catch {
        // Ignorar errores silenciosamente para no interrumpir la navegación
      }
    }

    syncAndNotify();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  async function handleActivate() {
    if (!vapidPublicKey) return;
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setShowPrompt(false);
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }
      const json = sub.toJSON();
      await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: {
            p256dh: json.keys?.p256dh || "",
            auth: json.keys?.auth || "",
          },
        }),
      });
      sessionStorage.setItem(`nova_login_push_${userId}`, "1");
      await fetch("/api/notifications/login-summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      setShowPrompt(false);
    } finally {
      setBusy(false);
    }
  }

  function handleDismiss() {
    sessionStorage.setItem(`nova_push_dismiss_${userId}`, "1");
    setShowPrompt(false);
  }

  if (!showPrompt) return null;

  return (
    <div className="mx-auto mt-3 flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-xs">
      <div className="flex items-center gap-2.5">
        <BellRing className="shrink-0 text-amber-700" size={18} />
        <span>
          Activa las notificaciones push en este dispositivo para recibir avisos de{" "}
          <strong>cobros a clientes</strong> y <strong>pagos a proveedores</strong>.
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
          disabled={busy}
          onClick={handleActivate}
          type="button"
        >
          {busy ? "Activando..." : "Activar avisos"}
        </button>
        <button
          aria-label="Cerrar aviso"
          className="rounded-lg p-1 text-amber-800 hover:bg-amber-100"
          onClick={handleDismiss}
          type="button"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
