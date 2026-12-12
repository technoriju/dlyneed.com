import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { cancelOrder } from "@/lib/orders";
import { getSessionUser } from "@/lib/session";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const cancelSchema = z.object({
  reason: z.string().trim().max(150).optional().default("Customer requested cancellation"),
});

export async function POST(req: NextRequest, { params }: RouteContext) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const order = await db.order.findUnique({ where: { id } });

    if (!order || order.userId !== user.id) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    if (!["CONFIRMED", "PACKED"].includes(order.status)) {
      return NextResponse.json(
        { error: `Cannot cancel an order with status "${order.status}". Only confirmed or packed orders can be cancelled.` },
        { status: 400 }
      );
    }

    let reason = "Customer requested cancellation";
    try {
      const json = await req.json();
      const parsed = cancelSchema.safeParse(json);
      if (parsed.success && parsed.data.reason) {
        reason = parsed.data.reason;
      }
    } catch {
      // Body might be empty
    }

    const updated = await cancelOrder(order.id, ["CONFIRMED", "PACKED"], reason);
    if (!updated) {
      return NextResponse.json(
        { error: "This order can no longer be cancelled." },
        { status: 409 }
      );
    }

    return NextResponse.json({ success: true, order: updated });
  } catch (err) {
    console.error("POST /api/orders/[id]/cancel error:", err);
    return NextResponse.json({ error: "Failed to cancel order" }, { status: 500 });
  }
}
