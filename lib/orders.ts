import "server-only";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";

type Tx = Prisma.TransactionClient;

/** OrderEvent.note and similar columns are VARCHAR(191). */
export const MAX_NOTE_LENGTH = 191;

export function clampNote(note: string): string {
  return note.length > MAX_NOTE_LENGTH ? `${note.slice(0, MAX_NOTE_LENGTH - 1)}…` : note;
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
