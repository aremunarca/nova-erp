"use client";

import { Check, Printer, X } from "lucide-react";

export type DeliveryNoteCompany = {
  name: string;
  taxId: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logoUrl: string | null;
};

export type DeliveryNoteSale = {
  id: string;
  number: number;
  channel: string;
  paymentCondition: "CASH" | "CREDIT";
  customer: {
    id: string;
    name: string;
    documentId?: string | null;
    phone?: string | null;
    address?: string | null;
  } | null;
  exchangeRate: string;
  subtotalUsd?: string;
  ivaUsd?: string;
  igtfUsd?: string;
  extraChargeUsd?: string;
  changeUsd?: string;
  changeBs?: string;
  notes?: string | null;
  totalUsd: string;
  totalBs: string;
  createdAt: string;
  items: {
    id: string;
    productName: string;
    unit: string;
    quantity: string;
    unitPriceUsd: string;
    subtotalUsd: string;
    subtotalBs: string;
  }[];
  payments: {
    method: string;
    currency: "USD" | "VES";
    amount: string;
    label?: string;
  }[];
  pendingAccount?: {
    number: number;
    status: string;
    balanceUsd: string;
    balanceBs: string;
  } | null;
};

function fmtUsd(value: string | number | undefined) {
  const n = Number(value ?? 0);
  return `$${new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0)}`;
}

function fmtBs(value: string | number | undefined) {
  const n = Number(value ?? 0);
  return `Bs. ${new Intl.NumberFormat("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0)}`;
}

function fmtQty(value: string) {
  const n = Number(value);
  if (!Number.isFinite(n)) return value;
  return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/\.?0+$/, "");
}

function fmtDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("es-VE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function printDeliveryNote(
  sale: DeliveryNoteSale,
  company: DeliveryNoteCompany | null,
  format: "letter" | "80mm",
) {
  const isThermal = format === "80mm";
  const logoSrc = company?.logoUrl
    ? new URL(company.logoUrl, window.location.origin).href
    : null;
  const companyName = company?.name || "Nova Work";
  const subtotalUsd = sale.subtotalUsd ?? sale.totalUsd;
  const rate = Number(sale.exchangeRate || 0);
  const subtotalBs = rate > 0 ? (Number(subtotalUsd) * rate).toFixed(2) : sale.totalBs;

  const itemsRows = sale.items
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(fmtQty(item.quantity))} ${escapeHtml(item.unit)}</td>
        <td>${escapeHtml(item.productName)}</td>
        <td class="num">${escapeHtml(fmtUsd(item.unitPriceUsd))}</td>
        <td class="num">${escapeHtml(fmtUsd(item.subtotalUsd))}</td>
        ${isThermal ? "" : `<td class="num">${escapeHtml(fmtBs(item.subtotalBs))}</td>`}
      </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Nota de Entrega #${sale.number}</title>
  <style>
    @page { margin: ${isThermal ? "4mm" : "12mm"}; size: ${isThermal ? "80mm auto" : "letter"}; }
    * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; color: #1f1d28; }
    body { margin: 0; padding: ${isThermal ? "0" : "4px"}; font-size: ${isThermal ? "11px" : "12px"}; width: ${isThermal ? "72mm" : "100%"}; }
    .head { display: flex; flex-direction: ${isThermal ? "column" : "row"}; justify-content: space-between; align-items: ${isThermal ? "center" : "flex-start"}; gap: 10px; border-bottom: 1.5px solid #222; padding-bottom: 10px; margin-bottom: 10px; text-align: ${isThermal ? "center" : "right"}; }
    .logo { max-height: ${isThermal ? "46px" : "64px"}; max-width: 170px; object-fit: contain; }
    .company h1 { margin: 0 0 2px; font-size: ${isThermal ? "14px" : "18px"}; }
    .company p { margin: 1px 0; font-size: ${isThermal ? "10px" : "11px"}; color: #444; }
    .meta { display: grid; grid-template-columns: ${isThermal ? "1fr" : "1fr 1fr"}; gap: 4px 16px; border: 1px solid #d8d5df; border-radius: 6px; padding: 8px 10px; margin-bottom: 10px; }
    .meta div { font-size: ${isThermal ? "10px" : "11.5px"}; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border-bottom: 1px solid #e4e2ea; padding: ${isThermal ? "4px 2px" : "6px 6px"}; text-align: left; font-size: ${isThermal ? "10px" : "11.5px"}; }
    th { border-top: 1px solid #222; border-bottom: 1px solid #222; font-weight: 700; text-transform: uppercase; font-size: ${isThermal ? "9px" : "10px"}; }
    .num { text-align: right; white-space: nowrap; }
    .totals { margin-left: auto; width: ${isThermal ? "100%" : "290px"}; }
    .totals .row { display: flex; justify-content: space-between; padding: 3px 0; }
    .totals .row.grand { border-top: 1.5px solid #222; margin-top: 4px; padding-top: 6px; font-weight: 700; font-size: ${isThermal ? "12px" : "13.5px"}; }
    .notes { margin-top: 10px; padding: 6px 8px; border: 1px dashed #ccc; font-size: 10.5px; }
    .foot { margin-top: 14px; text-align: center; font-size: 10px; color: #666; }
  </style>
</head>
<body>
  <div class="head">
    ${logoSrc ? `<img class="logo" src="${escapeHtml(logoSrc)}" alt="${escapeHtml(companyName)}" />` : ""}
    <div class="company">
      <h1>${escapeHtml(companyName)}</h1>
      ${company?.address ? `<p>${escapeHtml(company.address)}</p>` : ""}
      ${company?.phone ? `<p>Tel: ${escapeHtml(company.phone)}</p>` : ""}
      ${company?.taxId ? `<p>RIF: ${escapeHtml(company.taxId)}</p>` : ""}
    </div>
  </div>
  <div class="meta">
    <div><strong>NOTA DE ENTREGA:</strong> #${sale.number}</div>
    <div><strong>FECHA:</strong> ${escapeHtml(fmtDate(sale.createdAt))}</div>
    <div><strong>CLIENTE:</strong> ${escapeHtml(sale.customer?.name ?? "Consumidor final")}</div>
    <div><strong>CONDICIÓN:</strong> ${sale.paymentCondition === "CREDIT" ? "Crédito" : "Contado"}</div>
    ${sale.customer?.documentId ? `<div><strong>CÉDULA / RIF:</strong> ${escapeHtml(sale.customer.documentId)}</div>` : ""}
    ${sale.customer?.address ? `<div><strong>DIRECCIÓN:</strong> ${escapeHtml(sale.customer.address)}</div>` : ""}
    <div><strong>TASA:</strong> Bs. ${escapeHtml(Number(sale.exchangeRate).toFixed(4))} / USD</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Cant.</th>
        <th>Descripción</th>
        <th class="num">Precio</th>
        <th class="num">USD</th>
        ${isThermal ? "" : '<th class="num">Bs.</th>'}
      </tr>
    </thead>
    <tbody>${itemsRows}</tbody>
  </table>
  <div class="totals">
    <div class="row"><span>Subtotal USD:</span><span>${escapeHtml(fmtUsd(subtotalUsd))}</span></div>
    <div class="row"><span>Subtotal Bs.:</span><span>${escapeHtml(fmtBs(subtotalBs))}</span></div>
    ${Number(sale.ivaUsd ?? 0) > 0 ? `<div class="row"><span>IVA (16%):</span><span>${escapeHtml(fmtUsd(sale.ivaUsd))}</span></div>` : ""}
    ${Number(sale.igtfUsd ?? 0) > 0 ? `<div class="row"><span>IGTF (3%):</span><span>${escapeHtml(fmtUsd(sale.igtfUsd))}</span></div>` : ""}
    ${Number(sale.extraChargeUsd ?? 0) > 0 ? `<div class="row"><span>Cargo extra:</span><span>${escapeHtml(fmtUsd(sale.extraChargeUsd))}</span></div>` : ""}
    <div class="row grand"><span>TOTAL USD:</span><span>${escapeHtml(fmtUsd(sale.totalUsd))}</span></div>
    <div class="row grand"><span>TOTAL BS.:</span><span>${escapeHtml(fmtBs(sale.totalBs))}</span></div>
    ${Number(sale.changeBs ?? 0) > 0 ? `<div class="row"><span>Vuelto:</span><span>${escapeHtml(fmtUsd(sale.changeUsd))} (${escapeHtml(fmtBs(sale.changeBs))})</span></div>` : ""}
    ${sale.pendingAccount ? `<div class="row"><span>Saldo pendiente:</span><span>${escapeHtml(fmtUsd(sale.pendingAccount.balanceUsd))}</span></div>` : ""}
  </div>
  ${sale.notes ? `<div class="notes"><strong>Observaciones:</strong> ${escapeHtml(sale.notes)}</div>` : ""}
  <div class="foot">Gracias por su compra</div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=820,height=740");
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

export function DeliveryNoteModal({
  sale,
  company,
  title = "Compra completada exitosamente",
  onClose,
}: {
  sale: DeliveryNoteSale;
  company: DeliveryNoteCompany | null;
  title?: string;
  onClose: () => void;
}) {
  const companyName = company?.name || "Nova Work";
  const subtotalUsd = sale.subtotalUsd ?? sale.totalUsd;

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section aria-modal="true" className="dialog wide delivery-note-dialog" role="dialog">
        <header className="dialog-header">
          <div>
            <h2>{title}</h2>
            <p>Nota de entrega #{sale.number} · {fmtDate(sale.createdAt)}</p>
          </div>
          <button aria-label="Cerrar" className="icon-button" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </header>

        <div className="dialog-body">
          <div className="delivery-note-sheet">
            <div className="delivery-note-head">
              {company?.logoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img alt={companyName} className="delivery-note-logo" src={company.logoUrl} />
              ) : (
                <div className="delivery-note-logo-text">{companyName}</div>
              )}
              <div className="delivery-note-company">
                <strong>{companyName}</strong>
                {company?.address && <span>{company.address}</span>}
                {company?.phone && <span>Tel: {company.phone}</span>}
                {company?.taxId && <span>R.I.F.: {company.taxId}</span>}
              </div>
            </div>

            <div className="delivery-note-meta">
              <div>
                <span>CLIENTE:</span> <strong>{sale.customer?.name ?? "Consumidor final"}</strong>
              </div>
              <div>
                <span>NOTA DE ENTREGA:</span> <strong>#{sale.number}</strong>
              </div>
              <div>
                <span>FECHA:</span> <strong>{fmtDate(sale.createdAt)}</strong>
              </div>
              <div>
                <span>CONDICIÓN:</span>{" "}
                <strong>{sale.paymentCondition === "CREDIT" ? "Crédito" : "Contado"}</strong>
              </div>
              {sale.customer?.documentId && (
                <div>
                  <span>CÉDULA / RIF:</span> <strong>{sale.customer.documentId}</strong>
                </div>
              )}
              {sale.customer?.address && (
                <div>
                  <span>DIRECCIÓN:</span> <strong>{sale.customer.address}</strong>
                </div>
              )}
            </div>

            <div className="table-scroll">
              <table className="delivery-note-table">
                <thead>
                  <tr>
                    <th>Cantidad</th>
                    <th>Descripción</th>
                    <th className="num">Precio USD</th>
                    <th className="num">Total USD</th>
                    <th className="num">Total Bs</th>
                  </tr>
                </thead>
                <tbody>
                  {sale.items.map((item) => (
                    <tr key={item.id}>
                      <td>{fmtQty(item.quantity)} {item.unit}</td>
                      <td>{item.productName}</td>
                      <td className="num">{fmtUsd(item.unitPriceUsd)}</td>
                      <td className="num">{fmtUsd(item.subtotalUsd)}</td>
                      <td className="num">{fmtBs(item.subtotalBs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="delivery-note-totals">
              <div>
                <span>Subtotal USD:</span>
                <strong>{fmtUsd(subtotalUsd)}</strong>
              </div>
              {Number(sale.ivaUsd ?? 0) > 0 && (
                <div>
                  <span>IVA (16%):</span>
                  <strong>{fmtUsd(sale.ivaUsd)}</strong>
                </div>
              )}
              {Number(sale.igtfUsd ?? 0) > 0 && (
                <div>
                  <span>IGTF (3%):</span>
                  <strong>{fmtUsd(sale.igtfUsd)}</strong>
                </div>
              )}
              {Number(sale.extraChargeUsd ?? 0) > 0 && (
                <div>
                  <span>Cargo extra:</span>
                  <strong>{fmtUsd(sale.extraChargeUsd)}</strong>
                </div>
              )}
              <div className="is-grand">
                <span>TOTAL USD:</span>
                <strong>{fmtUsd(sale.totalUsd)}</strong>
              </div>
              <div className="is-grand">
                <span>TOTAL BS. (Tasa {Number(sale.exchangeRate).toFixed(4)}):</span>
                <strong>{fmtBs(sale.totalBs)}</strong>
              </div>
              {Number(sale.changeBs ?? 0) > 0 && (
                <div className="is-change">
                  <span>Vuelto entregado:</span>
                  <strong>
                    {fmtUsd(sale.changeUsd)} ({fmtBs(sale.changeBs)})
                  </strong>
                </div>
              )}
              {sale.pendingAccount && (
                <div className="is-pending">
                  <span>Saldo pendiente (Cuenta #{sale.pendingAccount.number}):</span>
                  <strong>{fmtUsd(sale.pendingAccount.balanceUsd)}</strong>
                </div>
              )}
            </div>

            {sale.notes && (
              <div className="delivery-note-notes">
                <strong>Observaciones:</strong> {sale.notes}
              </div>
            )}
          </div>
        </div>

        <footer className="dialog-actions delivery-note-actions">
          <button
            className="button-secondary"
            onClick={() => printDeliveryNote(sale, company, "letter")}
            type="button"
          >
            <Printer size={15} /> Imprimir (Carta)
          </button>
          <button
            className="button-primary"
            onClick={() => printDeliveryNote(sale, company, "80mm")}
            type="button"
          >
            <Printer size={15} /> Imprimir (80mm)
          </button>
          <button className="button-secondary" onClick={onClose} type="button">
            <Check size={15} /> Aceptar
          </button>
        </footer>
      </section>
    </div>
  );
}
