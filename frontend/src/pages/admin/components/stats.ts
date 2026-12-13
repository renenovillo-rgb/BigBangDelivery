import type { AdminPedido, AdminTienda } from '../../../services/admin.service';
import { dateKey, daysFromNow, extractDateKey, normalizeEstado, round2 } from './utils';

export interface StoreSalesSummary {
  tiendaId: string;
  orders: number;
  subtotal: number;
  total: number;
}

export interface DailySalesPoint {
  key: string;
  total: number;
  orders: number;
}

export const monthStart = (): string => `${dateKey(new Date()).slice(0, 7)}-01`;

export const isCancelledOrder = (order: AdminPedido): boolean =>
  normalizeEstado(order.estadoPedido) === 'cancelado';

export const isPendingOrder = (order: AdminPedido): boolean =>
  normalizeEstado(order.estadoPedido) === 'pendiente';

export const activeOrders = (orders: AdminPedido[], tiendaId?: string): AdminPedido[] =>
  orders.filter(
    (order) =>
      !isCancelledOrder(order) && (tiendaId === undefined || order.tiendaId === tiendaId),
  );

export const salesByStore = (
  orders: AdminPedido[],
  stores: AdminTienda[],
  sinceKey = '',
): StoreSalesSummary[] =>
  stores.map((store) => {
    const mine = activeOrders(orders, store.id).filter(
      (order) => !sinceKey || extractDateKey(order.fechaCreacion) >= sinceKey,
    );
    const subtotal = round2(mine.reduce((acc, order) => acc + Number(order.subtotal || 0), 0));
    const total = round2(mine.reduce((acc, order) => acc + Number(order.total || 0), 0));
    return {
      tiendaId: store.id,
      orders: mine.length,
      subtotal,
      total,
    };
  });

export const sumStoreSales = (list: StoreSalesSummary[]) => ({
  orders: list.reduce((acc, item) => acc + item.orders, 0),
  subtotal: round2(list.reduce((acc, item) => acc + item.subtotal, 0)),
  total: round2(list.reduce((acc, item) => acc + item.total, 0)),
});

/** Ventas de los últimos 7 días (excluyendo pedidos cancelados). */
export const lastSevenDays = (orders: AdminPedido[]): DailySalesPoint[] => {
  const valid = activeOrders(orders);
  return Array.from({ length: 7 }, (_, index) => {
    const key = dateKey(daysFromNow(index - 6));
    const dayOrders = valid.filter((order) => extractDateKey(order.fechaCreacion) === key);
    return {
      key,
      orders: dayOrders.length,
      total: round2(dayOrders.reduce((acc, order) => acc + Number(order.total || 0), 0)),
    };
  });
};
