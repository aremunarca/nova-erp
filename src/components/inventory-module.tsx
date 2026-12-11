"use client";

import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Boxes,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Download,
  FileUp,
  Filter,
  History,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { SearchableSelect } from "@/components/searchable-select";
import { createInventoryTemplateCsv, parseInventoryCsv, type InventoryCsvProduct } from "@/lib/inventory-csv";

type ProductType = "GOODS" | "RAW_MATERIAL" | "RECIPE" | "SERVICE";
type MovementType = "IN" | "OUT" | "TRANSFER";
export type InventoryView = "inventario" | "recetas" | "servicios" | "registros" | "traslados";
type RecordSubTab = "records" | "in" | "out";

type RecipeComponent = {
  productId: string;
  name: string;
  unit: string;
  quantity: string;
};

type Product = {
  id: string;
  sku: string | null;
  name: string;
  category: string | null;
  location: string | null;
  type: ProductType;
  unit: string;
  costUsd: string;
  priceUsd: string;
  stock: string;
  active: boolean;
  recipeComponents: RecipeComponent[];
};

type ProductOption = Pick<
  Product,
  "id" | "name" | "unit" | "location" | "type" | "stock" | "costUsd" | "active"
>;

type PurchasePaymentMode = "NONE" | "CASH" | "CREDIT";

type PurchasePaymentDraft = {
  mode: PurchasePaymentMode;
  bankAccountId: string;
  supplierName: string;
  dueDays: string;
};

type BankAccountOption = {
  id: string;
  name: string;
  currency: "USD" | "VES";
  balance: string;
};

type ProductInput = Omit<Product, "id" | "active" | "recipeComponents"> & {
  recipeComponents: { productId: string; quantity: string }[];
  purchasePayment?: {
    mode: PurchasePaymentMode;
    bankAccountId?: string;
    supplierName?: string;
    dueDays?: number;
  };
};

type InventoryResponse = {
  products: Product[];
  productOptions: ProductOption[];
  categories: string[];
  locations: string[];
  summary: { inventoryValue: string; saleValue: string };
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

type Rate = { rate: string; date: string; source: string; sourceUrl: string };
type RateResponse = Rate & { usd: Rate; eur: Rate };

type Movement = {
  id: string;
  productId?: string;
  productName?: string;
  productUnit?: string;
  productLocation?: string | null;
  type: "IN" | "OUT" | "TRANSFER" | "PRODUCTION";
  quantity: string;
  unitCostUsd: string | null;
  totalValueUsd?: string;
  fromLocation: string | null;
  toLocation: string | null;
  note: string | null;
  saleNumber: number | null;
  createdAt: string;
};

type ProductDraft = {
  sku: string;
  name: string;
  category: string;
  location: string;
  type: ProductType;
  unit: string;
  costUsd: string;
  priceUsd: string;
  stock: string;
  recipeComponents: { productId: string; quantity: string }[];
};

type MovementDraft = {
  productId: string;
  quantity: string;
  unitCostUsd: string;
  toLocation: string;
  note: string;
};

type MovementPayload = {
  productId: string;
  quantity?: string;
  unitCostUsd?: string;
  toLocation?: string;
  note: string;
  purchasePayment?: {
    mode: PurchasePaymentMode;
    bankAccountId?: string;
    supplierName?: string;
    dueDays?: number;
  };
};

function PurchasePaymentSection({
  draft,
  onChange,
  bankAccounts,
  totalCostUsd,
}: {
  draft: PurchasePaymentDraft;
  onChange: (next: PurchasePaymentDraft) => void;
  bankAccounts: BankAccountOption[];
  totalCostUsd: number;
}) {
  return (
    <div className="inventory-payment-box form-field full">
      <div className="inventory-payment-box-head">
        <div>
          <strong>Información de pago (opcional)</strong>
          <span>
            Genera una cuenta por pagar o descuenta el pago de contado ({formatUsd(totalCostUsd)}).
          </span>
        </div>
      </div>
      <div className="form-grid">
        <div className="form-field full">
          <SearchableSelect
            ariaLabel="Modo de pago de la compra"
            onChange={(val) => onChange({ ...draft, mode: val as PurchasePaymentMode })}
            options={[
              { value: "NONE", label: "No registrar pago" },
              { value: "CASH", label: "Registrar pago de contado (descontar de banco)" },
              { value: "CREDIT", label: "Generar cuenta por pagar (crédito)" },
            ]}
            searchPlaceholder="Buscar opción..."
            value={draft.mode}
          />
        </div>
        {draft.mode === "CASH" && (
          <div className="form-field full">
            <span className="inventory-sublabel">Cuenta bancaria</span>
            <SearchableSelect
              ariaLabel="Cuenta bancaria para pago de contado"
              onChange={(val) => onChange({ ...draft, bankAccountId: val })}
              options={[
                { value: "", label: "Selecciona una cuenta..." },
                ...bankAccounts.map((acc) => ({
                  value: acc.id,
                  label: `${acc.name} (${acc.currency} · ${acc.balance})`,
                })),
              ]}
              placeholder="Selecciona una cuenta..."
              required
              searchPlaceholder="Buscar cuenta bancaria..."
              value={draft.bankAccountId}
            />
          </div>
        )}
        {draft.mode === "CREDIT" && (
          <>
            <Field label="Proveedor">
              <input
                maxLength={160}
                onChange={(e) => onChange({ ...draft, supplierName: e.currentTarget.value })}
                placeholder="Ej.: Pastas Caracas"
                required
                value={draft.supplierName}
              />
            </Field>
            <Field label="Días de expiración">
              <input
                max="3650"
                min="0"
                onChange={(e) => onChange({ ...draft, dueDays: e.currentTarget.value })}
                placeholder="Ej.: 10"
                step="1"
                type="number"
                value={draft.dueDays}
              />
            </Field>
          </>
        )}
      </div>
    </div>
  );
}

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "Ocurrió un error inesperado.";
}

async function readJson<T>(response: Response): Promise<T> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("El servidor devolvió una respuesta inválida.");
  }

  if (!response.ok) {
    const message =
      typeof body === "object" &&
        body !== null &&
        "error" in body &&
        typeof body.error === "string"
        ? body.error
        : "La solicitud no pudo completarse.";
    throw new Error(message);
  }

  return body as T;
}

function formatUsd(value: string | number) {
  const amount = typeof value === "number" ? value : Number(value);
  return `$${new Intl.NumberFormat("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0)}`;
}

