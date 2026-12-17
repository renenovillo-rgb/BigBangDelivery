import { useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  BadgeCheck,
  Check,
  ChevronRight,
  LayoutGrid,
  Leaf,
  Loader2,
  MapPin,
  Moon,
  Package,
  Plus,
  Salad,
  Search,
  Sprout,
  Star,
  Wrench,
  X,
} from 'lucide-react';
import { useCart } from '../../context/CartContext';
import type { BuyerOutletContext } from './BuyerLayout';
import type { Category, Product, Service } from './catalog';
import { money, ratingLabel } from './buyerFormat';
import { BuyerContainer } from './buyerUi';

type CatalogTab = 'productos' | 'servicios';

const CategoryBar = ({
  categories,
  catId,
  subId,
  allLabel,
  onCat,
  onSub,
}: {
  categories: Category[];
  catId: string;
  subId: string;
  allLabel: string;
  onCat: (id: string) => void;
  onSub: (id: string) => void;
}) => {
  const current = categories.find((c) => c.id === catId);
  const chip = (active: boolean) =>
    `flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${
      active
        ? 'bg-[#2F3A2F] text-[#F7F3E8]'
        : 'bg-[#FFFFFF] text-[#2F3A2F]/70 ring-1 ring-black/5 hover:bg-[#DCE8D2]/50'
    }`;
  const subChip = (active: boolean) =>
    `shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition ${
      active
        ? 'bg-[#4F6F52] text-[#F7F3E8]'
        : 'bg-[#DCE8D2]/60 text-[#3E5C41] hover:bg-[#DCE8D2]'
    }`;

  return (
    <nav aria-label="Categorías" className="mt-5">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
        <button type="button" onClick={() => onCat('')} aria-pressed={!catId} className={chip(!catId)}>
          <LayoutGrid className="h-4 w-4" /> {allLabel}
        </button>
        {categories.map((c) => {
          const Icon = c.icon;
          return (
            <button
              type="button"
              key={c.id}
              onClick={() => onCat(c.id)}
              aria-pressed={catId === c.id}
              className={chip(catId === c.id)}
            >
              <Icon className="h-4 w-4" /> {c.label}
            </button>
          );
        })}
      </div>

      {current && current.subs.length > 0 && (
        <div className="-mx-4 mt-2.5 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:rounded-2xl sm:bg-white/60 sm:p-2.5">
          <ChevronRight className="h-4 w-4 shrink-0 text-[#86A789]" />
          <button
            type="button"
            onClick={() => onSub('')}
            aria-pressed={!subId}
            className={subChip(!subId)}
          >
            Todas
          </button>
          {current.subs.map((s) => (
            <button
              type="button"
              key={s.id}
              onClick={() => onSub(s.id)}
              aria-pressed={subId === s.id}
              className={subChip(subId === s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
    </nav>
  );
};

/** Distintivo sobre la imagen cuando la tienda cerró por ahora. */
const ClosedBadge = () => (
  <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-[#2F3A2F]/85 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#F7F3E8]">
    <Moon className="h-3 w-3" /> Tienda cerrada
  </span>
);

const ProductCard = ({
  p,
  justAdded,
  onQuickAdd,
}: {
  p: Product;
  justAdded: boolean;
  onQuickAdd: (p: Product) => void;
}) => {
  const Icon = p.icon;
  const outOfStock = p.stock !== undefined && p.stock !== null && p.stock <= 0;
  const closed = p.storeOpen === false;

  return (
    <article className="group flex flex-col overflow-hidden rounded-3xl bg-[#FFFFFF] text-left shadow-sm ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-md">
      <Link
        to={`/producto/${p.id}`}
        className={`relative flex h-32 items-center justify-center overflow-hidden bg-gradient-to-br sm:h-40 ${p.tone}`}
      >
        {p.image ? (
          <img
            src={p.image}
            alt={p.name}
            loading="lazy"
            className="h-full w-full object-cover transition group-hover:scale-105"
          />
        ) : (
          <Icon
            className={`h-14 w-14 sm:h-16 sm:w-16 ${p.iconColor} transition group-hover:scale-110`}
            strokeWidth={1.4}
          />
        )}
        {p.own && (
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-[#4F6F52] px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-[#F7F3E8]">
            <Sprout className="h-3 w-3" /> Producción propia
          </span>
        )}
        {p.ivaRate === 0 && (
          <span className="absolute right-2 top-2 rounded-full bg-[#FFFFFF]/90 px-2 py-0.5 text-[10px] font-bold text-[#3E5C41]">
            IVA 0%
          </span>
        )}
        {closed && <ClosedBadge />}
      </Link>

      <div className="flex flex-1 flex-col p-3.5">
        <Link to={`/producto/${p.id}`} className="block">
          <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-bold leading-snug text-[#2F3A2F] group-hover:text-[#4F6F52]">
            {p.name}
          </h3>
        </Link>
        <div className="mt-1.5 flex items-center gap-1 text-xs text-[#2F3A2F]/55">
          <Star className="h-3.5 w-3.5 fill-[#D9A441] text-[#D9A441]" /> {ratingLabel(p.rating)}
          {p.real && p.seller && <span className="truncate">· {p.seller.name}</span>}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <Link to={`/producto/${p.id}`} className="text-base font-extrabold text-[#4F6F52]">
            {p.options.length > 1 && (
              <span className="text-[10px] font-medium text-[#2F3A2F]/45">desde </span>
            )}
            {money(p.options[0].price)}
          </Link>
          <button
            type="button"
            disabled={outOfStock || closed}
            onClick={() => onQuickAdd(p)}
            aria-label={
              closed
                ? `${p.name}: tienda cerrada por ahora`
                : outOfStock
                  ? `${p.name} agotado`
                  : `Agregar ${p.name} al carrito`
            }
            title={closed ? 'Tienda cerrada por ahora' : outOfStock ? 'Agotado' : 'Agregar al carrito'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-40 ${
              justAdded
                ? 'bg-[#2F3A2F] text-[#DCE8D2]'
                : 'bg-[#4F6F52] text-[#F7F3E8] hover:bg-[#435E46]'
            }`}
          >
            {justAdded ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </article>
  );
};

const ServiceCard = ({ s }: { s: Service }) => {
  const Icon = s.icon;
  return (
    <article className="flex flex-col overflow-hidden rounded-3xl bg-[#FFFFFF] shadow-sm ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-md">
      <Link
        to={`/servicio/${s.id}`}
        className={`relative flex h-28 items-center justify-center overflow-hidden bg-gradient-to-br sm:h-32 ${s.tone}`}
      >
        {s.image ? (
          <img src={s.image} alt={s.title} loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <Icon className={`h-12 w-12 sm:h-14 sm:w-14 ${s.iconColor}`} strokeWidth={1.4} />
        )}
        <span className="absolute left-2.5 top-2.5 flex items-center gap-1 rounded-full bg-[#4F6F52] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#F7F3E8]">
          <BadgeCheck className="h-3.5 w-3.5" /> Aprobado
        </span>
        {s.storeOpen === false && <ClosedBadge />}
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <Link to={`/servicio/${s.id}`} className="block">
          <h3 className="line-clamp-2 min-h-[2.5rem] text-sm font-bold leading-snug text-[#2F3A2F] hover:text-[#4F6F52] sm:text-[15px]">
            {s.title}
          </h3>
        </Link>
        <p className="mt-0.5 text-xs font-medium text-[#4F6F52]">{s.provider}</p>
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#2F3A2F]/60">
          {s.description}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#2F3A2F]/60">
          <span className="flex items-center gap-1">
            <Star className="h-3.5 w-3.5 fill-[#D9A441] text-[#D9A441]" /> {ratingLabel(s.rating)}
            {s.jobs > 0 && <> · {s.jobs} trabajos</>}
          </span>
          <span className="flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-[#86A789]" /> {s.zone}
          </span>
        </div>
        <div className="mt-auto flex items-center justify-between gap-3 pt-4">
          <span className="text-base font-extrabold text-[#4F6F52]">
            {money(s.price)}
            <span className="text-[11px] font-medium text-[#2F3A2F]/45"> / {s.unit}</span>
          </span>
          <Link
            to={`/servicio/${s.id}`}
            className="rounded-xl bg-[#4F6F52] px-4 py-2 text-sm font-semibold text-[#F7F3E8] transition hover:bg-[#435E46] active:scale-95"
          >
            Ver detalle
          </Link>
        </div>
      </div>
    </article>
  );
};

export const CatalogPage = () => {
  const catalogo = useOutletContext<BuyerOutletContext>();
  const { addItem } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();
  const [ownOnly, setOwnOnly] = useState(false);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);

  const tab: CatalogTab = searchParams.get('tipo') === 'servicios' ? 'servicios' : 'productos';
  const catId = searchParams.get('categoria') ?? '';
  const subId = searchParams.get('sub') ?? '';
  const query = searchParams.get('q') ?? '';

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(updates)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  };

  const selectTab = (nextTab: CatalogTab) => {
    setOwnOnly(false);
    updateParams({
      tipo: nextTab === 'servicios' ? 'servicios' : null,
      categoria: null,
      sub: null,
    });
  };

  const selectCat = (id: string) => updateParams({ categoria: id || null, sub: null });
  const selectSub = (id: string) => updateParams({ sub: id || null });
  const setQuery = (value: string) => updateParams({ q: value || null });

  const handleQuickAdd = (product: Product) => {
    addItem({ product, optionIdx: 0, qty: 1 });
    setRecentlyAddedId(product.id);
    window.setTimeout(() => {
      setRecentlyAddedId((curr) => (curr === product.id ? null : curr));
    }, 1400);
  };

  const isServices = tab === 'servicios';
  const categories = isServices ? catalogo.serviceCategories : catalogo.productCategories;
  const hasOwn = catalogo.products.some((p) => p.own);
  const q = query.trim().toLowerCase();
  const inCategory = (categoryId: string, sub: string) =>
    (!catId || categoryId === catId) && (!subId || sub === subId);

  const products = catalogo.products.filter(
    (p) =>
      inCategory(p.categoryId, p.subId) &&
      (!ownOnly || p.own) &&
      `${p.name} ${p.seller?.name ?? ''}`.toLowerCase().includes(q),
  );
  const services = catalogo.services.filter(
    (s) =>
      inCategory(s.categoryId, s.subId) &&
      `${s.title} ${s.provider} ${s.zone}`.toLowerCase().includes(q),
  );
  const resultCount = isServices ? services.length : products.length;

  const currentCat = categories.find((c) => c.id === catId);
  const currentSub = currentCat?.subs.find((s) => s.id === subId);

  const banner = isServices
    ? {
        gradient: 'from-[#F3E3C7] to-[#E8C896]',
        accent: 'text-[#B7792B]',
        Icon: Wrench,
        tag: 'Servicios de tu zona',
        title: 'Profesionales de confianza, aprobados por la administración',
        text: (
          <>
            Mecánicos, niñeras, electricistas y mucho más{' '}
            <b className="text-[#B7792B]">cerca de ti</b>
          </>
        ),
      }
    : {
        gradient: 'from-[#DCE8D2] to-[#C4D9B8]',
        accent: 'text-[#4F6F52]',
        Icon: Salad,
        tag: 'Cosecha de hoy',
        title: '10% en tu primer pedido sostenible',
        text: (
          <>
            Usa el cupón <b className="text-[#4F6F52]">HORIZONTE10</b> · Envío gratis desde $20
          </>
        ),
      };

  return (
    <BuyerContainer className="pt-6 sm:pt-8">
      {/* Barra superior del catálogo: Tipo (Productos / Servicios) + Buscador */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Tipo de catálogo"
          className="inline-flex rounded-2xl bg-[#FFFFFF] p-1 shadow-sm ring-1 ring-black/5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isServices}
            onClick={() => selectTab('productos')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
              !isServices
                ? 'bg-[#4F6F52] text-[#F7F3E8] shadow-sm'
                : 'text-[#2F3A2F]/70 hover:text-[#2F3A2F]'
            }`}
          >
            <Package className="h-4 w-4" />
            Productos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isServices}
            onClick={() => selectTab('servicios')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
              isServices
                ? 'bg-[#4F6F52] text-[#F7F3E8] shadow-sm'
                : 'text-[#2F3A2F]/70 hover:text-[#2F3A2F]'
            }`}
          >
            <Wrench className="h-4 w-4" />
            Servicios
          </button>
        </div>

        <div className="flex w-full items-center gap-3 rounded-2xl bg-[#FFFFFF] px-4 py-2.5 shadow-sm ring-1 ring-black/10 focus-within:ring-2 focus-within:ring-[#4F6F52] sm:max-w-md">
          <Search className="h-5 w-5 shrink-0 text-[#86A789]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isServices
                ? 'Busca electricista, niñera, mecánico…'
                : 'Busca lechugas, huevos, frutas, tiendas…'
            }
            className="w-full min-w-0 bg-transparent text-sm text-[#2F3A2F] outline-none placeholder:text-[#2F3A2F]/40"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="text-[#2F3A2F]/50 hover:text-[#2F3A2F]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Banner */}
      <div
        className={`relative mt-5 overflow-hidden rounded-3xl bg-gradient-to-br p-5 sm:p-8 lg:p-10 ${banner.gradient}`}
      >
        <div className="relative z-10 max-w-[70%] sm:max-w-md lg:max-w-lg">
          <span
            className={`rounded-full bg-white/75 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide sm:text-xs ${banner.accent}`}
          >
            {banner.tag}
          </span>
          <h1 className="mt-3 text-xl font-extrabold leading-tight text-[#2F3A2F] sm:text-3xl lg:text-4xl">
            {banner.title}
          </h1>
          <p className="mt-1.5 text-xs text-[#2F3A2F]/70 sm:text-base">{banner.text}</p>
        </div>
        <banner.Icon
          className={`absolute -bottom-3 -right-2 h-32 w-32 rotate-6 opacity-25 sm:-right-4 sm:h-48 sm:w-48 lg:right-10 lg:h-64 lg:w-64 ${banner.accent}`}
          strokeWidth={1.2}
        />
        <Leaf
          className={`absolute right-6 top-4 h-7 w-7 -rotate-12 opacity-40 sm:right-20 sm:h-10 sm:w-10 ${banner.accent}`}
        />
      </div>

      {/* Categorías */}
      <CategoryBar
        categories={categories}
        catId={catId}
        subId={subId}
        allLabel={isServices ? 'Todos los servicios' : 'Todo'}
        onCat={selectCat}
        onSub={selectSub}
      />

      {/* Encabezado de resultados */}
      <div className="mb-4 mt-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#2F3A2F] sm:text-2xl">
            {currentCat ? (
              <>
                {currentCat.label}
                {currentSub && <span className="text-[#4F6F52]"> › {currentSub.label}</span>}
              </>
            ) : isServices ? (
              'Servicios disponibles'
            ) : (
              'Catálogo sostenible'
            )}
          </h2>
          <p className="text-xs text-[#2F3A2F]/55 sm:text-sm">
            {resultCount}{' '}
            {isServices
              ? resultCount === 1
                ? 'servicio'
                : 'servicios'
              : resultCount === 1
                ? 'producto'
                : 'productos'}
            {' · '}
            {isServices
              ? 'Profesionales aprobados por la administración'
              : hasOwn
                ? 'Producción propia y agricultores aliados'
                : 'Tiendas aprobadas por la administración'}
          </p>
        </div>

        {!isServices && hasOwn && (
          <button
            type="button"
            onClick={() => setOwnOnly((v) => !v)}
            aria-pressed={ownOnly}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
              ownOnly
                ? 'bg-[#4F6F52] text-[#F7F3E8]'
                : 'bg-[#FFFFFF] text-[#2F3A2F]/70 ring-1 ring-black/5 hover:bg-[#DCE8D2]/50'
            }`}
          >
            <Sprout className="h-4 w-4" /> Solo producción propia
          </button>
        )}
      </div>

      {catalogo.origen === 'demo' && (
        <p
          role="status"
          className="mb-4 rounded-2xl bg-[#F6E7C1] px-4 py-3 text-xs text-[#7A5A12] sm:text-sm"
        >
          No pudimos conectar con el servidor: estás viendo un catálogo de ejemplo.
        </p>
      )}

      {catalogo.origen === 'cargando' ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 rounded-3xl bg-[#FFFFFF] p-10 text-sm text-[#2F3A2F]/55"
        >
          <Loader2 className="h-4 w-4 animate-spin" /> Cargando el catálogo…
        </div>
      ) : resultCount > 0 ? (
        isServices ? (
          <div className="grid gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
            {services.map((s) => (
              <ServiceCard key={s.id} s={s} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4 xl:grid-cols-5">
            {products.map((p) => (
              <ProductCard
                key={p.id}
                p={p}
                justAdded={recentlyAddedId === p.id}
                onQuickAdd={handleQuickAdd}
              />
            ))}
          </div>
        )
      ) : (
        <div className="rounded-3xl bg-[#FFFFFF] p-10 text-center text-sm text-[#2F3A2F]/60">
          {!query && !catId && catalogo.origen === 'api' ? (
            isServices ? (
              'Todavía no hay servicios publicados. Vuelve pronto.'
            ) : (
              'Todavía no hay productos publicados. Vuelve pronto.'
            )
          ) : (
            <>
              No encontramos resultados
              {query ? <> para “{query}”</> : ' en esta categoría'}.
            </>
          )}
        </div>
      )}
    </BuyerContainer>
  );
};

export default CatalogPage;
