import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { clampNote, confirmPaidOrder } from "@/lib/orders";
import { verifyWebhookSignature } from "@/lib/razorpay";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature") || "";

    if (!verifyWebhookSignature(rawBody, signature)) {
      console.warn("Razorpay webhook signature verification failed");
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
    }

    const event = JSON.parse(rawBody);
    const eventType = event.event;

    if (eventType === "payment.captured") {
      const payment = event.payload?.payment?.entity;
      const rzpOrderId = payment?.order_id;
      const rzpPaymentId = payment?.id;

      if (rzpOrderId && rzpPaymentId) {
        const order = await db.order.findUnique({
          where: { razorpayOrderId: rzpOrderId },
        });

        // Idempotent: confirmPaidOrder only acts on orders still awaiting payment
        // (including PAYMENT_FAILED, since Razorpay allows retries on one order).
        if (order) {
          await confirmPaidOrder(order.id, rzpPaymentId, "Payment captured via Razorpay webhook");
        }
      }
    } else if (eventType === "payment.failed") {
      const payment = event.payload?.payment?.entity;
      const rzpOrderId = payment?.order_id;

      if (rzpOrderId) {
        const order = await db.order.findUnique({
          where: { razorpayOrderId: rzpOrderId },
        });

        if (order) {
          await db.$transaction(async (tx) => {
            const res = await tx.order.updateMany({
              where: { id: order.id, status: "PENDING_PAYMENT" },
              data: { status: "PAYMENT_FAILED" },
            });
            if (res.count === 0) return;
            await tx.orderEvent.create({
              data: {
                orderId: order.id,
                status: "PAYMENT_FAILED",
                note: clampNote(payment?.error_description || "Payment failed via Razorpay"),
              },
            });
          });
        }
      }
    } else if (eventType === "refund.processed") {
      const refund = event.payload?.refund?.entity;
      const rzpPaymentId = refund?.payment_id;

      if (rzpPaymentId) {
        const order = await db.order.findUnique({
          where: { razorpayPaymentId: rzpPaymentId },
        });

        if (order) {
          const refundInr = refund?.amount ? (refund.amount / 100).toFixed(2) : "0.00";
          const isFullRefund = typeof refund?.amount === "number" && refund.amount >= order.totalPaise;
          await db.order.update({
            where: { id: order.id },
            data: {
              // Partial refunds are logged without changing the order status
              ...(isFullRefund ? { status: "REFUNDED" as const } : {}),
              events: {
                create: {
                  status: isFullRefund ? "REFUNDED" : order.status,
                  note: `${isFullRefund ? "Refund" : "Partial refund"} of ₹${refundInr} processed via Razorpay`,
                },
              },
            },
          });
        }
      }
    }

    return NextResponse.json({ status: "ok" });
  } catch (err) {
    console.error("Razorpay webhook error:", err);
    return NextResponse.json({ error: "Webhook processing error" }, { status: 500 });
  }
}
