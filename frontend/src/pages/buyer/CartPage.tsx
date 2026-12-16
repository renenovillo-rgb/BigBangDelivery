import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Minus,
  Package,
  Plus,
  ShoppingBasket,
  Store,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import {
  COUPON_MIN_SUBTOTAL,
  FREE_DELIVERY_FROM,
  WELCOME_COUPON_CODE,
} from '../../context/cartStorage';
import { pedidosApi } from './services/pedidosApi';
import { ivaRateLabel, money } from './buyerFormat';
import { BuyerContainer, PrimaryButton, SummaryRow } from './buyerUi';

export const CartPage = () => {
  const { isAuthenticated, token, usuario } = useAuth();
  const {
    items,
    couponApplied,
    couponNotice,
    totals,
    updateQuantity,
    removeItem,
    clearCart,
    applyCoupon,
    removeCoupon,
    clearCouponNotice,
    saveForLoginRedirect,
  } = useCart();
  const navigate = useNavigate();

  const [couponInput, setCouponInput] = useState(couponApplied ? WELCOME_COUPON_CODE : '');
  const [couponError, setCouponError] = useState<string | null>(null);
  const [validatingCoupon, setValidatingCoupon] = useState(false);

  const handleApplyCoupon = async () => {
    setCouponError(null);
    clearCouponNotice();

    const cleanCode = couponInput.trim().toUpperCase();
    if (!cleanCode) {
      setCouponError(`Ingresa un código de cupón (ej. ${WELCOME_COUPON_CODE}).`);
      return;
    }
    if (cleanCode !== WELCOME_COUPON_CODE) {
      setCouponError(`Cupón no válido. Prueba con ${WELCOME_COUPON_CODE}.`);
      return;
    }
    if (totals.subtotal < COUPON_MIN_SUBTOTAL) {
      setCouponError('El cupón HORIZONTE10 requiere una compra mínima de $10.00');
      return;
    }

    // Si hay sesión activa de comprador, validamos contra el historial real en el backend
    if (token && usuario?.rol === 'comprador') {
      setValidatingCoupon(true);
      try {
        const res = await pedidosApi.validarCupon(token, cleanCode, totals.subtotal);
        if (!res.valido) {
          setCouponError(res.motivo ?? 'No fue posible aplicar este cupón a tu cuenta.');
          return;
        }
      } catch (err) {
        setCouponError(
          err instanceof Error ? err.message : 'No se pudo verificar el cupón con el servidor.',
        );
        return;
      } finally {
        setValidatingCoupon(false);
      }
    }

    const ok = applyCoupon(cleanCode);
    if (ok) {
      setCouponInput(WELCOME_COUPON_CODE);
    } else {
      setCouponError('El cupón HORIZONTE10 requiere una compra mínima de $10.00');
    }
  };

  const handleRemoveCoupon = () => {
    removeCoupon();
    setCouponInput('');
    setCouponError(null);
  };

  const handleProceedToCheckout = () => {
    if (!isAuthenticated) {
      saveForLoginRedirect();
      navigate('/login');
      return;
    }
    navigate('/checkout');
  };

  const ivaSummaryLabel =
    totals.iva15Base > 0 && totals.iva0Base > 0
      ? 'IVA (0% / 15%)'
      : totals.iva15Base > 0
        ? 'IVA (15%)'
        : 'IVA (0%)';

  return (
    <BuyerContainer className="pt-6 sm:pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/catalogo"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F6F52] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Seguir comprando
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-[#2F3A2F] sm:text-3xl">
            Mi carrito
            {totals.itemCount > 0 && (
              <span className="ml-2 text-base font-semibold text-[#6B7A6B]">
                ({totals.itemCount} {totals.itemCount === 1 ? 'artículo' : 'artículos'})
              </span>
            )}
          </h1>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#9A3F2A] transition hover:bg-[#F2D9D0]/60"
          >
            <Trash2 className="h-4 w-4" />
            Vaciar carrito
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-3xl bg-[#FFFFFF] p-10 text-center shadow-sm ring-1 ring-black/5 sm:p-14">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#DCE8D2] text-[#4F6F52]">
            <ShoppingBasket className="h-8 w-8" />
          </span>
          <h2 className="mt-4 text-xl font-extrabold text-[#2F3A2F]">Tu carrito está vacío</h2>
          <p className="mt-1.5 max-w-md text-sm text-[#2F3A2F]/60">
            Explora el catálogo de productos frescos y emprendimientos sostenibles de la Fundación
            Horizonte Sostenible.
          </p>
          <Link
            to="/catalogo"
            className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-[#4F6F52] px-6 py-3.5 text-sm font-bold text-[#F7F3E8] shadow-md transition hover:bg-[#435E46]"
          >
            Explorar catálogo
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_24rem] lg:items-start lg:gap-10">
          {/* Lista de productos */}
          <section aria-label="Productos en el carrito" className="space-y-3.5">
            {items.map((item) => {
              const maxStock = item.stock ?? Infinity;
              const lineSubtotal = item.price * item.qty;

              return (
                <article
                  key={item.key}
                  className="flex gap-4 rounded-3xl bg-[#FFFFFF] p-4 shadow-sm ring-1 ring-black/5 sm:p-5"
                >
                  <Link
                    to={`/producto/${item.productId}`}
                    className={`flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br sm:h-24 sm:w-24 ${item.tone}`}
                  >
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Package className={`h-9 w-9 ${item.iconColor}`} strokeWidth={1.5} />
                    )}
                  </Link>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          to={`/producto/${item.productId}`}
                          className="block truncate text-[15px] font-bold text-[#2F3A2F] hover:text-[#4F6F52] sm:text-base"
                        >
                          {item.name}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#2F3A2F]/55">
                          <span className="inline-flex items-center gap-1">
                            <Store className="h-3 w-3 text-[#4F6F52]" />
                            {item.sellerName}
                          </span>
                          <span>·</span>
                          <span>
                            {item.optionLabel} ({money(item.price)} c/u)
                          </span>
                          <span className="rounded-full bg-[#DCE8D2]/70 px-2 py-0.5 text-[10px] font-semibold text-[#3E5C41]">
                            {ivaRateLabel(item.ivaRate)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        aria-label={`Quitar ${item.name} del carrito`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#2F3A2F]/45 transition hover:bg-[#F2D9D0]/60 hover:text-[#9A3F2A]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {item.notes && (
                      <p className="mt-1.5 truncate text-xs italic text-[#4F6F52]">
                        “{item.notes}”
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.key, item.qty - 1)}
                          aria-label={`Restar cantidad de ${item.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DCE8D2] text-[#3E5C41] transition active:scale-90"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-6 text-center text-sm font-extrabold text-[#2F3A2F]">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.key, item.qty + 1)}
                          disabled={item.qty >= maxStock}
                          aria-label={`Sumar cantidad de ${item.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-[#4F6F52] text-[#F7F3E8] transition active:scale-90 disabled:opacity-40"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        {item.stock !== null && item.stock <= 10 && (
                          <span className="text-[11px] font-medium text-[#B7792B]">
                            Máx. {item.stock}
                          </span>
                        )}
                      </div>

                      <span className="text-base font-extrabold text-[#4F6F52] sm:text-lg">
                        {money(lineSubtotal)}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}

            {totals.storeCount > 1 && (
              <div className="flex items-start gap-2.5 rounded-2xl bg-[#DCE8D2]/60 px-4 py-3 text-xs leading-relaxed text-[#2F4A32]">
                <Store className="mt-0.5 h-4 w-4 shrink-0 text-[#4F6F52]" />
                <span>
                  Tu carrito incluye productos de <b>{totals.storeCount} tiendas distintas</b>. Al
                  confirmar, se generará un pedido independiente por tienda (envío gratis desde{' '}
                  {money(FREE_DELIVERY_FROM)} en cada tienda).
                </span>
              </div>
            )}
          </section>

          {/* Resumen lateral */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            {/* Cupón */}
            <div>
              <div className="flex items-center gap-2 rounded-2xl bg-[#FFFFFF] p-1.5 ring-1 ring-black/10 focus-within:ring-2 focus-within:ring-[#4F6F52]">
                <Tag className="ml-3 h-5 w-5 shrink-0 text-[#86A789]" />
                <input
                  value={couponInput}
                  disabled={validatingCoupon}
                  onChange={(e) => {
                    setCouponInput(e.target.value);
                    setCouponError(null);
                  }}
                  placeholder="Cupón (ej. HORIZONTE10)"
                  className="min-w-0 flex-1 bg-transparent px-1 text-sm uppercase text-[#2F3A2F] outline-none placeholder:normal-case placeholder:text-[#2F3A2F]/40"
                />
                {couponApplied ? (
                  <button
                    type="button"
                    onClick={handleRemoveCoupon}
                    aria-label="Quitar cupón"
                    className="inline-flex items-center gap-1 rounded-xl bg-[#F2D9D0] px-3 py-2 text-xs font-bold text-[#9A3F2A]"
                  >
                    <X className="h-3.5 w-3.5" /> Quitar
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={validatingCoupon}
                    onClick={() => void handleApplyCoupon()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F6F52] px-4 py-2 text-xs font-bold text-[#F7F3E8] transition hover:bg-[#435E46] disabled:opacity-60"
                  >
                    {validatingCoupon && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {validatingCoupon ? 'Validando…' : 'Aplicar'}
                  </button>
                )}
              </div>

              <p className="mt-1.5 px-1 text-[11px] text-[#6B7A6B]">
                Cupón <b>{WELCOME_COUPON_CODE}</b>: 10% en tu primer pedido (compra mínima de{' '}
                {money(COUPON_MIN_SUBTOTAL)}).
              </p>

              {couponApplied && (
                <p className="mt-1.5 px-1 text-xs font-semibold text-[#4F6F52]">
                  Cupón {WELCOME_COUPON_CODE} aplicado (10% de descuento).
                </p>
              )}

              {couponError && (
                <div
                  role="alert"
                  className="mt-2 flex items-start gap-2 rounded-2xl bg-[#F2D9D0] px-3.5 py-2.5 text-xs font-medium text-[#9A3F2A]"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{couponError}</span>
                </div>
              )}

              {couponNotice && (
                <div
                  role="status"
                  className="mt-2 flex items-start justify-between gap-2 rounded-2xl bg-[#F6E7C1] px-3.5 py-2.5 text-xs font-medium text-[#7A5A12]"
                >
                  <span className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{couponNotice}</span>
                  </span>
                  <button
                    type="button"
                    onClick={clearCouponNotice}
                    aria-label="Cerrar aviso"
                    className="opacity-70 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Desglose */}
            <div className="space-y-2.5 rounded-3xl bg-[#FFFFFF] p-5 shadow-sm ring-1 ring-black/5">
              <h2 className="text-sm font-extrabold text-[#2F3A2F]">Resumen del pedido</h2>
              <SummaryRow label="Subtotal" value={money(totals.subtotal)} />
              {couponApplied && (
                <SummaryRow
                  label="Descuento (10%)"
                  value={`-${money(totals.discount)}`}
                  green
                />
              )}
              <SummaryRow
                label="Envío / Delivery"
                value={totals.delivery === 0 ? 'Gratis' : money(totals.delivery)}
                green={totals.delivery === 0}
              />
              <SummaryRow label={ivaSummaryLabel} value={money(totals.iva)} />
              <div className="my-1 border-t border-dashed border-[#2F3A2F]/15" />
              <SummaryRow label="Total estimado" value={money(totals.total)} strong />
            </div>

            <p className="flex items-center gap-2 px-1 text-xs text-[#2F3A2F]/60">
              <Truck className="h-4 w-4 shrink-0 text-[#4F6F52]" />
              {totals.delivery === 0
                ? 'Tu pedido califica para envío gratis.'
                : `Envío gratis en compras desde ${money(FREE_DELIVERY_FROM)} por tienda.`}
            </p>

            <PrimaryButton onClick={handleProceedToCheckout}>
              Proceder al pago
              <ArrowRight className="h-5 w-5" />
            </PrimaryButton>
          </aside>
        </div>
      )}
    </BuyerContainer>
  );
};

export default CartPage;
