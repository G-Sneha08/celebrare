import { describe, expect, it } from "vitest";
import {
  loginSchema,
  passwordRecoverySchema,
  passwordUpdateSchema,
  registerSchema,
} from "../src/lib/validations/auth";

describe("photographer authentication schemas", () => {
  it("accepts a valid registration and normalizes the email", () => {
    const result = registerSchema.safeParse({
      fullName: "  Test Photographer ",
      email: "  sneha@example.test ",
      upiId: "  test@upi ",
      password: "a-secure-password",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("sneha@example.test");
      expect(result.data.fullName).toBe("Test Photographer");
      expect(result.data.upiId).toBe("test@upi");
    }
  });

  it("rejects malformed registration data", () => {
    expect(
      registerSchema.safeParse({
        fullName: "A",
        email: "not-an-email",
        upiId: "not-a-vpa",
        password: "short",
      }).success,
    ).toBe(false);
  });

  it("requires an email and password for login", () => {
    expect(loginSchema.safeParse({ email: "guest@example.com", password: "x" }).success)
      .toBe(true);
    expect(loginSchema.safeParse({ email: "", password: "" }).success).toBe(false);
  });

  it("validates password recovery addresses and matching new passwords", () => {
    expect(passwordRecoverySchema.safeParse({ email: "person@example.com" }).success)
      .toBe(true);
    expect(passwordUpdateSchema.safeParse({
      password: "a-secure-password",
      confirmPassword: "a-secure-password",
    }).success).toBe(true);
    expect(passwordUpdateSchema.safeParse({
      password: "a-secure-password",
      confirmPassword: "different-password",
    }).success).toBe(false);
  });
});
