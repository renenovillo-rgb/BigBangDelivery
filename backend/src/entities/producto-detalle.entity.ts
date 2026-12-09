import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import { ProductoEntity } from '../modules/seller/entities/product.entity';

@Entity('producto_detalles')
export class ProductoDetalle {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  productoId: string;

  @OneToOne(() => ProductoEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'productoId' })
  producto: ProductoEntity;

  @Column({ nullable: true })
  marca: string;

  @Column({ nullable: true })
  garantia: string;

  @Column({ nullable: true })
  dimensiones: string;

  @Column({ nullable: true })
  peso: string;

  @Column({ type: 'jsonb', nullable: true })
  caracteristicasAdicionales: Record<string, string>;

  @Column({ type: 'text', nullable: true })
  especificacionesTecnicas: string;
}