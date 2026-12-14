"use client";

import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { buildPendingAccountWhatsappMessage, buildWhatsappUrl } from "@/lib/whatsapp";

type Urgency = "OVERDUE" | "SOON" | "NORMAL";
type AccountType = "RECEIVABLE" | "PAYABLE";

type NotificationItem = {
  id: string;
  type: AccountType;
  number: number;
  saleNumber: number | null;
  customerId: string | null;
  customerName: string;
  customerDocumentId: string | null;
  customerPhone: string | null;
  status: string;
  totalUsd: string;
  paidUsd: string;
  balanceUsd: string;
  balanceBs: string;
  dueDate: string | null;
  daysRemaining: number | null;
  urgency: Urgency;
  note: string | null;
  lastWhatsappAt: string | null;
  followUpsCount: number;
};

type Summary = {
  totalCount: number;
  receivableCount: number;
  payableCount: number;
  overdueCount: number;
  dueSoonCount: number;
  totalReceivableUsd: string;
  totalPayableUsd: string;
};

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

function formatDueBadge(item: NotificationItem): { text: string; className: string } {
  if (item.daysRemaining === null) {
    return {
      text: "Sin fecha límite",
      className: "bg-slate-100 text-slate-700 border-slate-200",
    };
  }
  if (item.daysRemaining < 0) {
    const days = Math.abs(item.daysRemaining);
    return {
      text: `Vencida hace ${days} día${days === 1 ? "" : "s"}`,
      className: "bg-red-50 text-red-700 border-red-200",
    };
  }
  if (item.daysRemaining === 0) {
    return {
      text: "Vence hoy",
      className: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  if (item.daysRemaining <= 3) {
    return {
      text: `Vence en ${item.daysRemaining} día${item.daysRemaining === 1 ? "" : "s"}`,
      className: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  return {
    text: `Vence en ${item.daysRemaining} días`,
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
}

export function NotificationsModule() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [companyName, setCompanyName] = useState("");
  const [summary, setSummary] = useState<Summary>({
    totalCount: 0,
    receivableCount: 0,
    payableCount: 0,
    overdueCount: 0,
    dueSoonCount: 0,
    totalReceivableUsd: "0.00",
    totalPayableUsd: "0.00",
  });
  const [typeFilter, setTypeFilter] = useState<"ALL" | AccountType>("ALL");
  const [filter, setFilter] = useState<"all" | "overdue" | "soon">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Estado de Web Push
  const [pushSupported, setPushSupported] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState("");
  const [pushBusy, setPushBusy] = useState(false);

  // Mensaje personalizado opcional por cuenta
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customComment, setCustomComment] = useState("");
  const [sendingId, setSendingId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ filter, type: typeFilter });
      if (search.trim()) params.set("q", search.trim());
      const res = await fetch(`/api/notifications?${params.toString()}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "No se pudieron cargar las notificaciones");
      }
      const data = await res.json();
      setItems(data.items ?? []);
      if (typeof data.companyName === "string") setCompanyName(data.companyName);
      if (data.summary) setSummary(data.summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando notificaciones");
    } finally {
      setLoading(false);
    }
  }, [filter, typeFilter, search]);

  const loadPushStatus = useCallback(async () => {
    const supported =
      typeof window !== "undefined" &&
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window;
    setPushSupported(supported);

    try {
      const res = await fetch("/api/notifications/subscribe", { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setVapidPublicKey(data.vapidPublicKey || "");
        if (supported) {
          const reg = await navigator.serviceWorker.getRegistration("/sw.js");
          const sub = reg ? await reg.pushManager.getSubscription() : null;
          setPushSubscribed(Boolean(sub && data.subscribed));
        } else {
          setPushSubscribed(Boolean(data.subscribed));
        }
      }
    } catch {
      // Ignorar fallo silencioso al consultar estado push
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    loadPushStatus();
  }, [loadPushStatus]);

  async function handleEnablePush() {
    if (!pushSupported) {
      setError("Tu navegador no soporta notificaciones push.");
      return;
    }
    if (!vapidPublicKey) {
      setError("Falta configurar NEXT_PUBLIC_VAPID_PUBLIC_KEY en el servidor.");
      return;
    }
    setPushBusy(true);
    setError(null);
    setNotice(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("Debes permitir las notificaciones en el navegador.");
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
      const res = await fetch("/api/notifications/subscribe", {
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
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "No se pudo guardar la suscripción push.");
      }

      setPushSubscribed(true);
      setNotice("Notificaciones push activadas en este dispositivo.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error activando notificaciones push");
    } finally {
      setPushBusy(false);
    }
  }

  async function handleDisablePush() {
    setPushBusy(true);
    setError(null);
    setNotice(null);
    try {
      let endpoint: string | undefined;
      if (pushSupported) {
        const reg = await navigator.serviceWorker.getRegistration("/sw.js");
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          endpoint = sub.endpoint;
          await sub.unsubscribe();
        }
      }
      await fetch("/api/notifications/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ endpoint }),
      });
      setPushSubscribed(false);
      setNotice("Notificaciones push desactivadas en este dispositivo.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desactivando notificaciones");
    } finally {
      setPushBusy(false);
    }
  }

  async function handleTestPush() {
    setPushBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/notifications/test", {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "No se pudo enviar la prueba");
      setNotice(`Notificación enviada (enviadas: ${data.sent ?? 1}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error enviando prueba");
    } finally {
      setPushBusy(false);
    }
  }

  async function handleSendWhatsapp(item: NotificationItem, extraComment?: string) {
    setError(null);
    setNotice(null);

    const message = buildPendingAccountWhatsappMessage({
      customerName: item.customerName,
      accountNumber: item.number,
      balanceUsd: item.balanceUsd,
      dueDate: item.dueDate,
      customComment: extraComment,
      companyName,
      accountType: item.type,
    });
    const waUrl = buildWhatsappUrl(item.customerPhone, message);
    if (!waUrl) {
      setError(`El cliente "${item.customerName}" no tiene un teléfono válido para WhatsApp.`);
      return;
    }

    window.open(waUrl, "_blank", "noopener,noreferrer");

    setSendingId(item.id);
    try {
      const res = await fetch(`/api/pending-accounts/${item.id}/follow-ups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          channel: "WHATSAPP",
          comment: extraComment?.trim() || "Aviso de cobro enviado por WhatsApp desde Notificaciones",
        }),
      });
      if (res.ok) {
        setItems((prev) =>
          prev.map((row) =>
            row.id === item.id
              ? {
                ...row,
                lastWhatsappAt: new Date().toISOString(),
                followUpsCount: row.followUpsCount + 1,
              }
              : row,
          ),
        );
      }
      setEditingId(null);
      setCustomComment("");
      setNotice(`WhatsApp abierto para ${item.customerName} y seguimiento registrado.`);
    } catch {
      setNotice(`WhatsApp abierto para ${item.customerName}.`);
    } finally {
      setSendingId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Bell className="text-amber-600" size={24} />
            Centro de Notificaciones
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Avisos de cobros a clientes, pagos a proveedores, envío directo a WhatsApp y alertas push.
          </p>
        </div>

        <button
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
          disabled={loading}
          onClick={loadNotifications}
          type="button"
        >
          <RefreshCw className={loading ? "animate-spin" : ""} size={15} />
          Actualizar
        </button>
      </div>

      {/* Barra de Notificaciones Push */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-lg ${pushSubscribed ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
              }`}
          >
            {pushSubscribed ? <BellRing size={20} /> : <BellOff size={20} />}
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Notificaciones Push en este dispositivo:{" "}
              <span className={pushSubscribed ? "text-emerald-700" : "text-amber-700"}>
                {pushSubscribed ? "Activadas" : "Desactivadas"}
              </span>
            </p>
            <p className="text-xs text-slate-500">
              {pushSupported
                ? "Recibe avisos automáticos cuando haya cuentas vencidas o por vencer."
                : "Este navegador no soporta Web Push (prueba Chrome/Edge en HTTPS o localhost)."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pushSubscribed ? (
            <>
              <button
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                disabled={pushBusy}
                onClick={handleTestPush}
                type="button"
              >
                <Send size={14} />
                Probar push
              </button>
              <button
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                disabled={pushBusy}
                onClick={handleDisablePush}
                type="button"
              >
                <BellOff size={14} />
                Desactivar
              </button>
            </>
          ) : (
            <button
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
              disabled={pushBusy || !pushSupported}
              onClick={handleEnablePush}
              type="button"
            >
              <BellRing size={14} />
              Activar notificaciones push
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 size={16} />
          {notice}
        </div>
      )}

      {/* Tarjetas resumen */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-xl border border-red-200 bg-red-50/50 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-red-700">
            <span>Vencidas</span>
            <AlertTriangle size={15} />
          </div>
          <p className="mt-2 text-2xl font-bold text-red-800">{summary.overdueCount}</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <div className="flex items-center justify-between text-xs font-medium text-amber-800">
            <span>Vencen pronto (≤ 3d)</span>
            <Clock size={15} />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-900">{summary.dueSoonCount}</p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="text-xs font-medium text-emerald-800">
            Cobros a clientes ({summary.receivableCount})
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-900">${summary.totalReceivableUsd}</p>
        </div>

        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
          <div className="text-xs font-medium text-indigo-800">
            Pagos a proveedores ({summary.payableCount})
          </div>
          <p className="mt-2 text-2xl font-bold text-indigo-900">${summary.totalPayableUsd}</p>
        </div>
      </section>

      {/* Filtros y buscador */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            {(
              [
                { id: "ALL", label: "Todos" },
                { id: "RECEIVABLE", label: "Cobros a clientes" },
                { id: "PAYABLE", label: "Pagos a proveedores" },
              ] as const
            ).map((tab) => (
              <button
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  typeFilter === tab.id
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
                key={tab.id}
                onClick={() => setTypeFilter(tab.id)}
                type="button"
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            {(
              [
                { id: "all", label: "Todas" },
                { id: "overdue", label: "Solo vencidas" },
                { id: "soon", label: "Urgentes (≤3d)" },
              ] as const
            ).map((tab) => (
              <button
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  filter === tab.id
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                type="button"
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
            size={15}
          />
          <input
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-slate-400"
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente, teléfono o #..."
            type="search"
            value={search}
          />
        </div>
      </div>

      {/* Lista de avisos */}
      <section className="flex flex-col gap-3">
        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Cargando avisos de cuentas pendientes…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No hay cuentas pendientes para el filtro seleccionado.
          </div>
        ) : (
          items.map((item) => {
            const badge = formatDueBadge(item);
            const isEditing = editingId === item.id;
            const hasPhone = Boolean(buildWhatsappUrl(item.customerPhone, ""));

            return (
              <article
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
                key={item.id}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-slate-900">
                        {item.customerName}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          item.type === "RECEIVABLE"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-indigo-50 text-indigo-700"
                        }`}
                      >
                        {item.type === "RECEIVABLE" ? "Cobro a cliente" : "Pago a proveedor"}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        Cuenta #{item.number}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.className}`}
                      >
                        {badge.text}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>Tel: {item.customerPhone || "Sin teléfono"}</span>
                      {item.dueDate && <span>Vence: {item.dueDate}</span>}
                      {item.saleNumber && <span>Venta #{item.saleNumber}</span>}
                      {item.lastWhatsappAt && (
                        <span className="text-emerald-700">
                          Último WhatsApp:{" "}
                          {new Date(item.lastWhatsappAt).toLocaleDateString("es-VE")}
                        </span>
                      )}
                    </div>
                    {item.note && (
                      <p className="mt-1 text-xs text-slate-600">Nota: {item.note}</p>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="text-right">
                      <p className="text-lg font-bold text-slate-900">${item.balanceUsd}</p>
                      <p className="text-xs text-slate-500">Bs. {item.balanceBs}</p>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                        disabled={!hasPhone || sendingId === item.id}
                        onClick={() => handleSendWhatsapp(item)}
                        title={
                          hasPhone
                            ? "Abrir WhatsApp con mensaje de cobro"
                            : "El cliente no tiene teléfono registrado"
                        }
                        type="button"
                      >
                        <MessageCircle size={14} />
                        Enviar WhatsApp
                      </button>

                      {hasPhone && (
                        <button
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                          onClick={() => {
                            setEditingId(isEditing ? null : item.id);
                            setCustomComment("");
                          }}
                          type="button"
                        >
                          {isEditing ? "Cancelar" : "Personalizar"}
                        </button>
                      )}

                      {/*<Link
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                        href="/cuentas-pendientes"
                      >
                        <ExternalLink size={13} />
                        Ver cuenta
                      </Link> */}
                    </div>
                  </div>
                </div>

                {isEditing && (
                  <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row">
                    <input
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 outline-none focus:border-emerald-500"
                      onChange={(e) => setCustomComment(e.target.value)}
                      placeholder="Mensaje adicional para incluir en el WhatsApp (opcional)..."
                      type="text"
                      value={customComment}
                    />
                    <button
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-emerald-700"
                      disabled={sendingId === item.id}
                      onClick={() => handleSendWhatsapp(item, customComment)}
                      type="button"
                    >
                      <Send size={13} />
                      Enviar con nota
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
