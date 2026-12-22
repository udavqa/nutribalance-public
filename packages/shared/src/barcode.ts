// Нормализация штрих-кодов (ТЗ, п. 4.6): EAN-13, EAN-8, UPC-A, UPC-E и DataMatrix «Честный ЗНАК».

export type ScannedCodeType = "ean13" | "ean8" | "upc_a" | "upc_e" | "datamatrix" | "unknown";

export type BarcodeResult =
  /** Каноничный код для поиска: EAN-13 или EAN-8. */
  | { status: "ok"; code: string }
  | { status: "invalid"; reason: "format" | "checksum" }
  /** Внутренний код магазина (весовой товар) — в базах его нет. */
  | { status: "in_store"; code: string };

const GS = "\u001d";

/** Контрольная цифра GTIN для кода без последней цифры. */
export function gtinCheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidGtin(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false;
  return gtinCheckDigit(code.slice(0, -1)) === Number(code[code.length - 1]);
}

/** UPC-E (8 цифр: система счисления, 6 цифр, контрольная) → UPC-A (12 цифр). */
export function expandUpcE(upce: string): string | null {
  if (!/^[01]\d{7}$/.test(upce)) return null;
  const ns = upce[0]!;
  const x = upce.slice(1, 7);
  const check = upce[7]!;
  const last = x[5]!;
  let body: string;
  if (last <= "2") body = `${x[0]}${x[1]}${last}0000${x[2]}${x[3]}${x[4]}`;
  else if (last === "3") body = `${x[0]}${x[1]}${x[2]}00000${x[3]}${x[4]}`;
  else if (last === "4") body = `${x.slice(0, 4)}00000${x[4]}`;
  else body = `${x.slice(0, 5)}0000${last}`;
  return `${ns}${body}${check}`;
}

/** GTIN-14 из данных GS1 (DataMatrix): идентификатор применения (01) + 14 цифр. */
export function extractGtinFromGs1(data: string): string | null {
  let s = data.trim().replace(/^\][A-Za-z]\d/, "");
  while (s.startsWith(GS)) s = s.slice(1);
  const human = /^\(01\)(\d{14})/.exec(s);
  if (human) return human[1]!;
  const raw = /^01(\d{14})/.exec(s);
  return raw ? raw[1]! : null;
}

function classify(code: string): BarcodeResult {
  if (!isValidGtin(code)) return { status: "invalid", reason: "checksum" };
  // 20–29 — весовые/внутренние коды; 02 — весовые коды UPC-A
  if (code.length === 13 && /^(2|02)/.test(code)) return { status: "in_store", code };
  if (code.length === 8 && code.startsWith("2")) return { status: "in_store", code };
  return { status: "ok", code };
}

/** GTIN любой длины → EAN-13 / EAN-8 (потребительская единица). */
function fromGtin14(gtin14: string): BarcodeResult {
  if (gtin14.startsWith("000000")) return classify(gtin14.slice(6));
  if (gtin14.startsWith("0")) return classify(gtin14.slice(1));
  // Индикатор упаковки 1–8: код коробки, а не товара
  return { status: "invalid", reason: "format" };
}

export function normalizeBarcode(raw: string, type: ScannedCodeType = "unknown"): BarcodeResult {
  const value = raw.trim();

  // Код маркировки: (01) + GTIN + серийный номер и криптохвост
  const looksLikeGs1 = value.length > 16 && /^(\][A-Za-z]\d)?\u001d?(\(01\)|01)\d{14}/.test(value);
  if (type === "datamatrix" || looksLikeGs1) {
    const gtin = extractGtinFromGs1(value);
    if (!gtin) return { status: "invalid", reason: "format" };
    if (!isValidGtin(gtin)) return { status: "invalid", reason: "checksum" };
    return fromGtin14(gtin);
  }

  if (!/^\d+$/.test(value)) return { status: "invalid", reason: "format" };

  // 8 цифр без типа считаем EAN-8; UPC-E разворачиваем только если сканер так сообщил
  if (type === "upc_e") {
    const upca = expandUpcE(value);
    if (!upca) return { status: "invalid", reason: "format" };
    if (!isValidGtin(upca)) return { status: "invalid", reason: "checksum" };
    return classify(`0${upca}`);
  }

  switch (value.length) {
    case 8:
      return classify(value);
    case 12:
      if (!isValidGtin(value)) return { status: "invalid", reason: "checksum" };
      return classify(`0${value}`);
    case 13:
      return classify(value);
    case 14:
      if (!isValidGtin(value)) return { status: "invalid", reason: "checksum" };
      return fromGtin14(value);
    default:
      return { status: "invalid", reason: "format" };
  }
}
