import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-session";
import { db } from "@/lib/db";
import type { OrderStatus } from "@/lib/generated/prisma/client";
import { hasFailedRefund } from "@/lib/order-types";
import { adminOrderInclude, clampNote, STOCK_HELD_STATUSES } from "@/lib/orders";
import { createRazorpayRefund } from "@/lib/razorpay";

const REFUNDABLE_STATUSES: OrderStatus[] = ["DELIVERED", "RETURN_REQUESTED", "RETURNED"];

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: NextRequest, { params }: RouteContext) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const order = await db.order.findUnique({
      where: { id },
      include: { items: true, events: true },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // Cancelled orders are refunded automatically on cancel; only retry ones whose refund failed.
    const cancelledWithFailedRefund = order.status === "CANCELLED" && hasFailedRefund(order.events);
    if (!REFUNDABLE_STATUSES.includes(order.status) && !cancelledWithFailedRefund) {
      return NextResponse.json(
        {
          error:
            order.status === "CANCELLED"
              ? "Cancelled orders are refunded automatically when they are cancelled."
              : `A ${order.status.toLowerCase().replace(/_/g, " ")} order cannot be refunded.`,
        },
        { status: 400 }
      );
    }

    // Claim the order first so two clicks cannot refund twice
    const claim = await db.order.updateMany({
      where: { id, status: order.status },
      data: { status: "REFUNDED" },
    });
    if (claim.count === 0) {
      return NextResponse.json({ error: "Order status changed, please reload." }, { status: 409 });
    }

    const amount = `₹${(order.totalPaise / 100).toFixed(2)}`;
    let refundId = `admin_manual_${Date.now()}`;
    let refundNote: string;

    if (order.paymentMethod !== "cod" && order.razorpayPaymentId) {
      try {
        const refund = await createRazorpayRefund({
          paymentId: order.razorpayPaymentId,
          amountPaise: order.totalPaise,
          notes: {
            orderId: order.id,
            initiatedBy: "admin",
          },
        });
        refundId = refund.id;
        refundNote = `Razorpay refund of ${amount} processed (${refund.id})`;
      } catch (err) {
        // Release the claim so the refund can be retried
        await db.order.updateMany({
          where: { id, status: "REFUNDED" },
          data: { status: order.status },
        });
        console.error(`Admin refund failed for order ${id}:`, err);
        return NextResponse.json(
          { error: "Razorpay refund failed. No money was refunded; please retry." },
          { status: 502 }
        );
      }
    } else {
      refundNote = `COD / offline refund of ${amount} processed by admin`;
    }

    const updated = await db.$transaction(async (tx) => {
      // Restock unless the stock was already restored (a cancelled order is restocked on cancel)
      if (STOCK_HELD_STATUSES.includes(order.status)) {
        for (const item of order.items) {
          await tx.variant.update({
            where: { id: item.variantId },
            data: { stock: { increment: item.qty } },
          });
        }
      }

      await tx.orderEvent.create({
        data: { orderId: id, status: "REFUNDED", note: clampNote(refundNote) },
      });

      return tx.order.findUnique({ where: { id }, include: adminOrderInclude });
    });

    return NextResponse.json({ success: true, refundId, order: updated });
  } catch (err) {
    console.error("POST /api/admin/orders/[id]/refund error:", err);
    return NextResponse.json({ error: "Failed to process refund" }, { status: 500 });
  }
}
