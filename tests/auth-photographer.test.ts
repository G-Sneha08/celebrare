import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import { getCurrentPhotographer } from "@/lib/auth/photographer";

describe("getCurrentPhotographer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects to login when Supabase reports that no session exists", async () => {
    const authError = Object.assign(new Error("Auth session missing!"), {
      name: "AuthSessionMissingError",
    });
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: authError,
        }),
      },
    });

    await expect(getCurrentPhotographer()).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
  });

  it("fails closed when Supabase cannot verify an existing session", async () => {
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: new Error("Auth service unavailable"),
        }),
      },
    });

    await expect(getCurrentPhotographer()).rejects.toThrow(
      "Could not verify the current session: Auth service unavailable",
    );
  });
});
