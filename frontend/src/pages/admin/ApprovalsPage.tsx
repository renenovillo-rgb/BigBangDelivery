import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, ClipboardCheck, Package, RefreshCw, Store, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  adminService,
  type AdminProducto,
  type AdminSolicitudPerfil,
  type AdminTienda,
} from '../../services/admin.service';
import type { SolicitudHistoriaProducto } from '../../types';
import { useAdminOutletContext } from './components/context';
import { isPendingStory } from './components/labels';
import { Avatar, ProductReviewCard, ReviewActions, StoryReviewCard } from './components/parts';
import {
  Button,
  Card,
  Chip,
  ConfirmModal,
  EmptyState,
  FeedbackBanner,
  LinkButton,
  LoadingState,
  PageHeading,
  Pill,
} from './components/ui';
import {
  avisoCatalogo,
  extractErrorMessage,
  normalizeEstado,
  prettyStamp,
} from './components/utils';

  const CAMPOS_LABEL: Record<string, string> = {
    telefono: 'Teléfono',
    email: 'Correo electrónico',
    identificacionFiscal: 'Identificación fiscal (RUC/Cédula)',
    direccionNegocio: 'Dirección del negocio',
    nombreComercial: 'Nombre comercial',
  };

type Tab = 'productos' | 'tiendas' | 'historias' | 'perfiles';
type VistaProductos = 'revision' | 'publicados';

interface TabConfig {
  id: Tab;
  label: string;
  icon: LucideIcon;
  empty: string;
  soon?: boolean;
}

const TABS: TabConfig[] = [
  {
    id: 'productos',
    label: 'Productos en revisión',
    icon: Package,
    empty: 'No hay productos esperando revisión en este momento.',
  },
  {
    id: 'tiendas',
    label: 'Tiendas pendientes',
    icon: Store,
    empty: 'No hay tiendas esperando aprobación en este momento.',
  },
  {
    id: 'historias',
    label: 'Historias en revisión',
    icon: BookOpen,
    empty: 'No hay historias esperando moderación en este momento.',
  },
  {
    id: 'perfiles',
    label: 'Cambios fiscales y perfil',
    icon: UserRound,
    empty: 'No hay solicitudes de cambio fiscal o de perfil pendientes.',
  },
];

