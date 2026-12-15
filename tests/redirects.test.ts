import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/redirects";

describe("safeNextPath", () => {
  it("allows same-origin paths", () => {
    expect(safeNextPath("/w/123/invoices?q=a")).toBe("/w/123/invoices?q=a");
  });

  it.each(["//evil.example", "https://evil.example", "/\\evil.example", "javascript:alert(1)", "/ok\r\nSet-Cookie: x"])("rejects %s", (input) => {
    expect(safeNextPath(input)).toBe("/app");
  });
});
