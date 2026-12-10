import crypto from "crypto";
import { isDemoMode } from "@/lib/demo";

const DEV_FALLBACKS: Record<string, string> = {
  SESSION_SECRET: "shopmate-super-secret-dev-session-key-must-be-at-least-32-chars-long",
  ADMIN_SECRET: "admin123",
  RAZORPAY_KEY_ID: "rzp_test_shopmate",
  RAZORPAY_KEY_SECRET: "shopmate_secret_dev",
  RAZORPAY_WEBHOOK_SECRET: "shopmate_webhook_secret_dev",
};

/**
 * Reads a secret from the environment. Outside production a fixed dev value is
 * used so local setup keeps working; in production a missing secret is an error
 * (read lazily, so `next build` does not need the secrets).
 */
export function getSecret(name: keyof typeof DEV_FALLBACKS): string {
  const value = process.env[name];
  if (value) {
    if (name === "SESSION_SECRET" && process.env.NODE_ENV === "production" && value.length < 32) {
      throw new Error("SESSION_SECRET must be at least 32 characters in production");
    }
    return value;
  }
  // Demo mode simulates payments, so Razorpay keys are optional there.
  // Session and admin secrets are always required in production.
  const optionalInDemo = name.startsWith("RAZORPAY_") && isDemoMode();
  if (process.env.NODE_ENV === "production" && !optionalInDemo) {
    throw new Error(`${name} must be set in production`);
  }
  return DEV_FALLBACKS[name];
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}
