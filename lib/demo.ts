/**
 * DEMO_MODE switches the whole purchase flow between:
 *   - demo:   OTP is shown on screen (no SMS) and payments/refunds are simulated
 *   - proper: real SMS via MSG91 and real payments/refunds via Razorpay
 *
 * DEMO_MODE=true  -> demo, in any environment
 * DEMO_MODE=false -> proper, in any environment
 * unset           -> demo in development, proper in production
 *
 * WARNING: in demo mode anyone can "pay" for an order without paying.
 * Never enable it on a store that ships real orders.
 */
export function isDemoMode(): boolean {
  const value = process.env.DEMO_MODE?.trim().toLowerCase();
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return process.env.NODE_ENV !== "production";
}
