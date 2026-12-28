import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { DetallePedido } from './detalle-pedido.entity';
import { Tienda } from './tienda.entity';
import { User } from '../modules/users/entities/user.entity';
import { ColumnNumericTransformer } from '../common/transformers/numeric.transformer';

export type EstadoPedido = 'PENDIENTE' | 'CONFIRMADO' | 'EN_PREPARACION' | 'LISTO' | 'COMPLETADO' | 'CANCELADO';
/** Resumen del pago para las pantallas; el detalle (diagrama 5.2) está en la tabla pagos. */
export type EstadoPago = 'pendiente' | 'pagado' | 'rechazado' | 'reembolsado' | 'anulado';
/** tarjeta pasa por la pasarela (preautorización); efectivo y transferencia se cobran al entregar. */
export const MEDIOS_PAGO = ['tarjeta', 'transferencia', 'efectivo'] as const;
export type MedioPago = (typeof MEDIOS_PAGO)[number];
export type CanceladoPor = 'comprador' | 'vendedor' | 'admin' | 'sistema';

export interface EventoHistorialPedido {
  estado: EstadoPedido;
  fecha: string;
  actor: 'comprador' | 'vendedor' | 'admin' | 'sistema';
  nota?: string;
  evidenciaUrl?: string;
}

@Entity('pedidos')
// BR-04: una confirmación del checkout crea como máximo un pedido por tienda.
@Index('UQ_pedidos_checkout_tienda', ['checkoutId', 'tiendaId'], { unique: true })
export class Pedido {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'numero_pedido', unique: true })
  numeroPedido: string;

  @Column({ name: 'tienda_id' })
  tiendaId: string;

  /** Checkout que creó el pedido (clave de idempotencia). Nulo en pedidos anteriores a la pasarela. */
  @Column({ name: 'checkout_id', type: 'uuid', nullable: true })
  checkoutId: string | null;

  // RESTRICT: el historial de pedidos es contable y no se borra con la tienda o el usuario.
  @ManyToOne(() => Tienda, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tienda_id' })
  tienda: Tienda;

  @Column({ name: 'comprador_id' })
  compradorId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'comprador_id' })
  comprador: User;

  @Column({ name: 'nombre_cliente' })
  nombreCliente: string;

  @Column({ name: 'identificacion_cliente' })
  identificacionCliente: string;

  @Column({ name: 'email_cliente' })
  emailCliente: string;

  @Column({ name: 'telefono_cliente' })
  telefonoCliente: string;

  @Column({ name: 'direccion_entrega' })
  direccionEntrega: string;

  @Column({ type: 'decimal', precision: 10, scale: 2, transformer: new ColumnNumericTransformer() })
  subtotal: number;

  @Column({ name: 'monto_iva', type: 'decimal', precision: 10, scale: 2, transformer: new ColumnNumericTransformer() })
  montoIva: number;

  @Column({ name: 'costo_envio', type: 'decimal', precision: 10, scale: 2, transformer: new ColumnNumericTransformer() })
  costoEnvio: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, transformer: new ColumnNumericTransformer() })
  descuento: number;

  @Column({ type: 'decimal', precision: 10, scale: 2, transformer: new ColumnNumericTransformer() })
  total: number;

  @Column({ name: 'medio_pago' })
  medioPago: string;

  @Column({
    type: 'enum',
    enum: ['PENDIENTE', 'CONFIRMADO', 'EN_PREPARACION', 'LISTO', 'COMPLETADO', 'CANCELADO'],
    default: 'PENDIENTE',
  })
  estadoPedido: EstadoPedido;

  @Column({
    type: 'enum',
    enum: ['pendiente', 'pagado', 'rechazado', 'reembolsado', 'anulado'],
    default: 'pendiente',
  })
  estadoPago: EstadoPago;

  /** Indicaciones del comprador para el vendedor. */
  @Column({ type: 'text', nullable: true })
  notas: string | null;

  @Column({ name: 'motivo_cancelacion', type: 'text', nullable: true })
  motivoCancelacion: string | null;

  @Column({ name: 'cancelado_por', type: 'varchar', length: 20, nullable: true })
  canceladoPor: CanceladoPor | null;

  @Column({ name: 'fecha_limite_aceptacion', type: 'timestamptz', nullable: true })
  fechaLimiteAceptacion: Date | null;

  @Column({
    name: 'historial_estados',
    type: 'jsonb',
    default: () => "'[]'",
  })
  historialEstados: EventoHistorialPedido[];

  @OneToMany(() => DetallePedido, (detalle) => detalle.pedido)
  items?: DetallePedido[];

  @CreateDateColumn({ type: 'timestamptz', name: 'fecha_creacion' })
  fechaCreacion: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'fecha_actualizacion' })
  fechaActualizacion: Date;
}
