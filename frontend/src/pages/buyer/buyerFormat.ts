import type { EstadoPedido } from '../../types';
import type { Order, OrderStatus } from './catalog';
import type { PedidoApi } from './services/pedidosApi';

export const money = (n: number): string => `$${n.toFixed(2)}`;

export const ratingLabel = (r: number): string => (r > 0 ? r.toFixed(1) : 'Nuevo');

export const ivaRateLabel = (rate: number): string => `IVA ${Math.round(rate * 100)}%`;

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const BUYER_INPUT_CLS =
  'w-full min-w-0 bg-transparent text-[15px] text-[#2F3A2F] outline-none placeholder:text-[#2F3A2F]/35';

export const STATUS_STYLES: Record<OrderStatus, string> = {
  Recibido: 'bg-[#EDE7DA] text-[#5C5340]',
  Preparando: 'bg-[#F8EBC2] text-[#8A6D12]',
  Listo: 'bg-[#DCE8F2] text-[#3A6490]',
  'En camino': 'bg-[#DCE8F2] text-[#3A6490]',
  Entregado: 'bg-[#DCE8D2] text-[#3E5C41]',
  Cancelado: 'bg-[#F2D9D0] text-[#9A3F2A]',
};

export const ESTADO_A_STATUS: Record<EstadoPedido, OrderStatus> = {
  PENDIENTE: 'Recibido',
  CONFIRMADO: 'Preparando',
  EN_PREPARACION: 'Preparando',
  LISTO: 'Listo',
  COMPLETADO: 'Entregado',
  CANCELADO: 'Cancelado',
};

export const pedidoAOrden = (p: PedidoApi): Order => ({
  id: p.numeroPedido,
  apiId: p.id,
  date: new Date(p.fechaCreacion).toLocaleDateString('es-EC', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }),
  kind: 'Producto',
  summary: p.items.map((i) => `${i.cantidad} × ${i.nombreProducto}`).join(', '),
  total: p.total,
  status: ESTADO_A_STATUS[p.estadoPedido],
  store: p.tienda?.nombreComercial,
  cancelable: p.estadoPedido === 'PENDIENTE',
  cancelReason: p.motivoCancelacion
    ? `${p.canceladoPor === 'comprador' ? 'Lo cancelaste' : 'La tienda lo canceló'}: ${p.motivoCancelacion}`
    : p.estadoPedido === 'CANCELADO' && p.canceladoPor === 'comprador'
      ? 'Lo cancelaste.'
      : undefined,
});
