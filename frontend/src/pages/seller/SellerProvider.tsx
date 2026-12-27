import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  PerfilVendedor,
  Pedido,
  PlanSuscripcion,
  Producto,
  SolicitudHistoriaProducto,
  SolicitudServicio,
  SuscripcionVendedor,
  Tienda,
  SolicitudActualizacionPerfil,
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
  FacturaSri,
} from './services/sellerApi';
import { extractNestErrorMessage } from '../utils/nestError';
import { useAuth } from '../../context/AuthContext';
import { useLocation } from 'react-router-dom';

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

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
    condicionesAlmacenamiento: perishable
      ? f.condicionesAlmacenamiento.trim() || undefined
      : undefined,
    duracionServicio: physical ? undefined : f.duracionServicio.trim() || undefined,
    modalidadServicio: physical ? undefined : f.modalidadServicio,
    cuposDiarios: physical ? undefined : f.cuposDiarios,
  };
};

/**
 * - El backend guarda la pausa aparte del estado (un producto pausado sigue aprobado).
 * - La vista del vendedor muestra los pausados como DESACTIVADO, que es su filtro "Pausados".
 */
const paraVista = (p: Producto): Producto => (p.pausado ? { ...p, estado: 'DESACTIVADO' } : p);

const ESTADOS_EN_CATALOGO: Producto['estado'][] = ['PUBLICADO', 'AGOTADO', 'DESACTIVADO'];

/** El panel trabaja con fechas locales "AAAA-MM-DD HH:MM"; el backend envía ISO en UTC. */
const pedidoParaVista = (p: Pedido): Pedido => ({
  ...p,
  fechaCreacion: stamp(new Date(p.fechaCreacion)),
});
const pedidosParaVista = (lista: Pedido[]) => lista.map(pedidoParaVista);

const solicitudCambioParaVista = (
  s: SolicitudActualizacionPerfil,
): SolicitudActualizacionPerfil => ({
  ...s,
  fechaCreacion: stamp(new Date(s.fechaCreacion)),
});

const historiaParaVista = (
  h: SolicitudHistoriaProducto,
): SolicitudHistoriaProducto => ({
  ...h,
  fechaCreacion: stamp(new Date(h.fechaCreacion)),
});

const suscripcionParaVista = (s: SuscripcionVendedor): SuscripcionVendedor => ({
  ...s,
  fechaInicio: dateKey(new Date(s.fechaInicio)),
  fechaFin: dateKey(new Date(s.fechaFin)),
});

