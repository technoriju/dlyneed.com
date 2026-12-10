import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { clampNote, confirmPaidOrder } from "@/lib/orders";
import { verifyPaymentSignature } from "@/lib/razorpay";
import { getSessionUser } from "@/lib/session";

const verifySchema = z.object({
  orderId: z.string().min(1, "Order ID is required"),
  razorpay_order_id: z.string().min(1, "Razorpay Order ID is required"),
  razorpay_payment_id: z.string().min(1, "Razorpay Payment ID is required"),
  razorpay_signature: z.string().min(1, "Razorpay Signature is required"),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = verifySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid verification payload" },
        { status: 400 }
      );
    }

    const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;

    const order = await db.order.findFirst({
      where: { id: orderId, userId: user.id },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // The payment must belong to the Razorpay order created for THIS order,
    // otherwise a cheap payment on another order could confirm this one.
    if (!order.razorpayOrderId || order.razorpayOrderId !== razorpay_order_id) {
      return NextResponse.json(
        { error: "Payment does not match this order." },
        { status: 400 }
      );
    }

    const isValid = verifyPaymentSignature(
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    );

    if (!isValid) {
      await db.orderEvent.create({
        data: {
          orderId: order.id,
          status: "PAYMENT_FAILED",
          note: clampNote(`Signature verification failed for payment ${razorpay_payment_id}`),
        },
      });

      return NextResponse.json(
        { error: "Payment verification failed. Invalid signature." },
        { status: 400 }
      );
    }

    const confirmed = await confirmPaidOrder(
      order.id,
      razorpay_payment_id,
      `Payment verified (${razorpay_payment_id})`
    );

    // Not confirmed now: fine if this same payment already confirmed it (webhook
    // got there first, or a retried request); otherwise the order has moved on.
    if (!confirmed) {
      const current = await db.order.findUnique({ where: { id: order.id } });
      if (current?.razorpayPaymentId !== razorpay_payment_id) {
        return NextResponse.json(
          { error: "This order is no longer awaiting payment." },
          { status: 409 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      orderId,
      redirectUrl: `/order/${orderId}/confirmed`,
    });
  } catch (err) {
    console.error("POST /api/checkout/verify error:", err);
    return NextResponse.json({ error: "Failed to verify payment" }, { status: 500 });
  }
}
