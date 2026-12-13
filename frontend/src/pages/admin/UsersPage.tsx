import { useCallback, useEffect, useMemo, useState } from 'react';
import { Mail, Phone, RefreshCw, Search, Users, X } from 'lucide-react';
import { adminService, type AdminUsuario } from '../../services/admin.service';
import type { EstadoUsuario, RolUsuario } from '../../types';
import { getUserRole, getUserStatus } from './components/labels';
import { Avatar } from './components/parts';
import {
  Button,
  Card,
  Chip,
  ConfirmModal,
  EmptyState,
  FeedbackBanner,
  LoadingState,
  PageHeading,
  Pill,
} from './components/ui';
import { extractErrorMessage, inputCls, normalizeEstado, prettyStamp } from './components/utils';

type RoleFilter = 'todos' | RolUsuario;
type StatusFilter = 'todos' | EstadoUsuario;

const ROLE_FILTERS: { id: RoleFilter; label: string }[] = [
  { id: 'todos', label: 'Todos los roles' },
  { id: 'comprador', label: 'Compradores' },
  { id: 'vendedor', label: 'Vendedores' },
  { id: 'administrador', label: 'Administradores' },
];

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'todos', label: 'Todos los estados' },
  { id: 'activo', label: 'Activos' },
  { id: 'pendiente', label: 'Pendientes' },
  { id: 'suspendido', label: 'Suspendidos' },
  { id: 'inactivo', label: 'Inactivos' },
];

export const UsersPage = () => {
  const [usuarios, setUsuarios] = useState<AdminUsuario[]>([]);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('todos');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [query, setQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toSuspend, setToSuspend] = useState<AdminUsuario | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(
    null,
  );

  const reloadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminService.getUsuarios();
      setUsuarios(data);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo cargar el listado de usuarios.'),
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const data = await adminService.getUsuarios();
        if (!cancelled) setUsuarios(data);
      } catch (err) {
        if (!cancelled) {
          setFeedback({
            type: 'error',
            message: extractErrorMessage(err, 'No se pudo cargar el listado de usuarios.'),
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

  const q = query.trim().toLowerCase();
  const filteredUsers = useMemo(
    () =>
      usuarios
        .filter((user) => roleFilter === 'todos' || normalizeEstado(user.rol) === roleFilter)
        .filter((user) => statusFilter === 'todos' || normalizeEstado(user.estado) === statusFilter)
        .filter((user) => {
          if (!q) return true;
          return `${user.nombres} ${user.apellidos} ${user.email} ${user.numeroCedula ?? ''}`
            .toLowerCase()
            .includes(q);
        }),
    [usuarios, roleFilter, statusFilter, q],
  );

  const handleUpdateStatus = async (user: AdminUsuario, estado: EstadoUsuario) => {
    setBusyId(user.id);
    setFeedback(null);
    try {
      const updated = await adminService.updateEstadoUsuario(user.id, estado);
      setUsuarios((prev) => prev.map((item) => (item.id === user.id ? updated : item)));
      setFeedback({
        type: 'success',
        message:
          estado === 'activo'
            ? `La cuenta de ${user.nombres} ${user.apellidos} ahora está activa.`
            : `La cuenta de ${user.nombres} ${user.apellidos} fue suspendida.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(err, 'No se pudo actualizar el estado del usuario.'),
      });
    } finally {
      setBusyId(null);
      setToSuspend(null);
    }
  };

  if (loading) {
    return <LoadingState label="Cargando usuarios registrados…" />;
  }

  return (
    <div className="space-y-5">
      <PageHeading
        title="Usuarios"
        subtitle="Cuentas registradas en la plataforma. Activa o suspende el acceso según las políticas comunitarias."
        action={
          <Button variant="secondary" size="sm" onClick={() => void reloadUsers()}>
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
        {ROLE_FILTERS.map((item) => (
          <Chip
            key={item.id}
            active={roleFilter === item.id}
            onClick={() => setRoleFilter(item.id)}
            count={
              item.id === 'todos'
                ? usuarios.length
                : usuarios.filter((u) => normalizeEstado(u.rol) === item.id).length
            }
          >
            {item.label}
          </Chip>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 items-center gap-3 rounded-2xl bg-[#FFFFFF] px-4 py-3 ring-1 ring-[#2F3A2F]/10 focus-within:ring-2 focus-within:ring-[#4A6B4E] sm:max-w-md">
          <Search className="h-5 w-5 shrink-0 text-[#7C9A7F]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Busca por nombre o correo…"
            aria-label="Buscar usuarios"
            className={inputCls}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Limpiar búsqueda">
              <X className="h-4 w-4 text-[#2F3A2F]/50" />
            </button>
          )}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          aria-label="Filtrar por estado"
          className="rounded-2xl bg-[#FFFFFF] px-4 py-3 text-[15px] text-[#2F3A2F] outline-none ring-1 ring-[#2F3A2F]/10 focus:ring-2 focus:ring-[#4A6B4E] sm:w-56"
        >
          {STATUS_FILTERS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      {filteredUsers.length > 0 ? (
        <div className="space-y-3">
          {filteredUsers.map((user) => {
            const roleMeta = getUserRole(user.rol);
            const statusMeta = getUserStatus(user.estado);
            const estadoNorm = normalizeEstado(user.estado);
            const isAdmin = normalizeEstado(user.rol) === 'administrador';

            return (
              <Card
                key={user.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5"
              >
                <Avatar name={`${user.nombres} ${user.apellidos}`.trim()} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-[#2F3A2F]">
                    {user.nombres} {user.apellidos}
                  </p>
                  <p className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-[#2F3A2F]/55">
                    <span className="flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5" /> {user.email}
                    </span>
                    {user.telefono && (
                      <span className="flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5" /> {user.telefono}
                      </span>
                    )}
                    <span>Desde {prettyStamp(user.fechaCreacion)}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone={roleMeta.tone}>{roleMeta.label}</Pill>
                  <Pill tone={statusMeta.tone}>{statusMeta.label}</Pill>
                </div>

                {!isAdmin &&
                  (estadoNorm === 'activo' ? (
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={busyId === user.id}
                      onClick={() => setToSuspend(user)}
                    >
                      Suspender
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      disabled={busyId === user.id}
                      onClick={() => void handleUpdateStatus(user, 'activo')}
                    >
                      {estadoNorm === 'pendiente' ? 'Activar' : 'Reactivar'}
                    </Button>
                  ))}
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={Users}
          title="No hay usuarios con estos filtros"
          text="Prueba seleccionando otro rol, estado o término de búsqueda."
        />
      )}

      {toSuspend && (
        <ConfirmModal
          title={`Suspender a ${toSuspend.nombres} ${toSuspend.apellidos}`}
          text="El usuario no podrá iniciar sesión ni operar en la plataforma hasta que su cuenta sea reactivada."
          confirmLabel="Sí, suspender"
          busy={busyId === toSuspend.id}
          onConfirm={() => handleUpdateStatus(toSuspend, 'suspendido')}
          onClose={() => setToSuspend(null)}
        />
      )}
    </div>
  );
};

export default UsersPage;