export const SellerProvider = ({ children }: { children: ReactNode }) => {
  const platform = usePlatform();
  const { notify, setProfileRequests } = platform;

  const { token, usuario } = useAuth();
  const tokenVendedor = usuario?.rol === 'vendedor' ? token : null;
  const enPanel = useLocation().pathname.startsWith('/vendedor');

  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [cuenta, setCuenta] = useState<EstadoCuentaVendedor>('cargando');
  const [miTienda, setMiTienda] = useState<Tienda | null>(null);
  const [apiProfile, setApiProfile] = useState<PerfilVendedor | null>(null);
  const [apiProducts, setApiProducts] = useState<Producto[] | null>(null);
  const [apiStories, setApiStories] = useState<SolicitudHistoriaProducto[] | null>(null);
  const [apiPlan, setApiPlan] = useState<PlanSuscripcion | null>(null);
  const [apiSubscription, setApiSubscription] = useState<SuscripcionVendedor | null>(null);
  const [categoriasApi, setCategoriasApi] = useState<CategoriaApi[] | null>(null);
  const [apiOrders, setApiOrders] = useState<Pedido[] | null>(null);
  const [apiSolicitudes, setApiSolicitudes] = useState<SolicitudServicio[] | null>(null);
  const [apiFacturas, setApiFacturas] = useState<FacturaSri[] | null>(null);
  const [apiChangeRequests, setApiChangeRequests] = useState<SolicitudActualizacionPerfil[]>([]);

  const cargarDatosVendedor = useCallback(async () => {
    const [perfilRes, productosRes, historiasRes, pedidosRes, solicitudesRes, facturasRes] =
      await Promise.all([
        sellerApi.getPerfil(),
        sellerApi.getProductos(),
        sellerApi.getHistorias(),
        sellerApi.getPedidos(),
        sellerApi.getSolicitudes(),
        sellerApi.getFacturasSri(),
      ]);
    return { perfilRes, productosRes, historiasRes, pedidosRes, solicitudesRes, facturasRes };
  }, []);

  const notifyRef = useRef(notify);
  useEffect(() => {
    notifyRef.current = notify;
  });

  // Al cerrar sesión o cambiar de cuenta se descartan los datos de la anterior
  const [tokenPrevio, setTokenPrevio] = useState(tokenVendedor);
  if (tokenPrevio !== tokenVendedor) {
    setTokenPrevio(tokenVendedor);
    setCuenta('cargando');
    setApiProfile(null);
    setApiProducts(null);
    setApiStories(null);
    setMiTienda(null);
    setApiPlan(null);
    setApiSubscription(null);
    setCategoriasApi(null);
    setApiOrders(null);
    setApiSolicitudes(null);
    setApiFacturas(null);
    setApiChangeRequests([]);
  }

  // Pedidos y solicitudes nuevos: se consultan cada 30 s mientras el vendedor está en su panel.
  useEffect(() => {
    if (!tokenVendedor || !enPanel || cuenta !== 'lista') return;
    const intervalo = setInterval(() => {
      sellerApi.getPedidos().then((l) => setApiOrders(pedidosParaVista(l))).catch(() => {});
      sellerApi.getSolicitudes().then(setApiSolicitudes).catch(() => {});
    }, 30_000);
    return () => clearInterval(intervalo);
  }, [tokenVendedor, enPanel, cuenta]);

  // Carga inicial desde el backend al entrar al panel con una sesión de vendedor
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
      const { perfilRes, productosRes, historiasRes, pedidosRes, solicitudesRes, facturasRes } =
        await cargarDatosVendedor();
      if (cancelled) return;
      setApiProfile(perfilRes.perfil);
      setApiChangeRequests((perfilRes.solicitudes ?? []).map(solicitudCambioParaVista));
      setApiProducts(productosRes.map(paraVista));
      setApiStories(historiasRes.map(historiaParaVista));
      setApiOrders(pedidosParaVista(pedidosRes));
      setApiSolicitudes(solicitudesRes);
      setApiFacturas(facturasRes);
      setCuenta('lista');
    } catch (err) {
      if (cancelled) return;
      notifyRef.current(extractNestErrorMessage(err), 'error');
    }
  })();

  return () => {
    cancelled = true;
  };
}, [tokenVendedor, enPanel, cargarDatosVendedor]);

  const plan: PlanSuscripcion = apiPlan ?? platform.plans[0];
  const subscription: SuscripcionVendedor = apiSubscription ?? {
    id: 'sin-suscripcion',
    tiendaId: miTienda?.id ?? '',
    planId: plan.id,
    fechaInicio: dateKey(new Date()),
    fechaFin: dateKey(new Date()),
    estado: 'vencida',
  };
  const profile: PerfilVendedor = apiProfile ?? INITIAL_PROFILE;
  const products = apiProducts ?? [];
  const orders = apiOrders ?? [];
  const stories = apiStories ?? [];

  /** Ejecuta una acción del vendedor sobre un pedido en el backend y aplica el resultado. */
  const accionPedido = async (
    id: string,
    accion: () => Promise<Pedido>,
    mensaje: string,
  ): Promise<boolean> => {
    try {
      const actualizado = await accion();
      setApiOrders(
        (prev) => prev?.map((o) => (o.id === id ? pedidoParaVista(actualizado) : o)) ?? prev,
      );
      if (actualizado.estadoPedido === 'CANCELADO') {
        setApiProducts((await sellerApi.getProductos()).map(paraVista));
      }
      if (actualizado.estadoPedido === 'CONFIRMADO' || actualizado.estadoPedido === 'CANCELADO') {
        sellerApi.getFacturasSri().then(setApiFacturas).catch(() => {});
      }
      notify(mensaje);
      return true;
    } catch (err) {
      notify(extractNestErrorMessage(err), 'error');
      return false;
    }
  };

  const value: SellerContextValue = {
    profile,
    plan,
    subscription,
    tieneSuscripcionReal: apiSubscription !== null,
    settings,
    storeOpen: miTienda ? miTienda.abierta !== false : true,
    products,
    orders,
    facturas: apiFacturas ?? [],
    serviceRequests: apiSolicitudes ?? [],
    stories,
    changeRequests: apiChangeRequests,
    profileRequests: [],
    publicProfile: undefined,
    categories: categoriasApi ? categoriasApi.map((c) => c.nombre) : [],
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
    const { perfilRes, productosRes, historiasRes, pedidosRes, solicitudesRes, facturasRes } =
      await cargarDatosVendedor();
    setApiProfile(perfilRes.perfil);
    setApiChangeRequests((perfilRes.solicitudes ?? []).map(solicitudCambioParaVista));
    setApiProducts(productosRes.map(paraVista));
    setApiStories(historiasRes.map(historiaParaVista));
    setApiOrders(pedidosParaVista(pedidosRes));
    setApiSolicitudes(solicitudesRes);
    setApiFacturas(facturasRes);
    setCuenta('lista');
    window.scrollTo({ top: 0 });
    notify(
      '¡Listo! Tu tienda fue enviada a revisión. Mientras tanto puedes preparar tus productos.',
    );
    return true;
  } catch (err) {
    notify(extractNestErrorMessage(err), 'error');
    return false;
  }
},

    notify,

    setStoreOpen: async (open) => {
      if (!miTienda) return;
      const mensaje = open
        ? 'Tu tienda está abierta: ya recibes pedidos y solicitudes.'
        : 'Tienda cerrada: no recibirás pedidos ni solicitudes nuevas hasta que la abras.';
      try {
        const { abierta } = await sellerApi.cambiarApertura(open);
        setMiTienda((t) => (t ? { ...t, abierta } : t));
        notify(mensaje);
      } catch (err) {
        notify(extractNestErrorMessage(err), 'error');
      }
    },

    updateSettings: (patch: Partial<SellerSettings>) => setSettings((s) => ({ ...s, ...patch })),

    confirmOrder: (id, opciones) => {
      const order = orders.find((o) => o.id === id);
      if (!order || order.estadoPedido !== 'PENDIENTE') return undefined;
      return accionPedido(
        id,
        () => sellerApi.avanzarPedido(id, 'CONFIRMADO', opciones),
        `Pedido ${order.numeroPedido} aceptado.`,
      );
    },

    advanceOrder: (id, opciones) => {
      const order = orders.find((o) => o.id === id);
      const step = order && NEXT_ORDER_STEP[order.estadoPedido];
      if (!order || !step) return false;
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
    },

    respondServiceRequest: async (id, accion, datos = {}) => {
      const solicitud = apiSolicitudes?.find((s) => s.id === id);
      if (!solicitud) return false;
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
      void accionPedido(
        id,
        () => sellerApi.cancelarPedido(id, motivo),
        `Pedido ${order.numeroPedido} cancelado.`,
      );
    },

    saveProduct: async (form, editingId, asDraft) => {
      const fields = fromForm(form);
      const actual = editingId ? products.find((p) => p.id === editingId) : undefined;
      const idCategoria = (nombre?: string) =>
        categoriasApi?.find((c) => c.nombre === nombre)?.id ??
        (actual && actual.categoriaNombre === nombre ? actual.categoriaId : undefined) ??
        'cat-general';

      try {
        if (editingId) {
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
          const estabaEnCatalogo = actual ? ESTADOS_EN_CATALOGO.includes(actual.estado) : false;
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
        }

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
        notify(
          asDraft ? 'Borrador guardado.' : 'Enviado a revisión. Te avisaremos cuando se publique.',
        );
        return true;
      } catch (err) {
        notify(extractNestErrorMessage(err), 'error');
        return false;
      }
    },

    deleteProduct: async (id) => {
      const target = products.find((p) => p.id === id);
      try {
        await sellerApi.deleteProducto(id);
        setApiProducts((prev) => (prev ?? []).filter((p) => p.id !== id));
        if (target) notify(`“${target.nombre}” eliminado.`);
      } catch (err) {
        notify(extractNestErrorMessage(err), 'error');
      }
    },

    togglePublished: async (id) => {
      const target = products.find((p) => p.id === id);
      if (!target) return;
      const pausing = target.estado === 'PUBLICADO' || target.estado === 'AGOTADO';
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
    },

    adjustStock: async (id, delta) => {
      const target = products.find((p) => p.id === id);
      if (!target || target.stock === undefined) return;
      const nextStock = Math.max(0, target.stock + delta);
      try {
        const updated = await sellerApi.updateProducto(id, { stock: nextStock });
        setApiProducts((prev) => (prev ?? []).map((p) => (p.id === id ? paraVista(updated) : p)));
      } catch (err) {
        notify(extractNestErrorMessage(err), 'error');
      }
    },

    addStory: async (productId, historia, mediaUrl) => {
      try {
        const created = await sellerApi.createHistoria({
          productoId: productId,
          historiaPropuesta: historia,
          mediaUrl,
        });
        setApiStories((prev) => [historiaParaVista(created), ...(prev ?? [])]);
        notify('Historia enviada a revisión del administrador.');
      } catch (err) {
        notify(extractNestErrorMessage(err), 'error');
      }
    },

    updateStory: async (storyId, historia, mediaUrl) => {
      const target = stories.find((s) => s.id === storyId);
      if (!target) return false;
      if (target.estado !== 'RECHAZADA') {
        notify('Solo puedes editar historias que hayan sido rechazadas.', 'error');
        return false;
      }
      try {
        const updated = await sellerApi.updateHistoria(storyId, {
          historiaPropuesta: historia,
          mediaUrl,
        });
        setApiStories((prev) =>
  (prev ?? []).map((s) => (s.id === storyId ? historiaParaVista(updated) : s)),
);
        notify('Historia corregida y reenviada a revisión.');
        return true;
      } catch (err) {
        notify(extractNestErrorMessage(err), 'error');
        return false;
      }
    },

    addChangeRequest: async (campo: ChangeField, nuevoValor, justificacion) => {
      try {
        const created = await sellerApi.solicitarCambioPerfil({
          campoAModificar: campo,
          nuevoValor,
          justificacion,
        });
        setApiChangeRequests((prev) => [solicitudCambioParaVista(created), ...prev]);
        notify('Solicitud enviada. El administrador revisará el cambio.');
      } catch (err) {
        notify(extractNestErrorMessage(err), 'error');
      }
    },

    addProfileRequest: (cambios: PublicProfileChanges, justificacion: string) => {
      const created: ProfileRequest = {
        id: `PUB-${Date.now()}`,
        vendedorId: miTienda?.id ?? '',
        cambios,
        justificacion: justificacion.trim(),
        estado: 'PENDIENTE',
        fechaCreacion: stamp(new Date()),
      };
      setProfileRequests((prev) => [created, ...prev]);
      notify(
        'Solicitud enviada. Cuando el administrador la apruebe, los compradores verán tu nuevo perfil.',
      );
    },

    refrescarFacturas: async () => {
      try {
        const lista = await sellerApi.getFacturasSri();
        setApiFacturas(lista);
      } catch {
        // Silencioso: no interrumpe el panel
      }
    },

    refrescarPedidos: async () => {
      try {
        const lista = await sellerApi.getPedidos();
        setApiOrders(pedidosParaVista(lista));
      } catch {
        // Silencioso: no interrumpe el panel
      }
    },

    refrescarProductos: async () => {
      try {
        const lista = await sellerApi.getProductos();
        setApiProducts(lista.map(paraVista));
      } catch {
        // Silencioso: no interrumpe el panel
      }
    },
  };

  return <SellerContext.Provider value={value}>{children}</SellerContext.Provider>;
};