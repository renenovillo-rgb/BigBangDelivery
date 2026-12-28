import type { MedioPagoApi } from '../pages/buyer/services/pedidosApi';

export const DELIVERY_FEE = 2.5;
export const FREE_DELIVERY_FROM = 20;
export const DEFAULT_IVA_RATE = 0.15;
export const WELCOME_COUPON_CODE = 'HORIZONTE10';
export const WELCOME_COUPON_RATE = 0.1;
export const COUPON_MIN_SUBTOTAL = 10;

export const CART_STORAGE_KEY = 'bigban.cart.v1';
export const PENDING_CHECKOUT_KEY = 'bigban.checkoutPendiente';

export interface CartItem {
  key: string;
  productId: string;
  name: string;
  short: string;
  sellerId: string;
  sellerName: string;
  optionIdx: number;
  optionLabel: string;
  price: number;
  qty: number;
  stock: number | null;
  ivaRate: number;
  real: boolean;
  image?: string;
  tone: string;
  iconColor: string;
  notes?: string;
}

export interface CheckoutBillingForm {
  cedula: string;
  nombre: string;
  telefono: string;
  direccion: string;
  notas: string;
}

export interface PendingCheckoutState {
  items: CartItem[];
  couponApplied: boolean;
  medioPago?: MedioPagoApi;
  billing?: CheckoutBillingForm;
}

export interface CartTotals {
  subtotal: number;
  discount: number;
  iva: number;
  iva0Base: number;
  iva15Base: number;
  delivery: number;
  storeCount: number;
  total: number;
  itemCount: number;
}

export interface StoredCartState {
  items: CartItem[];
  couponApplied: boolean;
}

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export const makeCartKey = (productId: string, optionIdx: number): string =>
  `${productId}::${optionIdx}`;

export const computeRawSubtotal = (items: CartItem[]): number =>
  round2(items.reduce((acc, item) => acc + round2(item.price * item.qty), 0));

const isValidCartItem = (value: unknown): value is CartItem => {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Partial<CartItem>;
  return (
    typeof c.key === 'string' &&
    typeof c.productId === 'string' &&
    typeof c.name === 'string' &&
    typeof c.short === 'string' &&
    typeof c.sellerId === 'string' &&
    typeof c.sellerName === 'string' &&
    typeof c.optionIdx === 'number' &&
    typeof c.optionLabel === 'string' &&
    typeof c.price === 'number' &&
    typeof c.qty === 'number' &&
    c.qty >= 1 &&
    typeof c.ivaRate === 'number' &&
    typeof c.real === 'boolean' &&
    typeof c.tone === 'string' &&
    typeof c.iconColor === 'string'
  );
};

export const readStoredCart = (): StoredCartState => {
  try {
    const pendingRaw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
    if (pendingRaw) {
      const parsed: unknown = JSON.parse(pendingRaw);
      if (typeof parsed === 'object' && parsed !== null) {
        const candidate = parsed as Partial<PendingCheckoutState>;
        if (Array.isArray(candidate.items)) {
          const items = candidate.items.filter(isValidCartItem);
          if (items.length > 0) {
            const canKeepCoupon =
              Boolean(candidate.couponApplied) &&
              computeRawSubtotal(items) >= COUPON_MIN_SUBTOTAL;
            return { items, couponApplied: canKeepCoupon };
          }
        }
      }
    }
  } catch {
    // Ignorar errores de almacenamiento
  }

  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return { items: [], couponApplied: false };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { items: [], couponApplied: false };
    }
    const candidate = parsed as Partial<StoredCartState>;
    const items = Array.isArray(candidate.items) ? candidate.items.filter(isValidCartItem) : [];
    const canKeepCoupon =
      Boolean(candidate.couponApplied) && computeRawSubtotal(items) >= COUPON_MIN_SUBTOTAL;
    return { items, couponApplied: canKeepCoupon };
  } catch {
    return { items: [], couponApplied: false };
  }
};

export const savePendingCheckout = (state: PendingCheckoutState): void => {
  try {
    sessionStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota
  }
};

export const readPendingCheckout = (): PendingCheckoutState | null => {
  try {
    const raw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const candidate = parsed as Partial<PendingCheckoutState>;
    const items = Array.isArray(candidate.items) ? candidate.items.filter(isValidCartItem) : [];
    return {
      items,
      couponApplied: Boolean(candidate.couponApplied),
      medioPago:
        candidate.medioPago === 'transferencia' || candidate.medioPago === 'efectivo' || candidate.medioPago === 'tarjeta'
          ? candidate.medioPago
          : undefined,
      billing: candidate.billing,
    };
  } catch {
    return null;
  }
};

export const hasPendingCheckout = (): boolean => {
  const pending = readPendingCheckout();
  return Boolean(pending && pending.items.length > 0);
};

export const clearPendingCheckout = (): void => {
  try {
    sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
  } catch {
    // Ignorar
  }
};

export const calculateCartTotals = (items: CartItem[], couponApplied: boolean): CartTotals => {
  if (items.length === 0) {
    return {
      subtotal: 0,
      discount: 0,
      iva: 0,
      iva0Base: 0,
      iva15Base: 0,
      delivery: 0,
      storeCount: 0,
      total: 0,
      itemCount: 0,
    };
  }

  let subtotal = 0;
  let discount = 0;
  let iva = 0;
  let iva0Base = 0;
  let iva15Base = 0;
  let itemCount = 0;
  const subtotalByStore = new Map<string, number>();

  for (const item of items) {
    const lineSubtotal = round2(item.price * item.qty);
    const lineDiscount = couponApplied ? round2(lineSubtotal * WELCOME_COUPON_RATE) : 0;
    const taxableBase = round2(lineSubtotal - lineDiscount);
    const lineIva = round2(taxableBase * item.ivaRate);

    subtotal = round2(subtotal + lineSubtotal);
    discount = round2(discount + lineDiscount);
    iva = round2(iva + lineIva);
    if (item.ivaRate > 0) {
      iva15Base = round2(iva15Base + taxableBase);
    } else {
      iva0Base = round2(iva0Base + taxableBase);
    }
    itemCount += item.qty;

    subtotalByStore.set(
      item.sellerId,
      round2((subtotalByStore.get(item.sellerId) ?? 0) + lineSubtotal),
    );
  }

  let delivery = 0;
  for (const storeSubtotal of subtotalByStore.values()) {
    delivery = round2(delivery + (storeSubtotal >= FREE_DELIVERY_FROM ? 0 : DELIVERY_FEE));
  }

  const total = round2(subtotal - discount + iva + delivery);

  return {
    subtotal,
    discount,
    iva,
    iva0Base,
    iva15Base,
    delivery,
    storeCount: subtotalByStore.size,
    total,
    itemCount,
  };
};
