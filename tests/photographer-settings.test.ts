import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getCurrentPhotographer: vi.fn(),
  createClient: vi.fn(),
  updateProfile: vi.fn(),
  updateEmail: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));
vi.mock("@/lib/auth/photographer", () => ({
  getCurrentPhotographer: mocks.getCurrentPhotographer,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import {
  requestPhotographerEmailChangeAction,
  updatePhotographerProfileAction,
} from "../src/app/dashboard/settings/actions";

function makeFormData(values: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

describe("photographer settings actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentPhotographer.mockResolvedValue({
      id: "photographer-1",
      email: "current@example.com",
    });

    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: "photographer-1" },
      error: null,
    });
    const select = vi.fn().mockReturnValue({ maybeSingle });
    const eq = vi.fn().mockReturnValue({ select });
    const update = vi.fn().mockReturnValue({ eq });

    mocks.updateProfile.mockReturnValue({ update });
    mocks.updateEmail.mockResolvedValue({ error: null });
    mocks.createClient.mockResolvedValue({
      from: mocks.updateProfile,
      auth: { updateUser: mocks.updateEmail },
    });
  });

  it("updates only the authenticated photographer's editable fields", async () => {
    const result = await updatePhotographerProfileAction(
      {},
      makeFormData({
        fullName: "  Test Photographer ",
        upiId: "test@bank",
        bankSenderAllowlist: "unverified@example.net",
      }),
    );

    expect(result).toEqual({ success: "Profile details saved." });
    expect(mocks.updateProfile).toHaveBeenCalledWith("photographers");
    const client = await mocks.createClient.mock.results[0].value;
    expect(client.from("photographers").update).toHaveBeenCalledWith({
      full_name: "Test Photographer",
      upi_id: "test@bank",
    });
    expect(client.from("photographers").update().eq).toHaveBeenCalledWith(
      "id",
      "photographer-1",
    );
  });

  it("rejects invalid UPI values without writing", async () => {
    const result = await updatePhotographerProfileAction(
      {},
      makeFormData({ fullName: "Test Photographer", upiId: "not-a-upi" }),
    );

    expect(result.error).toMatch(/valid UPI ID/i);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("requests email changes through Supabase Auth, not the profile table", async () => {
    const result = await requestPhotographerEmailChangeAction(
      {},
      makeFormData({ email: "new@example.com" }),
    );

    expect(result.success).toMatch(/confirmation link/i);
    expect(mocks.updateEmail).toHaveBeenCalledWith({ email: "new@example.com" });
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it("does not issue an email change request for the current address", async () => {
    const result = await requestPhotographerEmailChangeAction(
      {},
      makeFormData({ email: "CURRENT@example.com" }),
    );

    expect(result.error).toMatch(/already the email address/i);
    expect(mocks.updateEmail).not.toHaveBeenCalled();
  });
});
