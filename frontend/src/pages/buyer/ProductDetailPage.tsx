import { useEffect, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Droplets,
  Loader2,
  Minus,
  Package,
  Plus,
  ShoppingBasket,
  Sprout,
  Star,
  Store,
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { makeCartKey } from '../../context/cartStorage';
import { usePublicSeller } from '../../platform/platformContext';
import type { BuyerOutletContext } from './BuyerLayout';
import type { Product } from './catalog';
import { productoDesdeApi } from './catalogoAdapter';
import { catalogoApi } from './services/catalogoApi';
import { UUID_REGEX, ivaRateLabel, money, ratingLabel } from './buyerFormat';
import {
  BuyerBadge,
  BuyerContainer,
  LettuceIllustration,
  MediaPager,
  PrimaryButton,
  SellerProfile,
} from './buyerUi';

const ProductDetailContent = ({ product }: { product: Product }) => {
  const { items, addItem } = useCart();
  const demoSeller = usePublicSeller(product.sellerId);
  const seller = product.seller ?? demoSeller;

  const [optionIdx, setOptionIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState('');
  const [addedFeedback, setAddedFeedback] = useState(false);

  const option = product.options[optionIdx] ?? product.options[0];
  const Icon = product.icon;
  const isLettuce = product.id === 'lechuga';

  const cartKey = makeCartKey(product.id, optionIdx);
  const inCartQty = items.find((i) => i.key === cartKey)?.qty ?? 0;
  const totalStock = product.stock ?? null;
  const remainingStock = totalStock === null ? Infinity : Math.max(0, totalStock - inCartQty);
  const outOfStock = totalStock !== null && totalStock <= 0;
  const reachedCartCap = totalStock !== null && remainingStock === 0 && !outOfStock;
  const maxAddQty = remainingStock === Infinity ? 100 : Math.max(1, remainingStock);
  const safeQty = Math.min(qty, maxAddQty);
  const subtotal = option.price * safeQty;

  const closed = product.storeOpen === false;

  const handleAdd = () => {
    if (closed || outOfStock || reachedCartCap) return;
    addItem({ product, optionIdx, qty: safeQty, notes });
    setQty(1);
    setAddedFeedback(true);
  };

  return (
    <div className="grid gap-6 pt-4 lg:grid-cols-2 lg:gap-12 lg:pt-6">
      {/* Imagen y perfil del vendedor */}
      <div className="lg:sticky lg:top-24 lg:self-start">
        <MediaPager
          legend={seller.legend}
          backLabel="Volver al producto"
          main={
            <div
              className={`relative flex h-full items-center justify-center bg-gradient-to-br pb-12 ${product.tone}`}
            >
              {product.image ? (
                <img
                  src={product.image}
                  alt={product.name}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <div className="h-52 w-52 sm:h-72 sm:w-72 lg:h-88 lg:w-88">
                  {isLettuce ? (
                    <LettuceIllustration />
                  ) : (
                    <Icon className={`h-full w-full ${product.iconColor}`} strokeWidth={1} />
                  )}
                </div>
              )}
              {product.own && (
                <div className="absolute left-4 top-4">
                  <BuyerBadge icon={Sprout}>Producción Única Horizonte Sostenible</BuyerBadge>
                </div>
              )}
            </div>
          }
          profile={
            <SellerProfile
              seller={seller}
              tone={product.tone}
              iconColor={product.iconColor}
              Icon={Icon}
              countLabel="Opiniones"
            />
          }
        />
      </div>

      {/* Información del producto */}
      <div>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold leading-tight text-[#2F3A2F] sm:text-4xl">
              {product.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#2F3A2F]/60 sm:text-sm">
              <span className="flex items-center gap-1">
                <Star className="h-4 w-4 fill-[#D9A441] text-[#D9A441]" />{' '}
                {ratingLabel(product.rating)}
              </span>
              {product.real ? (
                <span className="flex items-center gap-1">
                  <Store className="h-4 w-4 text-[#4F6F52]" /> {seller.name}
                </span>
              ) : (
                <span className="flex items-center gap-1">
                  <Clock className="h-4 w-4 text-[#4F6F52]" /> Entrega hoy
                </span>
              )}
              <span className="rounded-full bg-[#DCE8D2] px-2.5 py-0.5 text-xs font-semibold text-[#3E5C41]">
                {ivaRateLabel(product.ivaRate ?? 0.15)}
              </span>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-2xl font-extrabold text-[#4F6F52] sm:text-3xl">
              {money(option.price)}
            </div>
            <div className="text-[11px] text-[#2F3A2F]/50 sm:text-xs">
              por {option.label.toLowerCase()}
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-3xl bg-[#FFFFFF] p-4 ring-1 ring-black/5 sm:p-5">
          <div className="mb-2 flex items-center gap-2 text-sm font-bold text-[#2F3A2F]">
            <Droplets className="h-4 w-4 text-[#4F6F52]" />{' '}
            {product.real ? 'Sobre el producto' : <>Origen {isLettuce ? 'hidropónico' : 'orgánico'}</>}
          </div>
          <p className="text-[13px] leading-relaxed text-[#2F3A2F]/70 sm:text-sm">
            {product.origin}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {(product.tags ?? ['Sin pesticidas', 'Cosecha del día', 'Empaque reciclable']).map(
              (t) => (
                <span
                  key={t}
                  className="rounded-full bg-[#DCE8D2] px-2.5 py-1 text-[11px] font-semibold text-[#3E5C41]"
                >
                  {t}
                </span>
              ),
            )}
          </div>
        </div>

        {/* Presentación */}
        <h2 className="mb-2.5 mt-6 text-sm font-bold text-[#2F3A2F]">Presentación / peso</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {product.options.map((o, i) => (
            <button
              type="button"
              key={o.label}
              onClick={() => {
                setOptionIdx(i);
                setAddedFeedback(false);
              }}
              className={`rounded-2xl px-4 py-3 text-left transition ${
                optionIdx === i
                  ? 'bg-[#4F6F52] text-[#F7F3E8] shadow-md'
                  : 'bg-[#FFFFFF] text-[#2F3A2F] ring-1 ring-black/10 hover:ring-[#4F6F52]/50'
              }`}
            >
              <div className="flex items-center gap-1.5 text-sm font-bold">
                <Package className="h-4 w-4 shrink-0" /> {o.label}
              </div>
              <div
                className={`mt-0.5 text-xs ${
                  optionIdx === i ? 'text-[#DCE8D2]' : 'text-[#2F3A2F]/55'
                }`}
              >
                {money(o.price)}
              </div>
            </button>
          ))}
        </div>

        {/* Cantidad */}
        <div className="mt-6 flex items-center justify-between rounded-3xl bg-[#FFFFFF] p-4 ring-1 ring-black/5">
          <div>
            <span className="text-sm font-bold text-[#2F3A2F]">Cantidad</span>
            {outOfStock ? (
              <p className="text-xs font-semibold text-[#9A3F2A]">Producto agotado</p>
            ) : totalStock !== null ? (
              <p className="text-xs text-[#2F3A2F]/60">
                Stock disponible: <b>{totalStock}</b>
                {inCartQty > 0 && ` · Ya tienes ${inCartQty} en tu carrito`}
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setQty((q) => Math.max(1, q - 1));
                setAddedFeedback(false);
              }}
              disabled={outOfStock || reachedCartCap || safeQty <= 1}
              aria-label="Restar cantidad"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#DCE8D2] text-[#3E5C41] transition active:scale-90 disabled:opacity-40"
            >
              <Minus className="h-5 w-5" />
            </button>
            <span className="w-6 text-center text-lg font-extrabold text-[#2F3A2F]">
              {outOfStock || reachedCartCap ? 0 : safeQty}
            </span>
            <button
              type="button"
              onClick={() => {
                setQty((q) => Math.min(maxAddQty, q + 1));
                setAddedFeedback(false);
              }}
              disabled={outOfStock || reachedCartCap || safeQty >= maxAddQty}
              aria-label="Sumar cantidad"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#4F6F52] text-[#F7F3E8] transition active:scale-90 disabled:opacity-40"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Notas */}
        <h2 className="mb-2.5 mt-6 text-sm font-bold text-[#2F3A2F]">
          Notas del pedido (opcional)
        </h2>
        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Ej: Hojas bien verdes, entregar en portería…"
          className="w-full resize-none rounded-2xl bg-[#FFFFFF] p-4 text-sm text-[#2F3A2F] outline-none ring-1 ring-black/10 placeholder:text-[#2F3A2F]/35 focus:ring-2 focus:ring-[#4F6F52]"
        />

        <PrimaryButton
          className="mt-6 justify-between"
          disabled={closed || outOfStock || reachedCartCap}
          onClick={handleAdd}
        >
          <span className="flex items-center gap-2">
            <ShoppingBasket className="h-5 w-5" />
            {closed
              ? 'Tienda cerrada por ahora'
              : outOfStock
              ? 'Agotado'
              : reachedCartCap
                ? 'Stock máximo en tu carrito'
                : 'Agregar al carrito'}
          </span>
          {!closed && !outOfStock && !reachedCartCap && (
            <span className="rounded-xl bg-[#F7F3E8]/20 px-3 py-1 text-sm">{money(subtotal)}</span>
          )}
        </PrimaryButton>
        {closed && (
          <p className="mt-3 rounded-2xl bg-[#F8EBC2]/70 px-4 py-3 text-sm text-[#6B5410]">
            {seller.name} cerró su tienda por ahora y no está recibiendo pedidos. Vuelve a intentarlo más
            tarde.
          </p>
        )}

        {addedFeedback && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#DCE8D2] px-4 py-3 text-sm text-[#2F4A32]"
          >
            <span className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-[#4F6F52]" />
              Producto agregado al carrito
            </span>
            <div className="flex items-center gap-2">
              <Link
                to="/catalogo"
                className="rounded-xl bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold text-[#2F3A2F] hover:bg-[#F7F3E8]"
              >
                Seguir comprando
              </Link>
              <Link
                to="/carrito"
                className="rounded-xl bg-[#4F6F52] px-3 py-1.5 text-xs font-bold text-[#F7F3E8] hover:bg-[#435E46]"
              >
                Ver carrito
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const ProductDetailPage = () => {
  const { id } = useParams<{ id: string }>();
  const catalogo = useOutletContext<BuyerOutletContext>();
  const [fetched, setFetched] = useState<{ id: string; product: Product | null } | null>(null);

  const fromCatalog = id ? catalogo.products.find((p) => p.id === id) ?? null : null;
  const shouldFetchApi = Boolean(
    id && !fromCatalog && catalogo.origen !== 'cargando' && UUID_REGEX.test(id),
  );

  useEffect(() => {
    if (!shouldFetchApi || !id) return;
    let cancelled = false;
    catalogoApi
      .getProducto(id)
      .then((item) => {
        if (cancelled) return;
        setFetched({
          id,
          product: item.tipo === 'SERVICIO' ? null : productoDesdeApi(item),
        });
      })
      .catch(() => {
        if (!cancelled) setFetched({ id, product: null });
      });
    return () => {
      cancelled = true;
    };
  }, [id, shouldFetchApi]);

  const product = fromCatalog ?? (fetched !== null && fetched.id === id ? fetched.product : null);
  const loading =
    catalogo.origen === 'cargando' || (shouldFetchApi && fetched?.id !== id);

  return (
    <BuyerContainer className="pt-5 sm:pt-7">
      <Link
        to="/catalogo"
        className="inline-flex items-center gap-2 rounded-full bg-[#FFFFFF] px-4 py-2 text-sm font-semibold text-[#2F3A2F] shadow-sm ring-1 ring-black/5 transition hover:bg-[#DCE8D2]/50"
      >
        <ArrowLeft className="h-4 w-4" />
        Volver al catálogo
      </Link>

      {loading ? (
        <div
          role="status"
          className="mt-6 flex items-center justify-center gap-2 rounded-3xl bg-[#FFFFFF] p-12 text-sm text-[#2F3A2F]/60"
        >
          <Loader2 className="h-5 w-5 animate-spin" /> Cargando producto…
        </div>
      ) : product ? (
        <ProductDetailContent key={product.id} product={product} />
      ) : (
        <div className="mt-6 rounded-3xl bg-[#FFFFFF] p-10 text-center ring-1 ring-black/5">
          <p className="text-lg font-extrabold text-[#2F3A2F]">Producto no encontrado</p>
          <p className="mt-1 text-sm text-[#2F3A2F]/60">
            Este producto puede haberse agotado o ya no estar publicado en el catálogo.
          </p>
          <Link
            to="/catalogo"
            className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-[#4F6F52] px-5 py-3 text-sm font-bold text-[#F7F3E8] hover:bg-[#435E46]"
          >
            Explorar catálogo
          </Link>
        </div>
      )}
    </BuyerContainer>
  );
};

export default ProductDetailPage;
