import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { savePreference } from "../../src/features/auth/presentation/shell/preference-client.ts";

describe("savePreference", () => {
  it("posts the JSON body without following redirects and is true only for 204", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const answer = (status: number) =>
      (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), init: init ?? {} });
        return new Response(null, { status });
      }) as typeof fetch;
    assert.equal(await savePreference("theme", "dark", answer(204)), true);
    assert.equal(calls[0]?.url, "/panel/preferences");
    assert.equal(calls[0]?.init.method, "POST");
    assert.equal(calls[0]?.init.redirect, "manual");
    assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), { name: "theme", value: "dark" });
    for (const status of [200, 307, 400, 403, 500])
      assert.equal(await savePreference("nav", "rail", answer(status)), false, String(status));
  });

  it("treats a network error as not saved", async () => {
    const down = (async () => {
      throw new TypeError("network");
    }) as typeof fetch;
    assert.equal(await savePreference("density", "compact", down), false);
  });
});
