import "server-only";
import { db } from "@/lib/db";
import type { OrderStatus, Prisma } from "@/lib/generated/prisma/client";
import { REFUND_FAILED_NOTE } from "@/lib/order-types";
import { createRazorpayRefund } from "@/lib/razorpay";

type Tx = Prisma.TransactionClient;

const RETURN_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** True while the order is within the 30-day return window from delivery. */
export function isWithinReturnWindow(order: {
  createdAt: Date;
  events: Array<{ status: string; at: Date }>;
}): boolean {
  const delivered = order.events.find((e) => e.status === "DELIVERED");
  const deliveredAt = (delivered?.at ?? order.createdAt).getTime();
  return Date.now() - deliveredAt <= RETURN_WINDOW_MS;
}

/** OrderEvent.note and similar columns are VARCHAR(191). */
export const MAX_NOTE_LENGTH = 191;

export function clampNote(note: string): string {
  return note.length > MAX_NOTE_LENGTH ? `${note.slice(0, MAX_NOTE_LENGTH - 1)}…` : note;
}

export class OutOfStockError extends Error {
  constructor(public readonly items: string[]) {
    super(`Out of stock: ${items.join(", ")}`);
  }
}

/**
 * Decrements stock only where enough is available. Lines that are short are
 * clamped to 0 and returned, so the caller can reject (COD) or flag (paid) them.
 */
export async function decrementStock(
  tx: Tx,
  items: Array<{ variantId: string; qty: number; name: string }>
): Promise<string[]> {
  const shortItems: string[] = [];
  for (const item of items) {
    const res = await tx.variant.updateMany({
      where: { id: item.variantId, stock: { gte: item.qty } },
      data: { stock: { decrement: item.qty } },
    });
    if (res.count === 0) {
      shortItems.push(item.name);
      await tx.variant.updateMany({ where: { id: item.variantId }, data: { stock: 0 } });
    }
  }
  return shortItems;
}

/**
 * Marks an online-payment order as CONFIRMED exactly once, decrements stock and
 * removes the purchased lines from the cart. Safe to call concurrently from the
 * client verify route and the Razorpay webhook: only the first call wins.
 * Returns false if the order was not awaiting payment.
 */
export async function confirmPaidOrder(
  orderId: string,
  razorpayPaymentId: string,
  note: string
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const res = await tx.order.updateMany({
      where: { id: orderId, status: { in: ["PENDING_PAYMENT", "PAYMENT_FAILED"] } },
      data: { status: "CONFIRMED", razorpayPaymentId },
    });
    if (res.count === 0) return false;

    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true },
    });

    await tx.orderEvent.create({
      data: { orderId, status: "CONFIRMED", note: clampNote(note) },
    });

    // Payment is already captured, so a stock shortfall is flagged for the admin
    // rather than failing the confirmation.
    const shortItems = await decrementStock(tx, order.items);
    if (shortItems.length > 0) {
      await tx.orderEvent.create({
        data: {
          orderId,
          status: "CONFIRMED",
          note: clampNote(`Stock short for: ${shortItems.join(", ")}. Review before packing.`),
        },
      });
    }

    await tx.cartItem.deleteMany({
      where: { userId: order.userId, variantId: { in: order.items.map((i) => i.variantId) } },
    });

    return true;
  });
}

/** Statuses in which the order's stock has been decremented and not yet restored. */
export const STOCK_HELD_STATUSES: OrderStatus[] = [
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "RETURN_REQUESTED",
  "RETURNED",
];

export const orderWithTimeline = {
  items: true,
  events: { orderBy: { at: "asc" } },
} satisfies Prisma.OrderInclude;

/** Order shape the admin order screen renders (timeline plus customer). */
export const adminOrderInclude = {
  ...orderWithTimeline,
  user: { select: { id: true, name: true, phone: true, email: true } },
} satisfies Prisma.OrderInclude;

/**
 * Cancels an order once (atomic claim on its current status), restores stock if
 * it was held, and refunds online payments. A failed refund is recorded with
 * REFUND_FAILED_NOTE so an admin can retry it from the refund screen.
 * Returns null if the order is not in one of `fromStatuses`.
 */
export async function cancelOrder(orderId: string, fromStatuses: OrderStatus[], reason: string) {
  const claimed = await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order || !fromStatuses.includes(order.status)) return null;

    const res = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: { status: "CANCELLED" },
    });
    if (res.count === 0) return null;

    if (STOCK_HELD_STATUSES.includes(order.status)) {
      for (const item of order.items) {
        await tx.variant.update({
          where: { id: item.variantId },
          data: { stock: { increment: item.qty } },
        });
      }
    }

    await tx.orderEvent.create({
      data: { orderId, status: "CANCELLED", note: clampNote(`Cancelled: ${reason}`) },
    });
    return order;
  });

  if (!claimed) return null;

  let refundNote: string | null = null;
  if (claimed.paymentMethod === "cod") {
    refundNote = "Nothing was charged (COD)";
  } else if (claimed.razorpayPaymentId) {
    const amount = `₹${(claimed.totalPaise / 100).toFixed(2)}`;
    try {
      const refund = await createRazorpayRefund({
        paymentId: claimed.razorpayPaymentId,
        amountPaise: claimed.totalPaise,
        notes: { orderId, reason: reason.slice(0, 200) },
      });
      refundNote = `Refund of ${amount} initiated (${refund.id})`;
    } catch (err) {
      console.error(`Refund failed for cancelled order ${orderId}:`, err);
      refundNote = `${REFUND_FAILED_NOTE}: ${amount} must be refunded manually`;
    }
  }

  if (refundNote) {
    await db.orderEvent.create({
      data: { orderId, status: "CANCELLED", note: clampNote(refundNote) },
    });
  }

  return db.order.findUnique({ where: { id: orderId }, include: orderWithTimeline });
}
