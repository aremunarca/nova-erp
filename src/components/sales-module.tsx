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

type SalePayment = {
  method: PaymentMethod;
  currency: PaymentCurrency;
  amount: string;
};

type PaymentDraft = SalePayment & { id: string };

type CompletedSale = {
  id: string;
  number: number;
  channel: string;
  paymentCondition?: "CASH" | "CREDIT";
  customer: { id: string; name: string } | null;
  pendingAccount?: { id: string; number: number; status: string; balanceUsd: string; balanceBs: string } | null;
  exchangeRate: string;
  exchangeRateDate: string;
  totalUsd: string;
  totalBs: string;
  createdAt: string;
  items: ReceiptLine[];
  payments: SalePayment[];
};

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

function isPaymentMethod(value: string): value is PaymentMethod {
  return value === "CASH" || value === "CARD" || value === "TRANSFER";
}

function isPaymentCurrency(value: string): value is PaymentCurrency {
  return value === "VES" || value === "USD";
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
  const [paymentCondition, setPaymentCondition] = useState<"CASH" | "CREDIT">("CASH");
  const [dueDate, setDueDate] = useState("");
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
  const [printRequest, setPrintRequest] = useState<PrintRequest | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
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
    async function loadCustomers() {
      setLoadingCustomers(true);
      try {
        const response = await fetch(
          "/api/customers?status=active&page=1&pageSize=50",
          { cache: "no-store", signal: controller.signal },
        );
        const result = (await responseBody(response)) as CustomerResponse;
        setCustomers(result.customers);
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
    }

    void loadCustomers();
    return () => controller.abort();
  }, []);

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

  const paymentTotalBs = roundMoney(
    payments.reduce(
      (total, payment) => total + paymentAmountInBs(payment, Number(rate?.rate ?? 0)),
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
        (payment.method === "CASH" || payment.currency === "VES")
      );
    });
  const paymentDifference = roundMoney(cartTotal.totalBs - paymentTotalBs);
  const paymentValidationMessage =
    paymentCondition === "CREDIT" && !customerId
      ? "Selecciona un cliente para registrar una venta a crédito."
      : paymentCondition === "CASH" && !payments.length
        ? "Agrega al menos un medio de pago."
        : payments.length > 0 && !validPaymentAmounts
          ? "Los montos deben ser positivos, tener hasta 2 decimales y no superar Bs 1.000.000.000."
          : !rate
            ? "La tasa del BCV no está disponible."
            : paymentCondition === "CASH" && paymentDifference > 0
              ? `Falta pagar ${formatMoney(paymentDifference, "VES")}.`
              : paymentDifference < 0
                ? `Los pagos exceden el total por ${formatMoney(Math.abs(paymentDifference), "VES")}. No se permite vuelto.`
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

  function createPaymentDraft(amount = ""): PaymentDraft {
    paymentSequence.current += 1;
    return {
      id: `payment-${paymentSequence.current}`,
      method: "CASH",
      currency: "VES",
      amount,
    };
  }

  function updatePayment(paymentId: string, changes: Partial<SalePayment>) {
    setPayments((current) =>
      current.map((payment) => {
        if (payment.id !== paymentId) return payment;
        const updated = { ...payment, ...changes };
        if (updated.method !== "CASH") {
          if (updated.currency === "USD") updated.amount = "";
          updated.currency = "VES";
        }
        return updated;
      }),
    );
  }

  async function completeSale() {
    if (!validCart || !validPayments || !rate) return;

    setSavingSale(true);
    setSaleError(null);
    try {
      const response = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: customerId || null,
          paymentCondition,
          dueDate: paymentCondition === "CREDIT" && dueDate ? dueDate : null,
          items: cart.map((line) => ({
            productId: line.product.id,
            quantity: Number(line.quantity),
          })),
          payments: payments.map(({ method, currency, amount }) => ({
            method,
            currency,
            amount: Number(amount),
          })),
        }),
      });
      const result = (await responseBody(response)) as { sale: CompletedSale };
      setCompletedSale(result.sale);
      setCheckoutOpen(false);
      setCart([]);
      setPayments([]);
      setPaymentCondition("CASH");
      setDueDate("");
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

  function printSale(sale: CompletedSale, size: PrintRequest["size"]) {
    setPrintRequest({
      title: "Pedido",
      number: String(sale.number),
      date: sale.createdAt,
      customer: sale.customer?.name ?? "Sin cliente",
      exchangeRate: sale.exchangeRate,
      totalUsd: sale.totalUsd,
      totalBs: sale.totalBs,
      items: sale.items,
      payments: sale.payments,
      size,
    });
  }

  function startNewOrder() {
    setCompletedSale(null);
    setSaleError(null);
    setNotice(null);
    setCustomerId("");
  }

  const filteredRecentProducts =
    selectedCategory === "all" && !search && !selectedLocation
      ? recentProducts
      : [];

  return (
    <section className="sales-page" aria-labelledby="sales-title">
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
          <div className="sales-context-item">
            <ShoppingCart aria-hidden="true" size={19} />
            <span>
              <small>Canal de pedidos</small>
              <strong>PRINCIPAL</strong>
            </span>
            <ChevronDown aria-hidden="true" size={14} />
          </div>
          <label className="sales-context-item location-filter">
            <Package aria-hidden="true" size={17} />
            <span>
              <small>Ubicación</small>
              <select
                aria-label="Filtrar por ubicación"
                onChange={(event) =>
                  changeFilters(() => setSelectedLocation(event.currentTarget.value))
                }
                value={selectedLocation}
              >
                <option value="">TODAS</option>
                {locations.map((location) => (
                  <option key={location} value={location}>
                    {location}
                  </option>
                ))}
              </select>
            </span>
            <ChevronDown aria-hidden="true" size={14} />
          </label>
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

          <label className="sales-customer-select">
            <UserRound aria-hidden="true" size={16} />
            <select
              aria-label="Cliente del pedido"
              disabled={loadingCustomers || customers.length === 0}
              onChange={(event) => setCustomerId(event.currentTarget.value)}
              value={customerId}
            >
              <option value="">
                {loadingCustomers ? "Cargando clientes..." : "Sin cliente"}
              </option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}{customer.documentId ? ` · ${customer.documentId}` : ""}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden="true" size={15} />
          </label>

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
                setPayments([createPaymentDraft(cartTotal.totalBs.toFixed(2))]);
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

      {checkoutOpen && (
        <div className="dialog-backdrop" onClick={() => setCheckoutOpen(false)}>
          <section
            aria-labelledby="sales-checkout-title"
            aria-modal="true"
            className="dialog sales-checkout-dialog"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="dialog-header">
              <div>
                <h2 id="sales-checkout-title">Confirmar pedido</h2>
                <p>Verifica los datos antes de registrar la venta.</p>
              </div>
              <button
                aria-label="Cerrar"
                className="icon-button"
                onClick={() => setCheckoutOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <div className="dialog-body sales-checkout-summary">
              <div>
                <span>Cliente</span>
                <strong>{customers.find((customer) => customer.id === customerId)?.name ?? "Sin cliente"}</strong>
              </div>
              <div>
                <span>Productos</span>
                <strong>{cartTotal.lines.length}</strong>
              </div>
              <div>
                <span>Tasa BCV · {rate ? formatDate(rate.date) : "—"}</span>
                <strong>{rate ? `Bs ${formatNumber(Number(rate.rate), 4)} / $` : "No disponible"}</strong>
              </div>
              <div className="checkout-grand-total">
                <span>Total</span>
                <strong>{formatMoney(currency === "VES" ? cartTotal.totalBs : cartTotal.totalUsd, currency)}</strong>
              </div>
              <div>
                <span>Condición de venta</span>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    className={paymentCondition === "CASH" ? "button-primary" : "button-secondary"}
                    onClick={() => {
                      setPaymentCondition("CASH");
                      if (!payments.length && rate) {
                        setPayments([createPaymentDraft(cartTotal.totalBs.toFixed(2))]);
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
                <div>
                  <label htmlFor="sale-due-date">Vencimiento (opcional)</label>
                  <input
                    id="sale-due-date"
                    onChange={(event) => setDueDate(event.currentTarget.value)}
                    type="date"
                    value={dueDate}
                  />
                </div>
              )}
            </div>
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
                <div className="sales-payment-row" key={payment.id}>
                  <select
                    aria-label={`Medio de pago ${index + 1}`}
                    onChange={(event) => {
                      const method = event.currentTarget.value;
                      if (isPaymentMethod(method)) {
                        updatePayment(payment.id, { method });
                      }
                    }}
                    value={payment.method}
                  >
                    <option value="CASH">Efectivo</option>
                    <option value="CARD">Tarjeta</option>
                    <option value="TRANSFER">Transferencia</option>
                  </select>
                  {payment.method === "CASH" ? (
                    <select
                      aria-label={`Moneda del pago ${index + 1}`}
                      onChange={(event) => {
                        const paymentCurrency = event.currentTarget.value;
                        if (isPaymentCurrency(paymentCurrency)) {
                          updatePayment(payment.id, { currency: paymentCurrency });
                        }
                      }}
                      value={payment.currency}
                    >
                      <option value="VES">Bs</option>
                      <option value="USD">USD</option>
                    </select>
                  ) : (
                    <span className="sales-payment-currency">Bs</span>
                  )}
                  <label>
                    <span className="sr-only">Monto del pago {index + 1}</span>
                    <input
                      aria-label={`Monto del pago ${index + 1}`}
                      max="1000000000"
                      min="0.01"
                      onChange={(event) =>
                        updatePayment(payment.id, { amount: event.currentTarget.value })
                      }
                      placeholder="0,00"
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
              <div className="sales-payment-total">
                <span>{paymentCondition === "CREDIT" ? "Abono inicial" : "Pagado (equivalente)"}</span>
                <strong>{formatMoney(paymentTotalBs, "VES")}</strong>
                <span>Total de la venta</span>
                <strong>{formatMoney(cartTotal.totalBs, "VES")}</strong>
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
          </section>
        </div>
      )}

      {completedSale && (
        <div className="dialog-backdrop sales-success-backdrop">
          <section
            aria-labelledby="sales-success-title"
            aria-modal="true"
            className="sales-success-dialog"
            role="dialog"
          >
            <div className="sales-summary">
              <h2>Resumen del pedido</h2>
              <div className="sales-summary-meta">
                <div>
                  <span>Fecha del pedido</span>
                  <strong>{formatDate(completedSale.createdAt, true)}</strong>
                </div>
                <div>
                  <span>Número de pedido</span>
                  <strong>{completedSale.number}</strong>
                </div>
              </div>
              {completedSale.customer && (
                <p className="sales-summary-customer">
                  Cliente: {completedSale.customer.name}
                  {completedSale.paymentCondition === "CREDIT" ? " · Venta a crédito" : " · Contado"}
                </p>
              )}
              {completedSale.pendingAccount && (
                <p className="sales-summary-customer">
                  Cuenta pendiente #{completedSale.pendingAccount.number} · Saldo: ${completedSale.pendingAccount.balanceUsd} / Bs {completedSale.pendingAccount.balanceBs}
                </p>
              )}
              {completedSale.payments.length > 0 && (
                <div className="sales-summary-payments">
                  <h3>{completedSale.paymentCondition === "CREDIT" ? "Abono inicial" : "Pagado con"}</h3>
                  {completedSale.payments.map((payment, index) => (
                    <div className="sales-summary-item" key={`${payment.method}-${payment.currency}-${index}`}>
                      <span>
                        {paymentMethodLabel(payment.method)}
                        {payment.currency === "USD" ? " · USD" : " · bolívares"}
                      </span>
                      <strong>{formatMoney(payment.amount, payment.currency)}</strong>
                    </div>
                  ))}
                </div>
              )}
              <div className="sales-summary-items">
                {completedSale.items.map((item) => (
                  <div className="sales-summary-item" key={`${item.productName}-${item.sku ?? ""}`}>
                    <span>{item.quantity} {item.unit} · {item.productName}</span>
                    <strong>
                      {formatMoney(currency === "VES" ? item.subtotalBs : item.subtotalUsd, currency)}
                    </strong>
                  </div>
                ))}
              </div>
              <div className="sales-summary-total">
                <span>Subtotal</span>
                <strong>
                  {formatMoney(currency === "VES" ? completedSale.totalBs : completedSale.totalUsd, currency)}
                </strong>
              </div>
              <div className="sales-summary-total total">
                <span>Total</span>
                <div>
                  <strong>
                    {formatMoney(currency === "VES" ? completedSale.totalBs : completedSale.totalUsd, currency)}
                  </strong>
                  <small>
                    {formatMoney(currency === "VES" ? completedSale.totalUsd : completedSale.totalBs, currency === "VES" ? "USD" : "VES")}
                  </small>
                </div>
              </div>
            </div>
            <div className="sales-success-panel">
              <div className="sales-success-icon">
                <Check aria-hidden="true" size={31} />
              </div>
              <p className="sales-success-eyebrow">Operación exitosa</p>
              <h2 id="sales-success-title">¡Pedido completado!</h2>
              <p className="sales-success-caption">Venta finalizada exitosamente.</p>
              <div className="sales-ticket-total">
                <div>
                  <span>FECHA</span>
                  <strong>{formatDate(completedSale.createdAt, true)}</strong>
                </div>
                <div>
                  <span>PEDIDO #</span>
                  <strong>{completedSale.number}</strong>
                </div>
                <div className="ticket-total">
                  <span>TOTAL</span>
                  <strong>{formatMoney(currency === "VES" ? completedSale.totalBs : completedSale.totalUsd, currency)}</strong>
                  <small>{formatMoney(currency === "VES" ? completedSale.totalUsd : completedSale.totalBs, currency === "VES" ? "USD" : "VES")}</small>
                </div>
              </div>
              <div className="sales-print-actions">
                <button onClick={() => printSale(completedSale, "letter")} type="button">
                  Imprimir pedido (Carta)
                </button>
                <button onClick={() => printSale(completedSale, "80mm")} type="button">
                  Imprimir pedido (80mm)
                </button>
                <button onClick={() => printSale(completedSale, "58mm")} type="button">
                  Imprimir pedido (58mm)
                </button>
              </div>
              <button className="sales-new-order" onClick={startNewOrder} type="button">
                Nuevo pedido
              </button>
            </div>
            <button
              aria-label="Cerrar resumen"
              className="sales-success-close"
              onClick={startNewOrder}
              type="button"
            >
              <X size={17} />
            </button>
          </section>
        </div>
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
