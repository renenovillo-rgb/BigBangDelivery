import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ColumnNumericTransformer } from '../../../common/transformers/numeric.transformer';
import { Pedido } from '../../../entities/pedido.entity';
import { ESTADOS_PAGO, type EstadoPagoDetalle } from '../pago-estados';

export interface EventoPago {
  estado: EstadoPagoDetalle;
  fecha: string;
  nota?: string;
}

/**
 * Un pago por pedido. El pago con tarjeta se crea ANTES del pedido (preautorización,
 * diagrama 4.1) y se enlaza al pedido cuando este se crea; por eso pedido_id es opcional.
 */
@Entity('pagos')
export class Pago {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('IDX_pagos_pedido')
  @Column({ name: 'pedido_id', type: 'uuid', nullable: true })
  pedidoId: string | null;

  @ManyToOne(() => Pedido, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'pedido_id', foreignKeyConstraintName: 'FK_pagos_pedido' })
  pedido?: Pedido | null;

  /** Identifica el checkout del comprador (BR-04): una confirmación crea como máximo un pedido por tienda. */
  @Index('IDX_pagos_checkout')
  @Column({ name: 'checkout_id', type: 'uuid' })
  checkoutId: string;

  /** Número de intento dentro del checkout (máximo N2 rechazos). */
  @Column({ type: 'int', default: 1 })
  intento: number;

  @Column({ name: 'tienda_id', type: 'uuid' })
  tiendaId: string;

  @Column({ name: 'comprador_id', type: 'uuid' })
  compradorId: string;

  /** tarjeta, efectivo o transferencia. */
  @Column({ type: 'varchar', length: 20 })
  metodo: string;

  /** Proveedor que procesó el pago: 'simulado' en el MVP, 'manual' en los pagos contra entrega. */
  @Column({ type: 'varchar', length: 20 })
  proveedor: string;

  @Column({ type: 'enum', enum: ESTADOS_PAGO, enumName: 'pagos_estado_enum' })
  estado: EstadoPagoDetalle;

  @Column({ type: 'decimal', precision: 10, scale: 2, transformer: new ColumnNumericTransformer() })
  monto: number;

  @Column({
    name: 'monto_capturado',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
  })
  montoCapturado: number;

  @Column({
    name: 'monto_reembolsado',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
  })
  montoReembolsado: number;

  /** Efectivo: con cuánto paga el cliente, para llevar el cambio. */
  @Column({
    name: 'paga_con',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: new ColumnNumericTransformer(),
  })
  pagaCon: number | null;

  /** Contra entrega: monto que el vendedor declara haber cobrado al entregar. */
  @Column({
    name: 'monto_cobrado',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: new ColumnNumericTransformer(),
  })
  montoCobrado: number | null;

  /** Clave de idempotencia enviada al proveedor: checkout + intento + tienda. */
  @Index('UQ_pagos_clave_idempotencia', { unique: true })
  @Column({ name: 'clave_idempotencia', type: 'varchar', length: 120 })
  claveIdempotencia: string;

  @Column({ name: 'referencia_proveedor', type: 'varchar', length: 100, nullable: true })
  referenciaProveedor: string | null;

  /** Escenario del proveedor simulado (aprobada, rechazada, sin respuesta…). */
  @Column({ name: 'escenario_prueba', type: 'varchar', length: 40, nullable: true })
  escenarioPrueba: string | null;

  @Column({ name: 'motivo_rechazo', type: 'varchar', length: 300, nullable: true })
  motivoRechazo: string | null;

  @Column({ name: 'autorizacion_vence', type: 'timestamptz', nullable: true })
  autorizacionVence: Date | null;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  historial: EventoPago[];

  @CreateDateColumn({ type: 'timestamptz', name: 'fecha_creacion' })
  fechaCreacion: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'fecha_actualizacion' })
  fechaActualizacion: Date;
}
