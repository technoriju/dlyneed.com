import { Suspense } from "react";
import { CartProvider } from "@/components/cart/CartContext";
import { BottomNav } from "./BottomNav";
import { Footer } from "./Footer";
import { Header } from "./Header";

/** Storefront chrome (header, footer, mobile nav). The admin console has its own shell. */
export function StoreShell({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <Header />
      <main
        id="main"
        className="mx-auto w-full max-w-[1200px] flex-1 px-3.5 sm:px-4 pt-4 sm:pt-7 pb-[calc(76px+env(safe-area-inset-bottom,0px))] md:pb-16"
      >
        {children}
      </main>
      <Suspense fallback={null}>
        <BottomNav />
      </Suspense>
      <Footer />
    </CartProvider>
  );
}
