"use client";

import Image from "next/image";
import Link from "next/link";
import React, { useState } from "react";
import { btnPrimary, btnSecondary } from "@/components/ui/button";
import { useToast } from "@/components/ui/Toast";
import { inr } from "@/lib/format";
import { useEscapeKey } from "./useEscapeKey";

export interface AdminProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  categoryId: string;
  category: { id: string; name: string; slug: string };
  images: unknown; // string[] (Prisma Json)
  pricePaise: number;
  mrpPaise: number;
  isActive: boolean;
  isBestSeller: boolean;
  totalStock: number;
  productType?: "DIRECT" | "AFFILIATE";
  affiliateUrl?: string | null;
  affiliatePlatform?: string | null;
  affiliateButtonText?: string | null;
  clickCount?: number;
  variants: Array<{
    id: string;
    value: string;
    sku: string;
    stock: number;
  }>;
}

const PLATFORM_PRESETS = [
  { id: "Amazon", label: "Amazon", defaultCta: "Buy on Amazon" },
  { id: "Flipkart", label: "Flipkart", defaultCta: "Buy on Flipkart" },
  { id: "Myntra", label: "Myntra", defaultCta: "Buy on Myntra" },
  { id: "Other", label: "Other / Custom", defaultCta: "Buy from Partner" },
];

interface AdminProductsViewProps {
  initialProducts: AdminProduct[];
  categories: Array<{ id: string; name: string; slug: string }>;
}

