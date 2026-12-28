import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { PagosService } from './pagos.service';
import { ESTADOS_PAGO, type EstadoPagoDetalle } from './pago-estados';
import { ESCENARIOS_PRUEBA } from './proveedores/proveedor-simulado';

export class ListarPagosDto {
  @IsOptional()
  @IsIn(ESTADOS_PAGO, { message: 'Estado de pago no válido.' })
  estado?: EstadoPagoDetalle;
}

export class ConciliarPagoDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(5, 300, { message: 'Explica cómo se resolvió la diferencia (entre 5 y 300 caracteres).' })
  nota: string;
}

/** Conciliación de pagos (diagrama 4.2) para el administrador. */
@Controller('admin/pagos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('administrador')
export class PagosAdminController {
  constructor(private readonly pagosService: PagosService) {}

  @Get()
  listar(@Query() query: ListarPagosDto) {
    return this.pagosService.listarParaAdmin(query.estado);
  }

  @Patch(':id/conciliar')
  conciliar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ConciliarPagoDto) {
    return this.pagosService.conciliarDiferencia(id, dto.nota);
  }
}

/** Escenarios del proveedor simulado, para que el checkout los muestre. */
@Controller('pagos')
export class PagosPublicoController {
  @Get('escenarios-prueba')
  escenarios() {
    return Object.entries(ESCENARIOS_PRUEBA).map(([id, descripcion]) => ({ id, descripcion }));
  }
}
