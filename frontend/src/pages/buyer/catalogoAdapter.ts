import { useEffect, useState } from 'react';
import { Leaf, Package, Salad, Wrench } from 'lucide-react';
import {
  PRODUCT_CATEGORIES, PRODUCTS, SERVICE_CATEGORIES, SERVICES,
} from './catalog';
import type { Category, Product, Seller, Service } from './catalog';
import { catalogoApi } from './services/catalogoApi';
import type { CategoriaCatalogo, ProductoCatalogo, TiendaPublica } from './services/catalogoApi';

/*
 * Convierte el catálogo de la API al formato que usan las pantallas del comprador.
 * La API no tiene calificaciones todavía: rating 0 se muestra como "Nuevo".
 */

const TONO_PRODUCTO = 'from-[#DCE8D2] to-[#B9D1AE]';
const TONO_SERVICIO = 'from-[#F3E3C7] to-[#E8C896]';

const fechaCorta = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-EC', { day: 'numeric', month: 'short', year: 'numeric' });

/** Perfil público de la tienda, para la pestaña "Conócenos" del detalle. */
export const vendedorDesdeTienda = (t: TiendaPublica, kind: Seller['kind']): Seller => ({
  id: t.id,
  name: t.nombreComercial,
  kind,
  tagline: t.categoriaPrincipal,
  location: t.direccion,
  since: new Date(t.desde).getFullYear(),
  rating: 0,
  reviews: 0,
  about: t.descripcion,
  activities: [t.categoriaPrincipal, ...(t.horarioAtencion ? [`Atiende: ${t.horarioAtencion}`] : [])],
  badges: ['Tienda aprobada por la administración'],
  legend: kind === 'producer' ? 'Conoce quiénes somos' : 'Conoce al prestador de servicio',
  cover: 'icono',
  photo: t.logotipoUrl ?? undefined,
});

export const productoDesdeApi = (p: ProductoCatalogo): Product => {
  const tags: string[] = [];
  if (p.fechaCaducidad) tags.push(`Consumir antes del ${fechaCorta(p.fechaCaducidad)}`);
  if (p.condicionesAlmacenamiento) tags.push(p.condicionesAlmacenamiento);
  if (p.tarifaIva === 0) tags.push('Tarifa 0 % de IVA');
  return {
    id: p.id,
    real: true,
    name: p.nombre,
    short: p.nombre,
    icon: p.tipo === 'PERECIBLE' ? Salad : Package,
    own: false,
    rating: 0,
    tone: TONO_PRODUCTO,
    iconColor: 'text-[#4F6F52]',
    origin: p.descripcion,
    options: [{ label: p.unidadMedida || 'Unidad', price: p.precio }],
    categoryId: p.categoriaId,
    subId: '',
    sellerId: p.tienda.id,
    image: p.imagenUrl ?? undefined,
    ivaRate: p.tarifaIva / 100,
    stock: p.stock,
    tags,
    seller: vendedorDesdeTienda(p.tienda, 'producer'),
    storeOpen: p.tienda.abierta !== false,
  };
};

const MODALIDADES = ['A_DOMICILIO', 'PRESENCIAL', 'VIRTUAL'] as const;

export const servicioDesdeApi = (p: ProductoCatalogo): Service => ({
  id: p.id,
  real: true,
  title: p.nombre,
  provider: p.tienda.nombreComercial,
  icon: Wrench,
  rating: 0,
  jobs: 0,
  zone: p.modalidadServicio === 'VIRTUAL' ? 'Virtual' : p.tienda.direccion,
  price: p.precio,
  unit: 'servicio',
  description: [p.descripcion, p.duracionServicio && `Duración: ${p.duracionServicio}.`].filter(Boolean).join(' '),
  tone: TONO_SERVICIO,
  iconColor: 'text-[#B7792B]',
  categoryId: p.categoriaId,
  subId: '',
  sellerId: p.tienda.id,
  image: p.imagenUrl ?? undefined,
  seller: vendedorDesdeTienda(p.tienda, 'provider'),
  modality: MODALIDADES.find((m) => m === p.modalidadServicio),
  storeOpen: p.tienda.abierta !== false,
});

/** Solo las categorías que tienen algo que mostrar en la sección. */
const categoriasCon = (categorias: CategoriaCatalogo[], ids: Set<string>): Category[] =>
  categorias
    .filter((c) => ids.has(c.id))
    .map((c) => ({ id: c.id, label: c.nombre, icon: Leaf, subs: [] }));

export interface CatalogoComprador {
  /** api: datos reales; demo: el servidor no respondió y se muestran los de ejemplo. */
  origen: 'cargando' | 'api' | 'demo';
  products: Product[];
  services: Service[];
  productCategories: Category[];
  serviceCategories: Category[];
}

const DEMO: Omit<CatalogoComprador, 'origen'> = {
  products: PRODUCTS,
  services: SERVICES,
  productCategories: PRODUCT_CATEGORIES,
  serviceCategories: SERVICE_CATEGORIES,
};

/** Carga el catálogo público una vez. Si el servidor no responde, usa los datos de ejemplo. */
export const useCatalogoComprador = (): CatalogoComprador => {
  // Mientras carga no se muestran datos de ejemplo, para no confundirlos con productos reales.
  const [catalogo, setCatalogo] = useState<CatalogoComprador>({
    origen: 'cargando', products: [], services: [], productCategories: [], serviceCategories: [],
  });

  useEffect(() => {
    let cancelado = false;
    Promise.all([
      catalogoApi.getCategorias(),
      catalogoApi.getProductos('productos'),
      catalogoApi.getProductos('servicios'),
    ])
      .then(([categorias, productos, servicios]) => {
        if (cancelado) return;
        const products = productos.items.map(productoDesdeApi);
        const services = servicios.items.map(servicioDesdeApi);
        setCatalogo({
          origen: 'api',
          products,
          services,
          productCategories: categoriasCon(categorias, new Set(products.map((p) => p.categoryId))),
          serviceCategories: categoriasCon(categorias, new Set(services.map((s) => s.categoryId))),
        });
      })
      .catch(() => {
        if (!cancelado) setCatalogo({ origen: 'demo', ...DEMO });
      });
    return () => {
      cancelado = true;
    };
  }, []);

  return catalogo;
};
