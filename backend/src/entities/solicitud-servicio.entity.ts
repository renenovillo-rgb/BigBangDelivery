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
import { Tienda } from './tienda.entity';
import { User } from '../modules/users/entities/user.entity';
import { ProductoEntity } from '../modules/seller/entities/product.entity';
import { ColumnNumericTransformer } from '../common/transformers/numeric.transformer';

/**
 * Flujo: PENDIENTE → ACEPTADA → COMPLETADA.
 * El vendedor puede rechazar una PENDIENTE; comprador o vendedor pueden cancelar una ACEPTADA,
 * y el comprador también una PENDIENTE.
 */
export const ESTADOS_SOLICITUD_SERVICIO = [
  'PENDIENTE',
  'ACEPTADA',
  'COMPLETADA',
  'RECHAZADA',
  'CANCELADA',
] as const;
export type EstadoSolicitudServicio = (typeof ESTADOS_SOLICITUD_SERVICIO)[number];

/** Cuándo necesita el servicio el comprador; la fecha exacta se coordina con el prestador. */
export const PLAZOS_SERVICIO = ['HOY', 'MANANA', 'ESTA_SEMANA'] as const;
export type PlazoServicio = (typeof PLAZOS_SERVICIO)[number];

/** Pedido de un servicio: no descuenta stock ni se cobra en línea; el precio final lo acuerdan las partes. */
@Entity('solicitudes_servicio')
@Index(['tiendaId', 'fechaCreacion'])
@Index(['compradorId', 'estado'])
export class SolicitudServicio {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'numero_solicitud', type: 'varchar', length: 20, unique: true })
  numeroSolicitud: string;

  // SET NULL: la solicitud conserva la copia del servicio aunque el producto desaparezca.
  @Column({ name: 'servicio_id', type: 'uuid', nullable: true })
  servicioId: string | null;

  @ManyToOne(() => ProductoEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'servicio_id' })
  servicio?: ProductoEntity | null;

  @Column({ name: 'tienda_id', type: 'uuid' })
  tiendaId: string;

  // RESTRICT, igual que en pedidos: el historial no se borra con la tienda o el usuario.
  @ManyToOne(() => Tienda, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tienda_id' })
  tienda?: Tienda;

  @Column({ name: 'comprador_id', type: 'uuid' })
  compradorId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'comprador_id' })
  comprador?: User;

  // Copia del servicio al momento de la solicitud.
  @Column({ name: 'nombre_servicio', type: 'varchar', length: 150 })
  nombreServicio: string;

  @Column({ name: 'unidad_medida', type: 'varchar', length: 50 })
  unidadMedida: string;

  /** Precio publicado (sin IVA); es referencial. */
  @Column({
    name: 'tarifa_referencial',
    type: 'decimal',
    precision: 10,
    scale: 2,
    transformer: new ColumnNumericTransformer(),
  })
  tarifaReferencial: number;

  @Column({ name: 'tarifa_iva', type: 'int', default: 15 })
  tarifaIva: number;

  @Column({ type: 'varchar', length: 20, nullable: true })
  modalidad: string | null;

  // Contacto del comprador
  @Column({ name: 'nombre_cliente', type: 'varchar', length: 150 })
  nombreCliente: string;

  @Column({ name: 'email_cliente', type: 'varchar', length: 255 })
  emailCliente: string;

  @Column({ name: 'telefono_cliente', type: 'varchar', length: 20 })
  telefonoCliente: string;

  /** Dónde se presta el servicio; vacío en servicios virtuales o en el local del prestador. */
  @Column({ name: 'direccion_servicio', type: 'varchar', length: 300, nullable: true })
  direccionServicio: string | null;

  @Column({ type: 'varchar', length: 20 })
  plazo: PlazoServicio;

  @Column({ type: 'text' })
  detalle: string;

  @Column({ type: 'varchar', length: 20, default: 'PENDIENTE' })
  estado: EstadoSolicitudServicio;

  /** Precio que el prestador propone al aceptar (sin IVA). Opcional. */
  @Column({
    name: 'precio_acordado',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: new ColumnNumericTransformer(),
  })
  precioAcordado: number | null;

  /** Mensaje del prestador al aceptar, o motivo al rechazar. */
  @Column({ name: 'respuesta_vendedor', type: 'text', nullable: true })
  respuestaVendedor: string | null;

  @Column({ name: 'motivo_cancelacion', type: 'text', nullable: true })
  motivoCancelacion: string | null;

  @Column({ name: 'cancelado_por', type: 'varchar', length: 20, nullable: true })
  canceladoPor: 'comprador' | 'vendedor' | null;

  @CreateDateColumn({ name: 'fecha_creacion', type: 'timestamptz' })
  fechaCreacion: Date;

  @UpdateDateColumn({ name: 'fecha_actualizacion', type: 'timestamptz' })
  fechaActualizacion: Date;
}
