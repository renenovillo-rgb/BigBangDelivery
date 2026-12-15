import type { SelectQueryBuilder } from 'typeorm';
import { EstadoProducto, type ProductoEntity } from '../seller/entities/product.entity';

/** Fecha de hoy en Ecuador (YYYY-MM-DD), para comparar con fecha_caducidad. */
export function hoyEnEcuador(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Guayaquil' }).format(ahora);
}

/**
 * Regla única de qué productos puede ver el comprador. Un producto es visible solo si:
 * - está PUBLICADO (aprobado por el administrador) y el vendedor no lo pausó;
 * - su vendedor tiene una tienda aprobada y su cuenta está activa;
 * - su categoría no está desactivada (las categorías sin registro, como 'cat-general', no bloquean);
 * - no está vencido (perecibles) ni agotado (stock 0).
 *
 * No modifica el estado guardado del producto: al reactivar la tienda o la categoría,
 * sus productos vuelven a verse sin que el vendedor tenga que publicarlos otra vez.
 *
 * El catálogo del comprador y los conteos del panel admin deben usar esta función,
 * para que las sanciones del administrador se apliquen en todas partes por igual.
 */
export function aplicarFiltroCatalogoPublico(
  qb: SelectQueryBuilder<ProductoEntity>,
  alias: string,
  hoy: string = hoyEnEcuador(),
): SelectQueryBuilder<ProductoEntity> {
  return qb
    .andWhere(`${alias}.estado = :estadoPublicado`, { estadoPublicado: EstadoProducto.PUBLICADO })
    .andWhere(`${alias}.pausado = false`)
    .andWhere(
      `EXISTS (
        SELECT 1
        FROM perfiles_vendedor pv
        INNER JOIN usuarios u ON u.id = pv.usuario_id AND u.estado = 'activo'
        INNER JOIN tiendas t ON t.vendedor_id = pv.usuario_id AND t.estado = 'aprobado'
        WHERE pv.id = ${alias}.vendedor_id
      )`,
    )
    .andWhere(
      `NOT EXISTS (
        SELECT 1 FROM categorias c
        WHERE c.id::text = ${alias}.categoria_id AND c.activa = false
      )`,
    )
    .andWhere(`(${alias}.fecha_caducidad IS NULL OR ${alias}.fecha_caducidad >= :hoy)`, { hoy })
    .andWhere(`(${alias}.stock IS NULL OR ${alias}.stock > 0)`);
}
