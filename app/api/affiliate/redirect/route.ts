import { unstable_rethrow } from "next/navigation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get("productId") || searchParams.get("id");
    const slug = searchParams.get("slug");

    if (!productId && !slug) {
      return NextResponse.redirect(new URL("/shop", req.url), 302);
    }

    const product = await db.product.findFirst({
      where: {
        ...(productId ? { id: productId } : { slug: slug! }),
        isActive: true,
      },
      select: {
        id: true,
        productType: true,
        affiliateUrl: true,
      },
    });

    if (!product || product.productType !== "AFFILIATE" || !product.affiliateUrl) {
      return NextResponse.redirect(new URL("/shop", req.url), 302);
    }

    // Record click asynchronously
    const referrer = req.headers.get("referer") || undefined;
    try {
      await db.affiliateClick.create({
        data: {
          productId: product.id,
          referrer: referrer ? referrer.slice(0, 500) : null,
        },
      });
    } catch (err) {
      console.error("Failed to log affiliate click:", err);
    }

    // Redirect to external partner destination
    const res = NextResponse.redirect(product.affiliateUrl, 302);
    res.headers.set("Cache-Control", "no-store, max-age=0");
    return res;
  } catch (err) {
    // Let Next.js internal signals (e.g. "bail out of prerendering") propagate
    unstable_rethrow(err);
    console.error("GET /api/affiliate/redirect error:", err);
    return NextResponse.redirect(new URL("/shop", req.url), 302);
  }
}
