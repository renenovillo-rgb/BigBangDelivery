import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

@Entity('perfiles_vendedor')
export class PerfilVendedorEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'usuario_id', type: 'uuid' })
  usuarioId: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'usuario_id' })
  usuario: User;

  @Column({ name: 'nombre_completo', type: 'varchar', length: 150 })
  nombreCompleto: string;

  @Column({ name: 'nombre_comercial', type: 'varchar', length: 150, nullable: true })
  nombreComercial: string;

  @Column({ name: 'identificacion_fiscal', type: 'varchar', length: 13, unique: true })
  identificacionFiscal: string; // RUC de 13 dígitos o Cédula de 10 dígitos

  @Column({ name: 'email_contacto', type: 'varchar', length: 100 })
  email: string;

  @Column({ name: 'telefono', type: 'varchar', length: 20 })
  telefono: string;

  @Column({ name: 'direccion_negocio', type: 'text' })
  direccionNegocio: string;

  // Parámetros fiscales requeridos por el SRI
  @Column({ type: 'varchar', length: 3, default: '001' })
  establecimiento: string;

  @Column({ name: 'punto_emision', type: 'varchar', length: 3, default: '001' })
  puntoEmision: string;

  @Column({ name: 'obligado_contabilidad', type: 'boolean', default: false })
  obligadoContabilidad: boolean;

  @Column({ name: 'contribuyente_rimpe', type: 'boolean', default: true })
  contribuyenteRimpe: boolean;

  @Column({ name: 'es_editable', type: 'boolean', default: false })
  esEditable: boolean;

  @Column({ name: 'foto_url', type: 'text', nullable: true })
  fotoUrl: string;

  @CreateDateColumn({ name: 'fecha_creacion' })
  fechaCreacion: Date;

  @UpdateDateColumn({ name: 'fecha_actualizacion' })
  fechaActualizacion: Date;
}