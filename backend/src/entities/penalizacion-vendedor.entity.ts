import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Pedido } from './pedido.entity';
import { Tienda } from './tienda.entity';
import { ColumnNumericTransformer } from '../common/transformers/numeric.transformer';

export type MotivoPenalizacion = 'CANCELACION_VENDEDOR' | 'SIN_RESPUESTA';
export type EstadoPenalizacion = 'PENDIENTE_DESCUENTO' | 'APLICADA' | 'CONDONADA';

@Entity('penalizaciones_vendedor')
export class PenalizacionVendedor {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tienda_id' })
  tiendaId: string;

  @ManyToOne(() => Tienda, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tienda_id' })
  tienda: Tienda;

  @Column({ name: 'pedido_id', unique: true })
  pedidoId: string;

  @ManyToOne(() => Pedido, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'pedido_id' })
  pedido: Pedido;

  @Column({
    type: 'enum',
    enum: ['CANCELACION_VENDEDOR', 'SIN_RESPUESTA'],
  })
  motivo: MotivoPenalizacion;

  @Column({
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: new ColumnNumericTransformer(),
  })
  monto: number;

  @Column({
    type: 'enum',
    enum: ['PENDIENTE_DESCUENTO', 'APLICADA', 'CONDONADA'],
    default: 'PENDIENTE_DESCUENTO',
  })
  estado: EstadoPenalizacion;

  @Column({ type: 'text', nullable: true })
  detalle: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'fecha_creacion' })
  fechaCreacion: Date;
}