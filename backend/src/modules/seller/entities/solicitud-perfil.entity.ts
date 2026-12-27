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

export enum EstadoSolicitud {
  PENDIENTE = 'PENDIENTE',
  APROBADA = 'APROBADA',
  RECHAZADA = 'RECHAZADA',
}

@Entity('solicitudes_actualizacion_perfil')
export class SolicitudPerfilEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'vendedor_id', type: 'uuid' })
  vendedorId: string;

  @ManyToOne(() => PerfilVendedorEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'vendedor_id' })
  vendedor: PerfilVendedorEntity;

  @Column({ name: 'campo_a_modificar', type: 'varchar', length: 50 })
  campoAModificar: string; // 'telefono' | 'email' | 'identificacionFiscal' | 'direccionNegocio' | 'nombreComercial'

  @Column({ name: 'valor_actual', type: 'text' })
  valorActual: string;

  @Column({ name: 'nuevo_valor', type: 'text' })
  nuevoValor: string;

  @Column({ type: 'text' })
  justificacion: string;

  @Column({
    type: 'enum',
    enum: EstadoSolicitud,
    default: EstadoSolicitud.PENDIENTE,
  })
  estado: EstadoSolicitud;

  @Column({ name: 'respuesta_admin', type: 'text', nullable: true })
  respuestaAdmin: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'fecha_creacion' })
  fechaCreacion: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'fecha_actualizacion' })
  fechaActualizacion: Date;
}