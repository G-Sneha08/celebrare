import { z } from "zod";

const optionalUrl = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().url().optional(),
);

const optionalString = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).optional(),
);

const optionalEmailDomain = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .string()
    .regex(
      /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i,
    )
    .transform((value) => value.toLowerCase())
    .optional(),
);

const publicEnvironmentSchema = z
  .object({
    NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
  })
  .superRefine((environment, context) => {
    const hasUrl = environment.NEXT_PUBLIC_SUPABASE_URL !== undefined;
    const hasKey =
      environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY !== undefined;

    if (hasUrl !== hasKey) {
      context.addIssue({
        code: "custom",
        message:
          "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be configured together.",
        path: [hasUrl ? "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" : "NEXT_PUBLIC_SUPABASE_URL"],
      });
    }
  });

const serverEnvironmentSchema = z
  .object({
    NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
    SUPABASE_URL: optionalUrl,
    SUPABASE_SECRET_KEY: optionalString,
    APP_BASE_URL: optionalUrl,
    DEMO_MODE: z.enum(["true", "false"]).optional(),
    DEMO_SIMULATOR_SECRET: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(32).optional(),
    ),
    WORKER_HMAC_SECRET: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(32).optional(),
    ),
    BANK_EMAIL_DOMAIN: optionalEmailDomain,
  })
  .superRefine((environment, context) => {
    const pairs = [
      {
        first: "NEXT_PUBLIC_SUPABASE_URL",
        firstSet: environment.NEXT_PUBLIC_SUPABASE_URL !== undefined,
        second: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
        secondSet:
          environment.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY !== undefined,
      },
      {
        first: "SUPABASE_URL",
        firstSet: environment.SUPABASE_URL !== undefined,
        second: "SUPABASE_SECRET_KEY",
        secondSet: environment.SUPABASE_SECRET_KEY !== undefined,
      },
    ] as const;

    for (const pair of pairs) {
      if (pair.firstSet !== pair.secondSet) {
        context.addIssue({
          code: "custom",
          message: `${pair.first} and ${pair.second} must be configured together.`,
          path: [pair.firstSet ? pair.second : pair.first],
        });
      }
    }
  });

export type PublicEnvironment = z.infer<typeof publicEnvironmentSchema>;
export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;

export function parsePublicEnvironment(
  environment: Record<string, string | undefined>,
) {
  return publicEnvironmentSchema.safeParse(environment);
}

export function parseServerEnvironment(
  environment: Record<string, string | undefined>,
) {
  return serverEnvironmentSchema.safeParse(environment);
}
