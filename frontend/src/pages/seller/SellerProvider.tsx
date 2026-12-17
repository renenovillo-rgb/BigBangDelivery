import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  EventoHistorialPedido,
  PerfilVendedor,
  Pedido,
  PlanSuscripcion,
  Producto,
  SolicitudActualizacionPerfil,
  SolicitudHistoriaProducto,
  SolicitudServicio,
  SuscripcionVendedor,
  Tienda,
} from '../../types';
import { INITIAL_PROFILE, INITIAL_SETTINGS } from './sellerData';
import type { ProductForm, SellerSettings } from './sellerData';
import { SellerContext } from './sellerContext';
import type { ChangeField, EstadoCuentaVendedor, SellerContextValue } from './sellerContext';
import { usePlatform } from '../../platform/platformContext';
import type { ProfileRequest, PublicProfileChanges } from '../../platform/platformData';
import { NEXT_ORDER_STEP, dateKey, stamp } from '../../components/utils';
import { sellerApi } from './services/sellerApi';
import type {
  CategoriaApi,
  ConfigurarTiendaPayload,
} from './services/sellerApi';
import { extractNestErrorMessage } from '../utils/nestError';
import { useAuth } from '../../context/AuthContext';
import { useLocation } from 'react-router-dom';

/* El panel del vendedor muestra la tienda SEL-001 en modo demo local */
const SELLER_ID = 'SEL-001';
const STORE_ID = 'store-1';

const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const nextCode = (prefix: string, codes: string[]) => {
  const max = Math.max(0, ...codes.map((c) => Number(c.split('-')[1]) || 0));
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
};

/* Ajusta el stock y mantiene sincronizado el estado Publicado ↔ Agotado */
const withStock = (p: Producto, stock: number): Producto => {
  const safe = Math.max(0, stock);
  let { estado } = p;
  if (safe === 0 && estado === 'PUBLICADO') estado = 'AGOTADO';
  else if (safe > 0 && estado === 'AGOTADO') estado = 'PUBLICADO';
  return { ...p, stock: safe, estado };
};

/* Campos del formulario → producto. Los que no aplican al tipo se limpian. */
const fromForm = (f: ProductForm): Partial<Producto> => {
  const physical = f.tipo !== 'SERVICIO';
  const perishable = f.tipo === 'PERECIBLE';
  const categoriaNombre = f.categoriaNombre.trim() || 'General';
  return {
    nombre: f.nombre.trim(),
    descripcion: f.descripcion.trim(),
    precio: f.precio,
    tarifaIva: f.tarifaIva,
    tipo: f.tipo,
    categoriaNombre,
    categoriaId: `cat-${slug(categoriaNombre)}`,
    imagenUrl: f.imagenUrl,
    unidadMedida: physical ? f.unidadMedida.trim() || 'unidad' : undefined,
    stock: physical ? f.stock : undefined,
    fechaCaducidad: perishable ? f.fechaCaducidad || undefined : undefined,
    condicionesAlmacenamiento: perishable ? f.condicionesAlmacenamiento.trim() || undefined : undefined,
    duracionServicio: physical ? undefined : f.duracionServicio.trim() || undefined,
    modalidadServicio: physical ? undefined : f.modalidadServicio,
    cuposDiarios: physical ? undefined : f.cuposDiarios,
  };
};

/**
 * El backend guarda la pausa aparte del estado (un producto pausado sigue aprobado).
 * La vista del vendedor muestra los pausados como DESACTIVADO, que es su filtro "Pausados".
 */
const paraVista = (p: Producto): Producto => (p.pausado ? { ...p, estado: 'DESACTIVADO' } : p);

const ESTADOS_EN_CATALOGO: Producto['estado'][] = ['PUBLICADO', 'AGOTADO', 'DESACTIVADO'];

/** El panel trabaja con fechas locales "AAAA-MM-DD HH:MM"; el backend envía ISO en UTC. */
const pedidoParaVista = (p: Pedido): Pedido => ({ ...p, fechaCreacion: stamp(new Date(p.fechaCreacion)) });
const pedidosParaVista = (lista: Pedido[]) => lista.map(pedidoParaVista);

