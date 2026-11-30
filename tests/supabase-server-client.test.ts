import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  cookies: vi.fn(),
  getPublicSupabaseEnvironment: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));
vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));
vi.mock("@/lib/server-env", () => ({
  getPublicSupabaseEnvironment: mocks.getPublicSupabaseEnvironment,
}));

import { createClient } from "../src/lib/supabase/server";

describe("server Supabase client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPublicSupabaseEnvironment.mockReturnValue({
      url: "https://example.supabase.co",
      publishableKey: "test-publishable-key",
    });
    mocks.cookies.mockResolvedValue({
      getAll: vi.fn(() => []),
      set: vi.fn(),
    });
    mocks.createServerClient.mockReturnValue({});
  });

  it("bounds PostgREST requests so server actions cannot wait indefinitely", async () => {
    await createClient();

    expect(mocks.createServerClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "test-publishable-key",
      expect.objectContaining({
        db: { timeout: 15_000 },
        global: { fetch: expect.any(Function) },
      }),
    );
  });

  it("aborts stalled Supabase fetches while preserving an existing request signal", async () => {
    await createClient();
    const options = mocks.createServerClient.mock.calls[0][2];
    const requestTimeoutController = new AbortController();
    const timeoutController = new AbortController();
    const requestController = new AbortController();
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValueOnce(requestTimeoutController.signal)
      .mockReturnValueOnce(timeoutController.signal);
    const fetchMock = vi.fn().mockResolvedValue(new Response(null));
    vi.stubGlobal("fetch", fetchMock);

    try {
      await options.global.fetch("https://example.supabase.co/rest/v1/photos", {
        signal: requestController.signal,
      });

      expect(timeoutSpy).toHaveBeenCalledWith(15_000);
      const requestSignal = fetchMock.mock.calls[0][1].signal as AbortSignal;
      requestController.abort();
      expect(requestSignal.aborted).toBe(true);

      await options.global.fetch("https://example.supabase.co/rest/v1/photos");
      const timeoutSignal = fetchMock.mock.calls[1][1].signal as AbortSignal;
      expect(timeoutSignal.aborted).toBe(false);

      timeoutController.abort();
      expect(timeoutSignal.aborted).toBe(true);
    } finally {
      timeoutSpy.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
