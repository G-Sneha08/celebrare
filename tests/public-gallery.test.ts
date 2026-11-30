import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  getServerEnvironment: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: mocks.createAdminClient,
}));
vi.mock("@/lib/server-env", () => ({
  getServerEnvironment: mocks.getServerEnvironment,
}));

import { getPublicEventGallery } from "../src/services/public-gallery";

describe("public event gallery", () => {
  const galleryRow = {
    event_id: "event-id",
    event_slug: "summer-wedding",
    event_name: "Summer Wedding",
    event_description: "A celebration",
    event_date: "2026-07-14",
    event_location: "Pune",
    event_is_active: true,
    photo_id: "photo-id",
    photo_preview_path: "photographer-id/event-id/photo-id-preview.webp",
    photo_price_paise: 2500,
  };

  let rpc: ReturnType<typeof vi.fn>;
  let createSignedUrls: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getServerEnvironment.mockReturnValue({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SECRET_KEY: "test-secret-key",
    });
    rpc = vi.fn().mockResolvedValue({ data: [galleryRow], error: null });
    createSignedUrls = vi.fn().mockResolvedValue({
      data: [{
        path: galleryRow.photo_preview_path,
        signedUrl: "https://example.supabase.co/signed-preview",
        error: null,
      }],
      error: null,
    });
    mocks.createAdminClient.mockReturnValue({
      rpc,
      storage: {
        from: vi.fn(() => ({ createSignedUrls })),
      },
    });
  });

  it("uses the restricted RPC and returns only public event and preview data", async () => {
    const result = await getPublicEventGallery("summer-wedding");

    expect(rpc).toHaveBeenCalledWith("get_public_event_gallery", {
      p_slug: "summer-wedding",
    });
    expect(createSignedUrls).toHaveBeenCalledWith(
      [galleryRow.photo_preview_path],
      15 * 60,
    );
    expect(result).toEqual({
      kind: "ready",
      event: {
        id: "event-id",
        slug: "summer-wedding",
        name: "Summer Wedding",
        description: "A celebration",
        eventDate: "2026-07-14",
        location: "Pune",
      },
      photos: [{
        id: "photo-id",
        pricePaise: 2500,
        previewUrl: "https://example.supabase.co/signed-preview",
      }],
    });
  });

  it("does not sign photos or return an inactive event", async () => {
    rpc.mockResolvedValue({
      data: [{ ...galleryRow, event_is_active: false }],
      error: null,
    });

    await expect(getPublicEventGallery("summer-wedding")).resolves.toEqual({
      kind: "not-found",
    });
    expect(createSignedUrls).not.toHaveBeenCalled();
  });

  it("returns not-found when the RPC finds no active event", async () => {
    rpc.mockResolvedValue({ data: [], error: null });

    await expect(getPublicEventGallery("missing-event")).resolves.toEqual({
      kind: "not-found",
    });
    expect(createSignedUrls).not.toHaveBeenCalled();
  });
});
