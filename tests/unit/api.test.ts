import { describe, it, expect } from "vitest";
import { decodeCursor, encodeCursor, parseInstant, parseLimit } from "@/modules/api/cursor";
import { hashApiKey, looksLikeApiKey, isApiScope } from "@/modules/api/scopes";
import { openApiSpec } from "@/modules/api/openapi";

describe("API-Hilfsfunktionen", () => {
  it("Cursor ist umkehrbar und lehnt Manipulation ab", () => {
    const c = { t: "2026-11-24T10:00:00.000Z", id: "2f0a6a8e-3c55-4c0e-9d1a-1b2c3d4e5f60" };
    expect(decodeCursor(encodeCursor(c))).toEqual(c);
    const pgTs = { t: "2026-12-02 11:21:59.123456+00", id: c.id };
    expect(decodeCursor(encodeCursor(pgTs))).toEqual(pgTs);
    expect(decodeCursor("kaputt")).toBeNull();
    expect(decodeCursor(Buffer.from(JSON.stringify({ t: "x", id: "1' or 1=1" })).toString("base64url"))).toBeNull();
  });
  it("Limit und Zeitangaben", () => {
    expect(parseLimit(null)).toBe(50);
    expect(parseLimit("500")).toBe(200);
    expect(parseLimit("-1")).toBe(50);
    expect((parseInstant("2026-11-29", true) as Date).toISOString()).toBe("2026-11-29T23:59:59.999Z");
    expect(parseInstant("29.11.2026")).toBe("invalid");
    expect(parseInstant(null)).toBeNull();
  });
  it("Schlüsselformat, Hash und Scopes", () => {
    expect(looksLikeApiKey("bpk_" + "a".repeat(32))).toBe(true);
    expect(looksLikeApiKey("bp_" + "a".repeat(32))).toBe(false);
    expect(hashApiKey("bpk_x")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashApiKey("bpk_x")).not.toBe(hashApiKey("bpk_y"));
    expect(isApiScope("read:bids")).toBe(true);
    expect(isApiScope("write:bids")).toBe(false);
  });
  it("OpenAPI beschreibt alle Endpunkte", () => {
    expect(Object.keys(openApiSpec.paths)).toEqual(expect.arrayContaining(["/bids", "/bids/{id}", "/tenders", "/invoices", "/invoices/{id}/xrechnung", "/projects", "/me"]));
  });
});
