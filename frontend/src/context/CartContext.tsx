import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { MedioPagoApi } from '../pages/buyer/services/pedidosApi';
import type { Product } from '../pages/buyer/catalog';
import {
  CART_STORAGE_KEY,
  COUPON_MIN_SUBTOTAL,
  DEFAULT_IVA_RATE,
  WELCOME_COUPON_CODE,
  calculateCartTotals,
  clearPendingCheckout,
  computeRawSubtotal,
  makeCartKey,
  readStoredCart,
  savePendingCheckout,
} from './cartStorage';
import type {
  CartItem,
  CartTotals,
  CheckoutBillingForm,
  StoredCartState,
} from './cartStorage';

export interface AddToCartInput {
  product: Product;
  optionIdx?: number;
  qty?: number;
  notes?: string;
}

export interface CartContextValue {
  items: CartItem[];
  couponApplied: boolean;
  couponNotice: string | null;
  totals: CartTotals;
  addItem: (input: AddToCartInput) => void;
  updateQuantity: (key: string, qty: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  applyCoupon: (code: string) => boolean;
  removeCoupon: () => void;
  clearCouponNotice: () => void;
  saveForLoginRedirect: (extra?: {
    medioPago?: MedioPagoApi;
    billing?: CheckoutBillingForm;
  }) => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export const CartProvider = ({ children }: { children: ReactNode }) => {
  const [initial] = useState<StoredCartState>(() => readStoredCart());
  const [items, setItems] = useState<CartItem[]>(initial.items);
  const [couponApplied, setCouponApplied] = useState<boolean>(initial.couponApplied);
  const [couponNotice, setCouponNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const payload: StoredCartState = { items, couponApplied };
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignorar errores de cuota
    }
  }, [items, couponApplied]);

  const addItem = useCallback(({ product, optionIdx = 0, qty = 1, notes }: AddToCartInput) => {
    const safeQty = Math.max(1, Math.floor(qty));
    const option = product.options[optionIdx] ?? product.options[0];
    if (!option) return;

    const maxStock = product.stock ?? Infinity;
    if (maxStock <= 0) return;

    const key = makeCartKey(product.id, optionIdx);
    const cleanNotes = notes?.trim() || undefined;

    setItems((prev) => {
      const existing = prev.find((item) => item.key === key);
      if (existing) {
        const nextQty = Math.min(maxStock, existing.qty + safeQty);
        return prev.map((item) =>
          item.key === key
            ? {
                ...item,
                qty: nextQty,
                stock: product.stock ?? null,
                price: option.price,
                ...(cleanNotes ? { notes: cleanNotes } : {}),
              }
            : item,
        );
      }

      const newItem: CartItem = {
        key,
        productId: product.id,
        name: product.name,
        short: product.short,
        sellerId: product.sellerId,
        sellerName: product.seller?.name ?? 'Tienda comunitaria',
        optionIdx,
        optionLabel: option.label,
        price: option.price,
        qty: Math.min(maxStock, safeQty),
        stock: product.stock ?? null,
        ivaRate: product.ivaRate ?? DEFAULT_IVA_RATE,
        real: Boolean(product.real),
        image: product.image,
        tone: product.tone,
        iconColor: product.iconColor,
        ...(cleanNotes ? { notes: cleanNotes } : {}),
      };
      return [...prev, newItem];
    });
  }, []);

  const syncItemsWithCouponGuard = useCallback(
    (computeNext: (prev: CartItem[]) => CartItem[]) => {
      const next = computeNext(items);
      setItems(next);
      if (couponApplied && computeRawSubtotal(next) < COUPON_MIN_SUBTOTAL) {
        setCouponApplied(false);
        setCouponNotice(
          next.length > 0
            ? 'El cupón HORIZONTE10 se desactivó porque el subtotal bajó del mínimo de $10.00.'
            : null,
        );
      }
    },
    [items, couponApplied],
  );

  const updateQuantity = useCallback(
    (key: string, qty: number) => {
      syncItemsWithCouponGuard((prev) => {
        if (qty <= 0) {
          return prev.filter((item) => item.key !== key);
        }
        return prev.map((item) => {
          if (item.key !== key) return item;
          const maxStock = item.stock ?? Infinity;
          return { ...item, qty: Math.max(1, Math.min(maxStock, Math.floor(qty))) };
        });
      });
    },
    [syncItemsWithCouponGuard],
  );

  const removeItem = useCallback(
    (key: string) => {
      syncItemsWithCouponGuard((prev) => prev.filter((item) => item.key !== key));
    },
    [syncItemsWithCouponGuard],
  );

  const clearCart = useCallback(() => {
    setItems([]);
    setCouponApplied(false);
    setCouponNotice(null);
    clearPendingCheckout();
  }, []);

  const applyCoupon = useCallback(
    (code: string): boolean => {
      const clean = code.trim().toUpperCase();
      if (clean === WELCOME_COUPON_CODE && computeRawSubtotal(items) >= COUPON_MIN_SUBTOTAL) {
        setCouponApplied(true);
        setCouponNotice(null);
        return true;
      }
      setCouponApplied(false);
      return false;
    },
    [items],
  );

  const removeCoupon = useCallback(() => {
    setCouponApplied(false);
    setCouponNotice(null);
  }, []);

  const clearCouponNotice = useCallback(() => {
    setCouponNotice(null);
  }, []);

  const saveForLoginRedirect = useCallback(
    (extra?: { medioPago?: MedioPagoApi; billing?: CheckoutBillingForm }) => {
      savePendingCheckout({
        items,
        couponApplied,
        medioPago: extra?.medioPago,
        billing: extra?.billing,
      });
    },
    [items, couponApplied],
  );

  const totals = useMemo(
    () => calculateCartTotals(items, couponApplied),
    [items, couponApplied],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      couponApplied,
      couponNotice,
      totals,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      applyCoupon,
      removeCoupon,
      clearCouponNotice,
      saveForLoginRedirect,
    }),
    [
      items,
      couponApplied,
      couponNotice,
      totals,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      applyCoupon,
      removeCoupon,
      clearCouponNotice,
      saveForLoginRedirect,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useCart = (): CartContextValue => {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart debe utilizarse dentro de un CartProvider');
  }
  return ctx;
};
