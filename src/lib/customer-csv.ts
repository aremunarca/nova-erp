export type CustomerCsvRow = {
  name: string;
  documentId: string;
  phone: string;
  email: string;
  address: string;
};

const columnAliases: {
  name: readonly string[];
  documentId: readonly string[];
  phone: readonly string[];
  email: readonly string[];
  address: readonly string[];
} = {
  name: ["nombre", "name", "cliente"],
  documentId: ["cedula", "documento", "documentid", "identificacion", "identification"],
  phone: ["telefono", "phone", "celular"],
  email: ["correo", "email", "e-mail"],
  address: ["direccion", "address"],
} as const;

function normalizeHeader(value: string) {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s_-]/g, "");
}

function detectDelimiter(text: string) {
  let commas = 0;
  let semicolons = 0;
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"' && text[index + 1] === '"' && quoted) {
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (!quoted && (character === "\n" || character === "\r")) {
      break;
    } else if (!quoted && character === ",") {
      commas += 1;
    } else if (!quoted && character === ";") {
      semicolons += 1;
    }
  }

  return semicolons > commas ? ";" : ",";
}

function parseRecords(text: string, delimiter: string) {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === delimiter) {
      record.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") {
        index += 1;
      }
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else if (character === '"') {
      throw new Error("El archivo CSV contiene comillas mal formadas.");
    } else {
      field += character;
    }
  }

  if (quoted) {
    throw new Error("El archivo CSV contiene una comilla sin cerrar.");
  }

  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  return records.filter((row) => row.some((value) => value.trim().length > 0));
}

export function parseCustomerCsv(content: string): CustomerCsvRow[] {
  const normalizedContent = content.replace(/^\uFEFF/, "");
  const records = parseRecords(normalizedContent, detectDelimiter(normalizedContent));

  if (records.length < 2) {
    throw new Error("El CSV debe incluir encabezados y al menos un cliente.");
  }

  const headers = records[0].map(normalizeHeader);
  const columns = Object.fromEntries(
    Object.entries(columnAliases).map(([field, aliases]) => [
      field,
      headers.findIndex((header) => aliases.includes(header)),
    ]),
  ) as Record<keyof typeof columnAliases, number>;

  if (columns.name < 0) {
    throw new Error("El CSV debe incluir una columna Nombre.");
  }

  return records.slice(1).map((row, index) => {
    if (row.length !== headers.length) {
      throw new Error(`La fila ${index + 2} tiene una cantidad de columnas incorrecta.`);
    }

    const value = (column: number) => (column < 0 ? "" : row[column].trim());

    return {
      name: value(columns.name),
      documentId: value(columns.documentId),
      phone: value(columns.phone),
      email: value(columns.email),
      address: value(columns.address),
    };
  });
}

export function createCustomerTemplateCsv(): string {
  const rows = [
    ["Nombre", "Cédula", "Teléfono", "Correo", "Dirección"],
    ["María Pérez (Ejemplo)", "V-18452310", "0414-5551234", "maria.perez@ejemplo.com", "Av. Principal, Local 4, Caracas"],
    ["Carlos Gómez (Ejemplo)", "V-20114890", "0424-5559876", "carlos.gomez@ejemplo.com", "Urb. Centro, Calle 8, Valencia"],
  ];
  return `\uFEFF${rows.map((row) => row.join(";")).join("\r\n")}`;
}
