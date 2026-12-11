"use client";

import Image from "next/image";
import {
  AlertCircle,
  Barcode,
  Check,
  ChevronDown,
  CircleHelp,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DeliveryNoteModal,
  type DeliveryNoteCompany,
  type DeliveryNoteSale,
} from "@/components/delivery-note-modal";
import { SearchableSelect } from "@/components/searchable-select";
import { ExchangeRateSelect } from "@/components/exchange-rate-select";

type Product = {
  id: string;
  sku: string | null;
  name: string;
  category: string | null;
  location: string | null;
  type: "GOODS" | "RAW_MATERIAL" | "RECIPE" | "SERVICE";
  unit: string;
  priceUsd: string;
  stock: string;
};

type ProductResponse = {
  products: Product[];
  recentProducts: Product[];
  categories: string[];
  locations: string[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

type Customer = {
  id: string;
  name: string;
  documentId: string | null;
};

type CustomerResponse = {
  customers: Customer[];
};

type ExchangeRate = {
  rate: string;
  date: string;
  source: string;
  sourceUrl: string;
};

type CartLine = {
  product: Product;
  quantity: string;
};

type ReceiptLine = {
  productName: string;
  sku: string | null;
  unit: string;
  quantity: string;
  unitPriceUsd: string;
  subtotalUsd: string;
  subtotalBs: string;
};

type PaymentMethod = "CASH" | "CARD" | "TRANSFER";
type PaymentCurrency = "VES" | "USD";

type BankPaymentMethodOption = {
  id: string;
  name: string;
  commissionPct: string;
  bankAccountId: string;
  bankAccountName: string;
  currency: PaymentCurrency;
};

type BankAccountSummary = {
  id: string;
  name: string;
  currency: PaymentCurrency;
  balance: string;
};

type PaymentChoice = {
  key: string;
  label: string;
  method: PaymentMethod;
  currency: PaymentCurrency;
  bankAccountId: string | null;
  bankPaymentMethodId: string | null;
  paymentMethodName: string;
};

type SalePayment = {
  method: PaymentMethod;
  currency: PaymentCurrency;
  amount: string;
  choiceKey?: string;
  bankAccountId?: string | null;
  bankPaymentMethodId?: string | null;
  paymentMethodName?: string | null;
};

type PaymentDraft = SalePayment & { id: string; choiceKey: string };

type CompletedSale = DeliveryNoteSale & {
  exchangeRateDate?: string;
};

function inferPaymentMethod(name: string): PaymentMethod {
  const lower = name.toLowerCase();
  if (/efectivo|caja|cash/.test(lower)) return "CASH";
  if (/pos|punto|tarjeta|debito|débito|credito|crédito|card/.test(lower)) return "CARD";
  return "TRANSFER";
}

type PrintRequest = {
  title: "Cotización" | "Pedido";
  number: string;
  date: string;
  customer: string;
  exchangeRate: string;
  totalUsd: string;
  totalBs: string;
  items: ReceiptLine[];
  payments?: SalePayment[];
  size: "letter" | "80mm" | "58mm";
};

type Currency = "USD" | "VES";
type CategoryFilter = "all" | "uncategorized" | string;

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Ocurrió un error inesperado.";
}

async function responseBody(response: Response) {
  const body: unknown = await response.json();
  const message =
    typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
      ? body.error
      : "La solicitud no pudo completarse.";

  if (!response.ok) {
    throw new Error(message);
  }

  return body;
}

function formatNumber(value: number, maximumFractionDigits = 2) {
  return new Intl.NumberFormat("es-VE", {
    maximumFractionDigits,
    minimumFractionDigits: maximumFractionDigits,
  }).format(value);
}

function formatMoney(value: number | string, currency: Currency) {
  const amount = typeof value === "number" ? value : Number(value);
  const formatted = formatNumber(Number.isFinite(amount) ? amount : 0);
  return currency === "VES" ? `Bs ${formatted}` : `$${formatted}`;
}

function formatDate(value: string, withTime = false) {
  const date = new Date(value.length === 10 ? `${value}T12:00:00.000Z` : value);
  return new Intl.DateTimeFormat("es-VE", {
    dateStyle: "medium",
    ...(withTime && { timeStyle: "short" }),
  }).format(date);
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function paymentMethodLabel(method: PaymentMethod) {
  switch (method) {
    case "CASH":
      return "Efectivo";
    case "CARD":
      return "Tarjeta";
    case "TRANSFER":
      return "Transferencia";
  }
}

function paymentAmountInBs(payment: SalePayment, rate: number) {
  const amount = Number(payment.amount);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return payment.currency === "USD" ? roundMoney(amount * rate) : roundMoney(amount);
}

function makeReceiptLine(
  product: Product,
  quantity: number,
  rate: number,
): ReceiptLine {
  const subtotalUsd = roundMoney(Number(product.priceUsd) * quantity);
  return {
    productName: product.name,
    sku: product.sku,
    unit: product.unit,
    quantity: quantity.toFixed(3),
    unitPriceUsd: Number(product.priceUsd).toFixed(6),
    subtotalUsd: subtotalUsd.toFixed(2),
    subtotalBs: roundMoney(subtotalUsd * rate).toFixed(2),
  };
}

export function SalesModule() {
  const [products, setProducts] = useState<Product[]>([]);
  const [recentProducts, setRecentProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [rate, setRate] = useState<ExchangeRate | null>(null);
  const [productError, setProductError] = useState<string | null>(null);
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const [saleError, setSaleError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>("all");
  const [selectedLocation, setSelectedLocation] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customerForm, setCustomerForm] = useState({
    name: "",
    documentId: "",
    phone: "",
    email: "",
    address: "",
  });
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerModalError, setCustomerModalError] = useState<string | null>(null);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [paymentCondition, setPaymentCondition] = useState<"CASH" | "CREDIT">("CASH");
  const [dueDate, setDueDate] = useState("");
  const [dueDays, setDueDays] = useState("");
  const [customRateInput, setCustomRateInput] = useState("");
  const [applyIva, setApplyIva] = useState(false);
  const [applyIgtf, setApplyIgtf] = useState(false);
  const [extraChargeInput, setExtraChargeInput] = useState("");
  const [saleNotes, setSaleNotes] = useState("");
  const [changeAccountKey, setChangeAccountKey] = useState("");
  const [bankMethods, setBankMethods] = useState<BankPaymentMethodOption[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccountSummary[]>([]);
  const [currency, setCurrency] = useState<Currency>("VES");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [payments, setPayments] = useState<PaymentDraft[]>([]);
  const [page, setPage] = useState(1);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [totalProducts, setTotalProducts] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [loadingRate, setLoadingRate] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [savingSale, setSavingSale] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [completedSale, setCompletedSale] = useState<CompletedSale | null>(null);
  const [completedCompany, setCompletedCompany] = useState<DeliveryNoteCompany | null>(null);
  const [printRequest, setPrintRequest] = useState<PrintRequest | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const customerBoxRef = useRef<HTMLDivElement>(null);
  const paymentSequence = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (page === 1) {
        setLoadingProducts(true);
        setProductError(null);
      } else {
        setLoadingMore(true);
      }

      const params = new URLSearchParams({
        search,
        category: selectedCategory === "all" ? "" : selectedCategory,
        location: selectedLocation,
        page: String(page),
      });

      try {
        const response = await fetch(`/api/products?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = (await responseBody(response)) as ProductResponse;
        setProducts((current) =>
          page === 1 ? result.products : [...current, ...result.products],
        );
        setRecentProducts(result.recentProducts);
        setCategories(result.categories);
        setLocations(result.locations);
        setTotalProducts(result.total);
        setHasMore(result.hasMore);
      } catch (error) {
        if (!controller.signal.aborted) {
          setProductError(getErrorMessage(error));
          if (page === 1) {
            setProducts([]);
            setRecentProducts([]);
            setTotalProducts(0);
          }
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingProducts(false);
          setLoadingMore(false);
        }
      }
    }, 140);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [catalogVersion, page, search, selectedCategory, selectedLocation]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingCustomers(true);
      try {
        const params = new URLSearchParams({
          status: "active",
          page: "1",
          pageSize: "50",
        });
        const q = customerQuery.trim();
        const selectedLabel = selectedCustomer
          ? `${selectedCustomer.name}${selectedCustomer.documentId ? ` · ${selectedCustomer.documentId}` : ""}`
          : "";
        if (q && q !== selectedLabel) {
          params.set("search", q);
        }
        const response = await fetch(`/api/customers?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = (await responseBody(response)) as CustomerResponse;
        setCustomers(result.customers);
        setCustomerError(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          setCustomerError(getErrorMessage(error));
          setCustomers([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingCustomers(false);
        }
      }
    }, 160);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [customerQuery, selectedCustomer]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/bank-payment-methods", { cache: "no-store", signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch("/api/bank-accounts?status=active", { cache: "no-store", signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([methodsBody, accountsBody]) => {
      if (controller.signal.aborted) return;
      if (Array.isArray(methodsBody?.methods)) setBankMethods(methodsBody.methods);
      if (Array.isArray(accountsBody?.accounts)) setBankAccounts(accountsBody.accounts);
    });
    return () => controller.abort();
  }, [catalogVersion]);

  const paymentChoices = useMemo<PaymentChoice[]>(() => {
    const fromMethods: PaymentChoice[] = bankMethods.map((m) => ({
      key: `bm:${m.id}`,
      label: `${m.name} · ${m.bankAccountName} (${m.currency})`,
      method: inferPaymentMethod(m.name),
      currency: m.currency,
      bankAccountId: m.bankAccountId,
      bankPaymentMethodId: m.id,
      paymentMethodName: m.name,
    }));
    const accountsWithMethods = new Set(bankMethods.map((m) => m.bankAccountId));
    const fromAccounts: PaymentChoice[] = bankAccounts
      .filter((a) => !accountsWithMethods.has(a.id))
      .map((a) => ({
        key: `ba:${a.id}`,
        label: `${a.name} (${a.currency})`,
        method: inferPaymentMethod(a.name),
        currency: a.currency,
        bankAccountId: a.id,
        bankPaymentMethodId: null,
        paymentMethodName: a.name,
      }));
    const fallbacks: PaymentChoice[] = [
      { key: "raw:CASH:VES", label: "Efectivo (Bs · sin cuenta)", method: "CASH", currency: "VES", bankAccountId: null, bankPaymentMethodId: null, paymentMethodName: "Efectivo Bs" },
      { key: "raw:CASH:USD", label: "Efectivo (USD · sin cuenta)", method: "CASH", currency: "USD", bankAccountId: null, bankPaymentMethodId: null, paymentMethodName: "Efectivo USD" },
      { key: "raw:CARD:VES", label: "Tarjeta (Bs · sin cuenta)", method: "CARD", currency: "VES", bankAccountId: null, bankPaymentMethodId: null, paymentMethodName: "Tarjeta" },
      { key: "raw:TRANSFER:VES", label: "Transferencia (Bs · sin cuenta)", method: "TRANSFER", currency: "VES", bankAccountId: null, bankPaymentMethodId: null, paymentMethodName: "Transferencia" },
    ];
    return [...fromMethods, ...fromAccounts, ...fallbacks];
  }, [bankMethods, bankAccounts]);

  const changeAccountOptions = useMemo(() => {
    return [
      { value: "", label: "No descontar de cuenta" },
      ...bankAccounts.map((a) => ({
        value: a.id,
        label: `${a.name} (${a.currency} · ${a.balance})`,
      })),
    ];
  }, [bankAccounts]);

  useEffect(() => {
    if (!customerMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (customerBoxRef.current && !customerBoxRef.current.contains(event.target as Node)) {
        setCustomerMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [customerMenuOpen]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadRate() {
      setLoadingRate(true);
      setRateError(null);
      try {
        const response = await fetch("/api/exchange-rate", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = (await responseBody(response)) as ExchangeRate;
        setRate(result);
      } catch (error) {
        if (!controller.signal.aborted) {
          setRate(null);
          setRateError(getErrorMessage(error));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingRate(false);
        }
      }
    }

    void loadRate();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!printRequest) return;

    const clearPrintRequest = () => setPrintRequest(null);
    window.addEventListener("afterprint", clearPrintRequest);
    const timer = window.setTimeout(() => window.print(), 80);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", clearPrintRequest);
    };
  }, [printRequest]);

  const cartTotal = useMemo(() => {
    const rateValue = Number(rate?.rate ?? 0);
    const lines = cart.flatMap((line) => {
      const quantity = Number(line.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) return [];
      return [makeReceiptLine(line.product, quantity, rateValue)];
    });

    const totalUsd = roundMoney(
      lines.reduce((total, line) => total + Number(line.subtotalUsd), 0),
    );
    const totalBs = roundMoney(
      lines.reduce((total, line) => total + Number(line.subtotalBs), 0),
    );

    return { lines, totalUsd, totalBs };
  }, [cart, rate]);

  const allCategories = useMemo(() => {
    const fromApi = categories.filter(
      (category) =>
        category.toLocaleLowerCase() !== "materia prima" &&
        category.toLocaleLowerCase() !== "sin categoría",
    );
    return [...new Set(fromApi)];
  }, [categories]);

  const validCart =
    cart.length > 0 &&
    cartTotal.totalUsd > 0 &&
    cartTotal.totalBs > 0 &&
    cart.every((line) => {
      const quantity = Number(line.quantity);
      return (
        Number.isFinite(quantity) &&
        quantity > 0 &&
        Math.abs(quantity * 1_000 - Math.round(quantity * 1_000)) < 0.000001 &&
        (line.product.type === "SERVICE" || quantity <= Number(line.product.stock)) &&
        Number(line.product.priceUsd) > 0
      );
    });

  const parsedCustomRate = Number(customRateInput);
  const effectiveRate =
    checkoutOpen && customRateInput.trim() !== "" && Number.isFinite(parsedCustomRate) && parsedCustomRate > 0
      ? parsedCustomRate
      : Number(rate?.rate ?? 0);
  const customRateActive =
    Boolean(rate) &&
    customRateInput.trim() !== "" &&
    Number.isFinite(parsedCustomRate) &&
    parsedCustomRate > 0 &&
    Math.abs(parsedCustomRate - Number(rate?.rate ?? 0)) > 0.000001;

  const subtotalUsd = cartTotal.totalUsd;
  const extraChargeUsd = Math.max(0, roundMoney(Number(extraChargeInput) || 0));
  const ivaUsd = applyIva ? roundMoney(subtotalUsd * 0.16) : 0;
  const usdPaidSum = roundMoney(
    payments.reduce(
      (sum, payment) => (payment.currency === "USD" ? sum + (Number(payment.amount) || 0) : sum),
      0,
    ),
  );
  const igtfUsd = applyIgtf ? roundMoney(usdPaidSum * 0.03) : 0;
  const finalTotalUsd = roundMoney(subtotalUsd + ivaUsd + igtfUsd + extraChargeUsd);
  const finalTotalBs =
    applyIva || applyIgtf || extraChargeUsd > 0 || customRateActive
      ? roundMoney(finalTotalUsd * effectiveRate)
      : cartTotal.totalBs;

  const paymentTotalBs = roundMoney(
    payments.reduce(
      (total, payment) => total + paymentAmountInBs(payment, effectiveRate),
      0,
    ),
  );
  const validPaymentAmounts =
    payments.every((payment) => {
      const amount = Number(payment.amount);
      return (
        Number.isFinite(amount) &&
        amount > 0 &&
        amount <= 1_000_000_000 &&
        Math.abs(amount * 100 - Math.round(amount * 100)) < 0.000001 &&
        (Boolean(payment.bankAccountId) || payment.method === "CASH" || payment.currency === "VES")
      );
    });
  const paymentDifference = roundMoney(finalTotalBs - paymentTotalBs);
  const changeBs =
    paymentCondition === "CASH" && paymentDifference < -0.009
      ? roundMoney(Math.abs(paymentDifference))
      : 0;
  const changeUsd = changeBs > 0 && effectiveRate > 0 ? roundMoney(changeBs / effectiveRate) : 0;
  const paymentValidationMessage =
    paymentCondition === "CREDIT" && !customerId
      ? "Selecciona un cliente para registrar una venta a crédito."
      : paymentCondition === "CASH" && !payments.length
        ? "Agrega al menos un medio de pago."
        : payments.length > 0 && !validPaymentAmounts
          ? "Los montos deben ser positivos, tener hasta 2 decimales y no superar 1.000.000.000."
          : effectiveRate <= 0
            ? "La tasa de cambio debe ser mayor que cero."
            : paymentCondition === "CASH" && paymentDifference > 0.02
              ? `Falta pagar ${formatMoney(paymentDifference, "VES")} (${formatMoney(paymentDifference / effectiveRate, "USD")}).`
              : paymentCondition === "CREDIT" && paymentDifference < -0.02
                ? `El abono inicial excede el total por ${formatMoney(Math.abs(paymentDifference), "VES")}.`
                : null;
  const validPayments = paymentValidationMessage === null;

  function changeFilters(update: () => void) {
    setPage(1);
    setProducts([]);
    update();
  }

  function addProduct(product: Product) {
    setSaleError(null);
    setNotice(null);
    if (Number(product.priceUsd) <= 0) {
      setSaleError(`Configura un precio mayor que cero para ${product.name}.`);
      return;
    }

    const existing = cart.find((line) => line.product.id === product.id);
    const nextQuantity = Number(existing?.quantity ?? 0) + 1;
    if (product.type !== "SERVICE" && nextQuantity > Number(product.stock)) {
      setSaleError(`No hay existencias suficientes de ${product.name}.`);
      return;
    }

    setCart((current) => {
      if (existing) {
        return current.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: nextQuantity.toFixed(3) }
            : line,
        );
      }
      return [...current, { product, quantity: "1.000" }];
    });
  }

  function updateQuantity(productId: string, quantityText: string) {
    const quantity = Number(quantityText);
    setCart((current) =>
      current.map((line) =>
        line.product.id === productId ? { ...line, quantity: quantityText } : line,
      ),
    );

    if (!quantityText || !Number.isFinite(quantity) || quantity <= 0) {
      setSaleError("La cantidad debe ser un número mayor que cero.");
      return;
    }
    if (Math.abs(quantity * 1_000 - Math.round(quantity * 1_000)) >= 0.000001) {
      setSaleError("La cantidad admite hasta 3 decimales.");
      return;
    }
    const line = cart.find((entry) => entry.product.id === productId);
    if (line && line.product.type !== "SERVICE" && quantity > Number(line.product.stock)) {
      setSaleError(`No hay existencias suficientes de ${line.product.name}.`);
      return;
    }
    setSaleError(null);
  }

  function adjustQuantity(line: CartLine, amount: number) {
    const nextQuantity = Number(line.quantity) + amount;
    if (nextQuantity <= 0) {
      setCart((current) => current.filter((entry) => entry.product.id !== line.product.id));
      return;
    }
    if (
      line.product.type !== "SERVICE" &&
      nextQuantity > Number(line.product.stock)
    ) {
      setSaleError(`No hay existencias suficientes de ${line.product.name}.`);
      return;
    }
    updateQuantity(line.product.id, nextQuantity.toFixed(3));
  }

  function requestQuote() {
    if (!rate || cartTotal.lines.length === 0) return;
    setPrintRequest({
      title: "Cotización",
      number: "—",
      date: new Date().toISOString(),
      customer: customers.find((customer) => customer.id === customerId)?.name ?? "Sin cliente",
      exchangeRate: rate.rate,
      totalUsd: cartTotal.totalUsd.toFixed(2),
      totalBs: cartTotal.totalBs.toFixed(2),
      items: cartTotal.lines,
      size: "letter",
    });
  }

  function createPaymentDraft(amountBs = "", amountUsd = ""): PaymentDraft {
    paymentSequence.current += 1;
    const defaultChoice = paymentChoices[0];
    const initialAmount =
      defaultChoice?.currency === "USD" ? amountUsd : amountBs;
    return {
      id: `payment-${paymentSequence.current}`,
      choiceKey: defaultChoice?.key ?? "raw:CASH:VES",
      method: defaultChoice?.method ?? "CASH",
      currency: defaultChoice?.currency ?? "VES",
      bankAccountId: defaultChoice?.bankAccountId ?? null,
      bankPaymentMethodId: defaultChoice?.bankPaymentMethodId ?? null,
      paymentMethodName: defaultChoice?.paymentMethodName ?? "Efectivo Bs",
      amount: initialAmount,
    };
  }

  function updatePaymentChoice(paymentId: string, choiceKey: string) {
    const choice = paymentChoices.find((c) => c.key === choiceKey);
    if (!choice) return;
    setPayments((current) =>
      current.map((payment) => {
        if (payment.id !== paymentId) return payment;
        const currencyChanged = payment.currency !== choice.currency;
        const nextAmount =
          currencyChanged && current.length === 1 && paymentCondition === "CASH"
            ? (choice.currency === "USD" ? finalTotalUsd : finalTotalBs).toFixed(2)
            : currencyChanged
              ? ""
              : payment.amount;
        return {
          ...payment,
          choiceKey: choice.key,
          method: choice.method,
          currency: choice.currency,
          bankAccountId: choice.bankAccountId,
          bankPaymentMethodId: choice.bankPaymentMethodId,
          paymentMethodName: choice.paymentMethodName,
          amount: nextAmount,
        };
      }),
    );
  }

  function updatePaymentAmount(paymentId: string, amount: string) {
    setPayments((current) =>
      current.map((payment) => (payment.id === paymentId ? { ...payment, amount } : payment)),
    );
  }

  function updateDueDays(rawDays: string) {
    setDueDays(rawDays);
    const days = Number.parseInt(rawDays, 10);
    if (Number.isFinite(days) && days >= 0 && days <= 3650) {
      const target = new Date();
      target.setUTCDate(target.getUTCDate() + days);
      setDueDate(target.toISOString().slice(0, 10));
    } else if (rawDays === "") {
      setDueDate("");
    }
  }

  async function completeSale() {
    if (!validCart || !validPayments || effectiveRate <= 0) return;

    setSavingSale(true);
    setSaleError(null);
    const changeAccount = changeAccountKey
      ? bankAccounts.find((a) => a.id === changeAccountKey) ?? null
      : null;

    try {
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: customerId || null,
          paymentCondition,
          dueDate: paymentCondition === "CREDIT" && dueDate ? dueDate : null,
          customExchangeRate: customRateActive ? effectiveRate : null,
          applyIva,
          applyIgtf,
          extraChargeUsd,
          notes: saleNotes.trim() || null,
          change:
            changeBs > 0 && changeAccount
              ? {
                bankAccountId: changeAccount.id,
                paymentMethodName: changeAccount.name,
                currency: changeAccount.currency,
              }
              : null,
          items: cart.map((line) => ({
            productId: line.product.id,
            quantity: Number(line.quantity),
          })),
          payments: payments.map(
            ({ method, currency: payCurrency, amount, bankAccountId, bankPaymentMethodId, paymentMethodName }) => ({
              method,
              currency: payCurrency,
              amount: Number(amount),
              bankAccountId: bankAccountId ?? null,
              bankPaymentMethodId: bankPaymentMethodId ?? null,
              paymentMethodName: paymentMethodName ?? null,
            }),
          ),
        }),
      });
      const result = (await responseBody(response)) as {
        sale: CompletedSale;
        company?: DeliveryNoteCompany | null;
      };
      setCompletedSale(result.sale);
      setCompletedCompany(result.company ?? null);
      setCheckoutOpen(false);
      setCart([]);
      setPayments([]);
      setPaymentCondition("CASH");
      setDueDate("");
      setDueDays("");
      setApplyIva(false);
      setApplyIgtf(false);
      setExtraChargeInput("");
      setSaleNotes("");
      setChangeAccountKey("");
      setPage(1);
      setProducts([]);
      setCatalogVersion((current) => current + 1);
      setNotice("Venta registrada correctamente.");
    } catch (error) {
      setSaleError(getErrorMessage(error));
    } finally {
      setSavingSale(false);
    }
  }

  function startNewOrder() {
    setCompletedSale(null);
    setCompletedCompany(null);
    setSaleError(null);
    setNotice(null);
    setCustomerId("");
    setSelectedCustomer(null);
    setCustomerQuery("");
    setCustomerMenuOpen(false);
  }

  const filteredRecentProducts =
    selectedCategory === "all" && !search && !selectedLocation
      ? recentProducts
      : [];

  return (
    <section className="sales-page" aria-labelledby="sales-title">
      {!checkoutOpen ? (
        <>
          <div className="module-heading sales-module-heading">
            <div>
              <div className="module-title">
                <ShoppingCart aria-hidden="true" size={24} />
                <h1 id="sales-title">Ventas</h1>
              </div>
              <p>Punto de venta del comercio.</p>
            </div>
          </div>
          <div className="sales-toolbar">
            <div className="sales-context">
              {/*
              <div className="sales-context-item">
                <ShoppingCart aria-hidden="true" size={19} />
                <span>
                  <small>Canal de pedidos</small>
                  <strong>PRINCIPAL</strong>
                </span>
                <ChevronDown aria-hidden="true" size={14} />
              </div>
              */}
              <div className="sales-context-item location-filter">
                <Package aria-hidden="true" size={17} />
                <span>
                  <small>Ubicación</small>
                  <SearchableSelect
                    ariaLabel="Filtrar por ubicación"
                    onChange={(val) => changeFilters(() => setSelectedLocation(val))}
                    options={[
                      { value: "", label: "TODAS" },
                      ...locations.map((location) => ({ value: location, label: location })),
                    ]}
                    searchPlaceholder="Buscar ubicación..."
                    value={selectedLocation}
                  />
                </span>
              </div>
            </div>
            <div className="sales-toolbar-actions">
              <a
                className="sales-help"
                href="https://www.bcv.org.ve/estadisticas/tipo-cambio-de-referencia-smc"
                rel="noreferrer"
                target="_blank"
                title="Consultar tasa oficial en el sitio del BCV"
              >
                <CircleHelp aria-hidden="true" size={15} />
                Ayuda
              </a>
              <button
                aria-label={`Cambiar moneda de visualización a ${currency === "VES" ? "dólares" : "bolívares"}`}
                aria-pressed={currency === "VES"}
                className="currency-toggle"
                onClick={() => setCurrency((current) => (current === "VES" ? "USD" : "VES"))}
                type="button"
              >
                <span className={currency === "USD" ? "selected" : ""}>$</span>
                <span className="currency-toggle-track">
                  <span />
                </span>
                <span className={currency === "VES" ? "selected" : ""}>Bs</span>
              </button>
              <div className="bcv-rate" aria-live="polite">
                <span>Tasa de cambio (Bs/$)</span>
                <strong>{rate ? formatNumber(Number(rate.rate), 4) : loadingRate ? "…" : "—"}</strong>
                <button
                  aria-label="Actualizar tasa BCV"
                  className="rate-refresh"
                  disabled={loadingRate}
                  onClick={() => {
                    setLoadingRate(true);
                    setRateError(null);
                    void fetch("/api/exchange-rate", { cache: "no-store" })
                      .then(responseBody)
                      .then((result) => setRate(result as ExchangeRate))
                      .catch((error: unknown) => setRateError(getErrorMessage(error)))
                      .finally(() => setLoadingRate(false));
                  }}
                  type="button"
                >
                  <RefreshCw aria-hidden="true" size={13} />
                </button>
              </div>
            </div>
          </div>

          {rateError && (
            <SalesError
              link={rate?.sourceUrl ?? "https://www.bcv.org.ve/estadisticas/tipo-cambio-de-referencia-smc"}
              message={rateError}
            />
          )}
          {productError && <SalesError message={productError} />}
          {customerError && customerError !== productError && (
            <SalesError message={customerError} />
          )}
          {saleError && <SalesError message={saleError} />}
          {notice && (
            <div className="sales-notice success" role="status">
              <Check aria-hidden="true" size={16} />
              <span>{notice}</span>
              <button
                aria-label="Cerrar aviso"
                className="sales-notice-close"
                onClick={() => setNotice(null)}
                type="button"
              >
                <X size={14} />
              </button>
            </div>
          )}

          <div className="sales-layout">
            <div className="sales-catalog">
              <div className="sales-category-tabs" aria-label="Categorías de productos">
                <button
                  aria-pressed={selectedCategory === "all"}
                  className={selectedCategory === "all" ? "selected" : ""}
                  onClick={() => changeFilters(() => setSelectedCategory("all"))}
                  type="button"
                >
                  Todo
                </button>
                <button
                  aria-pressed={selectedCategory === "Materia Prima"}
                  className={selectedCategory === "Materia Prima" ? "selected" : ""}
                  onClick={() => changeFilters(() => setSelectedCategory("Materia Prima"))}
                  type="button"
                >
                  Materia Prima
                </button>
                <button
                  aria-pressed={selectedCategory === "uncategorized"}
                  className={selectedCategory === "uncategorized" ? "selected" : ""}
                  onClick={() => changeFilters(() => setSelectedCategory("uncategorized"))}
                  type="button"
                >
                  Sin Categoría
                </button>
                {allCategories.map((category) => (
                  <button
                    aria-pressed={selectedCategory === category}
                    className={selectedCategory === category ? "selected" : ""}
                    key={category}
                    onClick={() => changeFilters(() => setSelectedCategory(category))}
                    type="button"
                  >
                    {category}
                  </button>
                ))}
              </div>

              <div className="sales-search-row">
                <label className="sales-search">
                  <Search aria-hidden="true" size={17} />
                  <input
                    aria-label="Buscar productos"
                    onChange={(event) =>
                      changeFilters(() => setSearch(event.currentTarget.value))
                    }
                    placeholder="Buscar productos..."
                    ref={searchInput}
                    type="search"
                    value={search}
                  />
                </label>
                <button
                  className="sales-scan-button"
                  onClick={() => searchInput.current?.focus()}
                  type="button"
                >
                  <Barcode aria-hidden="true" size={16} />
                  Escanear
                </button>
              </div>

              {filteredRecentProducts.length > 0 && (
                <ProductSection
                  currency={currency}
                  loading={false}
                  onAdd={addProduct}
                  products={filteredRecentProducts}
                  rate={rate?.rate ?? null}
                  title="Recientes"
                />
              )}

              <ProductSection
                currency={currency}
                loading={loadingProducts}
                onAdd={addProduct}
                products={products}
                rate={rate?.rate ?? null}
                title={search || selectedCategory !== "all" || selectedLocation ? "Productos encontrados" : "Productos"}
              />

              {!productError && !loadingProducts && products.length === 0 && (
                <div className="sales-empty-products">
                  <Package aria-hidden="true" size={29} />
                  <strong>
                    {search || selectedCategory !== "all" || selectedLocation
                      ? "No hay productos que coincidan."
                      : "Todavía no hay productos activos."}
                  </strong>
                  <span>
                    El catálogo y las existencias se administrarán desde el módulo Inventario.
                  </span>
                </div>
              )}
              {productError && !loadingProducts && (
                <div className="sales-empty-products" role="status">
                  <Package aria-hidden="true" size={29} />
                  <strong>Catálogo no disponible.</strong>
                  <span>Verifica la conexión con la base de datos e inténtalo de nuevo.</span>
                </div>
              )}

              {hasMore && (
                <button
                  className="sales-load-more"
                  disabled={loadingMore}
                  onClick={() => setPage((current) => current + 1)}
                  type="button"
                >
                  {loadingMore ? "Cargando..." : "Cargar más productos"}
                </button>
              )}
              {!productError && totalProducts > 0 && (
                <p className="sales-product-count">
                  Mostrando {Math.min(products.length, totalProducts)} de {totalProducts} productos
                </p>
              )}
            </div>

            <aside className="sales-order" aria-labelledby="sales-order-title">
              <div className="sales-order-heading">
                <h2 id="sales-order-title">
                  <ShoppingCart aria-hidden="true" size={18} />
                  Pedido
                </h2>
                <span>{cart.length} {cart.length === 1 ? "producto" : "productos"}</span>
              </div>

              <div className="sales-customer-picker" ref={customerBoxRef}>
                <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "6px" }}>
                  <button
                    className="button-secondary"
                    onClick={() => {
                      setCustomerModalError(null);
                      setCustomerModalOpen(true);
                    }}
                    style={{ padding: "4px 10px", fontSize: "12px" }}
                    type="button"
                  >
                    + Registrar cliente
                  </button>
                </div>
                <div className="sales-customer-select">
                  <UserRound aria-hidden="true" size={16} />
                  <input
                    aria-label="Buscar cliente por cédula o nombre"
                    aria-expanded={customerMenuOpen}
                    autoComplete="off"
                    onChange={(event) => {
                      const val = event.currentTarget.value;
                      setCustomerQuery(val);
                      setCustomerMenuOpen(true);
                      if (!val.trim()) {
                        setCustomerId("");
                        setSelectedCustomer(null);
                      }
                    }}
                    onFocus={() => setCustomerMenuOpen(true)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setCustomerMenuOpen(false);
                    }}
                    placeholder={loadingCustomers ? "Cargando clientes..." : "Buscar por cédula o nombre (Sin cliente)"}
                    type="text"
                    value={customerQuery}
                  />
                  {(customerId || customerQuery) ? (
                    <button
                      aria-label="Limpiar cliente"
                      className="sales-customer-clear"
                      onClick={() => {
                        setCustomerId("");
                        setSelectedCustomer(null);
                        setCustomerQuery("");
                        setCustomerMenuOpen(false);
                      }}
                      type="button"
                    >
                      <X size={14} />
                    </button>
                  ) : (
                    <button
                      aria-label="Mostrar lista de clientes"
                      className="sales-customer-clear"
                      onClick={() => setCustomerMenuOpen((open) => !open)}
                      type="button"
                    >
                      <ChevronDown aria-hidden="true" size={15} />
                    </button>
                  )}
                </div>

                {customerMenuOpen && (
                  <ul className="sales-customer-list" role="listbox" aria-label="Clientes">
                    <li>
                      <button
                        className={`sales-customer-option ${customerId === "" ? "selected" : ""}`}
                        onClick={() => {
                          setCustomerId("");
                          setSelectedCustomer(null);
                          setCustomerQuery("");
                          setCustomerMenuOpen(false);
                        }}
                        type="button"
                      >
                        <span>Sin cliente</span>
                      </button>
                    </li>
                    {customers
                      .filter((c) => {
                        const q = customerQuery.trim().toLowerCase();
                        if (
                          !q ||
                          (selectedCustomer &&
                            q ===
                            `${selectedCustomer.name}${selectedCustomer.documentId ? ` · ${selectedCustomer.documentId}` : ""}`.toLowerCase())
                        ) {
                          return true;
                        }
                        return (
                          c.name.toLowerCase().includes(q) ||
                          (c.documentId ?? "").toLowerCase().includes(q)
                        );
                      })
                      .map((customer) => (
                        <li key={customer.id}>
                          <button
                            className={`sales-customer-option ${customerId === customer.id ? "selected" : ""}`}
                            onClick={() => {
                              setCustomerId(customer.id);
                              setSelectedCustomer(customer);
                              setCustomerQuery(
                                `${customer.name}${customer.documentId ? ` · ${customer.documentId}` : ""}`,
                              );
                              setCustomerMenuOpen(false);
                            }}
                            type="button"
                          >
                            <span>{customer.name}</span>
                            {customer.documentId && <small>{customer.documentId}</small>}
                          </button>
                        </li>
                      ))}
                    {!loadingCustomers &&
                      customers.filter((c) => {
                        const q = customerQuery.trim().toLowerCase();
                        if (
                          !q ||
                          (selectedCustomer &&
                            q ===
                            `${selectedCustomer.name}${selectedCustomer.documentId ? ` · ${selectedCustomer.documentId}` : ""}`.toLowerCase())
                        ) {
                          return true;
                        }
                        return (
                          c.name.toLowerCase().includes(q) ||
                          (c.documentId ?? "").toLowerCase().includes(q)
                        );
                      }).length === 0 && (
                        <li className="sales-customer-empty">No se encontraron clientes</li>
                      )}
                  </ul>
                )}
              </div>

              <div className="sales-rate-note">
                <span>Tasa de cambio (Bs/$)</span>
                <strong>{rate ? formatNumber(Number(rate.rate), 4) : "No disponible"}</strong>
                {rate && (
                  <a href={rate.sourceUrl} rel="noreferrer" target="_blank">
                    BCV · {formatDate(rate.date)}
                  </a>
                )}
                {!rate && loadingRate && <span>Consultando fuente oficial…</span>}
              </div>

              <div className="sales-cart-lines" aria-live="polite">
                {cart.length === 0 ? (
                  <div className="sales-empty-cart">
                    <div className="sales-empty-cart-icon">
                      <ShoppingCart aria-hidden="true" size={24} />
                    </div>
                    <span>Agrega productos al pedido</span>
                  </div>
                ) : (
                  cart.map((line) => (
                    <CartRow
                      currency={currency}
                      key={line.product.id}
                      line={line}
                      onAdjust={adjustQuantity}
                      onRemove={() =>
                        setCart((current) =>
                          current.filter((entry) => entry.product.id !== line.product.id),
                        )
                      }
                      onUpdate={updateQuantity}
                      rate={rate?.rate ?? null}
                    />
                  ))
                )}
              </div>

              <div className="sales-order-footer">
                <div className="sales-total-row">
                  <span>Subtotal</span>
                  <div>
                    <strong>
                      {currency === "VES" && !rate
                        ? "—"
                        : formatMoney(currency === "VES" ? cartTotal.totalBs : cartTotal.totalUsd, currency)}
                    </strong>
                    <small>
                      {currency === "VES"
                        ? formatMoney(cartTotal.totalUsd, "USD")
                        : rate
                          ? formatMoney(cartTotal.totalBs, "VES")
                          : "—"}
                    </small>
                  </div>
                </div>
                <div className="sales-total-row grand-total">
                  <span>Total</span>
                  <strong>
                    {currency === "VES" && !rate
                      ? "—"
                      : formatMoney(currency === "VES" ? cartTotal.totalBs : cartTotal.totalUsd, currency)}
                  </strong>
                </div>
                <button
                  className="sales-checkout-button"
                  disabled={!validCart || !rate || loadingRate || savingSale}
                  onClick={() => {
                    setSaleError(null);
                    setCustomRateInput(rate ? rate.rate : "");
                    setApplyIva(false);
                    setApplyIgtf(false);
                    setExtraChargeInput("");
                    setSaleNotes("");
                    setChangeAccountKey("");
                    setPayments([
                      createPaymentDraft(cartTotal.totalBs.toFixed(2), cartTotal.totalUsd.toFixed(2)),
                    ]);
                    setCheckoutOpen(true);
                  }}
                  type="button"
                >
                  <span>Ir al pago</span>
                  <strong>
                    {currency === "VES" && !rate
                      ? "—"
                      : formatMoney(currency === "VES" ? cartTotal.totalBs : cartTotal.totalUsd, currency)}
                  </strong>
                </button>
                <button
                  className="sales-quote-button"
                  disabled={!validCart || !rate}
                  onClick={requestQuote}
                  title="Imprime o guarda la cotización como PDF"
                  type="button"
                >
                  Descargar cotización
                </button>
              </div>
            </aside>
          </div>
        </>
      ) : (
        <div className="sales-checkout-page" aria-labelledby="sales-checkout-title">
          <div className="sales-checkout-page-header">
            <button
              className="button-secondary"
              disabled={savingSale}
              onClick={() => setCheckoutOpen(false)}
              type="button"
            >
              ← Volver al pedido
            </button>
            <div>
              <h1 id="sales-checkout-title">Confirmar pedido</h1>
              <p>Verifica los datos antes de registrar la venta.</p>
            </div>
          </div>

          <div className="sales-checkout-page-grid">
            <div className="sales-checkout-card">
              <div className="sales-checkout-summary">
                <div>
                  <span>Cliente</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: 1, justifyContent: "flex-end", minWidth: 0 }}>
                    <div style={{ flex: 1, maxWidth: "280px", minWidth: "180px" }}>
                      <SearchableSelect
                        ariaLabel="Cliente"
                        onChange={(value) => {
                          setCustomerId(value);
                          const found = customers.find((c) => c.id === value) ?? null;
                          setSelectedCustomer(found);
                          setCustomerQuery(
                            found ? `${found.name}${found.documentId ? ` · ${found.documentId}` : ""}` : "",
                          );
                        }}
                        options={[
                          { value: "", label: "Sin cliente", keywords: "sin cliente" },
                          ...customers.map((customer) => ({
                            value: customer.id,
                            label: `${customer.name}${customer.documentId ? ` · ${customer.documentId}` : ""}`,
                            keywords: `${customer.name} ${customer.documentId ?? ""}`,
                          })),
                        ]}
                        placeholder="Sin cliente"
                        searchPlaceholder="Buscar por cédula o nombre..."
                        value={customerId}
                      />
                    </div>
                    <button
                      className="button-secondary"
                      onClick={() => {
                        setCustomerModalError(null);
                        setCustomerModalOpen(true);
                      }}
                      style={{ padding: "8px 12px", fontSize: "12px", whiteSpace: "nowrap" }}
                      type="button"
                    >
                      + Registrar cliente
                    </button>
                  </div>
                </div>
                <div>
                  <span>Productos</span>
                  <strong>{cartTotal.lines.length}</strong>
                </div>
                <div>
                  <label htmlFor="checkout-exchange-rate">Tasa de cambio (Bs/$)</label>
                  <ExchangeRateSelect
                    ariaLabel="Tasa de cambio (Bs/$)"
                    onChange={setCustomRateInput}
                    value={customRateInput}
                  />
                </div>
                <div className="checkout-extras-box">
                  <div className="checkout-tax-toggles">
                    <label className="checkout-tax-check">
                      <input
                        checked={applyIva}
                        onChange={(e) => setApplyIva(e.currentTarget.checked)}
                        type="checkbox"
                      />
                      <span>Aplicar IVA (16%)</span>
                    </label>
                    <label className="checkout-tax-check">
                      <input
                        checked={applyIgtf}
                        onChange={(e) => setApplyIgtf(e.currentTarget.checked)}
                        type="checkbox"
                      />
                      <span>Aplicar IGTF (3% USD)</span>
                    </label>
                  </div>
                  <div className="checkout-extra-charge">
                    <label htmlFor="checkout-extra-usd">Cargo extra (USD)</label>
                    <input
                      className="checkout-inline-input"
                      id="checkout-extra-usd"
                      min="0"
                      onChange={(e) => setExtraChargeInput(e.currentTarget.value)}
                      placeholder="0.00"
                      step="0.01"
                      type="number"
                      value={extraChargeInput}
                    />
                  </div>
                </div>
                <div className="checkout-breakdown">
                  <span>Subtotal: {formatMoney(subtotalUsd, "USD")}</span>
                  {applyIva && <span>IVA (16%): {formatMoney(ivaUsd, "USD")}</span>}
                  {applyIgtf && <span>IGTF (3%): {formatMoney(igtfUsd, "USD")}</span>}
                  {extraChargeUsd > 0 && <span>Cargo extra: {formatMoney(extraChargeUsd, "USD")}</span>}
                </div>
                <div className="checkout-grand-total">
                  <span>Total a pagar</span>
                  <strong>
                    {formatMoney(finalTotalUsd, "USD")} · {formatMoney(finalTotalBs, "VES")}
                  </strong>
                </div>
                <div>
                  <span>Condición de venta</span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      className={paymentCondition === "CASH" ? "button-primary" : "button-secondary"}
                      onClick={() => {
                        setPaymentCondition("CASH");
                        if (!payments.length && effectiveRate > 0) {
                          setPayments([
                            createPaymentDraft(finalTotalBs.toFixed(2), finalTotalUsd.toFixed(2)),
                          ]);
                        }
                      }}
                      style={{ padding: "6px 12px", fontSize: "13px" }}
                      type="button"
                    >
                      Contado
                    </button>
                    <button
                      className={paymentCondition === "CREDIT" ? "button-primary" : "button-secondary"}
                      onClick={() => {
                        setPaymentCondition("CREDIT");
                        setPayments([]);
                      }}
                      style={{ padding: "6px 12px", fontSize: "13px" }}
                      type="button"
                    >
                      Crédito
                    </button>
                  </div>
                </div>
                {paymentCondition === "CREDIT" && (
                  <div className="checkout-credit-dates">
                    <div>
                      <label htmlFor="sale-due-days">Días de crédito</label>
                      <input
                        className="checkout-inline-input"
                        id="sale-due-days"
                        max="3650"
                        min="0"
                        onChange={(event) => updateDueDays(event.currentTarget.value)}
                        placeholder="Ej. 15"
                        step="1"
                        type="number"
                        value={dueDays}
                      />
                    </div>
                    <div>
                      <label htmlFor="sale-due-date">Vencimiento</label>
                      <input
                        id="sale-due-date"
                        onChange={(event) => {
                          setDueDate(event.currentTarget.value);
                          setDueDays("");
                        }}
                        type="date"
                        value={dueDate}
                      />
                    </div>
                  </div>
                )}
                <div className="checkout-notes-row">
                  <label htmlFor="sale-notes">Observaciones (opcional)</label>
                  <input
                    id="sale-notes"
                    maxLength={255}
                    onChange={(event) => setSaleNotes(event.currentTarget.value)}
                    placeholder="Ej.: Delivery o referencia de entrega"
                    type="text"
                    value={saleNotes}
                  />
                </div>
              </div>
            </div>
            <div className="sales-checkout-card">
              <section className="sales-payment-section" aria-labelledby="sales-payment-title">
                <div className="sales-payment-heading">
                  <h3 id="sales-payment-title">
                    {paymentCondition === "CREDIT" ? "Abono inicial (opcional)" : "Medios de pago"}
                  </h3>
                  <button
                    className="sales-add-payment"
                    disabled={payments.length >= 20}
                    onClick={() => {
                      const payment = createPaymentDraft();
                      setPayments((current) => [...current, payment]);
                    }}
                    type="button"
                  >
                    Agregar pago
                  </button>
                </div>
                {payments.map((payment, index) => (
                  <div className="sales-payment-row is-bank-linked" key={payment.id}>
                    <SearchableSelect
                      ariaLabel={`Medio de pago ${index + 1}`}
                      onChange={(choiceKey) => updatePaymentChoice(payment.id, choiceKey)}
                      options={paymentChoices.map((c) => ({ value: c.key, label: c.label }))}
                      searchPlaceholder="Buscar método o cuenta..."
                      value={payment.choiceKey}
                    />
                    <span className="sales-payment-currency">
                      {payment.currency === "USD" ? "USD" : "Bs"}
                    </span>
                    <label>
                      <span className="sr-only">Monto del pago {index + 1}</span>
                      <input
                        aria-label={`Monto del pago ${index + 1}`}
                        max="1000000000"
                        min="0.01"
                        onChange={(event) =>
                          updatePaymentAmount(payment.id, event.currentTarget.value)
                        }
                        placeholder="0.00"
                        step="0.01"
                        type="number"
                        value={payment.amount}
                      />
                    </label>
                    <button
                      aria-label={`Quitar pago ${index + 1}`}
                      className="sales-remove-item"
                      onClick={() =>
                        setPayments((current) =>
                          current.filter((entry) => entry.id !== payment.id),
                        )
                      }
                      type="button"
                    >
                      <Trash2 aria-hidden="true" size={14} />
                    </button>
                  </div>
                ))}
                {changeBs > 0 && (
                  <div className="sales-change-box">
                    <div className="sales-change-amounts">
                      <span>Vuelto a entregar</span>
                      <strong>
                        {formatMoney(changeUsd, "USD")} · {formatMoney(changeBs, "VES")}
                      </strong>
                    </div>
                    <div className="sales-change-method">
                      <span>Cuenta de vuelto</span>
                      <SearchableSelect
                        ariaLabel="Cuenta bancaria para entregar vuelto"
                        onChange={setChangeAccountKey}
                        options={changeAccountOptions}
                        searchPlaceholder="Buscar cuenta..."
                        value={changeAccountKey}
                      />
                    </div>
                  </div>
                )}
                <div className="sales-payment-total">
                  <span>{paymentCondition === "CREDIT" ? "Abono inicial" : "Pagado (equivalente)"}</span>
                  <strong>
                    {formatMoney(effectiveRate > 0 ? paymentTotalBs / effectiveRate : 0, "USD")} ({formatMoney(paymentTotalBs, "VES")})
                  </strong>
                  <span>Total de la venta</span>
                  <strong>
                    {formatMoney(finalTotalUsd, "USD")} ({formatMoney(finalTotalBs, "VES")})
                  </strong>
                  {paymentCondition === "CREDIT" && (
                    <>
                      <span>Saldo pendiente</span>
                      <strong>{formatMoney(Math.max(0, paymentDifference), "VES")}</strong>
                    </>
                  )}
                </div>
                {paymentValidationMessage && (
                  <p className="sales-payment-error" role="alert">
                    {paymentValidationMessage}
                  </p>
                )}
              </section>
              {saleError && <p className="dialog-error" role="alert">{saleError}</p>}
              <div className="dialog-actions">
                <button
                  className="button-secondary"
                  disabled={savingSale}
                  onClick={() => setCheckoutOpen(false)}
                  type="button"
                >
                  Volver al pedido
                </button>
                <button
                  className="button-primary"
                  disabled={savingSale || !rate || !validPayments}
                  onClick={completeSale}
                  type="button"
                >
                  {savingSale ? "Registrando..." : "Confirmar venta"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {customerModalOpen && (
        <div className="dialog-backdrop" onClick={() => !savingCustomer && setCustomerModalOpen(false)}>
          <section
            aria-labelledby="sales-customer-modal-title"
            aria-modal="true"
            className="dialog"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="dialog-header">
              <div>
                <h2 id="sales-customer-modal-title">Registrar cliente</h2>
                <p>Crea un cliente nuevo y selecciónalo automáticamente en el pedido.</p>
              </div>
              <button
                aria-label="Cerrar"
                className="icon-button"
                disabled={savingCustomer}
                onClick={() => setCustomerModalOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <form
              className="dialog-body"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!customerForm.name.trim()) {
                  setCustomerModalError("El nombre del cliente es obligatorio.");
                  return;
                }
                setSavingCustomer(true);
                setCustomerModalError(null);
                try {
                  const response = await fetch("/api/customers", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      name: customerForm.name.trim(),
                      documentId: customerForm.documentId.trim() || null,
                      phone: customerForm.phone.trim() || null,
                      email: customerForm.email.trim() || null,
                      address: customerForm.address.trim() || null,
                    }),
                  });
                  const body = (await responseBody(response)) as Customer & { error?: string };
                  if (!response.ok) {
                    throw new Error(body?.error ?? "No se pudo registrar el cliente.");
                  }
                  setCustomers((prev) => [body, ...prev]);
                  setCustomerId(body.id);
                  setSelectedCustomer(body);
                  setCustomerQuery(`${body.name}${body.documentId ? ` · ${body.documentId}` : ""}`);
                  setCustomerForm({ name: "", documentId: "", phone: "", email: "", address: "" });
                  setCustomerModalOpen(false);
                } catch (err) {
                  setCustomerModalError(err instanceof Error ? err.message : "No se pudo registrar el cliente.");
                } finally {
                  setSavingCustomer(false);
                }
              }}
            >
              <div className="form-grid">
                <div className="form-field">
                  <label>
                    Nombre *
                    <input
                      required
                      type="text"
                      value={customerForm.name}
                      onChange={(e) => setCustomerForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder="Ej. María Pérez"
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Cédula / RIF
                    <input
                      type="text"
                      value={customerForm.documentId}
                      onChange={(e) => setCustomerForm((f) => ({ ...f, documentId: e.target.value }))}
                      placeholder="Ej. V-12345678"
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Teléfono
                    <input
                      type="text"
                      value={customerForm.phone}
                      onChange={(e) => setCustomerForm((f) => ({ ...f, phone: e.target.value }))}
                      placeholder="Ej. 0414-1234567"
                    />
                  </label>
                </div>
                <div className="form-field">
                  <label>
                    Correo
                    <input
                      type="email"
                      value={customerForm.email}
                      onChange={(e) => setCustomerForm((f) => ({ ...f, email: e.target.value }))}
                      placeholder="correo@ejemplo.com"
                    />
                  </label>
                </div>
                <div className="form-field full">
                  <label>
                    Dirección
                    <input
                      type="text"
                      value={customerForm.address}
                      onChange={(e) => setCustomerForm((f) => ({ ...f, address: e.target.value }))}
                      placeholder="Dirección del cliente"
                    />
                  </label>
                </div>
              </div>
              {customerModalError && (
                <p className="dialog-error" role="alert">
                  {customerModalError}
                </p>
              )}
              <div className="dialog-actions">
                <button
                  className="button-secondary"
                  disabled={savingCustomer}
                  onClick={() => setCustomerModalOpen(false)}
                  type="button"
                >
                  Cancelar
                </button>
                <button className="button-primary" disabled={savingCustomer} type="submit">
                  {savingCustomer ? "Guardando..." : "Guardar cliente"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {completedSale && (
        <DeliveryNoteModal
          company={completedCompany}
          onClose={startNewOrder}
          sale={completedSale}
        />
      )}

      <PrintDocument request={printRequest} />
    </section>
  );
}

