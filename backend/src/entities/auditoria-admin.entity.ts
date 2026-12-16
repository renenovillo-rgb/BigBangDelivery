import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../modules/users/entities/user.entity';

export type AccionAuditoria =
  | 'TIENDA_ESTADO'
  | 'HISTORIA_MODERADA'
  | 'CATEGORIA_CREADA'
  | 'CATEGORIA_ACTUALIZADA'
  | 'USUARIO_ESTADO'
  | 'PEDIDO_CANCELADO'
  | 'PRODUCTO_MODERADO'
  | 'COMISION_LIQUIDADA';

export type EntidadAuditada =
  | 'tienda'
  | 'historia'
  | 'categoria'
  | 'usuario'
  | 'pedido'
  | 'producto'
  | 'comision';

/**
 * Bitácora de acciones administrativas: quién hizo qué, sobre qué y cuándo.
 * Solo guarda IDs y datos de la acción, nunca datos personales del afectado.
 * Es de solo inserción: ninguna ruta la modifica ni la borra.
 */
@Entity('auditoria_admin')
@Index(['fecha'])
@Index(['entidad', 'entidadId'])
export class AuditoriaAdmin {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Si se elimina el usuario administrador, el registro se conserva sin autor enlazado.
  @Column({ name: 'admin_id', type: 'uuid', nullable: true })
  adminId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'admin_id' })
  admin?: User | null;

  @Column({ type: 'varchar', length: 40 })
  accion: AccionAuditoria;

  @Column({ type: 'varchar', length: 20 })
  entidad: EntidadAuditada;

  @Column({ name: 'entidad_id', type: 'uuid' })
  entidadId: string;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  detalle: Record<string, unknown>;

  @CreateDateColumn({ name: 'fecha', type: 'timestamptz' })
  fecha: Date;
}