const suscripcionParaVista = (s: SuscripcionVendedor): SuscripcionVendedor => ({
  ...s,
  fechaInicio: dateKey(new Date(s.fechaInicio)),
  fechaFin: dateKey(new Date(s.fechaFin)),
});

export const SellerProvider = ({ children }: { children: ReactNode }) => {
  const platform = usePlatform();
  const { notify, setProducts, setOrders, setStories, setFiscalRequests, setProfileRequests } = platform;

  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [storeOpen, setStoreOpenState] = useState(true);
  const [apiProfile, setApiProfile] = useState<PerfilVendedor | null>(null);
  const [apiProducts, setApiProducts] = useState<Producto[] | null>(null);
  const [apiStories, setApiStories] = useState<SolicitudHistoriaProducto[] | null>(null);
  // 'demo' sin sesión (datos de ejemplo); con sesión: 'cargando' → 'sin-tienda' o 'lista'.
  // El proveedor envuelve toda la app: solo usa la API con una sesión de vendedor y dentro del panel.
  // Con otra sesión (admin, comprador) o sin sesión, el panel muestra datos de ejemplo.
  const { token, usuario } = useAuth();
  const tokenVendedor = usuario?.rol === 'vendedor' ? token : null;
  const enPanel = useLocation().pathname.startsWith('/vendedor');
  const usarApi = () => Boolean(tokenVendedor);
  const [cuenta, setCuenta] = useState<EstadoCuentaVendedor>(() =>
    tokenVendedor ? 'cargando' : 'demo',
  );
  const [miTienda, setMiTienda] = useState<Tienda | null>(null);
  const [apiPlan, setApiPlan] = useState<PlanSuscripcion | null>(null);
  const [apiSubscription, setApiSubscription] = useState<SuscripcionVendedor | null>(null);
  const [categoriasApi, setCategoriasApi] = useState<CategoriaApi[] | null>(null);
  const [apiOrders, setApiOrders] = useState<Pedido[] | null>(null);
  const [apiSolicitudes, setApiSolicitudes] = useState<SolicitudServicio[] | null>(null);

  const cargarDatosVendedor = useCallback(async () => {
    const [perfilRes, productosRes, historiasRes, pedidosRes, solicitudesRes] = await Promise.all([
      sellerApi.getPerfil(),
      sellerApi.getProductos(),
      sellerApi.getHistorias(),
      sellerApi.getPedidos(),
      sellerApi.getSolicitudes(),
    ]);
    return { perfilRes, productosRes, historiasRes, pedidosRes, solicitudesRes };
  }, []);

  // notify cambia de identidad en cada render de la plataforma: se lee desde una ref para que la
  // carga inicial corra una sola vez (si dependiera de notify, cada aviso la repetiría, y un error
  // del servidor provocaría un bucle de peticiones).
  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  });

  // Al cerrar sesión o cambiar de cuenta se descartan los datos de la anterior (ajuste durante el
  // render, como recomienda React, en lugar de un efecto).
  const [tokenPrevio, setTokenPrevio] = useState(tokenVendedor);
  if (tokenPrevio !== tokenVendedor) {
    setTokenPrevio(tokenVendedor);
    setCuenta(tokenVendedor ? 'cargando' : 'demo');
    setApiProfile(null);
    setApiProducts(null);
    setApiStories(null);
    setMiTienda(null);
    setApiPlan(null);
    setApiSubscription(null);
    setCategoriasApi(null);
    setApiOrders(null);
    setApiSolicitudes(null);
  }

  // Pedidos y solicitudes nuevos: se consultan cada 30 s mientras el vendedor está en su panel.
  useEffect(() => {
    if (!tokenVendedor || !enPanel || cuenta !== 'lista') return;
    const intervalo = setInterval(() => {
      // Un fallo puntual de red no interrumpe el panel; se reintenta en el siguiente ciclo.
      sellerApi.getPedidos().then((l) => setApiOrders(pedidosParaVista(l))).catch(() => {});
      sellerApi.getSolicitudes().then(setApiSolicitudes).catch(() => {});
    }, 30_000);
    return () => clearInterval(intervalo);
  }, [tokenVendedor, enPanel, cuenta]);

  // Sincronización con el backend al entrar al panel con una sesión de vendedor (y al cambiar de cuenta)
  useEffect(() => {
    if (!tokenVendedor || !enPanel) return;
    let cancelled = false;

    (async () => {
      try {
        const [mi, categorias] = await Promise.all([
          sellerApi.getMiTienda(),
          sellerApi.getCategorias(),
        ]);
        if (cancelled) return;
        setCategoriasApi(categorias);
        setMiTienda(mi.tienda);
        setApiPlan(mi.plan ?? null);
        setApiSubscription(mi.suscripcion ? suscripcionParaVista(mi.suscripcion) : null);
        if (!mi.configurada) {
          setCuenta('sin-tienda');
          return;
        }
        const { perfilRes, productosRes, historiasRes, pedidosRes, solicitudesRes } = await cargarDatosVendedor();
        if (cancelled) return;
        setApiProfile(perfilRes);
        setApiProducts(productosRes.map(paraVista));
        setApiStories(historiasRes);
        setApiOrders(pedidosParaVista(pedidosRes));
        setApiSolicitudes(solicitudesRes);
        setCuenta('lista');
      } catch (err) {
        if (cancelled) return;
        notifyRef.current(extractNestErrorMessage(err), 'error');
        setCuenta('demo');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tokenVendedor, enPanel, cargarDatosVendedor]);

  // Vista del vendedor (prioriza datos reales del backend cuando están cargados)
  const vendor = platform.vendors.find((v) => v.id === SELLER_ID)!;
  const fallbackPlan = platform.plans.find((p) => p.id === vendor.planId) ?? platform.plans[0];
  const esLista = cuenta === 'lista';
  const plan: PlanSuscripcion = esLista && apiPlan ? apiPlan : fallbackPlan;
  const subscription: SuscripcionVendedor =
    esLista && apiSubscription
      ? apiSubscription
      : esLista
        ? {
            id: 'sin-suscripcion',
            tiendaId: miTienda?.id ?? STORE_ID,
            planId: plan.id,
            fechaInicio: dateKey(new Date()),
            fechaFin: dateKey(new Date()),
            estado: 'vencida',
          }
        : {
            id: 'SUB-001',
            tiendaId: STORE_ID,
            planId: fallbackPlan.id,
            fechaInicio: vendor.fechaRegistro,
            fechaFin: vendor.suscripcionFin,
            estado: 'activa',
          };
  const tieneSuscripcionReal = esLista ? apiSubscription !== null : true;
  const profile: PerfilVendedor = apiProfile ?? {
    ...INITIAL_PROFILE,
    nombreCompleto: vendor.nombreCompleto,
    nombreComercial: vendor.nombreComercial,
    email: vendor.email,
    telefono: vendor.telefono,
    identificacionFiscal: vendor.identificacionFiscal,
    direccionNegocio: vendor.direccionNegocio,
    establecimiento: vendor.establecimiento,
    puntoEmision: vendor.puntoEmision,
  };
  const products = apiProducts ?? platform.products.filter((p) => p.tiendaId === STORE_ID);
  // Pedidos y solicitudes aún no vienen del backend: con una cuenta real no se muestran los de
  // ejemplo, para que un vendedor nuevo no vea ventas ajenas como si fueran suyas.
  const esDemo = cuenta === 'demo';
  const orders = esDemo ? platform.orders.filter((o) => o.tiendaId === STORE_ID) : apiOrders ?? [];
  const stories = apiStories ?? platform.stories.filter((s) => s.vendedorId === SELLER_ID);
  const changeRequests = esDemo ? platform.fiscalRequests.filter((r) => r.vendedorId === SELLER_ID) : [];
  const profileRequests = esDemo ? platform.profileRequests.filter((r) => r.vendedorId === SELLER_ID) : [];

  const patchOrder = (id: string, patch: Partial<Pedido>) =>
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch, fechaActualizacion: stamp(new Date()) } : o)));

  /** Ejecuta una acción del vendedor sobre un pedido en el backend y aplica el resultado. */
  const accionPedido = async (
    id: string,
    accion: () => Promise<Pedido>,
    mensaje: string,
  ): Promise<boolean> => {
    try {
      const actualizado = await accion();
      setApiOrders((prev) => prev?.map((o) => (o.id === id ? pedidoParaVista(actualizado) : o)) ?? prev);
      // Cancelar devuelve stock: se refresca el inventario.
      if (actualizado.estadoPedido === 'CANCELADO') {
        setApiProducts((await sellerApi.getProductos()).map(paraVista));
      }
      notify(mensaje);
      return true;
    } catch (err) {
      notify(extractNestErrorMessage(err), 'error');
      return false;
    }
  };

  /* Suma (o resta) las unidades de un pedido al inventario */
  const moveStock = (order: Pedido, sign: 1 | -1) => {
    const updater = (prev: Producto[]) =>
      prev.map((p) => {
        const qty = order.items.filter((i) => i.productoId === p.id).reduce((s, i) => s + i.cantidad, 0);
        return qty && p.stock !== undefined ? withStock(p, p.stock + sign * qty) : p;
      });
    if (apiProducts) setApiProducts((prev) => (prev ? updater(prev) : null));
    else setProducts(updater);
  };

  const value: SellerContextValue = {
    profile,
    plan,
    subscription,
    tieneSuscripcionReal,
    settings,
    // Con la API manda lo guardado en la tienda; en modo de ejemplo, el estado local.
    storeOpen: usarApi() && miTienda ? miTienda.abierta !== false : storeOpen,
    products,
    orders,
    serviceRequests: esDemo ? [] : apiSolicitudes ?? [],
    stories,
    changeRequests,
    profileRequests,
    publicProfile: vendor.catalogId ? platform.publicSeller(vendor.catalogId) : undefined,
    categories: categoriasApi
      ? categoriasApi.map((c) => c.nombre)
      : platform.categories.filter((c) => c.activa).map((c) => c.nombre),
    categoriasDesdeApi: categoriasApi !== null,
    cuenta,
    miTienda,
    categoriasApi: categoriasApi ?? [],

    configurarTienda: async (datos: ConfigurarTiendaPayload) => {
      try {
        const mi = await sellerApi.configurarTienda(datos);
        setMiTienda(mi.tienda);
        setApiPlan(mi.plan ?? null);
        setApiSubscription(mi.suscripcion ? suscripcionParaVista(mi.suscripcion) : null);
        const { perfilRes, productosRes, historiasRes, pedidosRes, solicitudesRes } = await cargarDatosVendedor();
        setApiProfile(perfilRes);
        setApiProducts(productosRes.map(paraVista));
        setApiStories(historiasRes);
        setApiOrders(pedidosParaVista(pedidosRes));
        setApiSolicitudes(solicitudesRes);
        setCuenta('lista');
        window.scrollTo({ top: 0 });
        notify('¡Listo! Tu tienda fue enviada a revisión. Mientras tanto puedes preparar tus productos.');
        return true;
      } catch (err) {
        notify(extractNestErrorMessage(err), 'error');
        return false;
      }
    },

    notify,

    setStoreOpen: async (open) => {
      const mensaje = open
        ? 'Tu tienda está abierta: ya recibes pedidos y solicitudes.'
        : 'Tienda cerrada: no recibirás pedidos ni solicitudes nuevas hasta que la abras.';
      if (usarApi() && miTienda) {
        try {
          const { abierta } = await sellerApi.cambiarApertura(open);
          setMiTienda((t) => (t ? { ...t, abierta } : t));
          notify(mensaje);
        } catch (err) {
          notify(extractNestErrorMessage(err), 'error');
        }
        return;
      }
      setStoreOpenState(open);
      notify(mensaje);
    },

    updateSettings: (patch: Partial<SellerSettings>) => setSettings((s) => ({ ...s, ...patch })),

    confirmOrder: (id, opciones) => {
      const order = orders.find((o) => o.id === id);
      if (!order || order.estadoPedido !== 'PENDIENTE') return undefined;
      if (usarApi()) {
        return accionPedido(
          id,
          () => sellerApi.avanzarPedido(id, 'CONFIRMADO', opciones),
          `Pedido ${order.numeroPedido} aceptado.`,
        );
      }
      const last = Math.max(0, ...orders.map((o) => Number(o.numeroFactura?.split('-')[2]) || 0));
      const numeroFactura = `${profile.establecimiento}-${profile.puntoEmision}-${String(last + 1).padStart(9, '0')}`;
      const prevHist: EventoHistorialPedido[] = order.historialEstados ?? [];
      patchOrder(id, {
        estadoPedido: 'CONFIRMADO',
        numeroFactura,
        historialEstados: [
          ...prevHist,
          {
            estado: 'CONFIRMADO',
            fecha: new Date().toISOString(),
            actor: 'vendedor',
            ...(opciones?.nota ? { nota: opciones.nota } : {}),
          },
        ],
      });
      moveStock(order, -1);
      notify(`Pedido ${order.numeroPedido} aceptado. Factura ${numeroFactura} emitida.`);
      return numeroFactura;
    },

    advanceOrder: (id, opciones) => {
      const order = orders.find((o) => o.id === id);
      const step = order && NEXT_ORDER_STEP[order.estadoPedido];
      if (!order || !step) return false;
      if (usarApi()) {
        return accionPedido(
          id,
          () =>
            sellerApi.avanzarPedido(
              id,
              step.next as 'EN_PREPARACION' | 'LISTO' | 'COMPLETADO',
              opciones,
            ),
          step.next === 'COMPLETADO'
            ? `Pedido ${order.numeroPedido} entregado.`
            : `Pedido ${order.numeroPedido}: ${step.label.toLowerCase()}.`,
        );
      }
      const prevHist: EventoHistorialPedido[] = order.historialEstados ?? [];
      patchOrder(id, {
        estadoPedido: step.next,
        ...(step.next === 'COMPLETADO' ? { estadoPago: 'pagado' as const } : {}),
        historialEstados: [
          ...prevHist,
          {
            estado: step.next,
            fecha: new Date().toISOString(),
            actor: 'vendedor',
            ...(opciones?.nota ? { nota: opciones.nota } : {}),
            ...(opciones?.evidenciaUrl ? { evidenciaUrl: opciones.evidenciaUrl } : {}),
          },
        ],
      });
      notify(
        step.next === 'COMPLETADO'
          ? `Pedido ${order.numeroPedido} entregado.`
          : `Pedido ${order.numeroPedido}: ${step.label.toLowerCase()}.`,
      );
      return true;
    },

    respondServiceRequest: async (id, accion, datos = {}) => {
      const solicitud = apiSolicitudes?.find((s) => s.id === id);
      if (!usarApi() || !solicitud) return false;
      const n = solicitud.numeroSolicitud;
      const llamadas = {
        aceptar: () => sellerApi.aceptarSolicitud(id, datos),
        rechazar: () => sellerApi.rechazarSolicitud(id, datos.motivo ?? ''),
        completar: () => sellerApi.completarSolicitud(id),
        cancelar: () => sellerApi.cancelarSolicitud(id, datos.motivo ?? ''),
      };
      const mensajes = {
        aceptar: `Solicitud ${n} aceptada: el comprador verá tu respuesta.`,
        rechazar: `Solicitud ${n} rechazada.`,
        completar: `Solicitud ${n} completada.`,
        cancelar: `Solicitud ${n} cancelada.`,
      };
      try {
        const actualizada = await llamadas[accion]();
        setApiSolicitudes((prev) => prev?.map((s) => (s.id === id ? actualizada : s)) ?? prev);
        notify(mensajes[accion]);
        return true;
      } catch (err) {
        notify(extractNestErrorMessage(err), 'error');
        return false;
      }
    },

    cancelOrder: (id, motivo) => {
      const order = orders.find((o) => o.id === id);
      if (!order || order.estadoPedido === 'COMPLETADO' || order.estadoPedido === 'CANCELADO') return;
      // Con la API el backend devuelve el stock al inventario.
      if (usarApi()) {
        void accionPedido(id, () => sellerApi.cancelarPedido(id, motivo), `Pedido ${order.numeroPedido} cancelado.`);
        return;
      }
      if (order.numeroFactura) moveStock(order, 1);
      patchOrder(id, { estadoPedido: 'CANCELADO', motivoCancelacion: motivo });
      notify(`Pedido ${order.numeroPedido} cancelado.`);
    },

    saveProduct: async (form, editingId, asDraft) => {
      const fields = fromForm(form);
      // Con la API, la categoría se envía por su ID real; 'cat-general' si no se eligió ninguna.
      // Si es la categoría que el producto ya tenía (aunque el admin la haya desactivado), se conserva su ID.
      const actual = editingId ? products.find((p) => p.id === editingId) : undefined;
      const idCategoria = (nombre?: string) =>
        categoriasApi?.find((c) => c.nombre === nombre)?.id
        ?? (actual && actual.categoriaNombre === nombre ? actual.categoriaId : undefined)
        ?? 'cat-general';
      const estado = asDraft ? 'BORRADOR' : 'PENDIENTE_REVISION';

      if (usarApi()) {
        try {
          if (editingId) {
            const previo = products.find((p) => p.id === editingId);
            const updated = await sellerApi.updateProducto(editingId, {
              nombre: fields.nombre!,
              descripcion: fields.descripcion!,
              precio: fields.precio!,
              tarifaIva: fields.tarifaIva,
              categoriaNombre: fields.categoriaNombre,
              categoriaId: idCategoria(fields.categoriaNombre),
              tipo: fields.tipo!,
              stock: fields.stock,
              unidadMedida: fields.unidadMedida,
              fechaCaducidad: fields.fechaCaducidad,
              condicionesAlmacenamiento: fields.condicionesAlmacenamiento,
              duracionServicio: fields.duracionServicio,
              modalidadServicio: fields.modalidadServicio,
              cuposDiarios: fields.cuposDiarios,
              imagenUrl: fields.imagenUrl,
              borrador: asDraft,
            });
            setApiProducts((prev) =>
              (prev ?? []).map((p) => (p.id === editingId ? paraVista(updated) : p)),
            );
            const estabaEnCatalogo = previo ? ESTADOS_EN_CATALOGO.includes(previo.estado) : false;
            if (updated.estado === 'PENDIENTE_REVISION' && estabaEnCatalogo) {
              notify(
                'Cambiaste datos que revisa la administración (nombre, descripción, foto, categoría, tipo o IVA). El producto vuelve a revisión y no se mostrará hasta que lo aprueben.',
              );
            } else if (updated.estado === 'PENDIENTE_REVISION') {
              notify('Enviado a revisión. Te avisaremos cuando se publique.');
            } else if (updated.estado === 'BORRADOR') {
              notify('Borrador guardado.');
            } else {
              notify('Publicación actualizada.');
            }
            return true;
          } else {
            const created = await sellerApi.createProducto({
              nombre: fields.nombre!,
              descripcion: fields.descripcion!,
              precio: fields.precio!,
              tarifaIva: fields.tarifaIva,
              categoriaNombre: fields.categoriaNombre,
              categoriaId: idCategoria(fields.categoriaNombre),
              tipo: fields.tipo!,
              stock: fields.stock,
              unidadMedida: fields.unidadMedida,
              fechaCaducidad: fields.fechaCaducidad,
              condicionesAlmacenamiento: fields.condicionesAlmacenamiento,
              duracionServicio: fields.duracionServicio,
              modalidadServicio: fields.modalidadServicio,
              cuposDiarios: fields.cuposDiarios,
              imagenUrl: fields.imagenUrl,
              borrador: asDraft,
            });
            setApiProducts((prev) => [paraVista(created), ...(prev ?? [])]);
          }
          notify(asDraft ? 'Borrador guardado.' : 'Enviado a revisión. Te avisaremos cuando se publique.');
          return true;
        } catch (err) {
          notify(extractNestErrorMessage(err), 'error');
          return false;
        }
      }

      if (editingId) {
        setProducts((prev) =>
          prev.map((p) =>
            p.id === editingId
              ? { ...p, ...fields, estado, motivoRechazo: undefined, fechaActualizacion: stamp(new Date()) }
              : p,
          ),
        );
      } else {
        if (products.length >= plan.limiteProductos) {
          notify(`Llegaste al límite de tu plan (${plan.limiteProductos} publicaciones).`, 'error');
          return false;
        }
        const created: Producto = {
          ...(fields as Producto),
          id: nextCode('PROD', platform.products.map((p) => p.id)),
          tiendaId: STORE_ID,
          vendedorId: SELLER_ID,
          estado,
          fechaCreacion: stamp(new Date()),
        };
        setProducts((prev) => [created, ...prev]);
      }

      notify(asDraft ? 'Borrador guardado.' : 'Enviado a revisión. Te avisaremos cuando se publique.');
      return true;
    },

    deleteProduct: async (id) => {
      const target = products.find((p) => p.id === id);
      if (usarApi()) {
        try {
          await sellerApi.deleteProducto(id);
          setApiProducts((prev) => (prev ?? []).filter((p) => p.id !== id));
          if (target) notify(`“${target.nombre}” eliminado.`);
        } catch (err) {
          notify(extractNestErrorMessage(err), 'error');
        }
        return;
      }

      setProducts((prev) => prev.filter((p) => p.id !== id));
      if (target) notify(`“${target.nombre}” eliminado.`);
    },

    togglePublished: async (id) => {
      const target = products.find((p) => p.id === id);
      if (!target) return;
      const pausing = target.estado === 'PUBLICADO' || target.estado === 'AGOTADO';

      if (usarApi() && apiProducts) {
        try {
          const updated = await sellerApi.pausarProducto(id, pausing);
          setApiProducts((prev) => (prev ?? []).map((p) => (p.id === id ? paraVista(updated) : p)));
          notify(
            pausing
              ? `“${target.nombre}” pausado: ya no se muestra a los compradores.`
              : `“${target.nombre}” visible de nuevo.`,
          );
        } catch (err) {
          notify(extractNestErrorMessage(err), 'error');
        }
        return;
      }

      const updater = (prev: Producto[]) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          if (pausing) return { ...p, estado: 'DESACTIVADO' as const };
          return p.stock === 0 ? { ...p, estado: 'AGOTADO' as const } : { ...p, estado: 'PUBLICADO' as const };
        });
      if (apiProducts) setApiProducts((prev) => (prev ? updater(prev) : null));
      else setProducts(updater);
      notify(pausing ? `“${target.nombre}” pausado: ya no se muestra a los compradores.` : `“${target.nombre}” visible de nuevo.`);
    },

    adjustStock: async (id, delta) => {
      const target = products.find((p) => p.id === id);
      if (!target || target.stock === undefined) return;
      const nextStock = Math.max(0, target.stock + delta);

      if (usarApi()) {
        try {
          const updated = await sellerApi.updateProducto(id, { stock: nextStock });
          setApiProducts((prev) => (prev ?? []).map((p) => (p.id === id ? updated : p)));
        } catch (err) {
          notify(extractNestErrorMessage(err), 'error');
        }
        return;
      }

      setProducts((prev) => prev.map((p) => (p.id === id && p.stock !== undefined ? withStock(p, p.stock + delta) : p)));
    },

    addStory: async (productId, historia, mediaUrl) => {
      if (usarApi()) {
        try {
          const created = await sellerApi.createHistoria({
            productoId: productId,
            historiaPropuesta: historia,
            mediaUrl,
          });
          setApiStories((prev) => [created, ...(prev ?? [])]);
          notify('Historia enviada a revisión del administrador.');
        } catch (err) {
          notify(extractNestErrorMessage(err), 'error');
        }
        return;
      }

      const product = products.find((p) => p.id === productId);
      const created: SolicitudHistoriaProducto = {
        id: `HIS-${Date.now()}`,
        codigoHistoria: nextCode('HIS', platform.stories.map((s) => s.codigoHistoria)),
        productoId: productId,
        nombreProducto: product?.nombre ?? 'Producto',
        vendedorId: SELLER_ID,
        historiaPropuesta: historia.trim(),
        mediaUrl: mediaUrl.trim(),
        estado: 'EN_REVISION',
        fechaCreacion: stamp(new Date()),
      };
      setStories((prev) => [created, ...prev]);
      notify('Historia enviada a revisión del administrador.');
    },

    updateStory: async (storyId, historia, mediaUrl) => {
      const target = stories.find((s) => s.id === storyId);
      if (!target) return false;
      if (target.estado !== 'RECHAZADA') {
        notify('Solo puedes editar historias que hayan sido rechazadas.', 'error');
        return false;
      }

      if (usarApi()) {
        try {
          const updated = await sellerApi.updateHistoria(storyId, {
            historiaPropuesta: historia,
            mediaUrl,
          });
          setApiStories((prev) => (prev ?? []).map((s) => (s.id === storyId ? updated : s)));
          notify('Historia corregida y reenviada a revisión.');
          return true;
        } catch (err) {
          notify(extractNestErrorMessage(err), 'error');
          return false;
        }
      }

      setStories((prev) =>
        prev.map((s) =>
          s.id === storyId
            ? {
                ...s,
                historiaPropuesta: historia.trim(),
                mediaUrl: mediaUrl.trim(),
                estado: 'EN_REVISION',
              }
            : s,
        ),
      );
      notify('Historia corregida y reenviada a revisión.');
      return true;
    },

    addChangeRequest: async (campo: ChangeField, nuevoValor, justificacion) => {
      if (usarApi()) {
        try {
          const created = await sellerApi.solicitarCambioPerfil({
            campoAModificar: campo,
            nuevoValor,
            justificacion,
          });
          setFiscalRequests((prev) => [created, ...prev]);
          notify('Solicitud enviada. El administrador revisará el cambio.');
        } catch (err) {
          notify(extractNestErrorMessage(err), 'error');
        }
        return;
      }

      const current: Record<ChangeField, string> = {
        telefono: profile.telefono,
        email: profile.email,
        identificacionFiscal: profile.identificacionFiscal,
        direccionNegocio: profile.direccionNegocio,
        nombreComercial: profile.nombreComercial ?? 'No registrado',
      };
      const created: SolicitudActualizacionPerfil = {
        id: nextCode('REQ', platform.fiscalRequests.map((r) => r.id)),
        vendedorId: SELLER_ID,
        campoAModificar: campo,
        valorActual: current[campo],
        nuevoValor: nuevoValor.trim(),
        justificacion: justificacion.trim(),
        estado: 'PENDIENTE',
        fechaCreacion: stamp(new Date()),
      };
      setFiscalRequests((prev) => [created, ...prev]);
      platform.addLog(`${vendor.nombreComercial} solicitó cambiar su ${campo === 'identificacionFiscal' ? 'RUC' : campo}.`, 'warn');
      notify('Solicitud enviada. El administrador revisará el cambio.');
    },

    addProfileRequest: (cambios: PublicProfileChanges, justificacion: string) => {
      const created: ProfileRequest = {
        id: nextCode('PUB', platform.profileRequests.map((r) => r.id)),
        vendedorId: SELLER_ID,
        cambios,
        justificacion: justificacion.trim(),
        estado: 'PENDIENTE',
        fechaCreacion: stamp(new Date()),
      };
      setProfileRequests((prev) => [created, ...prev]);
      platform.addLog(`${vendor.nombreComercial} solicitó cambios en su perfil público.`, 'warn');
      notify('Solicitud enviada. Cuando el administrador la apruebe, los compradores verán tu nuevo perfil.');
    },
  };

  return <SellerContext.Provider value={value}>{children}</SellerContext.Provider>;
};