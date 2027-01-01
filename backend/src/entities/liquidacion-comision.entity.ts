import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  OneToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Pedido } from './pedido.entity';
import { Tienda } from './tienda.entity';
import { ColumnNumericTransformer } from '../common/transformers/numeric.transformer';

export type EmisorFacturaCliente = 'COMERCIO' | 'PLATAFORMA_TERCEROS';
export type EstadoLiquidacionComision = 'PENDIENTE' | 'LIQUIDADO';

@Entity('liquidaciones_comision')
@Index(['tiendaId'])
@Index(['estadoLiquidacion'])
export class LiquidacionComision {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'numero_factura_plataforma', type: 'varchar', length: 30, unique: true })
  numeroFacturaPlataforma: string;

  @Column({ name: 'pedido_id', type: 'uuid', unique: true })
  pedidoId: string;

  @OneToOne(() => Pedido, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'pedido_id' })
  pedido: Pedido;

  @Column({ name: 'tienda_id', type: 'uuid' })
  tiendaId: string;

  @ManyToOne(() => Tienda, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tienda_id' })
  tienda: Tienda;

  @Column({
    name: 'monto_bruto_pedido',
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: new ColumnNumericTransformer(),
  })
  montoBrutoPedido: number;

  @Column({
    name: 'porcentaje_comision',
    type: 'decimal',
    precision: 5,
    scale: 2,
    transformer: new ColumnNumericTransformer(),
  })
  porcentajeComision: number;

  @Column({
    name: 'monto_comision',
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: new ColumnNumericTransformer(),
  })
  montoComision: number;

  @Column({
    name: 'monto_neto_comercio',
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: new ColumnNumericTransformer(),
  })
  montoNetoComercio: number;

  @Column({
    name: 'emisor_factura_cliente',
    type: 'enum',
    enum: ['COMERCIO', 'PLATAFORMA_TERCEROS'],
    default: 'COMERCIO',
  })
  emisorFacturaCliente: EmisorFacturaCliente;

  @Column({
    name: 'estado_liquidacion',
    type: 'enum',
    enum: ['PENDIENTE', 'LIQUIDADO'],
    default: 'PENDIENTE',
  })
  estadoLiquidacion: EstadoLiquidacionComision;

  @CreateDateColumn({ name: 'fecha_emision', type: 'timestamptz' })
  fechaEmision: Date;

  @Column({ name: 'fecha_liquidacion', type: 'timestamptz', nullable: true })
  fechaLiquidacion: Date | null;

  @Column({ name: 'factura_sri_id', type: 'uuid', nullable: true })
  facturaSriId: string | null;

  @Column({ name: 'sri_numero_factura', type: 'varchar', length: 20, nullable: true })
  sriNumeroFactura: string | null;

  @Column({ name: 'sri_clave_acceso', type: 'varchar', length: 49, nullable: true })
  sriClaveAcceso: string | null;

  @Column({ name: 'sri_estado', type: 'varchar', length: 20, nullable: true })
  sriEstado: string | null;

  @Column({
    name: 'monto_penalizaciones',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
  })
  montoPenalizaciones: number;
}