export function AdminProductsView({
  initialProducts,
  categories,
}: AdminProductsViewProps) {
  const [products, setProducts] = useState<AdminProduct[]>(initialProducts);
  const [search, setSearch] = useState("");
  const [selectedCat, setSelectedCat] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");

  // Modal State for Add / Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<AdminProduct | null>(null);

  // Form Fields
  const [productType, setProductType] = useState<"DIRECT" | "AFFILIATE">("DIRECT");
  const [affiliateUrl, setAffiliateUrl] = useState("");
  const [affiliatePlatform, setAffiliatePlatform] = useState("Amazon");
  const [affiliateButtonText, setAffiliateButtonText] = useState("Buy on Amazon");

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id || "");
  const [imageUrl, setImageUrl] = useState("");
  const [priceInr, setPriceInr] = useState("");
  const [mrpInr, setMrpInr] = useState("");
  const [isBestSeller, setIsBestSeller] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [optionName, setOptionName] = useState("Option");
  const [variantValue, setVariantValue] = useState("Standard");
  const [variantSku, setVariantSku] = useState("");
  const [variantStock, setVariantStock] = useState("50");

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { showToast } = useToast();
  useEscapeKey(isModalOpen && !saving, () => setIsModalOpen(false));

  const filtered = products.filter((p) => {
    if (selectedCat !== "all" && p.category.slug !== selectedCat) return false;
    if (statusFilter === "active" && !p.isActive) return false;
    if (statusFilter === "inactive" && p.isActive) return false;
    if (typeFilter !== "all" && (p.productType || "DIRECT") !== typeFilter) return false;
    if (
      search &&
      !p.name.toLowerCase().includes(search.toLowerCase()) &&
      !p.slug.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const handlePlatformChange = (newPlatform: string) => {
    setAffiliatePlatform(newPlatform);
    const matched = PLATFORM_PRESETS.find((p) => p.id === newPlatform);
    if (matched) {
      setAffiliateButtonText(matched.defaultCta);
    }
  };

  const openAddModal = () => {
    setEditingProduct(null);
    setProductType("DIRECT");
    setAffiliateUrl("");
    setAffiliatePlatform("Amazon");
    setAffiliateButtonText("Buy on Amazon");
    setName("");
    setSlug("");
    setDescription("");
    setCategoryId(categories[0]?.id || "");
    setImageUrl("/images/products/backpack.jpg");
    setPriceInr("1999");
    setMrpInr("2999");
    setIsBestSeller(false);
    setIsActive(true);
    setOptionName("Colour");
    setVariantValue("Black");
    setVariantSku(`SKU-${Date.now().toString().slice(-4)}`);
    setVariantStock("50");
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (p: AdminProduct) => {
    setEditingProduct(p);
    setProductType(p.productType || "DIRECT");
    setAffiliateUrl(p.affiliateUrl || "");
    setAffiliatePlatform(p.affiliatePlatform || "Amazon");
    setAffiliateButtonText(p.affiliateButtonText || "Buy on Amazon");
    setName(p.name);
    setSlug(p.slug);
    setDescription(p.description);
    setCategoryId(p.categoryId);
    const imgs = (Array.isArray(p.images) ? p.images : [p.images]) as string[];
    setImageUrl(imgs[0] || "/images/products/backpack.jpg");
    setPriceInr((p.pricePaise / 100).toString());
    setMrpInr((p.mrpPaise / 100).toString());
    setIsBestSeller(p.isBestSeller);
    setIsActive(p.isActive);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleNameChange = (val: string) => {
    setName(val);
    if (!editingProduct) {
      setSlug(
        val
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
      );
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const priceNum = Math.round(Number(priceInr) * 100);
    const mrpNum = Math.round(Number(mrpInr) * 100);

    if (isNaN(priceNum) || priceNum <= 0) {
      setFormError("Enter a valid price in rupees");
      return;
    }
    if (isNaN(mrpNum) || mrpNum <= 0) {
      setFormError("Enter a valid MRP in rupees");
      return;
    }
    if (mrpNum < priceNum) {
      setFormError("MRP cannot be lower than the selling price");
      return;
    }

    if (productType === "AFFILIATE") {
      const trimmedUrl = affiliateUrl.trim();
      if (!trimmedUrl) {
        setFormError("Affiliate target URL is required for affiliate products");
        return;
      }
      if (!trimmedUrl.startsWith("http://") && !trimmedUrl.startsWith("https://")) {
        setFormError("Affiliate URL must start with http:// or https://");
        return;
      }
    }

    setSaving(true);
    try {
      if (editingProduct) {
        // The form edits only the main image; keep the rest of the gallery
        const existingImages = (
          Array.isArray(editingProduct.images) ? editingProduct.images : []
        ) as string[];
        // PATCH
        const res = await fetch(`/api/admin/products/${editingProduct.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim(),
            categoryId,
            images: [imageUrl.trim(), ...existingImages.slice(1)],
            pricePaise: priceNum,
            mrpPaise: mrpNum,
            isBestSeller,
            isActive,
            productType,
            affiliateUrl: productType === "AFFILIATE" ? affiliateUrl.trim() : null,
            affiliatePlatform: productType === "AFFILIATE" ? affiliatePlatform.trim() : null,
            affiliateButtonText: productType === "AFFILIATE" ? affiliateButtonText.trim() : null,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setFormError(data.error || "Failed to update product");
          return;
        }

        setProducts((prev) =>
          prev.map((item) =>
            item.id === editingProduct.id
              ? {
                  ...item,
                  ...data.product,
                  totalStock: item.totalStock,
                  clickCount: item.clickCount,
                }
              : item
          )
        );
        setIsModalOpen(false);
      } else {
        // CREATE
        const stockNum = parseInt(variantStock, 10) || 0;
        const res = await fetch("/api/admin/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            slug: slug.trim(),
            description: description.trim(),
            categoryId,
            images: [imageUrl.trim()],
            pricePaise: priceNum,
            mrpPaise: mrpNum,
            isBestSeller,
            isActive,
            optionName: optionName.trim(),
            productType,
            affiliateUrl: productType === "AFFILIATE" ? affiliateUrl.trim() : null,
            affiliatePlatform: productType === "AFFILIATE" ? affiliatePlatform.trim() : null,
            affiliateButtonText: productType === "AFFILIATE" ? affiliateButtonText.trim() : null,
            variants:
              productType === "AFFILIATE"
                ? []
                : [
                    {
                      value: variantValue.trim(),
                      sku: variantSku.trim() || `SKU-${slug}`,
                      stock: stockNum,
                    },
                  ],
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setFormError(data.error || "Failed to create product");
          return;
        }

        const newP = {
          ...data.product,
          totalStock: productType === "AFFILIATE" ? 0 : stockNum,
          clickCount: 0,
        };
        setProducts((prev) => [newP, ...prev]);
        setIsModalOpen(false);
      }
    } catch {
      setFormError("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p: AdminProduct) => {
    try {
      const res = await fetch(`/api/admin/products/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !p.isActive }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || "Failed to update product status");
        return;
      }
      setProducts((prev) =>
        prev.map((item) =>
          item.id === p.id ? { ...item, isActive: !item.isActive } : item
        )
      );
    } catch {
      showToast("Network error. Please try again.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-900">
            Products ({products.length})
          </h1>
          <p className="mt-1 text-xs text-ink-500">
            Manage your store catalog, pricing, variants, and visibility
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className={`${btnPrimary} !h-10 !px-4 !text-xs cursor-pointer`}
        >
          + Add New Product
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-xs">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search products or slugs..."
          className="h-9 min-w-[220px] flex-1 rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
        />

        <select
          value={selectedCat}
          onChange={(e) => setSelectedCat(e.target.value)}
          className="h-9 rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none cursor-pointer"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none cursor-pointer"
        >
          <option value="all">All Status</option>
          <option value="active">Active Only</option>
          <option value="inactive">Draft / Inactive</option>
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="h-9 rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none cursor-pointer"
        >
          <option value="all">All Product Models</option>
          <option value="DIRECT">📦 Own Products (Direct)</option>
          <option value="AFFILIATE">🔗 Affiliate Products</option>
        </select>
      </div>

      {/* Products Table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-surface shadow-xs">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-surface-muted text-ink-900">
              <th className="p-3.5 font-semibold">Product</th>
              <th className="p-3.5 font-semibold">Category</th>
              <th className="p-3.5 font-semibold">Price / MRP</th>
              <th className="p-3.5 font-semibold">Stock / Fulfillment</th>
              <th className="p-3.5 font-semibold">Status</th>
              <th className="p-3.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((p) => {
              const imgs = (Array.isArray(p.images) ? p.images : [p.images]) as string[];
              const img = imgs[0] || "/images/products/backpack.jpg";
              const isAffiliate = p.productType === "AFFILIATE";

              return (
                <tr key={p.id} className="hover:bg-surface-muted/50 transition-colors">
                  <td className="p-3.5">
                    <div className="flex items-center gap-3">
                      <div className="relative size-11 shrink-0 overflow-hidden rounded-md border border-border bg-surface-muted">
                        <Image
                          src={img}
                          alt={p.name}
                          fill
                          className="object-cover"
                          sizes="44px"
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/product/${p.slug}`}
                            target="_blank"
                            className="font-bold text-ink-900 hover:text-brand-600 transition-colors"
                          >
                            {p.name}
                          </Link>
                          {isAffiliate ? (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                              <span>🔗</span> {p.affiliatePlatform || "Affiliate"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 border border-blue-200">
                              <span>📦</span> Direct
                            </span>
                          )}
                        </div>
                        <span className="block text-[11px] text-ink-500">
                          slug: <code>{p.slug}</code>
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="p-3.5 text-ink-700">{p.category.name}</td>
                  <td className="p-3.5">
                    <b className="text-ink-900">{inr(p.pricePaise)}</b>
                    <span className="block text-[11px] text-ink-400 line-through">
                      {inr(p.mrpPaise)}
                    </span>
                  </td>
                  <td className="p-3.5">
                    {isAffiliate ? (
                      <div>
                        <span className="font-semibold text-ink-700">
                          External Partner
                        </span>
                        <span className="block text-[11px] font-medium text-amber-700">
                          {p.clickCount ?? 0} clicks
                        </span>
                      </div>
                    ) : (
                      <div>
                        <span
                          className={`font-semibold ${
                            p.totalStock <= 5 ? "text-warn" : "text-ink-900"
                          }`}
                        >
                          {p.totalStock} units
                        </span>
                        <span className="block text-[10px] text-ink-400">
                          {p.variants.length} variant{p.variants.length === 1 ? "" : "s"}
                        </span>
                      </div>
                    )}
                  </td>
                  <td className="p-3.5">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(p)}
                      title={p.isActive ? "Click to move to draft" : "Click to activate"}
                      className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider transition-colors ${
                        p.isActive
                          ? "bg-ok/15 text-ok hover:bg-ok/25"
                          : "bg-ink-400/15 text-ink-500 hover:bg-ink-400/25"
                      }`}
                    >
                      {p.isActive ? "Active" : "Draft"}
                    </button>
                  </td>
                  <td className="p-3.5 text-right">
                    <div className="flex items-center justify-end gap-2.5">
                      {isAffiliate && p.affiliateUrl && (
                        <a
                          href={p.affiliateUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-ink-500 hover:text-amber-700 transition-colors"
                          title="Open affiliate link in new tab"
                        >
                          Test Link ↗
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="cursor-pointer font-semibold text-brand-600 hover:underline"
                      >
                        Edit
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {filtered.length === 0 && (
          <div className="py-12 text-center text-ink-500 text-xs">
            No products match the selected filters.
          </div>
        )}
      </div>

      {/* Modal for Add / Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-100 flex items-center justify-center bg-ink-900/40 p-4 overflow-y-auto">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-modal-title"
            className="my-8 w-full max-w-xl rounded-2xl border border-border bg-surface p-6 shadow-xl animate-scale-up"
          >
            <h2 id="product-modal-title" className="text-lg font-bold text-ink-900 mb-4">
              {editingProduct ? `Edit "${editingProduct.name}"` : "Add New Product"}
            </h2>

            {formError && (
              <div className="mb-4 rounded-lg bg-bad/10 p-3 text-xs font-semibold text-bad">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {/* Product Model Selector */}
              <div className="sm:col-span-2 space-y-1.5">
                <label className="font-semibold text-ink-700">Product Model</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setProductType("DIRECT")}
                    className={`flex items-center justify-center gap-2 rounded-lg border p-2.5 text-xs font-semibold transition-all cursor-pointer ${
                      productType === "DIRECT"
                        ? "border-brand-600 bg-brand-50 text-brand-700 shadow-xs"
                        : "border-border bg-surface text-ink-600 hover:bg-surface-muted"
                    }`}
                  >
                    <span>📦</span> Own Product (Direct Sell)
                  </button>
                  <button
                    type="button"
                    onClick={() => setProductType("AFFILIATE")}
                    className={`flex items-center justify-center gap-2 rounded-lg border p-2.5 text-xs font-semibold transition-all cursor-pointer ${
                      productType === "AFFILIATE"
                        ? "border-amber-500 bg-amber-50 text-amber-800 shadow-xs"
                        : "border-border bg-surface text-ink-600 hover:bg-surface-muted"
                    }`}
                  >
                    <span>🔗</span> Affiliate (Partner Referral)
                  </button>
                </div>
              </div>

              {/* Affiliate-specific Configuration */}
              {productType === "AFFILIATE" && (
                <div className="sm:col-span-2 space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-900">Affiliate Referral Settings</span>
                    <span className="text-[11px] text-amber-700">No warehouse stock required</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="font-semibold text-ink-800">Partner Platform</label>
                      <select
                        value={affiliatePlatform}
                        onChange={(e) => handlePlatformChange(e.target.value)}
                        className="h-9 w-full rounded border border-border bg-surface px-2.5 text-xs text-ink-900 outline-none cursor-pointer"
                      >
                        {PLATFORM_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="font-semibold text-ink-800">Button CTA Label</label>
                      <input
                        type="text"
                        value={affiliateButtonText}
                        onChange={(e) => setAffiliateButtonText(e.target.value)}
                        placeholder="e.g. Buy on Amazon"
                        className="h-9 w-full rounded border border-border bg-surface px-2.5 text-xs text-ink-900 outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-ink-800">
                      Affiliate Target URL <span className="text-bad">*</span>
                    </label>
                    <input
                      type="url"
                      value={affiliateUrl}
                      onChange={(e) => setAffiliateUrl(e.target.value)}
                      placeholder="https://amzn.to/3example or partner product link..."
                      required={productType === "AFFILIATE"}
                      className="h-9 w-full rounded border border-border bg-surface px-2.5 text-xs text-ink-900 outline-none"
                    />
                    <p className="text-[10px] text-ink-500">
                      Include your affiliate referral tag or store ID in this link.
                    </p>
                  </div>
                </div>
              )}

              {/* Product Name */}
              <div className="sm:col-span-2 space-y-1">
                <label className="font-semibold text-ink-700">Product Title</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  required
                  placeholder="e.g. Ergonomic Office Chair"
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                />
              </div>

              {/* Slug */}
              <div className="space-y-1">
                <label className="font-semibold text-ink-700">URL Slug</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  disabled={Boolean(editingProduct)}
                  required
                  placeholder="e.g. ergonomic-office-chair"
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600 disabled:opacity-50"
                />
              </div>

              {/* Category */}
              <div className="space-y-1">
                <label className="font-semibold text-ink-700">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none cursor-pointer"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Price in INR */}
              <div className="space-y-1">
                <label className="font-semibold text-ink-700">Selling Price (₹)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={priceInr}
                  onChange={(e) => setPriceInr(e.target.value)}
                  required
                  placeholder="1999"
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                />
              </div>

              {/* MRP in INR */}
              <div className="space-y-1">
                <label className="font-semibold text-ink-700">MRP (₹)</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={mrpInr}
                  onChange={(e) => setMrpInr(e.target.value)}
                  required
                  placeholder="2999"
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                />
              </div>

              {/* Image URL */}
              <div className="sm:col-span-2 space-y-1">
                <label className="font-semibold text-ink-700">Image Path / URL</label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  required
                  placeholder="/images/products/backpack.jpg"
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-xs text-ink-900 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                />
              </div>

              {/* Description */}
              <div className="sm:col-span-2 space-y-1">
                <label className="font-semibold text-ink-700">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  required
                  placeholder="High quality product description..."
                  className="w-full rounded-lg border border-border-strong bg-surface p-3 text-xs text-ink-900 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                />
              </div>

              {/* Initial Variant (only for new direct products) */}
              {!editingProduct && productType === "DIRECT" && (
                <div className="sm:col-span-2 grid grid-cols-3 gap-3 border-t border-border pt-3">
                  <div className="space-y-1">
                    <label className="font-semibold text-ink-700">Variant Value</label>
                    <input
                      type="text"
                      value={variantValue}
                      onChange={(e) => setVariantValue(e.target.value)}
                      placeholder="e.g. Black"
                      className="h-9 w-full rounded border border-border bg-surface px-2 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-ink-700">SKU</label>
                    <input
                      type="text"
                      value={variantSku}
                      onChange={(e) => setVariantSku(e.target.value)}
                      placeholder="SKU-CHAIR-01"
                      className="h-9 w-full rounded border border-border bg-surface px-2 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-ink-700">Initial Stock</label>
                    <input
                      type="number"
                      value={variantStock}
                      onChange={(e) => setVariantStock(e.target.value)}
                      placeholder="50"
                      className="h-9 w-full rounded border border-border bg-surface px-2 text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Toggles */}
              <div className="sm:col-span-2 flex items-center gap-6 pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isBestSeller}
                    onChange={(e) => setIsBestSeller(e.target.checked)}
                    className="size-4 rounded text-brand-600"
                  />
                  <span>Featured as Best Seller</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="size-4 rounded text-brand-600"
                  />
                  <span>Active on Storefront</span>
                </label>
              </div>

              {/* Actions */}
              <div className="sm:col-span-2 flex justify-end gap-3 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className={btnSecondary}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`${btnPrimary} cursor-pointer disabled:opacity-50`}
                >
                  {saving ? "Saving..." : editingProduct ? "Save Changes" : "Create Product"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
