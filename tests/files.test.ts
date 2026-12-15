import { describe, expect, it } from "vitest";
import { sanitizeFileName, sniffMime } from "@/lib/files";

const bytes = (...values: number[]) => new Uint8Array([...values, ...new Array(16).fill(0)]);

describe("sniffMime", () => {
  it("detects allowed types by magic bytes", () => {
    expect(sniffMime(bytes(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe("application/pdf");
    expect(sniffMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffMime(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBe("image/webp");
  });

  it("rejects everything else", () => {
    expect(sniffMime(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffMime(bytes(0x4d, 0x5a))).toBeNull(); // Windows executable
  });
});

describe("sanitizeFileName", () => {
  it("strips paths and unsafe characters", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("my invoice (final).pdf")).toBe("my-invoice-final.pdf");
    expect(sanitizeFileName('a"b<c>.pdf')).toBe("abc.pdf");
    expect(sanitizeFileName("...")).toBe("file");
  });
});
