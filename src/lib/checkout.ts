export const MAX_CHECKOUT_AMOUNT_PAISE = 2_147_483_647;

export type PricedPhotoRecord = {
  id: string;
  price_paise: number;
};

export type CheckoutAmount = {
  items: Array<{ photoId: string; pricePaise: number }>;
  totalPaise: number;
};

export function calculateCheckoutAmount(
  databasePhotos: PricedPhotoRecord[],
  selectedPhotoIds: string[],
): CheckoutAmount | null {
  if (
    selectedPhotoIds.length === 0 ||
    new Set(selectedPhotoIds).size !== selectedPhotoIds.length
  ) {
    return null;
  }

  const pricesByPhotoId = new Map(
    databasePhotos.map((photo) => [photo.id, photo.price_paise]),
  );
  const items: CheckoutAmount["items"] = [];
  let totalPaise = 0;

  for (const photoId of selectedPhotoIds) {
    const pricePaise = pricesByPhotoId.get(photoId);

    if (
      pricePaise === undefined ||
      !Number.isSafeInteger(pricePaise) ||
      pricePaise < 1
    ) {
      return null;
    }

    totalPaise += pricePaise;

    if (
      !Number.isSafeInteger(totalPaise) ||
      totalPaise > MAX_CHECKOUT_AMOUNT_PAISE
    ) {
      return null;
    }

    items.push({ photoId, pricePaise });
  }

  return { items, totalPaise };
}
