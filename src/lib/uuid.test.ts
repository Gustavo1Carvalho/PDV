import { afterEach, describe, expect, it, vi } from "vitest";
import { novoUuid } from "./uuid";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("novoUuid", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("usa crypto.randomUUID quando existe (https/localhost)", () => {
    expect(novoUuid()).toMatch(V4);
  });

  it("funciona sem crypto.randomUUID (celular em http://192.168.x.x)", () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => real.getRandomValues(a) });
    const ids = new Set(Array.from({ length: 200 }, () => novoUuid()));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(V4);
  });

  it("funciona até sem crypto nenhum", () => {
    vi.stubGlobal("crypto", undefined);
    expect(novoUuid()).toMatch(V4);
  });
});
