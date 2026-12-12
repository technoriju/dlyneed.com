// Runs once when the server starts. Flags missing configuration up front instead
// of letting it surface later as a generic "Failed to send code" on login.
import { isDemoMode } from "@/lib/demo";

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;

  const demo = isDemoMode();
  const required = ["SESSION_SECRET", "ADMIN_SECRET"];
  if (!demo) {
    required.push(
      "RAZORPAY_KEY_ID",
      "RAZORPAY_KEY_SECRET",
      "RAZORPAY_WEBHOOK_SECRET",
      "MSG91_AUTH_KEY",
      "MSG91_OTP_TEMPLATE_ID"
    );
  }

  const missing = required.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    console.error(
      `\n[config] Missing required environment variables: ${missing.join(", ")}.\n` +
        `[config] Login, admin and checkout will fail until they are set (see .env.example).\n`
    );
  }
  console.log(`[config] Purchase flow: ${demo ? "DEMO (OTP on screen, simulated payments)" : "PROPER (SMS + Razorpay)"}`);
}
