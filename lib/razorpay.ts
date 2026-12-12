import crypto from "crypto";
import { isDemoMode } from "@/lib/demo";
import { getSecret, safeEqual } from "@/lib/secrets";

/**
 * The payment simulator (mock orders, "simulated_success" signatures, mock
 * refunds) runs only in demo mode. See lib/demo.ts.
 */
export function isSimulatorAllowed(): boolean {
  return isDemoMode();
}

function basicAuthHeader(): string {
  const auth = Buffer.from(
    `${getSecret("RAZORPAY_KEY_ID")}:${getSecret("RAZORPAY_KEY_SECRET")}`
  ).toString("base64");
  return `Basic ${auth}`;
}

export interface CreateOrderParams {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}

export interface RazorpayOrderResult {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  keyId: string;
  isMock?: boolean;
}

/**
 * Creates an order with Razorpay Orders API (spec §7).
 * Demo mode returns a simulated order; the proper flow never falls back to one.
 */
export async function createRazorpayOrder({
  amountPaise,
  receipt,
  notes = {},
}: CreateOrderParams): Promise<RazorpayOrderResult> {
  if (isSimulatorAllowed()) {
    return {
      id: `order_sim_${Date.now()}`,
      amount: amountPaise,
      currency: "INR",
      receipt,
      keyId: getSecret("RAZORPAY_KEY_ID"),
      isMock: true,
    };
  }

  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ amount: amountPaise, currency: "INR", receipt, notes }),
  });

  if (!res.ok) {
    throw new Error(`Razorpay order API responded ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return {
    id: data.id,
    amount: data.amount,
    currency: data.currency,
    receipt: data.receipt,
    keyId: getSecret("RAZORPAY_KEY_ID"),
  };
}

/**
 * Verifies Razorpay payment signature HMAC_SHA256(order_id + "|" + payment_id, secret) === signature (spec §7).
 */
export function verifyPaymentSignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  signature: string
): boolean {
  if (!razorpayOrderId || !razorpayPaymentId || !signature) return false;

  // Simulator signatures: demo mode only
  if (
    isSimulatorAllowed() &&
    (signature === `sim_sig_${razorpayPaymentId}` ||
      signature === `sim_sig_${razorpayOrderId}` ||
      signature === "simulated_success")
  ) {
    return true;
  }

  const expectedSignature = crypto
    .createHmac("sha256", getSecret("RAZORPAY_KEY_SECRET"))
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");

  return safeEqual(expectedSignature, signature);
}

export interface CreateRefundParams {
  paymentId: string;
  amountPaise: number;
  notes?: Record<string, string>;
}

export interface RazorpayRefundResult {
  id: string;
  amount: number;
  currency: string;
  paymentId: string;
  status: string;
  isMock?: boolean;
}

/**
 * Creates a refund with Razorpay Refunds API (spec §7, §8).
 * Demo mode returns a simulated refund; the proper flow never fakes one.
 */
export async function createRazorpayRefund({
  paymentId,
  amountPaise,
  notes = {},
}: CreateRefundParams): Promise<RazorpayRefundResult> {
  if (isSimulatorAllowed()) {
    return {
      id: `rfnd_sim_${Date.now()}`,
      amount: amountPaise,
      currency: "INR",
      paymentId,
      status: "processed",
      isMock: true,
    };
  }

  const res = await fetch(`https://api.razorpay.com/v1/payments/${paymentId}/refund`, {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ amount: amountPaise, notes }),
  });

  if (!res.ok) {
    throw new Error(`Razorpay refund API responded ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return {
    id: data.id,
    amount: data.amount,
    currency: data.currency,
    paymentId: data.payment_id,
    status: data.status,
  };
}

/**
 * Verifies Razorpay webhook X-Razorpay-Signature header (spec §7).
 */
export function verifyWebhookSignature(payload: string, signature: string): boolean {
  if (!payload || !signature) return false;

  const expectedSignature = crypto
    .createHmac("sha256", getSecret("RAZORPAY_WEBHOOK_SECRET"))
    .update(payload)
    .digest("hex");

  return safeEqual(expectedSignature, signature);
}
