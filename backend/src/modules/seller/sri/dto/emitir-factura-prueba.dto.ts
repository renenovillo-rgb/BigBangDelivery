import {
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsIdentificacionEcuador } from '../../validators/ecuador-id.validator';


export class ItemFacturaDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(25)
  codigoPrincipal: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  descripcion: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  cantidad: number;

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  precioUnitario: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  descuento?: number;

  @IsOptional()
  @IsIn([0, 15], { message: 'La tarifa de IVA debe ser 0 o 15.' })
  tarifaIva?: 0 | 15;
}

export class EmitirFacturaPruebaDto {
  @IsIn(['04', '05', '06', '07'], {
    message: 'Tipo de identificación inválido (04=RUC, 05=Cédula, 06=Pasaporte, 07=Consumidor Final).',
  })
  clienteTipoIdentificacion: '04' | '05' | '06' | '07';

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  @IsIdentificacionEcuador('clienteTipoIdentificacion', {
    message: 'La identificación del cliente no coincide con el tipo seleccionado o su dígito verificador es inválido.',
  })
  clienteIdentificacion: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(250)
  clienteRazonSocial: string;

  @IsOptional()
  @IsEmail({}, { message: 'El correo del comprador no es válido.' })
  clienteEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  clienteDireccion?: string;

  @IsOptional()
  @IsIn(['01', '19', '20'], {
    message: 'Forma de pago inválida (01=Sin sist. financiero, 19=Tarjeta crédito, 20=Otros con sist. financiero).',
  })
  formaPago?: '01' | '19' | '20';

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemFacturaDto)
  items: ItemFacturaDto[];
}