import "server-only";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";

const GUEST_SESSION_COOKIE = "celebrare_guest_session";
const GUEST_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const guestSessionIdSchema = z.string().uuid();

export async function getOrCreateGuestSessionId(): Promise<string> {
  const cookieStore = await cookies();
  const currentId = cookieStore.get(GUEST_SESSION_COOKIE)?.value;
  const validation = guestSessionIdSchema.safeParse(currentId);

  if (validation.success) {
    return validation.data;
  }

  const guestSessionId = randomUUID();
  cookieStore.set(GUEST_SESSION_COOKIE, guestSessionId, {
    httpOnly: true,
    maxAge: GUEST_SESSION_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  return guestSessionId;
}

export async function getGuestSessionId(): Promise<string | null> {
  const cookieStore = await cookies();
  const validation = guestSessionIdSchema.safeParse(
    cookieStore.get(GUEST_SESSION_COOKIE)?.value,
  );
  return validation.success ? validation.data : null;
}
