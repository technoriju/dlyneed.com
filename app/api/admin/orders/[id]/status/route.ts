import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/admin-session";
import { db } from "@/lib/db";
import type { OrderStatus } from "@/lib/generated/prisma/client";
import { adminOrderInclude, cancelOrder, clampNote, STOCK_HELD_STATUSES } from "@/lib/orders";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const updateStatusSchema = z.object({
  status: z.enum([
    "PENDING_PAYMENT",
    "CONFIRMED",
    "PACKED",
    "SHIPPED",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
    "RETURN_REQUESTED",
    "RETURNED",
    "REFUNDED",
    "PAYMENT_FAILED",
  ]),
  note: z.string().trim().max(180).optional(),
  awb: z.string().trim().max(60).optional(),
});

const CANCELLABLE_STATUSES: OrderStatus[] = [
  "PENDING_PAYMENT",
  "PAYMENT_FAILED",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
];

/**
 * Admins may move fulfilment statuses freely (the order screen has a manual
 * override), but not in ways that desync stock or money from the status.
 */
function getTransitionError(from: OrderStatus, to: OrderStatus): string | null {
  if (from === "CANCELLED" || from === "REFUNDED") {
    return `A ${from.toLowerCase()} order cannot be reopened.`;
  }
  if (to === "REFUNDED") {
    return "Use Process Refund so the payment is actually refunded.";
  }
  if (to === "CONFIRMED" && !STOCK_HELD_STATUSES.includes(from)) {
    return "Orders are confirmed by a successful payment, not manually.";
  }
  if (to === "PENDING_PAYMENT" || to === "PAYMENT_FAILED") {
    return "Payment statuses are set by the payment gateway.";
  }
  if (to === "CANCELLED" && !CANCELLABLE_STATUSES.includes(from)) {
    return `A ${from.toLowerCase().replace(/_/g, " ")} order cannot be cancelled; process a return or refund instead.`;
  }
  if (to !== "CANCELLED" && !STOCK_HELD_STATUSES.includes(from)) {
    return `A ${from.toLowerCase().replace(/_/g, " ")} order can only be cancelled.`;
  }
  return null;
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const json = await req.json();
    const parsed = updateStatusSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid status update" },
        { status: 400 }
      );
    }

    const { status, note, awb } = parsed.data;

    const order = await db.order.findUnique({ where: { id } });

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const transitionError = getTransitionError(order.status, status);
    if (transitionError) {
      return NextResponse.json({ error: transitionError }, { status: 400 });
    }

    if (status === "CANCELLED") {
      const cancelled = await cancelOrder(id, CANCELLABLE_STATUSES, note || "Cancelled by admin");
      if (!cancelled) {
        return NextResponse.json({ error: "Order status changed, please reload." }, { status: 409 });
      }
      const withCustomer = await db.order.findUnique({ where: { id }, include: adminOrderInclude });
      return NextResponse.json({ success: true, order: withCustomer });
    }

    const updated = await db.$transaction(async (tx) => {
      // Conditional on the status we validated, so concurrent edits cannot slip through
      const res = await tx.order.updateMany({
        where: { id, status: order.status },
        data: { status, ...(awb ? { awb } : {}) },
      });
      if (res.count === 0) return null;

      await tx.orderEvent.create({
        data: {
          orderId: id,
          status,
          note: clampNote(note || `Order updated to ${status} by admin`),
        },
      });

      return tx.order.findUnique({ where: { id }, include: adminOrderInclude });
    });

    if (!updated) {
      return NextResponse.json({ error: "Order status changed, please reload." }, { status: 409 });
    }

    return NextResponse.json({ success: true, order: updated });
  } catch (err) {
    console.error("PATCH /api/admin/orders/[id]/status error:", err);
    return NextResponse.json({ error: "Failed to update status" }, { status: 500 });
  }
}
