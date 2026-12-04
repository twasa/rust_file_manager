import { describe, expect, it } from "vitest";
import { hasValidPdfMagicHeader } from "./pdfValidation";

describe("PDF magic header validation", () => {
  it("accepts valid %PDF- headers", () => {
    const encoder = new TextEncoder();
    expect(hasValidPdfMagicHeader(encoder.encode("%PDF-1.7\n..."))).toBe(true);
    expect(hasValidPdfMagicHeader(encoder.encode("%PDF-2.0\r\n").buffer)).toBe(true);
  });

  it("rejects HTML or script payloads disguised with a .pdf extension", () => {
    const encoder = new TextEncoder();
    expect(hasValidPdfMagicHeader(encoder.encode("<html><script>alert(1)</script></html>"))).toBe(false);
    expect(hasValidPdfMagicHeader(encoder.encode("  %PDF-1.7"))).toBe(false);
    expect(hasValidPdfMagicHeader(encoder.encode("<!-- %PDF-1.7 --><html></html>"))).toBe(false);
  });

  it("rejects empty or truncated buffers", () => {
    expect(hasValidPdfMagicHeader(new Uint8Array([]))).toBe(false);
    expect(hasValidPdfMagicHeader(new TextEncoder().encode("%PDF"))).toBe(false);
  });
});
