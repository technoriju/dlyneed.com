import "server-only";
import { getCouponByCode, getUserCart } from "@/lib/cart-server";
import { db } from "@/lib/db";
import {
  calculateCouponDiscount,
  COD_FEE_PAISE,
  EXPRESS_SHIPPING_FEE_PAISE,
  FREE_SHIPPING_THRESHOLD_PAISE,
  MAX_COD_ORDER_PAISE,
  STANDARD_SHIPPING_FEE_PAISE,
} from "@/lib/pricing";

export type DeliveryOption = "standard" | "express";
export type PaymentMethod = "upi" | "card" | "netbanking" | "wallet" | "cod";

/**
 * Server-side checkout totals for a user's cart. Shared by the quote and
 * create-order routes so the price shown is the price charged.
 */
export async function getCheckoutPricing(
  userId: string,
  opts: { delivery: DeliveryOption; paymentMethod: PaymentMethod; couponCode?: string | null }
) {
  const { items } = await getUserCart(userId);

  const mrpTotalPaise = items.reduce((sum, item) => sum + item.mrpPaise * item.qty, 0);
  const subtotalPaise = items.reduce((sum, item) => sum + item.pricePaise * item.qty, 0);
  const mrpDiscountPaise = Math.max(0, mrpTotalPaise - subtotalPaise);

  let couponCode: string | null = null;
  let couponDiscountPaise = 0;
  let couponMeetsMin = true;
  let couponLimitReached = false;

  if (opts.couponCode) {
    const coupon = await getCouponByCode(opts.couponCode);
    if (coupon && coupon.isActive) {
      const res = calculateCouponDiscount(coupon, subtotalPaise);
      couponMeetsMin = res.meetsMinOrder;
      if (res.isValid) {
        const timesUsed = await db.order.count({
          where: {
            userId,
            couponCode: coupon.code,
            status: { notIn: ["PENDING_PAYMENT", "PAYMENT_FAILED", "CANCELLED"] },
          },
        });
        couponLimitReached = timesUsed >= (coupon.perUserLimit ?? 1);
        if (res.meetsMinOrder && !couponLimitReached) {
          couponCode = coupon.code;
          couponDiscountPaise = res.discountPaise;
        }
      }
    }
  }

  const effectiveSubtotal = Math.max(0, subtotalPaise - couponDiscountPaise);
  const shippingPaise =
    effectiveSubtotal >= FREE_SHIPPING_THRESHOLD_PAISE ? 0 : STANDARD_SHIPPING_FEE_PAISE;
  const expressFeePaise = opts.delivery === "express" ? EXPRESS_SHIPPING_FEE_PAISE : 0;

  const codAvailable =
    effectiveSubtotal + shippingPaise + expressFeePaise + COD_FEE_PAISE <= MAX_COD_ORDER_PAISE;
  // COD silently falls back to UPI pricing when unavailable; create-order rejects it instead.
  const paymentMethod: PaymentMethod =
    opts.paymentMethod === "cod" && !codAvailable ? "upi" : opts.paymentMethod;
  const codFeePaise = paymentMethod === "cod" ? COD_FEE_PAISE : 0;
  const feesPaise = expressFeePaise + codFeePaise;

  return {
    items,
    mrpTotalPaise,
    subtotalPaise,
    mrpDiscountPaise,
    couponCode,
    couponDiscountPaise,
    couponMeetsMin,
    couponLimitReached,
    shippingPaise,
    expressFeePaise,
    codFeePaise,
    feesPaise,
    totalPaise: effectiveSubtotal + shippingPaise + feesPaise,
    totalSavingsPaise: mrpDiscountPaise + couponDiscountPaise,
    codAvailable,
    paymentMethod,
  };
}
