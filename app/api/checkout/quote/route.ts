import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCheckoutPricing } from "@/lib/checkout-pricing";
import { getSessionUser } from "@/lib/session";

const quoteSchema = z.object({
  addressId: z.string().optional(),
  delivery: z.enum(["standard", "express"]).default("standard"),
  paymentMethod: z.enum(["upi", "card", "netbanking", "wallet", "cod"]).default("upi"),
  couponCode: z.string().nullable().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = quoteSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid quote parameters" }, { status: 400 });
    }

    const pricing = await getCheckoutPricing(user.id, parsed.data);
    if (pricing.items.length === 0) {
      return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
    }

    return NextResponse.json({
      ...pricing,
      count: pricing.items.reduce((sum, i) => sum + i.qty, 0),
      delivery: parsed.data.delivery,
    });
  } catch (err) {
    console.error("POST /api/checkout/quote error:", err);
    return NextResponse.json({ error: "Failed to calculate quote" }, { status: 500 });
  }
}