export const ApprovalsPage = () => {
  const { refreshPendingCount } = useAdminOutletContext();
  const [params, setParams] = useSearchParams();
  const [tiendas, setTiendas] = useState<AdminTienda[]>([]);
  const [historias, setHistorias] = useState<SolicitudHistoriaProducto[]>([]);
  const [productosEnRevision, setProductosEnRevision] = useState<AdminProducto[]>([]);
  const [productosPublicados, setProductosPublicados] = useState<AdminProducto[] | null>(null);
  const [aRetirar, setARetirar] = useState<AdminProducto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null,
  );

  const [solicitudesPerfil, setSolicitudesPerfil] = useState<AdminSolicitudPerfil[]>([]);

  const reloadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const [tiendasData, historiasData, productosData, perfilesData] = await Promise.all([
        adminService.getTiendas(),
        adminService.getHistorias(),
        adminService.getProductosModeracion('PENDIENTE_REVISION'),
        adminService.getSolicitudesPerfil(),
      ]);
      setTiendas(tiendasData);
      setHistorias(historiasData);
      setProductosEnRevision(productosData);
      setSolicitudesPerfil(perfilesData);
      setProductosPublicados(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo cargar la bandeja de aprobaciones.'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const [tiendasData, historiasData, productosData, perfilesData] = await Promise.all([
          adminService.getTiendas(),
          adminService.getHistorias(),
          adminService.getProductosModeracion('PENDIENTE_REVISION'),
          adminService.getSolicitudesPerfil(),
        ]);
        if (cancelled) return;
        setTiendas(tiendasData);
        setHistorias(historiasData);
        setProductosEnRevision(productosData);
        setSolicitudesPerfil(perfilesData);
      } catch (err) {
        if (!cancelled) {
          setFeedback({
            type: 'error',
            message: extractErrorMessage(err, 'No se pudo cargar la bandeja de aprobaciones.'),
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const pendingStores = useMemo(
    () => tiendas.filter((tienda) => normalizeEstado(tienda.estado) === 'pendiente'),
    [tiendas],
  );

  const pendingStories = useMemo(
    () => historias.filter((historia) => isPendingStory(historia.estado)),
    [historias],
  );

  const pendingProfileRequests = useMemo(
    () => solicitudesPerfil.filter((s) => s.estado === 'PENDIENTE'),
    [solicitudesPerfil],
  );

  const storeByVendorId = useMemo(
    () => new Map(tiendas.map((tienda) => [tienda.vendedorId, tienda])),
    [tiendas],
  );

  const counts: Record<Tab, number> = {
    productos: productosEnRevision.length,
    tiendas: pendingStores.length,
    historias: pendingStories.length,
    perfiles: pendingProfileRequests.length,
  };

  const handleProfileRequestDecision = async (
    solicitud: AdminSolicitudPerfil,
    estado: 'APROBADA' | 'RECHAZADA',
    respuestaAdmin?: string,
  ) => {
    setBusyId(solicitud.id);
    setFeedback(null);
    try {
      const updated = await adminService.moderarSolicitudPerfil(
        solicitud.id,
        estado,
        respuestaAdmin,
      );
      setSolicitudesPerfil((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setFeedback({
        type: 'success',
        message:
          estado === 'APROBADA'
            ? 'La solicitud de cambio fue aprobada y el perfil del vendedor fue actualizado.'
            : 'La solicitud de cambio fue rechazada. El vendedor verá el motivo.',
      });
      await refreshPendingCount();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo moderar la solicitud de perfil.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const requested = params.get('tab') as Tab | null;
  const tab: Tab = TABS.some((item) => item.id === requested)
    ? (requested as Tab)
    : productosEnRevision.length > 0
      ? 'productos'
      : pendingStores.length > 0
        ? 'tiendas'
        : pendingStories.length > 0
          ? 'historias'
          : 'productos';
  const vista: VistaProductos = params.get('vista') === 'publicados' ? 'publicados' : 'revision';

  // Los publicados solo se cargan cuando el admin abre esa vista (para retirar productos).
  useEffect(() => {
    if (tab !== 'productos' || vista !== 'publicados' || productosPublicados !== null) return;
    let cancelled = false;
    adminService
      .getProductosModeracion('PUBLICADO')
      .then((data) => {
        if (!cancelled) setProductosPublicados(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setProductosPublicados([]);
          setFeedback({
            type: 'error',
            message: extractErrorMessage(err, 'No se pudieron cargar los productos publicados.'),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tab, vista, productosPublicados]);

  const currentTab = TABS.find((item) => item.id === tab) ?? TABS[0];

  const handleStoreDecision = async (
    tienda: AdminTienda,
    estado: 'aprobado' | 'suspendido',
    motivo?: string,
  ) => {
    setBusyId(tienda.id);
    setFeedback(null);
    try {
      const { productosPublicados } = await adminService.updateEstadoTienda(
        tienda.id,
        estado,
        motivo,
      );
      setTiendas((prev) =>
        prev.map((item) => (item.id === tienda.id ? { ...item, estado } : item)),
      );
      const aviso = avisoCatalogo(productosPublicados, estado === 'aprobado');
      setFeedback({
        type: 'success',
        message:
          estado === 'aprobado'
            ? `La tienda “${tienda.nombreComercial}” fue aprobada.${aviso}`
            : `La tienda “${tienda.nombreComercial}” fue rechazada y marcada como suspendida.${aviso}`,
      });
      await refreshPendingCount();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo actualizar el estado de la tienda.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleStoryDecision = async (
    story: SolicitudHistoriaProducto,
    estado: 'PUBLICADA' | 'RECHAZADA',
    observaciones?: string,
  ) => {
    setBusyId(story.id);
    setFeedback(null);
    try {
      const updated = await adminService.moderarHistoria(story.id, estado, observaciones);
      setHistorias((prev) => prev.map((item) => (item.id === story.id ? updated : item)));
      setFeedback({
        type: 'success',
        message:
          estado === 'PUBLICADA'
            ? `La historia ${story.codigoHistoria} fue publicada.`
            : `La historia ${story.codigoHistoria} fue rechazada.`,
      });
      await refreshPendingCount();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo moderar la historia seleccionada.'),
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleProductDecision = async (
    producto: AdminProducto,
    decision: 'APROBAR' | 'RECHAZAR',
    motivo?: string,
  ) => {
    setBusyId(producto.id);
    setFeedback(null);
    try {
      await adminService.moderarProducto(producto.id, decision, motivo);
      const retirado = decision === 'RECHAZAR' && producto.estado !== 'PENDIENTE_REVISION';
      setProductosEnRevision((prev) => prev.filter((item) => item.id !== producto.id));
      // La lista de publicados se vuelve a pedir la próxima vez que se abra.
      setProductosPublicados((prev) =>
        retirado && prev ? prev.filter((item) => item.id !== producto.id) : null,
      );
      setFeedback({
        type: 'success',
        message:
          decision === 'APROBAR'
            ? normalizeEstado(producto.tienda?.estado) === 'aprobado'
              ? `“${producto.nombre}” fue aprobado y ya se muestra en el catálogo.`
              : `“${producto.nombre}” fue aprobado. Se mostrará en el catálogo cuando la tienda esté aprobada.`
            : retirado
              ? `“${producto.nombre}” fue retirado del catálogo. El vendedor verá el motivo.`
              : `“${producto.nombre}” fue rechazado. El vendedor verá el motivo para corregirlo.`,
      });
      await refreshPendingCount();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo moderar el producto.'),
      });
    } finally {
      setBusyId(null);
      setARetirar(null);
    }
  };

  if (loading) {
    return <LoadingState label="Cargando aprobaciones pendientes…" />;
  }

  const listaProductos = vista === 'publicados' ? productosPublicados ?? [] : productosEnRevision;

  return (
    <div className="space-y-5">
      <PageHeading
        title="Aprobaciones"
        subtitle="Revisa los productos, las tiendas nuevas y las historias antes de su publicación."
        action={
          <Button variant="secondary" size="sm" onClick={() => void reloadQueue()}>
            <RefreshCw className="h-4 w-4" /> Actualizar
          </Button>
        }
      />

      {feedback && (
        <FeedbackBanner
          type={feedback.type}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
        {TABS.map((item) => (
          <Chip
            key={item.id}
            active={tab === item.id}
            onClick={() => setParams({ tab: item.id })}
            count={item.soon ? undefined : counts[item.id]}
          >
            <item.icon className="h-4 w-4" />
            <span>{item.label}</span>
            {item.soon && (
              <span className="rounded-full bg-[#F8EBC2] px-2 py-0.5 text-[10px] font-bold text-[#8A6D12]">
                Próximamente
              </span>
            )}
          </Chip>
        ))}
      </div>

      <div className="space-y-3">
        {tab === 'productos' && (
          <div className="flex gap-2">
            <Chip
              active={vista === 'revision'}
              onClick={() => setParams({ tab: 'productos' })}
              count={productosEnRevision.length}
            >
              En revisión
            </Chip>
            <Chip
              active={vista === 'publicados'}
              onClick={() => setParams({ tab: 'productos', vista: 'publicados' })}
            >
              Publicados
            </Chip>
          </div>
        )}

        {tab === 'productos' && vista === 'publicados' && productosPublicados === null && (
          <LoadingState label="Cargando productos publicados…" />
        )}

        {tab === 'productos' &&
          listaProductos.map((producto) => (
            <ProductReviewCard
              key={producto.id}
              producto={producto}
              busy={busyId === producto.id}
              onApprove={(selected) => handleProductDecision(selected, 'APROBAR')}
              onReject={(selected, reason) => handleProductDecision(selected, 'RECHAZAR', reason)}
              onRetire={setARetirar}
            />
          ))}

        {tab === 'productos' &&
          vista === 'publicados' &&
          productosPublicados !== null &&
          productosPublicados.length === 0 && (
            <EmptyState
              icon={Package}
              title="Sin productos publicados"
              text="Aún no hay productos aprobados en el catálogo."
            />
          )}

        {tab === 'tiendas' &&
          pendingStores.map((tienda) => {
            const responsable = tienda.vendedor
              ? `${tienda.vendedor.nombres} ${tienda.vendedor.apellidos}`.trim()
              : tienda.emailComercial;

            return (
              <Card key={tienda.id} className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={tienda.nombreComercial} />
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#2F3A2F]">{tienda.nombreComercial}</p>
                      <p className="text-xs text-[#2F3A2F]/55">
                        {responsable} · registrada el {prettyStamp(tienda.fechaCreacion)}
                      </p>
                    </div>
                  </div>
                  <Pill tone="amber">Pendiente</Pill>
                </div>

                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
                      RUC
                    </dt>
                    <dd className="font-mono text-[#2F3A2F]">{tienda.ruc || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
                      Categoría
                    </dt>
                    <dd className="text-[#2F3A2F]">{tienda.categoriaPrincipal || 'General'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
                      Dirección
                    </dt>
                    <dd className="text-[#2F3A2F]">{tienda.direccion || '—'}</dd>
                  </div>
                </dl>

                {tienda.descripcion && (
                  <p className="mt-3 rounded-2xl bg-[#F7F5EC] p-3 text-xs leading-relaxed text-[#2F3A2F]/75">
                    {tienda.descripcion}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#2F3A2F]/10 pt-3">
                  <LinkButton to={`/admin/stores/${tienda.id}`} variant="ghost">
                    Ver detalle
                  </LinkButton>
                  <ReviewActions
                    busy={busyId === tienda.id}
                    approveLabel="Aprobar tienda"
                    approveTitle={`Aprobar “${tienda.nombreComercial}”`}
                    approveSubtitle="La tienda pasará a estado aprobado y podrá operar en la plataforma."
                    rejectLabel="Rechazar"
                    onApprove={() => handleStoreDecision(tienda, 'aprobado')}
                    onReject={(reason) => handleStoreDecision(tienda, 'suspendido', reason)}
                    reasonTitle={`Rechazar a “${tienda.nombreComercial}”`}
                    reasonSubtitle="La tienda pasará a estado suspendido. El motivo queda en la bitácora."
                    reasonHint="Ej: el RUC no coincide con la actividad comercial registrada."
                  />
                </div>
              </Card>
            );
          })}

        {tab === 'historias' &&
          pendingStories.map((story) => {
            const store = storeByVendorId.get(story.vendedorId);
            return (
              <StoryReviewCard
                key={story.id}
                story={story}
                storeId={store?.id}
                storeName={store?.nombreComercial}
                busy={busyId === story.id}
                onApprove={(selected) => handleStoryDecision(selected, 'PUBLICADA')}
                onReject={(selected, reason) =>
                  handleStoryDecision(selected, 'RECHAZADA', reason)
                }
              />
            );
          })}

        {tab === 'perfiles' &&
  pendingProfileRequests.map((solicitud) => {
    const store = storeByVendorId.get(solicitud.vendedorId);
    const nombreTienda =
      store?.nombreComercial || solicitud.vendedor?.nombreComercial || 'Vendedor';
    const campoLabel =
      CAMPOS_LABEL[solicitud.campoAModificar] || solicitud.campoAModificar;

    return (
      <Card key={solicitud.id} className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={nombreTienda} />
            <div className="min-w-0">
              <p className="truncate font-bold text-[#2F3A2F]">{nombreTienda}</p>
              <p className="text-xs text-[#2F3A2F]/55">
                {campoLabel} · enviada el {prettyStamp(solicitud.fechaCreacion)}
              </p>
            </div>
          </div>
          <Pill tone="amber">Pendiente</Pill>
        </div>

        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
              Valor actual
            </dt>
            <dd className="text-[#2F3A2F]/70 line-through">{solicitud.valorActual || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
              Nuevo valor solicitado
            </dt>
            <dd className="font-semibold text-[#2F3A2F]">{solicitud.nuevoValor}</dd>
          </div>
        </dl>

        {solicitud.justificacion && (
          <p className="mt-3 rounded-2xl bg-[#F7F5EC] p-3 text-xs leading-relaxed text-[#2F3A2F]/75">
            <span className="font-bold">Justificación:</span> {solicitud.justificacion}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[#2F3A2F]/10 pt-3">
          <ReviewActions
            busy={busyId === solicitud.id}
            approveLabel="Aprobar cambio"
            approveTitle={`Aprobar cambio de ${campoLabel.toLowerCase()}`}
            approveSubtitle={`Se actualizará el perfil de “${nombreTienda}” con el nuevo valor.`}
            rejectLabel="Rechazar"
            onApprove={() => handleProfileRequestDecision(solicitud, 'APROBADA')}
            onReject={(reason) => handleProfileRequestDecision(solicitud, 'RECHAZADA', reason)}
            reasonTitle={`Rechazar solicitud de “${nombreTienda}”`}
            reasonSubtitle="El vendedor verá este motivo en su perfil."
            reasonHint="Ej: la identificación fiscal no coincide con el documento adjunto."
          />
        </div>
      </Card>
    );
  })}

        {counts[tab] === 0 && !(tab === 'productos' && vista === 'publicados') && (
  <EmptyState icon={ClipboardCheck} title="Todo al día" text={currentTab.empty} />
)}
      </div>

      {aRetirar && (
        <ConfirmModal
          title={`Retirar “${aRetirar.nombre}”`}
          text="El producto dejará de mostrarse en el catálogo y pasará a rechazado. El vendedor verá el motivo y, si lo corrige, volverá a revisión."
          confirmLabel="Sí, retirar"
          busy={busyId === aRetirar.id}
          reason={{ placeholder: 'Ej: el precio publicado no corresponde a la presentación.' }}
          onConfirm={(motivo) => handleProductDecision(aRetirar, 'RECHAZAR', motivo)}
          onClose={() => setARetirar(null)}
        />
      )}
    </div>
  );
};

export default ApprovalsPage;
