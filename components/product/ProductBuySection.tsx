"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useCart } from "@/components/cart/CartContext";
import { CartIcon, HeartIcon, PinIcon, ReturnIcon, TruckIcon } from "@/components/layout/icons";
import { btnPrimary, btnSecondary, btnSecondarySm } from "@/components/ui/button";
import type { ProductDetail } from "@/lib/catalog-types";
import { inr } from "@/lib/format";

type Props = {
  product: ProductDetail;
};

function getEstimatedDeliveryDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 4);
  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function ProductBuySection({ product }: Props) {
  const router = useRouter();
  const { addToCart, toggleWishlist, isInWishlist } = useCart();
  const isWishlisted = isInWishlist(product.id);

  const initialOption = product.variants.length > 0 ? product.variants[0].value : "";
  const [selectedOption, setSelectedOption] = useState<string>(initialOption);
  const [qty, setQty] = useState(1);
  const [isAdded, setIsAdded] = useState(false);
  const [showStickyBar, setShowStickyBar] = useState(false);

  // Watch for main buy action scroll visibility for mobile sticky bar
  useEffect(() => {
    const target = document.getElementById("buy-section-actions");
    if (!target) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  // Pincode checker state
  const [pincode, setPincode] = useState("");
  const [pinResult, setPinResult] = useState<{ checked: boolean; valid: boolean; message: string } | null>(null);

  const selectedVariant =
    product.variants.find((v) => v.value === selectedOption) || product.variants[0];

  const handleQtyChange = (delta: number) => {
    setQty((prev) => Math.max(1, Math.min(10, prev + delta)));
  };

  const handleAddToCart = async () => {
    if (!selectedVariant) return;
    setIsAdded(true);
    setTimeout(() => setIsAdded(false), 1400);

    await addToCart(selectedVariant.id, qty, {
      productId: product.id,
      slug: product.slug,
      name: product.name,
      image: product.images[0] || "",
      optionName: product.optionName,
      optionValue: selectedVariant.value,
      pricePaise: product.pricePaise,
      mrpPaise: product.mrpPaise,
    });
  };

  const handleBuyNow = async () => {
    if (!selectedVariant) return;
    await addToCart(selectedVariant.id, qty, {
      productId: product.id,
      slug: product.slug,
      name: product.name,
      image: product.images[0] || "",
      optionName: product.optionName,
      optionValue: selectedVariant.value,
      pricePaise: product.pricePaise,
      mrpPaise: product.mrpPaise,
    });
    router.push("/checkout");
  };

  const handlePincodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPin = pincode.trim();
    if (/^[1-9]\d{5}$/.test(cleanPin)) {
      const deliveryDate = getEstimatedDeliveryDate();
      setPinResult({
        checked: true,
        valid: true,
        message: `Delivers to ${cleanPin} by ${deliveryDate} · COD available`,
      });
    } else {
      setPinResult({
        checked: true,
        valid: false,
        message: "Enter a valid 6-digit pincode.",
      });
    }
  };

  const isAffiliate = product.productType === "AFFILIATE";
  const affiliateCtaText =
    product.affiliateButtonText ||
    (product.affiliatePlatform ? `Buy on ${product.affiliatePlatform}` : "Buy from Partner");
  const affiliateRedirectUrl = `/api/affiliate/redirect?productId=${product.id}`;

  const isFreeDelivery = product.pricePaise >= 999_00;

  if (isAffiliate) {
    return (
      <div className="grid gap-6">
        {/* Affiliate Buy & Wishlist Actions */}
        <div id="buy-section-actions" className="grid gap-3">
          <div className="flex items-center gap-3">
            <a
              href={affiliateRedirectUrl}
              target="_blank"
              rel="noopener noreferrer nofollow sponsored"
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-md bg-amber-600 px-6 text-sm sm:text-base font-bold text-white shadow-md transition-all hover:bg-amber-700 active:scale-[0.98]"
            >
              <span>{affiliateCtaText}</span>
              <span aria-hidden="true" className="text-base font-normal">↗</span>
            </a>

            {/* Wishlist Button */}
            <button
              type="button"
              aria-pressed={isWishlisted}
              aria-label={isWishlisted ? "Remove from wishlist" : "Save to wishlist"}
              onClick={() => toggleWishlist(product.id, product.name)}
              className={`grid size-12 cursor-pointer place-items-center rounded-md border transition-colors active:scale-95 ${
                isWishlisted
                  ? "border-[#c0392b] bg-red-50 text-[#c0392b]"
                  : "border-border-strong bg-surface text-ink-700 hover:border-brand-500 hover:text-ink-900"
              }`}
            >
              <HeartIcon size={20} filled={isWishlisted} />
            </button>
          </div>

          {/* FTC & Affiliate Transparency Disclaimer */}
          <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
            <p className="font-semibold text-amber-950">Affiliate Partner Notice</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800">
              When you buy through links on our site, we may earn an affiliate commission at no extra cost to you. Product pricing, discounts, and availability are managed by {product.affiliatePlatform || "the partner store"}.
            </p>
          </div>
        </div>

        {/* Sticky Mobile Buy Bar */}
        <div
          className={`fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom,0px))] z-30 border-t border-border bg-surface/95 p-2.5 px-3.5 backdrop-blur-md shadow-[0_-4px_16px_rgba(17,17,17,0.08)] transition-transform duration-300 md:hidden ${
            showStickyBar ? "translate-y-0" : "translate-y-full pointer-events-none"
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="block truncate text-xs font-semibold text-ink-900">{product.name}</span>
              <b className="text-sm font-bold text-ink-900">{inr(product.pricePaise)}</b>
            </div>
            <a
              href={affiliateRedirectUrl}
              target="_blank"
              rel="noopener noreferrer nofollow sponsored"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-sm bg-amber-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-amber-700 active:scale-95"
            >
              <span>{affiliateCtaText}</span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>

        {/* Partner Shipping & Return Info */}
        <div className="grid divide-y divide-border rounded-md border border-border text-sm">
          <div className="p-3.5 sm:p-4">
            <div className="flex items-start gap-3">
              <TruckIcon size={18} className="mt-0.5 flex-none text-amber-600" />
              <div>
                <b className="block font-semibold text-ink-900">
                  Fulfilled & Shipped by {product.affiliatePlatform || "Partner Platform"}
                </b>
                <span className="text-xs text-ink-500">
                  Direct dispatch with live tracking from {product.affiliatePlatform || "the seller"}.
                </span>
              </div>
            </div>
          </div>

          <div className="p-3.5 sm:p-4">
            <div className="flex items-start gap-3">
              <ReturnIcon size={18} className="mt-0.5 flex-none text-amber-600" />
              <div>
                <b className="block font-semibold text-ink-900">Partner Return Guarantee</b>
                <span className="text-xs text-ink-500">
                  Covered by {product.affiliatePlatform || "the partner"}&apos;s customer returns and refund policies.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      {/* Option Chips (e.g. Size, Colour, Strap) */}
      {product.optionName && product.variants.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-ink-900">
            {product.optionName}:{" "}
            <span id="optVal" className="font-bold text-ink-900">
              {selectedOption}
            </span>
          </h2>
          <div
            className="mt-2.5 flex flex-wrap gap-2"
            role="radiogroup"
            aria-label={product.optionName}
          >
            {product.variants.map((v) => {
              const isSelected = selectedOption === v.value;
              return (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSelectedOption(v.value)}
                  className={`h-10 cursor-pointer rounded-sm px-4 text-sm font-semibold transition-colors ${
                    isSelected
                      ? "border-2 border-brand-600 bg-brand-50 text-brand-700 shadow-xs"
                      : "border border-border-strong bg-surface text-ink-700 hover:border-brand-500 hover:text-ink-900"
                  }`}
                >
                  {v.value}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Buy Actions & Quantity Stepper */}
      <div
        id="buy-section-actions"
        className="grid grid-cols-[auto_1fr_auto] gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3"
      >
        {/* Quantity Stepper */}
        <div
          className="inline-flex h-11 items-center rounded-sm border border-border-strong bg-surface"
          role="group"
          aria-label="Quantity"
        >
          <button
            type="button"
            onClick={() => handleQtyChange(-1)}
            disabled={qty <= 1}
            aria-label="Decrease quantity"
            className="grid size-11 place-items-center text-base font-bold text-ink-700 transition-colors hover:text-ink-900 disabled:cursor-not-allowed disabled:text-ink-400 active:bg-surface-muted"
          >
            −
          </button>
          <output aria-live="polite" className="w-8 sm:w-9 text-center text-sm font-bold text-ink-900">
            {qty}
          </output>
          <button
            type="button"
            onClick={() => handleQtyChange(1)}
            disabled={qty >= 10}
            aria-label="Increase quantity"
            className="grid size-11 place-items-center text-base font-bold text-ink-700 transition-colors hover:text-ink-900 disabled:cursor-not-allowed disabled:text-ink-400 active:bg-surface-muted"
          >
            +
          </button>
        </div>

        {/* Add to Cart Button */}
        <button
          type="button"
          onClick={handleAddToCart}
          className={`${btnSecondary} ${
            isAdded ? "!border-ok !bg-ok/10 !text-ok" : ""
          } flex-1 min-w-[120px] text-xs sm:text-sm active:scale-[0.98] transition-transform`}
        >
          {isAdded ? (
            <span className="font-bold">✓ Added</span>
          ) : (
            <>
              <CartIcon size={16} /> Add to Cart
            </>
          )}
        </button>

        {/* Wishlist Button */}
        <button
          type="button"
          aria-pressed={isWishlisted}
          aria-label={isWishlisted ? "Remove from wishlist" : "Save to wishlist"}
          onClick={() => toggleWishlist(product.id, product.name)}
          className={`grid size-11 cursor-pointer place-items-center rounded-sm border transition-colors active:scale-95 ${
            isWishlisted
              ? "border-[#c0392b] bg-red-50 text-[#c0392b]"
              : "border-border-strong bg-surface text-ink-700 hover:border-brand-500 hover:text-ink-900"
          }`}
        >
          <HeartIcon size={18} filled={isWishlisted} />
        </button>

        {/* Buy Now Button - Full width on small phones, inline on desktop */}
        <button
          type="button"
          onClick={handleBuyNow}
          className={`${btnPrimary} col-span-3 h-11 w-full sm:col-auto sm:flex-1 sm:min-w-[130px] text-sm active:scale-[0.98] transition-transform`}
        >
          Buy Now
        </button>
      </div>

      {/* Sticky Mobile Buy Bar (docked above mobile bottom nav) */}
      <div
        className={`fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom,0px))] z-30 border-t border-border bg-surface/95 p-2.5 px-3.5 backdrop-blur-md shadow-[0_-4px_16px_rgba(17,17,17,0.08)] transition-transform duration-300 md:hidden ${
          showStickyBar ? "translate-y-0" : "translate-y-full pointer-events-none"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="block truncate text-xs font-semibold text-ink-900">{product.name}</span>
            <b className="text-sm font-bold text-ink-900">{inr(product.pricePaise)}</b>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={handleAddToCart}
              className="inline-flex h-9 items-center justify-center rounded-sm border border-border-strong bg-surface px-3 text-xs font-semibold text-ink-900 transition-colors hover:border-brand-500 active:scale-95"
            >
              {isAdded ? "✓ Added" : "Add to Cart"}
            </button>
            <button
              type="button"
              onClick={handleBuyNow}
              className="inline-flex h-9 items-center justify-center rounded-sm bg-brand-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700 active:scale-95"
            >
              Buy Now
            </button>
          </div>
        </div>
      </div>

      {/* Delivery & Assurance Details Box */}
      <div className="grid divide-y divide-border rounded-md border border-border text-sm">
        {/* Pincode Check */}
        <div className="p-3.5 sm:p-4">
          <div className="flex items-start gap-3">
            <PinIcon size={18} className="mt-0.5 flex-none text-brand-600" />
            <div className="min-w-0 flex-1">
              <b className="block font-semibold text-ink-900">Check delivery</b>
              <form onSubmit={handlePincodeSubmit} className="mt-2 flex max-w-[300px] gap-2">
                <label className="sr-only" htmlFor="pincode">
                  Pincode
                </label>
                <input
                  id="pincode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, ""))}
                  placeholder="Enter 6-digit pincode"
                  className="h-9 min-w-0 flex-1 rounded-sm border border-border-strong bg-surface px-3 text-sm text-ink-900 outline-none focus:border-brand-600"
                />
                <button type="submit" className={btnSecondarySm}>
                  Check
                </button>
              </form>
              {pinResult && (
                <p
                  role="status"
                  className={`mt-2 text-xs ${pinResult.valid ? "text-ok font-semibold" : "text-bad"}`}
                >
                  {pinResult.message}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Free Delivery Condition */}
        <div className="p-3.5 sm:p-4">
          <div className="flex items-start gap-3">
            <TruckIcon size={18} className="mt-0.5 flex-none text-brand-600" />
            <div>
              <b className="block font-semibold text-ink-900">
                {isFreeDelivery ? "Free delivery" : "Free delivery on orders over ₹999"}
              </b>
              <span className="text-xs text-ink-500">
                Standard 3–5 days · Express 1–2 days in metro cities ({inr(149_00)})
              </span>
            </div>
          </div>
        </div>

        {/* Returns & COD */}
        <div className="p-3.5 sm:p-4">
          <div className="flex items-start gap-3">
            <ReturnIcon size={18} className="mt-0.5 flex-none text-brand-600" />
            <div>
              <b className="block font-semibold text-ink-900">Free 30-day returns</b>
              <span className="text-xs text-ink-500">
                Cash on delivery available (+{inr(49_00)})
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
