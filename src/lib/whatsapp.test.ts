import { describe, expect, it } from "vitest";
import {
  buildPendingAccountWhatsappMessage,
  buildWhatsappUrl,
  formatWhatsappPhone,
} from "@/lib/whatsapp";

describe("whatsapp helpers", () => {
  it("formats Venezuelan and international phone numbers", () => {
    expect(formatWhatsappPhone("0414-1234567")).toBe("584141234567");
    expect(formatWhatsappPhone("0412 573 1804")).toBe("584125731804");
    expect(formatWhatsappPhone("424-7832938")).toBe("584247832938");
    expect(formatWhatsappPhone("+58 416 0778730")).toBe("584160778730");
    expect(formatWhatsappPhone("")).toBeNull();
    expect(formatWhatsappPhone("123")).toBeNull();
  });

  it("builds wa.me URLs with encoded message", () => {
    const url = buildWhatsappUrl("0414-1234567", "Hola mundo");
    expect(url).toBe("https://wa.me/584141234567?text=Hola%20mundo");
    expect(buildWhatsappUrl(null, "Hola")).toBeNull();
  });

  it("builds a pending account reminder message", () => {
    const msg = buildPendingAccountWhatsappMessage({
      customerName: "Cliente: LAMPI MOTORS C.A",
      accountNumber: 42,
      balanceUsd: "1459.05",
      dueDate: "2026-05-12",
      customComment: "Favor confirmar fecha de pago.",
    });
    expect(msg).toContain("LAMPI MOTORS C.A");
    expect(msg).toContain("#42");
    expect(msg).toContain("$1459.05");
    expect(msg).toContain("2026-05-12");
    expect(msg).toContain("Favor confirmar fecha de pago.");
  });

  it("includes company name and cordial greeting for receivable and payable", () => {
    const rec = buildPendingAccountWhatsappMessage({
      customerName: "María Pérez",
      accountNumber: 10,
      balanceUsd: "120.00",
      companyName: "Nova Work C.A.",
      accountType: "RECEIVABLE",
    });
    expect(rec).toContain("Nova Work C.A.");
    expect(rec).toContain("Estimado/a María Pérez");

    const pay = buildPendingAccountWhatsappMessage({
      customerName: "Distribuidora Sur",
      accountNumber: 15,
      balanceUsd: "300.00",
      companyName: "Nova Work C.A.",
      accountType: "PAYABLE",
    });
    expect(pay).toContain("Nova Work C.A.");
    expect(pay).toContain("cuenta por pagar #15");
  });
});
