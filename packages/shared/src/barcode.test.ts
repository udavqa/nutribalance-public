import { describe, expect, it } from "vitest";
import { expandUpcE, gtinCheckDigit, isValidGtin, normalizeBarcode } from "./barcode";

const withCheck = (body: string) => body + gtinCheckDigit(body);

describe("контрольная цифра", () => {
  it("проверяет реальные коды", () => {
    expect(isValidGtin("4607024590690")).toBe(true);
    expect(isValidGtin("5449000000996")).toBe(true);
    expect(isValidGtin("96385074")).toBe(true);
    expect(isValidGtin("4607024590691")).toBe(false);
  });
});

describe("normalizeBarcode", () => {
  it("EAN-13 и EAN-8 возвращаются как есть", () => {
    expect(normalizeBarcode("4607024590690", "ean13")).toEqual({ status: "ok", code: "4607024590690" });
    expect(normalizeBarcode("96385074", "ean8")).toEqual({ status: "ok", code: "96385074" });
  });

  it("тест-кейс «Неверная контрольная цифра»", () => {
    expect(normalizeBarcode("4607024590691")).toEqual({ status: "invalid", reason: "checksum" });
    expect(normalizeBarcode("12345")).toEqual({ status: "invalid", reason: "format" });
    expect(normalizeBarcode("abc")).toEqual({ status: "invalid", reason: "format" });
  });

  it("UPC-A дополняется до EAN-13", () => {
    expect(normalizeBarcode("036000291452", "upc_a")).toEqual({ status: "ok", code: "0036000291452" });
  });

  it("UPC-E разворачивается в UPC-A", () => {
    expect(expandUpcE("01234565")).toBe("012345000065");
    expect(normalizeBarcode("01234565", "upc_e")).toEqual({ status: "ok", code: "0012345000065" });
  });

  it("тест-кейс «DataMatrix»: код маркировки дает тот же EAN-13, что и штрих-код", () => {
    const gs1 = "0104607024590690215Kj7Ub\u001d93dGVz";
    expect(normalizeBarcode(gs1, "datamatrix")).toEqual({ status: "ok", code: "4607024590690" });
    // Без типа от сканера и с префиксом символики
    expect(normalizeBarcode(`]d2${gs1}`)).toEqual({ status: "ok", code: "4607024590690" });
    expect(normalizeBarcode("(01)04607024590690(21)abc", "datamatrix")).toEqual({
      status: "ok",
      code: "4607024590690",
    });
  });

  it("код коробки (индикатор упаковки 1–8) не является товаром", () => {
    const box = withCheck("1460702459069");
    expect(normalizeBarcode(`01${box}21abc`, "datamatrix")).toEqual({ status: "invalid", reason: "format" });
  });

  it("тест-кейс «Весовой товар»: префиксы 20–29", () => {
    const weighted = withCheck("229876500150");
    expect(normalizeBarcode(weighted, "ean13")).toEqual({ status: "in_store", code: weighted });
  });
});
