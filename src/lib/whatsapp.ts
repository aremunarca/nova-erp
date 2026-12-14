export function formatWhatsappPhone(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, "");
  if (!digits) return null;

  // Venezuela: 0414-1234567 (11 dígitos con 0 inicial) -> 584141234567
  if (digits.length === 11 && digits.startsWith("0")) {
    return `58${digits.slice(1)}`;
  }
  // Venezuela sin 0 inicial: 4141234567 (10 dígitos) -> 584141234567
  if (digits.length === 10 && (digits.startsWith("4") || digits.startsWith("2"))) {
    return `58${digits}`;
  }
  // Número internacional completo (>= 10 dígitos)
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

export function buildWhatsappUrl(
  rawPhone: string | null | undefined,
  message: string,
): string | null {
  const formatted = formatWhatsappPhone(rawPhone);
  if (!formatted) return null;
  const text = message.trim();
  if (!text) return `https://wa.me/${formatted}`;
  return `https://wa.me/${formatted}?text=${encodeURIComponent(text)}`;
}

export function buildPendingAccountWhatsappMessage(params: {
  customerName: string;
  accountNumber: number;
  balanceUsd: string;
  dueDate?: string | null;
  customComment?: string | null;
  companyName?: string | null;
  accountType?: "RECEIVABLE" | "PAYABLE";
}): string {
  const cleanName = params.customerName.replace(/^Cliente:\s*/i, "").trim();
  const company = params.companyName?.trim();
  const fromPart = company ? ` desde *${company}*` : "";
  const duePart = params.dueDate ? ` (vencimiento: ${params.dueDate})` : "";

  const base =
    params.accountType === "PAYABLE"
      ? `Estimado/a ${cleanName}, ¡esperamos que se encuentre muy bien! Le saludamos cordialmente${fromPart} respecto a la cuenta por pagar #${params.accountNumber} con saldo de *$${params.balanceUsd}*${duePart}, para coordinar el pago correspondiente. ¡Muchas gracias!`
      : `Estimado/a ${cleanName}, ¡esperamos que se encuentre muy bien! Le saludamos cordialmente${fromPart} para recordarle de su cuenta pendiente #${params.accountNumber} con saldo de *$${params.balanceUsd}*${duePart}. Quedamos atentos a cualquier consulta o confirmación. ¡Muchas gracias!`;

  const extra = params.customComment?.trim();
  return extra ? `${base}\n\n${extra}` : base;
}
