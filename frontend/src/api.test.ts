import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch, beginAuthenticatedApiSession, endAuthenticatedApiSession, registerUnauthorizedHandler } from "./api";

function response(status: number): Response {
  return { ok: status >= 200 && status < 300, status } as Response;
}

afterEach(() => {
  endAuthenticatedApiSession();
  vi.restoreAllMocks();
});

describe("authenticated API requests", () => {
  it("does not start protected requests while the app has no active session", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const unregister = registerUnauthorizedHandler(vi.fn());

    await expect(apiFetch("/protected/resource")).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
    unregister();
  });

  it("coalesces concurrent 401 responses and aborts the active request scope", async () => {
    const pending: Array<{ signal: AbortSignal | null | undefined; resolve: (result: Response) => void }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((_input, init) => new Promise((resolve) => {
      pending.push({ signal: init?.signal, resolve });
    }));
    const onUnauthorized = vi.fn();
    const unregister = registerUnauthorizedHandler(onUnauthorized);
    beginAuthenticatedApiSession();

    const first = apiFetch("/protected/read", { method: "PATCH", body: "synthetic test request" });
    const second = apiFetch("/protected/other");
    await vi.waitFor(() => expect(pending).toHaveLength(2));

    expect(pending[0].signal?.aborted).toBe(false);
    pending[0].resolve(response(401));
    await first;

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(pending.every((request) => request.signal?.aborted)).toBe(true);

    // Model a fetch implementation that settles a concurrent request despite abort.
    pending[1].resolve(response(401));
    await second;
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    unregister();
  });

  it("never retries a failed mutation after a new session begins", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(response(401));
    const unregister = registerUnauthorizedHandler(vi.fn());
    beginAuthenticatedApiSession();

    await apiFetch("/admin/ingestion/previews/preview-test/confirm", {
      method: "POST",
      headers: { "X-CSRF-Token": "synthetic-test-token" },
      body: "synthetic confirmation",
    });
    beginAuthenticatedApiSession();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    unregister();
  });
});