function formatNumber(value: string | number, maximumFractionDigits = 3) {
  const amount = typeof value === "number" ? value : Number(value);
  return new Intl.NumberFormat("es-VE", {
    maximumFractionDigits,
    minimumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

function formatDate(value: string) {
  const date = new Date(value.length === 10 ? `${value}T12:00:00.000Z` : value);
  return new Intl.DateTimeFormat("es-VE", { dateStyle: "medium" }).format(date);
}

function productTypeLabel(type: ProductType) {
  switch (type) {
    case "RAW_MATERIAL":
      return "Materia prima";
    case "RECIPE":
      return "Receta / combo";
    case "SERVICE":
      return "Servicio";
    default:
      return "Producto";
  }
}

function csvCell(value: string | null) {
  return `"${(value ?? "").replaceAll('"', '""')}"`;
}

function makeInventoryCsv(products: Product[]) {
  const headers = [
    "Nombre",
    "SKU",
    "Categoría",
    "Ubicación",
    "Tipo",
    "Unidad",
    "Costo unitario USD",
    "Precio USD",
    "Cantidad",
    "Valor en inventario USD",
  ];
  const rows = products.map((product) => [
    product.name,
    product.sku ?? "",
    product.category ?? "",
    product.location ?? "",
    productTypeLabel(product.type),
    product.unit,
    product.costUsd,
    product.priceUsd,
    product.stock,
    (Number(product.stock) * Number(product.costUsd)).toFixed(2),
  ]);
  return [headers, ...rows].map((row) => row.map(csvCell).join(";")).join("\r\n");
}

function saveCsv(filename: string, value: string) {
  const blob = new Blob(["\uFEFF", value], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function DialogFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section aria-modal="true" className="dialog wide inventory-dialog" role="dialog">
        <header className="dialog-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button aria-label="Cerrar" className="icon-button" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

function ProductDialog({
  product,
  products,
  bankAccounts,
  defaultType = "GOODS",
  onClose,
  onSave,
}: {
  product: Product | null;
  products: ProductOption[];
  bankAccounts: BankAccountOption[];
  defaultType?: ProductType;
  onClose: () => void;
  onSave: (input: ProductInput, id: string | null) => Promise<string | null>;
}) {
  const [draft, setDraft] = useState<ProductDraft>(() => ({
    sku: product?.sku ?? "",
    name: product?.name ?? "",
    category: product?.category ?? "",
    location: product?.location ?? "",
    type: product?.type ?? defaultType,
    unit: product?.unit ?? "Und.",
    costUsd: product?.costUsd ?? "0",
    priceUsd: product?.priceUsd ?? "",
    stock: product?.stock ?? "0",
    recipeComponents:
      product?.recipeComponents.map(({ productId, quantity }) => ({ productId, quantity })) ?? [],
  }));
  const [paymentDraft, setPaymentDraft] = useState<PurchasePaymentDraft>({
    mode: "NONE",
    bankAccountId: bankAccounts[0]?.id ?? "",
    supplierName: "",
    dueDays: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const costNum = Number(draft.costUsd);
  const priceNum = Number(draft.priceUsd);
  const stockNum = Number(draft.stock);
  const totalCostUsd =
    Number.isFinite(costNum) && Number.isFinite(stockNum) && costNum >= 0 && stockNum >= 0
      ? costNum * stockNum
      : 0;
  const unitProfitUsd =
    Number.isFinite(costNum) && Number.isFinite(priceNum) && priceNum > 0
      ? priceNum - costNum
      : null;
  const marginPct =
    unitProfitUsd !== null && priceNum > 0 ? ((unitProfitUsd / priceNum) * 100).toFixed(2) : "";

  function updateMargin(rawMargin: string) {
    const pct = Number(rawMargin);
    if (!Number.isFinite(pct) || pct < 0 || pct >= 100) return;
    if (!Number.isFinite(costNum) || costNum <= 0) return;
    const computedPrice = costNum / (1 - pct / 100);
    update("priceUsd", computedPrice.toFixed(2));
  }
  const ingredientOptions = products.filter(
    (entry) => entry.active && entry.id !== product?.id && entry.type !== "SERVICE",
  );

  function update<K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updateComponent(index: number, key: "productId" | "quantity", value: string) {
    setDraft((current) => ({
      ...current,
      recipeComponents: current.recipeComponents.map((component, row) =>
        row === index ? { ...component, [key]: value } : component,
      ),
    }));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const input: ProductInput = {
      sku: draft.sku.trim() || null,
      name: draft.name.trim(),
      category: draft.category.trim() || null,
      location: draft.location.trim() || null,
      type: draft.type,
      unit: draft.unit.trim(),
      costUsd: draft.costUsd,
      priceUsd: draft.priceUsd,
      stock: draft.stock,
      recipeComponents: draft.type === "RECIPE" ? draft.recipeComponents : [],
      ...(!product &&
        draft.type !== "SERVICE" &&
        paymentDraft.mode !== "NONE" && {
          purchasePayment: {
            mode: paymentDraft.mode,
            ...(paymentDraft.mode === "CASH" && { bankAccountId: paymentDraft.bankAccountId }),
            ...(paymentDraft.mode === "CREDIT" && {
              supplierName: paymentDraft.supplierName.trim(),
              ...(paymentDraft.dueDays !== "" && { dueDays: Number(paymentDraft.dueDays) }),
            }),
          },
        }),
    };

    try {
      const errorMessage = await onSave(input, product?.id ?? null);
      if (errorMessage) setError(errorMessage);
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogFrame
      onClose={onClose}
      subtitle={product ? "Actualiza los datos comerciales; registra las existencias desde sus movimientos." : "Registra el producto y su existencia inicial."}
      title={product ? "Editar producto" : "Agregar producto"}
    >
      <form onSubmit={submit}>
        <div className="dialog-body">
          {error && <div className="notice inventory-dialog-notice" role="alert">{error}</div>}
          <div className="form-grid">
            <Field label="Nombre">
              <input maxLength={160} onChange={(event) => update("name", event.currentTarget.value)} required value={draft.name} />
            </Field>
            <Field label="SKU / código">
              <input maxLength={80} onChange={(event) => update("sku", event.currentTarget.value)} value={draft.sku} />
            </Field>
            <Field label="Tipo">
              <SearchableSelect
                ariaLabel="Tipo de producto"
                onChange={(val) => update("type", val as ProductType)}
                options={[
                  { value: "GOODS", label: "Producto" },
                  { value: "RAW_MATERIAL", label: "Materia prima" },
                  { value: "RECIPE", label: "Receta / combo" },
                  { value: "SERVICE", label: "Servicio" },
                ]}
                searchPlaceholder="Buscar tipo..."
                value={draft.type}
              />
            </Field>
            <Field label="Unidad">
              <input maxLength={24} onChange={(event) => update("unit", event.currentTarget.value)} required value={draft.unit} />
            </Field>
            <Field label="Categoría">
              <input maxLength={100} onChange={(event) => update("category", event.currentTarget.value)} value={draft.category} />
            </Field>
            <Field label="Ubicación">
              <input
                disabled={Boolean(product)}
                maxLength={100}
                onChange={(event) => update("location", event.currentTarget.value)}
                value={draft.location}
              />
            </Field>
            {product && (
              <p className="inventory-form-hint">
                Usa Traslado de inventario para cambiar la ubicación y conservar el historial.
              </p>
            )}
            <Field label="Costo unitario (USD)">
              <input min="0" onChange={(event) => update("costUsd", event.currentTarget.value)} required step="0.000001" type="number" value={draft.costUsd} />
            </Field>
            {!product && draft.type !== "SERVICE" && (
              <Field label="Costo total (USD)">
                <input disabled readOnly value={totalCostUsd.toFixed(2)} />
              </Field>
            )}
            <Field label="Precio de venta (USD)">
              <input min="0.000001" onChange={(event) => update("priceUsd", event.currentTarget.value)} required step="0.000001" type="number" value={draft.priceUsd} />
            </Field>
            <Field label="Margen de ganancia (%)">
              <input
                max="99.99"
                min="0"
                onChange={(event) => updateMargin(event.currentTarget.value)}
                placeholder="0.00"
                step="0.01"
                type="number"
                value={marginPct}
              />
            </Field>
            {unitProfitUsd !== null && (
              <div className={`inventory-profit-pill form-field full${unitProfitUsd < 0 ? " is-loss" : ""}`}>
                <span>
                  Utilidad estimada:{" "}
                  <strong>
                    {formatUsd(unitProfitUsd)} / {draft.unit || "Und."}
                  </strong>
                  {marginPct ? ` (${marginPct}%)` : ""}
                </span>
              </div>
            )}
            {!product && (
              <Field label="Existencia inicial">
                <input min="0" onChange={(event) => update("stock", event.currentTarget.value)} required step="0.001" type="number" value={draft.stock} />
              </Field>
            )}
            {product && (
              <p className="inventory-form-hint">
                Existencia actual: {formatNumber(product.stock)} {product.unit}. Usa Ingreso o Salida para modificarla.
              </p>
            )}
            {!product && draft.type !== "SERVICE" && (
              <PurchasePaymentSection
                bankAccounts={bankAccounts}
                draft={paymentDraft}
                onChange={setPaymentDraft}
                totalCostUsd={totalCostUsd}
              />
            )}
            {draft.type === "RECIPE" && (
              <div className="recipe-editor form-field full">
                <div className="recipe-editor-heading">
                  <div>
                    <strong>Ingredientes por unidad fabricada</strong>
                    <span>El costo del combo se calcula a partir de sus ingredientes.</span>
                  </div>
                  <button
                    className="button-secondary"
                    onClick={() => update("recipeComponents", [...draft.recipeComponents, { productId: "", quantity: "1" }])}
                    type="button"
                  >
                    <Plus size={14} /> Ingrediente
                  </button>
                </div>
                {draft.recipeComponents.map((component, index) => (
                  <div className="recipe-component-row" key={`component-${index}`}>
                    <SearchableSelect
                      ariaLabel={`Ingrediente ${index + 1}`}
                      onChange={(val) => updateComponent(index, "productId", val)}
                      options={[
                        { value: "", label: "Selecciona un ingrediente" },
                        ...ingredientOptions.map((option) => ({
                          value: option.id,
                          label: `${option.name} (${option.unit})`,
                        })),
                      ]}
                      placeholder="Selecciona un ingrediente"
                      required
                      searchPlaceholder="Buscar ingrediente..."
                      value={component.productId}
                    />
                    <input
                      aria-label={`Cantidad del ingrediente ${index + 1}`}
                      min="0.001"
                      onChange={(event) => updateComponent(index, "quantity", event.currentTarget.value)}
                      required
                      step="0.001"
                      type="number"
                      value={component.quantity}
                    />
                    <button
                      aria-label={`Quitar ingrediente ${index + 1}`}
                      className="icon-button inventory-delete-icon"
                      onClick={() => update("recipeComponents", draft.recipeComponents.filter((_, row) => row !== index))}
                      type="button"
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <footer className="dialog-actions">
          <button className="button-secondary" onClick={onClose} type="button">Cancelar</button>
          <button className="button-primary" disabled={saving} type="submit">
            {saving ? <RefreshCw className="spin" size={15} /> : <Check size={15} />}
            {product ? "Guardar cambios" : "Crear producto"}
          </button>
        </footer>
      </form>
    </DialogFrame>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="form-field">
      <label>{label}{children}</label>
    </div>
  );
}

function MovementDialog({
  type,
  products,
  bankAccounts,
  initialProductId,
  onClose,
  onSave,
}: {
  type: MovementType;
  products: ProductOption[];
  bankAccounts: BankAccountOption[];
  initialProductId: string;
  onClose: () => void;
  onSave: (body: MovementPayload, type: MovementType) => Promise<string | null>;
}) {
  const eligibleProducts = products.filter((product) => product.active && product.type !== "SERVICE");
  const [draft, setDraft] = useState<MovementDraft>({
    productId: initialProductId || eligibleProducts[0]?.id || "",
    quantity: "1",
    unitCostUsd: "",
    toLocation: "",
    note: "",
  });
  const [paymentDraft, setPaymentDraft] = useState<PurchasePaymentDraft>({
    mode: "NONE",
    bankAccountId: bankAccounts[0]?.id ?? "",
    supplierName: "",
    dueDays: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const product = eligibleProducts.find((entry) => entry.id === draft.productId);
  const effectiveUnitCost = Number(draft.unitCostUsd || product?.costUsd || 0);
  const totalInCostUsd =
    Number.isFinite(effectiveUnitCost) && Number.isFinite(Number(draft.quantity))
      ? Math.max(0, effectiveUnitCost * Number(draft.quantity))
      : 0;
  const title =
    type === "IN" ? "Ingreso a inventario" : type === "OUT" ? "Salida de inventario" : "Traslado de inventario";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const body: MovementPayload =
      type === "TRANSFER"
        ? { productId: draft.productId, toLocation: draft.toLocation, note: draft.note }
        : {
          productId: draft.productId,
          quantity: draft.quantity,
          ...(type === "IN" && draft.unitCostUsd && { unitCostUsd: draft.unitCostUsd }),
          note: draft.note,
          ...(type === "IN" &&
            paymentDraft.mode !== "NONE" && {
              purchasePayment: {
                mode: paymentDraft.mode,
                ...(paymentDraft.mode === "CASH" && { bankAccountId: paymentDraft.bankAccountId }),
                ...(paymentDraft.mode === "CREDIT" && {
                  supplierName: paymentDraft.supplierName.trim(),
                  ...(paymentDraft.dueDays !== "" && { dueDays: Number(paymentDraft.dueDays) }),
                }),
              },
            }),
        };
    try {
      const message = await onSave(body, type);
      if (message) setError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogFrame onClose={onClose} subtitle="La operación queda registrada en el historial del producto." title={title}>
      <form onSubmit={submit}>
        <div className="dialog-body">
          {error && <div className="notice inventory-dialog-notice" role="alert">{error}</div>}
          <div className="form-grid">
            <Field label="Producto">
              <SearchableSelect
                ariaLabel="Producto"
                onChange={(val) => setDraft((current) => ({ ...current, productId: val }))}
                options={[
                  { value: "", label: "Selecciona un producto" },
                  ...eligibleProducts.map((entry) => ({
                    value: entry.id,
                    label: `${entry.name} · ${formatNumber(entry.stock)} ${entry.unit}`,
                  })),
                ]}
                placeholder="Selecciona un producto"
                required
                searchPlaceholder="Buscar producto..."
                value={draft.productId}
              />
            </Field>
            {type === "TRANSFER" ? (
              <>
                <Field label="Nueva ubicación">
                  <input
                    maxLength={100}
                    onChange={(event) => setDraft((current) => ({ ...current, toLocation: event.currentTarget.value }))}
                    placeholder="Ej. Depósito principal"
                    required
                    value={draft.toLocation}
                  />
                </Field>
                <p className="inventory-form-hint inventory-full-width">
                  Se trasladará la existencia completa de {product?.name ?? "este producto"} ({formatNumber(product?.stock ?? "0")} {product?.unit ?? ""}) desde {product?.location || "sin ubicación"}. La cantidad total no cambia.
                </p>
              </>
            ) : (
              <Field label={`Cantidad (${product?.unit ?? "unidades"})`}>
                <input
                  min="0.001"
                  onChange={(event) => setDraft((current) => ({ ...current, quantity: event.currentTarget.value }))}
                  required
                  step="0.001"
                  type="number"
                  value={draft.quantity}
                />
              </Field>
            )}
            {type === "IN" && (
              <Field label="Costo unitario (USD, opcional)">
                <input
                  min="0"
                  onChange={(event) => setDraft((current) => ({ ...current, unitCostUsd: event.currentTarget.value }))}
                  placeholder={product?.costUsd ?? "0"}
                  step="0.000001"
                  type="number"
                  value={draft.unitCostUsd}
                />
              </Field>
            )}
            <Field label="Nota (opcional)">
              <input
                maxLength={255}
                onChange={(event) => setDraft((current) => ({ ...current, note: event.currentTarget.value }))}
                value={draft.note}
              />
            </Field>
            {type === "IN" && (
              <PurchasePaymentSection
                bankAccounts={bankAccounts}
                draft={paymentDraft}
                onChange={setPaymentDraft}
                totalCostUsd={totalInCostUsd}
              />
            )}
          </div>
        </div>
        <footer className="dialog-actions">
          <button className="button-secondary" onClick={onClose} type="button">Cancelar</button>
          <button className="button-primary" disabled={saving || eligibleProducts.length === 0} type="submit">
            {saving ? <RefreshCw className="spin" size={15} /> : <Check size={15} />}
            Registrar movimiento
          </button>
        </footer>
      </form>
    </DialogFrame>
  );
}

function ManufactureDialog({
  products,
  initialProductId,
  onClose,
  onSave,
}: {
  products: ProductOption[];
  initialProductId?: string;
  onClose: () => void;
  onSave: (body: { productId: string; quantity: string; note: string }) => Promise<string | null>;
}) {
  const recipes = products.filter((product) => product.active && product.type === "RECIPE");
  const [productId, setProductId] = useState(initialProductId || recipes[0]?.id || "");
  const [quantity, setQuantity] = useState("1");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const message = await onSave({ productId, quantity, note });
      if (message) setError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogFrame onClose={onClose} subtitle="Descuenta los ingredientes y registra el producto fabricado." title="Fabricar receta / combo">
      <form onSubmit={submit}>
        <div className="dialog-body">
          {error && <div className="notice inventory-dialog-notice" role="alert">{error}</div>}
          {recipes.length === 0 ? (
            <p className="inventory-form-hint">Primero crea una receta o combo y define sus ingredientes.</p>
          ) : (
            <div className="form-grid">
              <Field label="Receta / combo">
                <SearchableSelect
                  ariaLabel="Receta o combo"
                  onChange={setProductId}
                  options={recipes.map((recipe) => ({
                    value: recipe.id,
                    label: `${recipe.name} · Existencia ${formatNumber(recipe.stock)} ${recipe.unit}`,
                  }))}
                  searchPlaceholder="Buscar receta o combo..."
                  value={productId}
                />
              </Field>
              <Field label="Cantidad a fabricar">
                <input min="0.001" onChange={(event) => setQuantity(event.currentTarget.value)} required step="0.001" type="number" value={quantity} />
              </Field>
              <Field label="Nota (opcional)">
                <input maxLength={255} onChange={(event) => setNote(event.currentTarget.value)} value={note} />
              </Field>
            </div>
          )}
        </div>
        <footer className="dialog-actions">
          <button className="button-secondary" onClick={onClose} type="button">Cancelar</button>
          <button className="button-primary" disabled={saving || recipes.length === 0} type="submit">
            {saving ? <RefreshCw className="spin" size={15} /> : <Check size={15} />}
            Confirmar fabricación
          </button>
        </footer>
      </form>
    </DialogFrame>
  );
}

function ImportDialog({
  onClose,
  onImport,
}: {
  onClose: () => void;
  onImport: (products: InventoryCsvProduct[]) => Promise<string | null>;
}) {
  const [products, setProducts] = useState<InventoryCsvProduct[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function readFile(file: File | undefined) {
    if (!file) return;
    setProducts([]);
    setFileName(file.name);
    setError(null);
    if (file.size > 2_000_000) {
      setError("El archivo supera el límite de 2 MB.");
      return;
    }

    try {
      const rows = parseInventoryCsv(await file.text());
      if (rows.length > 500) {
        throw new Error("El archivo no puede superar 500 productos.");
      }
      const recipe = rows.find((row) => row.type === "RECIPE");
      if (recipe) {
        throw new Error("Importa las recetas desde el formulario para poder definir sus ingredientes.");
      }
      setProducts(rows);
    } catch (parseError) {
      setError(messageFrom(parseError));
    }
  }

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const message = await onImport(products);
      if (message) setError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogFrame onClose={onClose} subtitle="CSV de hasta 500 filas. Los nuevos productos con existencia inicial quedan registrados en el historial." title="Carga masiva de inventario">
      <div className="dialog-body">
        {error && <div className="notice inventory-dialog-notice" role="alert">{error}</div>}
        <div className="inventory-import-help">
          <p>Encabezados: <strong>Nombre, SKU, Categoría, Ubicación, Tipo, Unidad, Costo unitario USD, Precio USD, Cantidad</strong>.</p>
          <p>Los tipos admitidos son Producto, Materia prima y Servicio. Las recetas se crean desde el formulario.</p>
          <p style={{ marginTop: "8px" }}>
            <button
              className="button-secondary"
              onClick={() => saveCsv("plantilla-inventario.csv", createInventoryTemplateCsv())}
              type="button"
            >
              <Download size={14} /> Descargar plantilla con ejemplos
            </button>
          </p>
        </div>
        <label className="inventory-file-picker">
          <FileUp size={18} />
          <span>{fileName || "Selecciona un archivo CSV"}</span>
          <input accept=".csv,text/csv" onChange={(event) => void readFile(event.currentTarget.files?.[0])} type="file" />
        </label>
        {products.length > 0 && (
          <div className="inventory-import-preview" role="status">
            <Check size={16} />
            {products.length} productos listos para importar. La importación se aplicará completa o no se aplicará.
          </div>
        )}
      </div>
      <footer className="dialog-actions">
        <button className="button-secondary" onClick={onClose} type="button">Cancelar</button>
        <button className="button-primary" disabled={saving || products.length === 0} onClick={() => void submit()} type="button">
          {saving ? <RefreshCw className="spin" size={15} /> : <FileUp size={15} />}
          Importar productos
        </button>
      </footer>
    </DialogFrame>
  );
}

function MovementHistory({
  product,
  onClose,
}: {
  product: Product;
  onClose: () => void;
}) {
  const [movements, setMovements] = useState<Movement[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const params = new URLSearchParams({ productId: product.id });
        const result = await readJson<{ movements: Movement[] }>(
          await fetch(`/api/inventory/movements?${params}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
        );
        setMovements(result.movements);
      } catch (loadError) {
        if (!controller.signal.aborted) setError(messageFrom(loadError));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [product.id]);

  const labels: Record<Movement["type"], string> = {
    IN: "Ingreso",
    OUT: "Salida",
    TRANSFER: "Traslado",
    PRODUCTION: "Fabricación",
  };

  return (
    <DialogFrame onClose={onClose} subtitle={`${product.name} · ${product.sku || "Sin SKU"}`} title="Historial de inventario">
      <div className="dialog-body inventory-history-body">
        {error && <div className="notice inventory-dialog-notice" role="alert">{error}</div>}
        {loading ? (
          <p className="inventory-form-hint">Cargando movimientos…</p>
        ) : movements.length === 0 ? (
          <p className="inventory-form-hint">Todavía no hay movimientos registrados para este producto.</p>
        ) : (
          <div className="inventory-history-list">
            {movements.map((movement) => (
              <article className="inventory-history-row" key={movement.id}>
                <span className={`movement-dot ${movement.type.toLowerCase()}`} />
                <div className="inventory-history-main">
                  <strong>{labels[movement.type]} · {formatNumber(movement.quantity)} {product.unit}</strong>
                  <span>
                    {movement.saleNumber ? `Venta #${movement.saleNumber} · ` : ""}
                    {movement.fromLocation && movement.toLocation
                      ? `${movement.fromLocation} → ${movement.toLocation}`
                      : movement.note || "Movimiento de inventario"}
                  </span>
                </div>
                <time dateTime={movement.createdAt}>{formatDate(movement.createdAt)}</time>
              </article>
            ))}
          </div>
        )}
      </div>
      <footer className="dialog-actions">
        <button className="button-secondary" onClick={onClose} type="button">Cerrar</button>
      </footer>
    </DialogFrame>
  );
}

export function InventoryModule({ initialView = "inventario" }: { initialView?: InventoryView }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [productOptions, setProductOptions] = useState<ProductOption[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [locations, setLocations] = useState<string[]>([]);
  const [summary, setSummary] = useState({ inventoryValue: "0", saleValue: "0" });
  const [rates, setRates] = useState<{ usd: Rate; eur: Rate } | null>(null);
  const [bankAccounts, setBankAccounts] = useState<BankAccountOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [rateError, setRateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState<"active" | "inactive" | "all">("active");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [productDialog, setProductDialog] = useState<Product | null | "new">(null);
  const [movementDialog, setMovementDialog] = useState<{ type: MovementType; productId: string } | null>(null);
  const [manufactureOpen, setManufactureOpen] = useState<boolean | string>(false);
  const [importOpen, setImportOpen] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [recordTab, setRecordTab] = useState<RecordSubTab>("records");
  const [recordFrom, setRecordFrom] = useState("");
  const [recordTo, setRecordTo] = useState("");
  const [logMovements, setLogMovements] = useState<Movement[]>([]);
  const [logLoading, setLogLoading] = useState(false);

  useEffect(() => {
    if (initialView === "registros" || initialView === "traslados") return;
    const controller = new AbortController();
    async function loadInventory() {
      setLoading(true);
      setError(null);
      const typeFilter =
        initialView === "recetas" ? "RECIPE" : initialView === "servicios" ? "SERVICE" : "";
      const params = new URLSearchParams({
        search,
        category,
        location,
        status,
        type: typeFilter,
        page: String(page),
      });
      try {
        const result = await readJson<InventoryResponse>(
          await fetch(`/api/inventory?${params}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
        );
        setProducts(result.products);
        setProductOptions(result.productOptions);
        setCategories(result.categories);
        setLocations(result.locations);
        setSummary(result.summary);
        setTotal(result.total);
        setHasMore(result.hasMore);
      } catch (loadError) {
        if (!controller.signal.aborted) setError(messageFrom(loadError));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadInventory();
    return () => controller.abort();
  }, [initialView, search, category, location, status, page, reload]);

  useEffect(() => {
    if (initialView !== "registros" && initialView !== "traslados") return;
    const controller = new AbortController();
    async function loadMovementsLog() {
      setLogLoading(true);
      setError(null);
      const kind = initialView === "traslados" ? "transfer" : recordTab;
      const params = new URLSearchParams({ kind, search });
      if (recordFrom) params.set("from", recordFrom);
      if (recordTo) params.set("to", recordTo);

      try {
        const result = await readJson<{ movements: Movement[] }>(
          await fetch(`/api/inventory/movements?${params}`, {
            cache: "no-store",
            signal: controller.signal,
          }),
        );
        setLogMovements(result.movements);
      } catch (loadError) {
        if (!controller.signal.aborted) setError(messageFrom(loadError));
      } finally {
        if (!controller.signal.aborted) setLogLoading(false);
      }
    }
    void loadMovementsLog();
    return () => controller.abort();
  }, [initialView, recordTab, recordFrom, recordTo, search, reload]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadRates() {
      setRateError(null);
      try {
        const response = await readJson<RateResponse>(
          await fetch("/api/exchange-rate", { cache: "no-store", signal: controller.signal }),
        );
        setRates({ usd: response.usd, eur: response.eur });
      } catch (rateLoadError) {
        if (!controller.signal.aborted) setRateError(messageFrom(rateLoadError));
      }
    }
    void loadRates();
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bank-accounts?status=active", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { accounts?: BankAccountOption[] } | null) => {
        if (!controller.signal.aborted && Array.isArray(body?.accounts)) {
          setBankAccounts(body.accounts);
        }
      })
      .catch(() => null);
    return () => controller.abort();
  }, [reload]);

  function closeProductDialog() {
    setProductDialog(null);
  }

  async function saveProduct(input: ProductInput, id: string | null) {
    setBusy(true);
    try {
      await readJson(
        await fetch(id ? `/api/inventory/${id}` : "/api/inventory", {
          method: id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        }),
      );
      setProductDialog(null);
      setNotice(id ? "Los cambios del producto se guardaron." : "Producto creado correctamente.");
      setPage(1);
      setReload((value) => value + 1);
      return null;
    } catch (saveError) {
      return messageFrom(saveError);
    } finally {
      setBusy(false);
    }
  }

  async function saveMovement(body: MovementPayload, type: MovementType) {
    setBusy(true);
    try {
      await readJson(
        await fetch("/api/inventory/movements", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, type }),
        }),
      );
      setMovementDialog(null);
      setNotice(
        type === "IN" ? "El ingreso quedó registrado." : type === "OUT" ? "La salida quedó registrada." : "El traslado quedó registrado.",
      );
      setReload((value) => value + 1);
      return null;
    } catch (saveError) {
      return messageFrom(saveError);
    } finally {
      setBusy(false);
    }
  }

  async function manufacture(body: { productId: string; quantity: string; note: string }) {
    setBusy(true);
    try {
      await readJson(
        await fetch("/api/inventory/manufacture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      setManufactureOpen(false);
      setNotice("La fabricación se registró y se actualizaron las existencias.");
      setReload((value) => value + 1);
      return null;
    } catch (saveError) {
      return messageFrom(saveError);
    } finally {
      setBusy(false);
    }
  }

  async function importProducts(imported: InventoryCsvProduct[]) {
    setBusy(true);
    try {
      const result = await readJson<{ imported: number }>(
        await fetch("/api/inventory/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ products: imported }),
        }),
      );
      setImportOpen(false);
      setNotice(`Se importaron ${result.imported} productos.`);
      setPage(1);
      setReload((value) => value + 1);
      return null;
    } catch (importError) {
      return messageFrom(importError);
    } finally {
      setBusy(false);
    }
  }

  async function deactivateProduct(product: Product) {
    if (!window.confirm(`¿Desactivar ${product.name}? Sus movimientos e historial de ventas se conservarán.`)) {
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/inventory/${product.id}`, { method: "DELETE" });
      if (!response.ok) await readJson(response);
      setNotice(`${product.name} quedó inactivo.`);
      setReload((value) => value + 1);
    } catch (deactivateError) {
      setError(messageFrom(deactivateError));
    } finally {
      setBusy(false);
    }
  }

  async function exportReport() {
    setBusy(true);
    setError(null);
    try {
      const exportProducts: Product[] = [];
      let exportPage = 1;
      let exportHasMore = true;
      while (exportHasMore) {
        const params = new URLSearchParams({
          search,
          category,
          location,
          status,
          page: String(exportPage),
        });
        const result = await readJson<InventoryResponse>(
          await fetch(`/api/inventory?${params}`, { cache: "no-store" }),
        );
        exportProducts.push(...result.products);
        exportHasMore = result.hasMore;
        exportPage += 1;
      }
      saveCsv("reporte-inventario.csv", makeInventoryCsv(exportProducts));
      setNotice(`Reporte descargado: ${exportProducts.length} productos.`);
    } catch (exportError) {
      setError(messageFrom(exportError));
    } finally {
      setBusy(false);
    }
  }

  function openMovement(type: MovementType, productId = "") {
    setMovementDialog({ type, productId });
  }

  return (
    <section aria-labelledby="inventory-title" className="inventory-page">
      {initialView === "recetas" && (
        <>
          <div className="module-heading inventory-heading">
            <div>
              <div className="module-title">
                <Boxes aria-hidden="true" size={24} />
                <h1 id="inventory-title">Recetas / Combos</h1>
              </div>
              <p>Productos compuestos por ingredientes o insumos del inventario.</p>
            </div>
            <button className="button-primary" disabled={busy} onClick={() => setProductDialog("new")} type="button">
              <Plus size={16} /> Receta / Combo
            </button>
          </div>

          {notice && (
            <div className="notice info inventory-notice" role="status">
              <Check size={15} /> {notice}
              <button aria-label="Cerrar aviso" className="notice-dismiss" onClick={() => setNotice(null)} type="button"><X size={14} /></button>
            </div>
          )}
          {error && (
            <div className="notice inventory-notice" role="alert">
              <X size={15} /> {error}
              <button aria-label="Cerrar error" className="notice-dismiss" onClick={() => setError(null)} type="button"><X size={14} /></button>
            </div>
          )}

          <div className="inventory-card">
            <div className="inventory-toolbar">
              <label className="search-box inventory-search">
                <Search aria-hidden="true" size={17} />
                <input
                  aria-label="Buscar recetas o combos"
                  onChange={(event) => {
                    setSearch(event.currentTarget.value);
                    setPage(1);
                  }}
                  placeholder="Búsqueda de texto completo..."
                  type="search"
                  value={search}
                />
              </label>
            </div>
            <div className="table-scroll">
              <table className="customer-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Categoría</th>
                    <th>Ítems</th>
                    <th>Cantidad disponible</th>
                    <th>Costo estimado</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td className="table-empty" colSpan={6}>Cargando recetas y combos...</td></tr>
                  ) : products.length === 0 ? (
                    <tr><td className="table-empty" colSpan={6}>No hay recetas o combos registrados.</td></tr>
                  ) : (
                    products.map((recipe) => (
                      <tr key={recipe.id}>
                        <td><strong>{recipe.name}</strong></td>
                        <td>{recipe.category || "—"}</td>
                        <td>{recipe.recipeComponents.length}</td>
                        <td>{formatNumber(recipe.stock)} {recipe.unit}</td>
                        <td>{formatUsd(recipe.costUsd)}</td>
                        <td>
                          <div className="inventory-row-actions">
                            <button
                              className="button-secondary"
                              onClick={() => setManufactureOpen(recipe.id)}
                              type="button"
                            >
                              <Boxes size={14} /> Fabricar
                            </button>
                            <button
                              aria-label={`Editar ${recipe.name}`}
                              className="icon-button"
                              onClick={() => setProductDialog(recipe)}
                              type="button"
                            >
                              <Pencil size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {initialView === "servicios" && (
        <>
          <div className="module-heading inventory-heading">
            <div>
              <div className="module-title">
                <PackagePlus aria-hidden="true" size={24} />
                <h1 id="inventory-title">Servicios</h1>
              </div>
              <p>Servicios disponibles para facturación sin manejo de existencias.</p>
            </div>
            <button className="button-primary" disabled={busy} onClick={() => setProductDialog("new")} type="button">
              <Plus size={16} /> Agregar Servicio
            </button>
          </div>

          {notice && (
            <div className="notice info inventory-notice" role="status">
              <Check size={15} /> {notice}
              <button aria-label="Cerrar aviso" className="notice-dismiss" onClick={() => setNotice(null)} type="button"><X size={14} /></button>
            </div>
          )}
          {error && (
            <div className="notice inventory-notice" role="alert">
              <X size={15} /> {error}
              <button aria-label="Cerrar error" className="notice-dismiss" onClick={() => setError(null)} type="button"><X size={14} /></button>
            </div>
          )}

          <div className="inventory-card">
            <div className="inventory-toolbar">
              <label className="search-box inventory-search">
                <Search aria-hidden="true" size={17} />
                <input
                  aria-label="Buscar servicios"
                  onChange={(event) => {
                    setSearch(event.currentTarget.value);
                    setPage(1);
                  }}
                  placeholder="Búsqueda de texto completo..."
                  type="search"
                  value={search}
                />
              </label>
            </div>
            <div className="table-scroll">
              <table className="customer-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>Categoría</th>
                    <th>Costo</th>
                    <th>Precio</th>
                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td className="table-empty" colSpan={5}>Cargando servicios...</td></tr>
                  ) : products.length === 0 ? (
                    <tr><td className="table-empty" colSpan={5}>No hay servicios registrados.</td></tr>
                  ) : (
                    products.map((service) => (
                      <tr key={service.id}>
                        <td><strong>{service.name}</strong></td>
                        <td>{service.category || "—"}</td>
                        <td>{formatUsd(service.costUsd)}</td>
                        <td><strong>{formatUsd(service.priceUsd)}</strong></td>
                        <td>
                          <div className="inventory-row-actions">
                            <button
                              aria-label={`Editar ${service.name}`}
                              className="icon-button"
                              onClick={() => setProductDialog(service)}
                              type="button"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              aria-label={`Desactivar ${service.name}`}
                              className="icon-button"
                              onClick={() => void deactivateProduct(service)}
                              type="button"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {initialView === "registros" && (
        <>
          <div className="module-heading inventory-heading">
            <div>
              <div className="module-title">
                <ClipboardList aria-hidden="true" size={24} />
                <h1 id="inventory-title">Registros de inventario</h1>
              </div>
              <p>Registro de entradas y salidas de inventario.</p>
            </div>
          </div>

          <div className="reports-tabs" role="tablist" aria-label="Tipo de registro">
            {(
              [
                ["records", "General"],
                ["in", "Entradas"],
                ["out", "Salidas"],
              ] as const
            ).map(([value, label]) => (
              <button
                aria-selected={recordTab === value}
                className={`reports-tab${recordTab === value ? " is-active" : ""}`}
                key={value}
                onClick={() => setRecordTab(value)}
                role="tab"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inventory-card">
            <div className="inventory-toolbar inventory-log-toolbar">
              <div className="reports-controls">
                <label className="reports-date-field">
                  <span>Desde</span>
                  <input onChange={(e) => setRecordFrom(e.target.value)} type="date" value={recordFrom} />
                </label>
                <label className="reports-date-field">
                  <span>Hasta</span>
                  <input onChange={(e) => setRecordTo(e.target.value)} type="date" value={recordTo} />
                </label>
              </div>
              <label className="search-box inventory-search">
                <Search aria-hidden="true" size={17} />
                <input
                  aria-label="Buscar registros"
                  onChange={(event) => setSearch(event.currentTarget.value)}
                  placeholder="Búsqueda de texto completo..."
                  type="search"
                  value={search}
                />
              </label>
            </div>
            <div className="table-scroll">
              <table className="customer-table">
                <thead>
                  <tr>
                    <th>Ítem</th>
                    <th>Fecha de registro</th>
                    <th>Tipo</th>
                    <th>Concepto</th>
                    <th>Ubicación</th>
                    <th>Cantidad</th>
                    <th>Valor en inventario</th>
                  </tr>
                </thead>
                <tbody>
                  {logLoading ? (
                    <tr><td className="table-empty" colSpan={7}>Cargando registros...</td></tr>
                  ) : logMovements.length === 0 ? (
                    <tr><td className="table-empty" colSpan={7}>No hay movimientos en el rango seleccionado.</td></tr>
                  ) : (
                    logMovements.map((mov) => {
                      const isOut = mov.type === "OUT";
                      return (
                        <tr key={mov.id}>
                          <td><strong>{mov.productName || "Producto"}</strong></td>
                          <td>{formatDate(mov.createdAt)}</td>
                          <td>
                            <span className={`status-pill ${isOut ? "inactive" : "active"}`}>
                              {mov.type === "OUT" ? "Salida" : mov.type === "PRODUCTION" ? "Fabricación" : "Entrada"}
                            </span>
                          </td>
                          <td>
                            {mov.saleNumber
                              ? `Recibo #${mov.saleNumber} · Venta de producto`
                              : mov.note || "Movimiento de inventario"}
                          </td>
                          <td>{mov.toLocation || mov.fromLocation || mov.productLocation || "Sin ubicación"}</td>
                          <td>{formatNumber(mov.quantity)} {mov.productUnit || "Und."}</td>
                          <td>{formatUsd(mov.totalValueUsd ?? "0")}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {initialView === "traslados" && (
        <>
          <div className="module-heading inventory-heading">
            <div>
              <div className="module-title">
                <History aria-hidden="true" size={24} />
                <h1 id="inventory-title">Historial de traslados</h1>
              </div>
              <p>Registro de traslados de ubicación en inventario.</p>
            </div>
            <button className="button-primary" disabled={busy} onClick={() => openMovement("TRANSFER")} type="button">
              <ArrowLeftRight size={16} /> Nuevo traslado
            </button>
          </div>

          <div className="inventory-card">
            <div className="inventory-toolbar inventory-log-toolbar">
              <div className="reports-controls">
                <label className="reports-date-field">
                  <span>Desde</span>
                  <input onChange={(e) => setRecordFrom(e.target.value)} type="date" value={recordFrom} />
                </label>
                <label className="reports-date-field">
                  <span>Hasta</span>
                  <input onChange={(e) => setRecordTo(e.target.value)} type="date" value={recordTo} />
                </label>
              </div>
              <label className="search-box inventory-search">
                <Search aria-hidden="true" size={17} />
                <input
                  aria-label="Buscar traslados"
                  onChange={(event) => setSearch(event.currentTarget.value)}
                  placeholder="Búsqueda de texto completo..."
                  type="search"
                  value={search}
                />
              </label>
            </div>
            <div className="table-scroll">
              <table className="customer-table">
                <thead>
                  <tr>
                    <th>Fecha y hora</th>
                    <th>Producto trasladado</th>
                    <th>Cantidad</th>
                    <th>Ubicación origen</th>
                    <th>Ubicación destino</th>
                    <th>Referencia / Nota</th>
                  </tr>
                </thead>
                <tbody>
                  {logLoading ? (
                    <tr><td className="table-empty" colSpan={6}>Cargando traslados...</td></tr>
                  ) : logMovements.length === 0 ? (
                    <tr><td className="table-empty" colSpan={6}>No hay registros de traslados.</td></tr>
                  ) : (
                    logMovements.map((mov) => (
                      <tr key={mov.id}>
                        <td>{formatDate(mov.createdAt)}</td>
                        <td><strong>{mov.productName || "Producto"}</strong></td>
                        <td>{formatNumber(mov.quantity)} {mov.productUnit || "Und."}</td>
                        <td>{mov.fromLocation || "Sin ubicación"}</td>
                        <td>{mov.toLocation || "Sin ubicación"}</td>
                        <td>{mov.note || "Traslado de inventario"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {initialView === "inventario" && (
        <>
          <div className="module-heading inventory-heading">
            <div>
              <div className="module-title">
                <Package aria-hidden="true" size={24} />
                <h1 id="inventory-title">Inventario</h1>
                <a className="inventory-help" href="#inventory-help" title="Ayuda del inventario">
                  <CircleHelp aria-hidden="true" size={15} /> Ayuda
                </a>
              </div>
              <p>Productos, existencias, costos y movimientos del comercio.</p>
            </div>
            <button className="button-primary" disabled={busy} onClick={() => setProductDialog("new")} type="button">
              <Plus size={16} /> Agregar producto
            </button>
          </div>

          <div className="inventory-action-bar">
            <button className="button-primary inventory-action-wide" disabled={busy} onClick={() => setImportOpen(true)} type="button">
              <FileUp size={16} /> Carga masiva de inventario
            </button>
            <button className="button-secondary inventory-action-wide" disabled={busy} onClick={() => setManufactureOpen(true)} type="button">
              <Boxes size={16} /> Fabricar receta / combo
            </button>
            <button className="button-secondary inventory-action-wide" disabled={busy} onClick={() => openMovement("OUT")} type="button">
              <ArrowUpFromLine size={16} /> Salida de inventario
            </button>
            <button className="button-secondary inventory-action-wide" disabled={busy} onClick={() => openMovement("IN")} type="button">
              <ArrowDownToLine size={16} /> Ingreso a inventario
            </button>
          </div>

          <div className="exchange-rate-strip" aria-live="polite">
            {rates ? (
              <>
                <div className="exchange-rate-card">
                  <span>BCV · Dólar</span>
                  <strong>Bs {formatNumber(rates.usd.rate, 4)}</strong>
                  <small>Actualizado {formatDate(rates.usd.date)}</small>
                </div>
                <div className="exchange-rate-card">
                  <span>BCV · Euro</span>
                  <strong>Bs {formatNumber(rates.eur.rate, 4)}</strong>
                  <small>Actualizado {formatDate(rates.eur.date)}</small>
                </div>
              </>
            ) : (
              <div className="exchange-rate-card exchange-rate-error">
                <span>Tasas oficiales</span>
                <strong>{rateError || "Consultando…"}</strong>
              </div>
            )}
          </div>

          <div className="inventory-summary-row">
            <div className="inventory-summary-chip">
              <span>Valor en inventario</span>
              <strong>{formatUsd(summary.inventoryValue)}</strong>
            </div>
            <div className="inventory-summary-chip">
              <span>Valor en precio de venta</span>
              <strong>{formatUsd(summary.saleValue)}</strong>
            </div>
            <div className="inventory-report-actions">
              <button className="button-secondary" disabled={busy} onClick={() => void exportReport()} type="button">
                <Download size={15} /> Descargar reporte
              </button>
              <button className="button-secondary" disabled={busy} onClick={() => openMovement("TRANSFER")} type="button">
                <ArrowLeftRight size={15} /> Traslado de inventario
              </button>
            </div>
          </div>

          {notice && (
            <div className="notice info inventory-notice" role="status">
              <Check size={15} /> {notice}
              <button aria-label="Cerrar aviso" className="notice-dismiss" onClick={() => setNotice(null)} type="button"><X size={14} /></button>
            </div>
          )}
          {error && (
            <div className="notice inventory-notice" role="alert">
              <X size={15} /> {error}
              <button aria-label="Cerrar error" className="notice-dismiss" onClick={() => setError(null)} type="button"><X size={14} /></button>
            </div>
          )}

          <div className="inventory-card">
            <div className="inventory-toolbar">
              <label className="search-box inventory-search">
                <Search aria-hidden="true" size={17} />
                <input
                  aria-label="Buscar productos"
                  onChange={(event) => {
                    setSearch(event.currentTarget.value);
                    setPage(1);
                  }}
                  placeholder="Buscar ítems…"
                  type="search"
                  value={search}
                />
              </label>
              <div className="inventory-filters">
                <div className="inventory-filter-select">
                  <Filter size={15} />
                  <SearchableSelect
                    ariaLabel="Filtrar por categoría"
                    onChange={(val) => { setCategory(val); setPage(1); }}
                    options={[
                      { value: "", label: "Todas las categorías" },
                      ...categories.map((entry) => ({ value: entry, label: entry })),
                    ]}
                    searchPlaceholder="Buscar categoría..."
                    value={category}
                  />
                </div>
                <div className="inventory-filter-select">
                  <SearchableSelect
                    ariaLabel="Filtrar por ubicación"
                    onChange={(val) => { setLocation(val); setPage(1); }}
                    options={[
                      { value: "", label: "Todas las ubicaciones" },
                      ...locations.map((entry) => ({ value: entry, label: entry })),
                    ]}
                    searchPlaceholder="Buscar ubicación..."
                    value={location}
                  />
                </div>
                <div className="inventory-filter-select">
                  <SearchableSelect
                    ariaLabel="Estado del producto"
                    onChange={(val) => { setStatus(val as typeof status); setPage(1); }}
                    options={[
                      { value: "active", label: "Activos" },
                      { value: "inactive", label: "Inactivos" },
                      { value: "all", label: "Todos" },
                    ]}
                    searchPlaceholder="Buscar estado..."
                    value={status}
                  />
                </div>
              </div>
            </div>

            <div className="table-scroll">
              <table className="inventory-table">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th>SKU</th>
                    <th>Categoría</th>
                    <th>Costo unitario</th>
                    <th>Cantidad</th>
                    <th>Valor en inventario</th>
                    <th><span className="sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td className="table-empty" colSpan={7}>Cargando inventario…</td></tr>
                  ) : products.length === 0 ? (
                    <tr>
                      <td className="table-empty" colSpan={7}>
                        {error ? "No se pudo cargar el inventario." : "No hay productos para mostrar."}
                        {!error && <button className="button-quiet" onClick={() => setProductDialog("new")} type="button">Agregar el primer producto</button>}
                      </td>
                    </tr>
                  ) : products.map((product) => (
                    <tr className={!product.active ? "inventory-inactive-row" : undefined} key={product.id}>
                      <td>
                        <div className="inventory-product-name">
                          <strong>{product.name}</strong>
                          <span>{productTypeLabel(product.type)}{product.location ? ` · ${product.location}` : ""}</span>
                        </div>
                      </td>
                      <td>{product.sku || "—"}</td>
                      <td>{product.category || "—"}</td>
                      <td>{formatUsd(product.costUsd)} / {product.unit}</td>
                      <td>{formatNumber(product.stock)} {product.unit}</td>
                      <td>{formatUsd(Number(product.costUsd) * Number(product.stock))}</td>
                      <td>
                        <div className="inventory-row-actions">
                          {product.active && product.type !== "SERVICE" && (
                            <button aria-label={`Registrar ingreso o salida para ${product.name}`} className="inventory-icon-button" onClick={() => openMovement("IN", product.id)} title="Registrar ingreso / salida" type="button">
                              <PackagePlus size={16} />
                            </button>
                          )}
                          <button aria-label={`Ver historial de ${product.name}`} className="inventory-icon-button" onClick={() => setHistoryProduct(product)} title="Historial" type="button">
                            <History size={16} />
                          </button>
                          <button aria-label={`Editar ${product.name}`} className="inventory-icon-button" disabled={busy} onClick={() => setProductDialog(product)} title="Editar" type="button">
                            <Pencil size={16} />
                          </button>
                          {product.active && (
                            <button aria-label={`Desactivar ${product.name}`} className="inventory-icon-button danger" disabled={busy} onClick={() => void deactivateProduct(product)} title="Desactivar" type="button">
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-footer inventory-table-footer">
              <span>{total} producto{total === 1 ? "" : "s"} · {page > 1 ? `Página ${page}` : "Inventario actualizado"}</span>
              <div className="pagination">
                <button aria-label="Página anterior" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)} type="button"><ChevronLeft size={16} /></button>
                <span className="current">{page}</span>
                <button aria-label="Página siguiente" disabled={!hasMore || loading} onClick={() => setPage((value) => value + 1)} type="button"><ChevronRight size={16} /></button>
              </div>
            </div>
          </div>

          <div className="inventory-help-note" id="inventory-help">
            <ClipboardList size={15} />
            Las ventas descuentan existencias automáticamente. Las recetas y traslados registran cada movimiento en el historial.
          </div>
        </>
      )}

      {(productDialog === "new" || productDialog !== null) && (
        <ProductDialog
          bankAccounts={bankAccounts}
          defaultType={
            initialView === "recetas" ? "RECIPE" : initialView === "servicios" ? "SERVICE" : "GOODS"
          }
          key={productDialog === "new" ? `new-product-${initialView}` : productDialog?.id}
          onClose={closeProductDialog}
          onSave={saveProduct}
          product={productDialog === "new" ? null : productDialog}
          products={productOptions}
        />
      )}
      {movementDialog && (
        <MovementDialog
          bankAccounts={bankAccounts}
          initialProductId={movementDialog.productId}
          onClose={() => setMovementDialog(null)}
          onSave={saveMovement}
          products={productOptions}
          type={movementDialog.type}
        />
      )}
      {manufactureOpen && (
        <ManufactureDialog
          initialProductId={typeof manufactureOpen === "string" ? manufactureOpen : undefined}
          onClose={() => setManufactureOpen(false)}
          onSave={manufacture}
          products={productOptions}
        />
      )}
      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} onImport={importProducts} />}
      {historyProduct && <MovementHistory onClose={() => setHistoryProduct(null)} product={historyProduct} />}
    </section>
  );
}
