import { Entity, PrimaryGeneratedColumn, Column } from 'typeorm';
import { ColumnNumericTransformer } from '../common/transformers/numeric.transformer';

@Entity('planes_suscripcion')
export class PlanSuscripcion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  nombre: string;

  @Column({ type: 'decimal', transformer: new ColumnNumericTransformer() })
  precioMensual: number;

  @Column('int')
  duracionDias: number;

  @Column('int')
  limiteProductos: number;

  @Column({ type: 'decimal', transformer: new ColumnNumericTransformer() })
  comisionPorcentaje: number;

  @Column({ default: true })
  activo: boolean;
}
