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
import { ProductoEntity } from './product.entity';

export enum EstadoHistoria {
  EN_REVISION = 'EN_REVISION',
  PUBLICADA = 'PUBLICADA',
  RECHAZADA = 'RECHAZADA',
}

@Entity('solicitudes_historia_producto')
export class SolicitudHistoriaEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'codigo_historia', type: 'varchar', length: 20, unique: true })
  codigoHistoria: string; // Ej: 'HIS-001'

  @Column({ name: 'producto_id', type: 'uuid' })
  productoId: string;

  @ManyToOne(() => ProductoEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'producto_id' })
  producto: ProductoEntity;

  @Column({ name: 'vendedor_id', type: 'uuid' })
  vendedorId: string;

  @ManyToOne(() => PerfilVendedorEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'vendedor_id' })
  vendedor: PerfilVendedorEntity;

  @Column({ name: 'historia_propuesta', type: 'text' })
  historiaPropuesta: string;

  @Column({ name: 'media_url', type: 'text', nullable: true })
  mediaUrl: string;

  @Column({
    type: 'enum',
    enum: EstadoHistoria,
    default: EstadoHistoria.EN_REVISION,
  })
  estado: EstadoHistoria;

  @Column({ name: 'observaciones_admin', type: 'text', nullable: true })
  observacionesAdmin: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'fecha_creacion' })
  fechaCreacion: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'fecha_actualizacion' })
  fechaActualizacion: Date;
}
