export type InventoryCsvProduct = {
  sku: string | null;
  name: string;
  category: string | null;
  location: string | null;
  type: "GOODS" | "RAW_MATERIAL" | "RECIPE" | "SERVICE";
  unit: string;
  costUsd: string;
  priceUsd: string;
  stock: string;
  recipeComponents: [];
};

function chooseDelimiter(header: string) {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;
  for (let index = 0; index < header.length; index += 1) {
    const character = header[index];
    if (character === '"') {
      if (quoted && header[index + 1] === '"') {
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && character === ",") {
      commas += 1;
    } else if (!quoted && character === ";") {
      semicolons += 1;
    }
  }
  return semicolons > commas ? ";" : ",";
}

function parseRows(input: string, delimiter: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"') {
      if (quoted && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === delimiter && !quoted) {
      row.push(field.trim());
      field = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (quoted) {
    throw new Error("El archivo contiene una comilla sin cerrar.");
  }
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function normalizeHeader(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function decimal(value: string, label: string) {
  const normalized = value.includes(",") && !value.includes(".") ? value.replace(",", ".") : value;
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) {
    throw new Error(`El campo ${label} debe ser un número válido.`);
  }
  return normalized;
}

function productType(value: string): InventoryCsvProduct["type"] {
  const normalized = normalizeHeader(value);
  if (normalized === "materia prima" || normalized === "raw_material") return "RAW_MATERIAL";
  if (normalized === "servicio" || normalized === "service") return "SERVICE";
  if (normalized === "receta" || normalized === "combo" || normalized === "recipe") return "RECIPE";
  if (!normalized || normalized === "producto" || normalized === "goods") return "GOODS";
  throw new Error(`Tipo de producto no válido: ${value}.`);
}

export function parseInventoryCsv(input: string): InventoryCsvProduct[] {
  const rows = parseRows(input.replace(/^\uFEFF/, ""), chooseDelimiter(input.split(/\r?\n/, 1)[0] ?? ""));
  if (rows.length < 2) {
    throw new Error("El archivo debe incluir encabezados y al menos un producto.");
  }

  const headers = rows[0].map(normalizeHeader);
  const column = (header: string) => headers.indexOf(header);
  const nameColumn = column("nombre");
  const costColumn = column("costo unitario usd");
  const priceColumn = column("precio usd");
  const stockColumn = column("cantidad");
  if ([nameColumn, costColumn, priceColumn, stockColumn].some((index) => index < 0)) {
    throw new Error(
      "Incluye los encabezados obligatorios: Nombre, Costo unitario USD, Precio USD y Cantidad.",
    );
  }

  const read = (row: string[], header: string) => {
    const index = column(header);
    return index < 0 ? "" : row[index] ?? "";
  };

  return rows.slice(1).map((row, index) => {
    if (row.length !== headers.length) {
      throw new Error(`La fila ${index + 2} tiene una cantidad de columnas distinta a los encabezados.`);
    }
    const name = row[nameColumn].trim();
    if (!name) {
      throw new Error(`La fila ${index + 2} no tiene nombre.`);
    }

    return {
      sku: read(row, "sku") || null,
      name,
      category: read(row, "categoria") || null,
      location: read(row, "ubicacion") || null,
      type: productType(read(row, "tipo")),
      unit: read(row, "unidad") || "Und.",
      costUsd: decimal(row[costColumn], "Costo unitario USD"),
      priceUsd: decimal(row[priceColumn], "Precio USD"),
      stock: decimal(row[stockColumn], "Cantidad"),
      recipeComponents: [],
    };
  });
}

export function createInventoryTemplateCsv(): string {
  const rows = [
    ["Nombre", "SKU", "Categoría", "Ubicación", "Tipo", "Unidad", "Costo unitario USD", "Precio USD", "Cantidad"],
    ["Aceite 20W50 Mineral (Ejemplo)", "ACE-20W50", "Lubricantes", "Estante A1", "Producto", "Lts", "4.50", "7.90", "24"],
    ["Harina de trigo (Ejemplo)", "MAT-HAR01", "Insumos", "Depósito", "Materia prima", "Kg", "1.10", "2.50", "50"],
    ["Cambio de aceite (Ejemplo)", "SRV-CAMB", "Servicios", "Taller", "Servicio", "Und.", "0.00", "12.00", "0"],
  ];
  return rows.map((row) => row.join(";")).join("\r\n");
}