function ProductSection({
  currency,
  loading,
  onAdd,
  products,
  rate,
  title,
}: {
  currency: Currency;
  loading: boolean;
  onAdd: (product: Product) => void;
  products: Product[];
  rate: string | null;
  title: string;
}) {
  if (!loading && products.length === 0) return null;

  return (
    <section className="sales-product-section" aria-label={title}>
      <h2>{title}</h2>
      {loading && products.length === 0 ? (
        <p className="sales-loading-products">Cargando productos…</p>
      ) : (
        <div className="sales-product-grid">
          {products.map((product) => {
            const price = Number(product.priceUsd);
            const outOfStock = product.type !== "SERVICE" && Number(product.stock) <= 0;
            const unavailable = price <= 0 || outOfStock;

            return (
              <button
                aria-label={`Agregar ${product.name} al pedido`}
                className={`sales-product-card${unavailable ? " unavailable" : ""}`}
                disabled={unavailable}
                key={product.id}
                onClick={() => onAdd(product)}
                type="button"
              >
                <span className="sales-product-stock">
                  {product.type === "SERVICE"
                    ? "Servicio"
                    : `${formatNumber(Number(product.stock), 3)} ${product.unit}`}
                </span>
                <strong>{product.name}</strong>
                {product.type !== "GOODS" && (
                  <span className={`sales-product-type ${product.type.toLowerCase()}`}>
                    {product.type === "SERVICE"
                      ? "Servicio"
                      : product.type === "RECIPE"
                        ? "Receta"
                        : "Materia prima"}
                  </span>
                )}
                <span className="sales-product-price">
                  {currency === "VES" && !rate
                    ? "—"
                    : formatMoney(currency === "VES" ? price * Number(rate) : price, currency)}
                </span>
                {price <= 0 && <span className="sales-product-warning">Sin precio</span>}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function SalesError({ message, link }: { message: string; link?: string }) {
  return (
    <div className="sales-notice" role="alert">
      <AlertCircle aria-hidden="true" size={16} />
      <span>{message}</span>
      {link && (
        <a href={link} rel="noreferrer" target="_blank">
          Ver BCV
        </a>
      )}
    </div>
  );
}

function CartRow({
  currency,
  line,
  onAdjust,
  onRemove,
  onUpdate,
  rate,
}: {
  currency: Currency;
  line: CartLine;
  onAdjust: (line: CartLine, amount: number) => void;
  onRemove: () => void;
  onUpdate: (productId: string, quantity: string) => void;
  rate: string | null;
}) {
  const quantity = Number(line.quantity);
  const subtotalUsd = roundMoney(Number(line.product.priceUsd) * quantity);
  const subtotalBs = roundMoney(subtotalUsd * Number(rate ?? 0));
  const maxQuantity = line.product.type === "SERVICE" ? Number.POSITIVE_INFINITY : Number(line.product.stock);
  const displayPrice = currency === "VES" && rate
    ? Number(line.product.priceUsd) * Number(rate)
    : Number(line.product.priceUsd);

  return (
    <article className="sales-cart-row">
      <div className="sales-cart-row-heading">
        <div>
          <strong>{line.product.name}</strong>
          <span>
            {currency === "VES" && !rate ? "—" : formatMoney(displayPrice, currency)} / {line.product.unit}
          </span>
        </div>
        <button
          aria-label={`Quitar ${line.product.name} del pedido`}
          className="sales-remove-item"
          onClick={onRemove}
          type="button"
        >
          <Trash2 aria-hidden="true" size={15} />
        </button>
      </div>
      <div className="sales-cart-row-footer">
        <div className="sales-quantity-control">
          <button
            aria-label={`Restar una unidad de ${line.product.name}`}
            onClick={() => onAdjust(line, -1)}
            type="button"
          >
            <Minus size={13} />
          </button>
          <input
            aria-label={`Cantidad de ${line.product.name}`}
            max={Number.isFinite(maxQuantity) ? maxQuantity : undefined}
            min="0.001"
            onChange={(event) => onUpdate(line.product.id, event.currentTarget.value)}
            step="0.001"
            type="number"
            value={line.quantity}
          />
          <button
            aria-label={`Agregar una unidad de ${line.product.name}`}
            disabled={quantity >= maxQuantity}
            onClick={() => onAdjust(line, 1)}
            type="button"
          >
            <Plus size={13} />
          </button>
        </div>
        <strong>
          {currency === "VES" && !rate
            ? "—"
            : formatMoney(currency === "VES" ? subtotalBs : subtotalUsd, currency)}
        </strong>
      </div>
    </article>
  );
}

function PrintDocument({ request }: { request: PrintRequest | null }) {
  if (!request) return null;

  return (
    <article
      className="sales-print-document"
      data-size={request.size}
      aria-hidden="true"
    >
      <header>
        <Image
          alt="Nova Work"
          height={89}
          priority
          src="/brand/logo/nova-negro.webp"
          width={240}
        />
        <span>{request.title}</span>
      </header>
      <div className="sales-print-meta">
        <span>Número: {request.number}</span>
        <span>Fecha: {formatDate(request.date, true)}</span>
        <span>Cliente: {request.customer}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th>Producto</th>
            <th>Cant.</th>
            <th>Precio</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {request.items.map((item, index) => (
            <tr key={`${item.productName}-${index}`}>
              <td>{item.productName}</td>
              <td>{item.quantity} {item.unit}</td>
              <td>${formatNumber(Number(item.unitPriceUsd), 2)}</td>
              <td>${formatNumber(Number(item.subtotalUsd))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="sales-print-total">
        <p>Tasa BCV (Bs/$): {formatNumber(Number(request.exchangeRate), 4)}</p>
        <p>Total: ${formatNumber(Number(request.totalUsd))}</p>
        <strong>Total en bolívares: Bs {formatNumber(Number(request.totalBs))}</strong>
      </div>
      {request.payments && request.payments.length > 0 && (
        <div className="sales-print-payments">
          <strong>Medios de pago</strong>
          {request.payments.map((payment, index) => (
            <p key={`${payment.method}-${payment.currency}-${index}`}>
              {paymentMethodLabel(payment.method)} · {formatMoney(payment.amount, payment.currency)}
            </p>
          ))}
        </div>
      )}
      <footer>Generado en Nova Work Administración</footer>
    </article>
  );
}
