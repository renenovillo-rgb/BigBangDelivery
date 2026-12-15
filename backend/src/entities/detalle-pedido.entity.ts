import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn } from 'typeorm';
import { Pedido } from './pedido.entity';
import { ProductoEntity } from '../modules/seller/entities/product.entity';
import { ColumnNumericTransformer } from '../common/transformers/numeric.transformer';

/**
 * Línea de un pedido. Guarda una copia del nombre, precio e IVA del producto al momento de la
 * compra: si el vendedor cambia el producto después, el pedido y su factura no cambian.
 */
@Entity('detalle_pedidos')
export class DetallePedido {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  pedidoId: string;

  @ManyToOne(() => Pedido, (pedido) => pedido.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pedidoId' })
  pedido: Pedido;

  /** null si el producto se borró físicamente (hoy solo se desactiva). */
  @Column({ type: 'uuid', nullable: true })
  productoId: string | null;

  @ManyToOne(() => ProductoEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'productoId' })
  producto?: ProductoEntity | null;

  @Column()
  nombreProducto: string;

  @Column({ name: 'unidad_medida', type: 'varchar', length: 50, nullable: true })
  unidadMedida: string | null;

  @Column('int')
  cantidad: number;

  /** Precio sin IVA, por unidad. */
  @Column({ type: 'numeric', precision: 10, scale: 2, transformer: new ColumnNumericTransformer() })
  precioUnitario: number;

  /** Base imponible de la línea (cantidad × precio − descuento). */
  @Column({ type: 'numeric', precision: 10, scale: 2, transformer: new ColumnNumericTransformer() })
  subtotal: number;

  @Column({ type: 'numeric', precision: 10, scale: 2, default: 0, transformer: new ColumnNumericTransformer() })
  descuento: number;

  /** 0 o 15, copiada del producto al comprar. */
  @Column({ name: 'tarifa_iva', type: 'int', default: 15 })
  tarifaIva: number;

  @Column({ name: 'valor_iva', type: 'numeric', precision: 10, scale: 2, default: 0, transformer: new ColumnNumericTransformer() })
  valorIva: number;
}
