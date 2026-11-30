export function isExpectedPreviewPath(
  path: string | null,
  photographerId: string,
  eventId: string,
  photoId: string,
): path is string {
  return (
    path === `${photographerId}/${eventId}/${photoId}-preview.webp`
  );
}
