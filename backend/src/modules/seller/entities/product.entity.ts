import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { PerfilVendedorEntity } from './perfil-vendedor.entity';
import { User } from '../../users/entities/user.entity';
import { Expose } from 'class-transformer';

export enum TipoItem {
  PERECIBLE = 'PERECIBLE',
  NO_PERECIBLE = 'NO_PERECIBLE',
  SERVICIO = 'SERVICIO',
}

export enum EstadoProducto {
  BORRADOR = 'BORRADOR',
  PENDIENTE_REVISION = 'PENDIENTE_REVISION',
  PUBLICADO = 'PUBLICADO',
  RECHAZADO = 'RECHAZADO',
  AGOTADO = 'AGOTADO',
  DESACTIVADO = 'DESACTIVADO',
}

export enum ModalidadServicio {
  A_DOMICILIO = 'A_DOMICILIO',
  PRESENCIAL = 'PRESENCIAL',
  VIRTUAL = 'VIRTUAL',
}

@Entity('productos')
export class ProductoEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'vendedor_id', type: 'uuid' })
  vendedorId: string;

  @ManyToOne(() => PerfilVendedorEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'vendedor_id' })
  vendedor: PerfilVendedorEntity;

  @Column({ name: 'categoria_id', type: 'varchar', length: 100, default: 'cat-general' })
  categoriaId: string;

  @Column({ name: 'categoria_nombre', type: 'varchar', length: 100, nullable: true })
  categoriaNombre: string;

  @Column({ type: 'varchar', length: 150 })
  nombre: string;

  @Column({ type: 'text' })
  descripcion: string;

  @Column({
    type: 'numeric',
    precision: 10,
    scale: 2,
    transformer: {
      to: (value: number) => value,
      from: (value: string | number) => (value !== null && value !== undefined ? Number(value) : 0),
    },
  })
  precio: number;

  // Tarifa de IVA Ecuador: 0 (alimentos en estado natural) o 15 (tarifa general)
  @Column({ name: 'tarifa_iva', type: 'int', default: 15})
  tarifaIva: number;

  @Expose()
  get precioConIva(): number {
    const base = Number(this.precio || 0);
    const tasa = Number(this.tarifaIva ?? 15) / 100;
    return Number((base * (1+tasa)).toFixed(2));
  }

  @Column({ name: 'imagen_url', type: 'text', nullable: true })
  imagenUrl: string;

  @Column({
    type: 'enum',
    enum: TipoItem,
    default: TipoItem.NO_PERECIBLE,
  })
  tipo: TipoItem;

  @Column({
    type: 'enum',
    enum: EstadoProducto,
    default: EstadoProducto.PENDIENTE_REVISION,
  })
  estado: EstadoProducto;

  @Column({ name: 'motivo_rechazo', type: 'text', nullable: true })
  motivoRechazo: string;

  /**
   * Pausa del vendedor: oculta un producto ya aprobado sin perder la aprobación.
   * Al quitar la pausa vuelve al catálogo sin pasar otra vez por revisión.
   */
  @Column({ type: 'boolean', default: false })
  pausado: boolean;

  /** Administrador que hizo la última revisión (aprobó, rechazó o retiró) y cuándo. */
  @Column({ name: 'revisado_por', type: 'uuid', nullable: true })
  revisadoPor: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'revisado_por' })
  revisor?: User | null;

  @Column({ name: 'fecha_revision', type: 'timestamptz', nullable: true })
  fechaRevision: Date | null;

  // Campos para ítems físicos (PERECIBLE y NO_PERECIBLE)
  @Column({ type: 'int', nullable: true })
  stock: number;

  @Column({ name: 'unidad_medida', type: 'varchar', length: 50, nullable: true })
  unidadMedida: string;

  // Específicos para PERECIBLES
  @Column({ name: 'fecha_caducidad', type: 'date', nullable: true })
  fechaCaducidad: string;

  @Column({ name: 'condiciones_almacenamiento', type: 'text', nullable: true })
  condicionesAlmacenamiento: string;

  // Específicos para SERVICIOS
  @Column({ name: 'duracion_servicio', type: 'varchar', length: 50, nullable: true })
  duracionServicio: string;

  @Column({
    name: 'modalidad_servicio',
    type: 'enum',
    enum: ModalidadServicio,
    nullable: true,
  })
  modalidadServicio: ModalidadServicio;

  @Column({ name: 'cupos_diarios', type: 'int', nullable: true })
  cuposDiarios: number;

  @CreateDateColumn({ name: 'fecha_creacion' })
  fechaCreacion: Date;

  @UpdateDateColumn({ name: 'fecha_actualizacion' })
  fechaActualizacion: Date;
}