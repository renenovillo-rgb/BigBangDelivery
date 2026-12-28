import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { PerfilVendedorEntity } from '../../entities/perfil-vendedor.entity';

export enum EstadoComprobanteSri {
  PENDIENTE = 'PENDIENTE',
  FIRMADA = 'FIRMADA',
  RECIBIDA = 'RECIBIDA',
  AUTORIZADA = 'AUTORIZADA',
  DEVUELTA = 'DEVUELTA',
  NO_AUTORIZADA = 'NO_AUTORIZADA',
  ANULADA = 'ANULADA'
}

@Entity('facturas_sri')
@Index('UQ_facturas_sri_vendedor_secuencial_tipo', ['vendedorId', 'secuencial', 'tipoComprobante'], { unique: true })
export class FacturaSriEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'vendedor_id', type: 'uuid', nullable: true })
  vendedorId: string | null;

  @ManyToOne(() => PerfilVendedorEntity, { nullable: true, onDelete: 'RESTRICT' })
@JoinColumn({ name: 'vendedor_id' })
  vendedor: PerfilVendedorEntity | null;

  // Opcional por ahora; se enlazará al UUID del pedido cuando se integre el módulo comprador
  @Column({ name: 'pedido_id', type: 'uuid', nullable: true })
  pedidoId: string | null;

  @Column({name: 'tipo_comprobante', type: 'varchar', length: 2, default: '01'})
  tipoComprobante: string; //01=factura, 04=nota credito

  @Column({name:'factura_modificada_id', type: 'uuid', nullable:true})
  facturaModificadaId:string | null;

  // Secuencial de 9 dígitos por tienda (ej. "000000001")
  @Column({ type: 'varchar', length: 9 })
  secuencial: string;

  // Formato completo: 001-001-000000001
  @Column({ name: 'numero_factura', type: 'varchar', length: 17 })
  numeroFactura: string;

  // Clave de acceso oficial de 49 dígitos (Módulo 11)
  @Column({ name: 'clave_acceso', type: 'varchar', length: 49, unique: true })
  claveAcceso: string;

  @Column({ type: 'varchar', length: 1, default: '1' }) // 1 = Pruebas, 2 = Producción
  ambiente: string;

  @Column({
    name: 'estado_sri',
    type: 'enum',
    enum: EstadoComprobanteSri,
    default: EstadoComprobanteSri.PENDIENTE,
  })
  estadoSri: EstadoComprobanteSri;

  // Datos del comprador registrados en la factura
  @Column({ name: 'cliente_tipo_identificacion', type: 'varchar', length: 2 }) // 04=RUC, 05=Cédula, 07=Consumidor Final
  clienteTipoIdentificacion: string;

  @Column({ name: 'cliente_identificacion', type: 'varchar', length: 20 })
  clienteIdentificacion: string;

  @Column({ name: 'cliente_razon_social', type: 'varchar', length: 250 })
  clienteRazonSocial: string;

  @Column({ name: 'cliente_email', type: 'varchar', length: 150, nullable: true })
  clienteEmail: string | null;

  // Totales tributarios
  @Column({ name: 'subtotal_sin_impuestos', type: 'decimal', precision: 10, scale: 2 })
  subtotalSinImpuestos: number;

  @Column({ name: 'subtotal_iva_15', type: 'decimal', precision: 10, scale: 2 })
  subtotalIva15: number;

  @Column({ name: 'valor_iva', type: 'decimal', precision: 10, scale: 2 })
  valorIva: number;

  @Column({ name: 'importe_total', type: 'decimal', precision: 10, scale: 2 })
  importeTotal: number;

  // Respaldos XML y respuesta del SRI
  @Column({ name: 'xml_generado', type: 'text' })
  xmlGenerado: string;

  @Column({ name: 'xml_autorizado', type: 'text', nullable: true })
  xmlAutorizado: string | null;

  @Column({ name: 'fecha_autorizacion', type: 'timestamptz', nullable: true })
  fechaAutorizacion: Date | null;

  @Column({ name: 'mensajes_error', type: 'text', nullable: true })
  mensajesError: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'fecha_emision' })
  fechaEmision: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'fecha_actualizacion' })
  fechaActualizacion: Date;
}