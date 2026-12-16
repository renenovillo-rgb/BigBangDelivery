import { EntityManager, In } from 'typeorm';
import { DetallePedido } from '../../entities/detalle-pedido.entity';
import { EstadoProducto, ProductoEntity } from '../seller/entities/product.entity';

/**
 * Devuelve al inventario las unidades de las líneas de un pedido cancelado. Se usa al cancelar
 * desde el comprador, el vendedor o el administrador. Debe llamarse dentro de una transacción.
 *
 * Bloquea los productos en orden estable de id para evitar bloqueos cruzados entre transacciones.
 * Un producto AGOTADO que recupera stock vuelve a PUBLICADO (sigue aprobado).
 * Devuelve cuántos productos con stock controlado se repusieron.
 */
export async function reponerStock(manager: EntityManager, detalles: DetallePedido[]): Promise<number> {
  const cantidades = new Map<string, number>();
  for (const d of detalles) {
    if (d.productoId && d.cantidad > 0) {
      cantidades.set(d.productoId, (cantidades.get(d.productoId) ?? 0) + d.cantidad);
    }
  }
  if (cantidades.size === 0) return 0;

  const productos = await manager.find(ProductoEntity, {
    where: { id: In(Array.from(cantidades.keys())) },
    lock: { mode: 'pessimistic_write' },
    order: { id: 'ASC' },
  });

  let repuestos = 0;
  for (const producto of productos) {
    if (producto.stock === null || producto.stock === undefined) continue; // sin control de stock
    producto.stock += cantidades.get(producto.id) ?? 0;
    if (producto.estado === EstadoProducto.AGOTADO && producto.stock > 0) {
      producto.estado = EstadoProducto.PUBLICADO;
    }
    repuestos++;
  }
  await manager.save(productos);
  return repuestos;
}
