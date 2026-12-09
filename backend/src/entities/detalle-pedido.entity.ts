import { Entity, PrimaryGeneratedColumn, Column, ManyToOne } from 'typeorm';
import { Pedido } from './pedido.entity';
import { ColumnNumericTransformer } from '../common/transformers/numeric.transformer';

@Entity('detalle_pedidos')
export class DetallePedido {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  pedidoId: string;

  @ManyToOne(() => Pedido, (pedido) => pedido)
  pedido: Pedido;

  @Column()
  productoId: string;

  @Column()
  nombreProducto: string;

  @Column('int')
  cantidad: number;

  @Column({ type: 'decimal', transformer: new ColumnNumericTransformer() })
  precioUnitario: number;

  @Column({ type: 'decimal', transformer: new ColumnNumericTransformer() })
  subtotal: number;
}
