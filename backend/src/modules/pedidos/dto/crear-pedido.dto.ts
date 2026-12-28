import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsNumber,
  IsPositive,
  Length,
  ValidateIf,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IsIdentificacionEcuador } from '../../../common/validators/ecuador-id.validator';
import { MEDIOS_PAGO, type MedioPago } from '../../../entities/pedido.entity';
import { IsBoolean } from 'class-validator';
import { NOMBRES_ESCENARIOS } from '../../pagos/proveedores/proveedor-simulado';

const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ItemPedidoDto {
  @IsUUID('4', { message: 'Producto no válido.' })
  productoId: string;

  @Type(() => Number)
  @IsInt({ message: 'La cantidad debe ser un número entero.' })
  @Min(1, { message: 'La cantidad mínima es 1.' })
  @Max(100, { message: 'La cantidad máxima por producto es 100.' })
  cantidad: number;
}

/** Datos para la factura y la entrega. El correo se toma de la cuenta. */
export class FacturacionDto {
  @Transform(recortar)
  @IsString()
  @IsNotEmpty({ message: 'La cédula o el RUC es obligatorio.' })
  @IsIdentificacionEcuador({ message: 'La cédula o el RUC no es válido.' })
  identificacion: string;

  @Transform(recortar)
  @IsString()
  @Length(3, 150, { message: 'El nombre o razón social debe tener entre 3 y 150 caracteres.' })
  nombre: string;

  @Transform(recortar)
  @Matches(/^\+?\d{7,15}$/, { message: 'El teléfono debe tener entre 7 y 15 dígitos.' })
  telefono: string;

  @Transform(recortar)
  @IsString()
  @Length(5, 300, { message: 'La dirección de entrega debe tener entre 5 y 300 caracteres.' })
  direccion: string;
}

export class CrearPedidoDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'El carrito está vacío.' })
  @ArrayMaxSize(50, { message: 'Un pedido puede tener como máximo 50 productos distintos.' })
  @ValidateNested({ each: true })
  @Type(() => ItemPedidoDto)
  items: ItemPedidoDto[];

  @ValidateNested()
  @Type(() => FacturacionDto)
  facturacion: FacturacionDto;

  @IsIn(MEDIOS_PAGO, { message: 'Medio de pago no disponible. Usa tarjeta, transferencia o efectivo.' })
  medioPago: MedioPago;

  /**
   * Identifica este checkout (BR-04). El frontend lo genera al entrar al checkout y lo
   * reutiliza en cada reintento: la misma confirmación nunca crea dos pedidos ni cobra dos veces.
   */
  @IsUUID('4', { message: 'Falta el identificador del checkout.' })
  checkoutId: string;

  /** Proveedor simulado: resultado que debe dar la tarjeta de prueba. */
  @ValidateIf((o: CrearPedidoDto) => o.medioPago === 'tarjeta')
  @IsIn(NOMBRES_ESCENARIOS, { message: 'Elige un escenario de la tarjeta de prueba.' })
  escenarioPrueba?: string;

  /** Efectivo: con cuánto paga el cliente, para que el vendedor lleve el cambio. */
  @IsOptional()
  @ValidateIf((o: CrearPedidoDto) => o.medioPago === 'efectivo')
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'El monto con el que pagas no es válido.' })
  @IsPositive({ message: 'El monto con el que pagas debe ser mayor a 0.' })
  @Max(10000)
  pagaCon?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @MaxLength(30)
  cupon?: string;

  @IsOptional()
  @Transform(recortar)
  @IsString()
  @MaxLength(500, { message: 'Las notas pueden tener hasta 500 caracteres.' })
  notas?: string;
}

export class EmitirNotaCreditoPedidoDto {
  @IsString()
  @IsNotEmpty({ message: 'Debes indicar el motivo de la Nota de Crédito.' })
  @MaxLength(300)
  motivo: string;

  @IsOptional()
  @IsBoolean()
  reponerStock?: boolean;
}