// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: mocks.getUser,
    },
  }),
}));

import { PasswordRecoveryForm } from "@/components/password-recovery-form";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("password recovery form", () => {
  it("shows a clear message instead of exposing an auth client error", async () => {
    mocks.getUser.mockRejectedValue(new Error("Auth session missing!"));

    render(<PasswordRecoveryForm mode="reset" />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "Unable to verify this password reset link. Please request a new one and try again.",
    );
    expect(screen.queryByText("Auth session missing!")).toBeNull();
  });
});
