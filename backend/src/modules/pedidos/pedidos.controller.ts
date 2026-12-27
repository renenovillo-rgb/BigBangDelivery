import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import type { EstadoPedido } from '../../entities/pedido.entity';
import { PedidosService } from './pedidos.service';
import { CrearPedidoDto, EmitirNotaCreditoPedidoDto } from './dto/crear-pedido.dto';
import {
  AvanzarPedidoDto,
  CancelarPedidoCompradorDto,
  CancelarPedidoVendedorDto,
} from './dto/gestion-pedido.dto';

const ESTADOS: EstadoPedido[] = [
  'PENDIENTE',
  'CONFIRMADO',
  'EN_PREPARACION',
  'LISTO',
  'COMPLETADO',
  'CANCELADO',
];

interface AuthenticatedRequest {
  user?: {
    id?: string;
    sub?: string;
    userId?: string;
  };
}

const usuarioId = (req: AuthenticatedRequest): string => {
  const id = req.user?.id ?? req.user?.sub ?? req.user?.userId;
  if (!id) {
    throw new UnauthorizedException('No se pudo determinar la identidad del usuario.');
  }
  return id;
};

/** Pedidos del comprador: crear desde el carrito, validar cupón, ver su historial y cancelar. */
@Controller('comprador/pedidos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('comprador')
export class CompradorPedidosController {
  constructor(private readonly pedidosService: PedidosService) {}

  @Post()
  crear(@Req() req: AuthenticatedRequest, @Body() dto: CrearPedidoDto) {
    return this.pedidosService.crearPedidos(usuarioId(req), dto);
  }

  @Get()
  listar(@Req() req: AuthenticatedRequest) {
    return this.pedidosService.misPedidos(usuarioId(req));
  }

  @Get('validar-cupon')
  validarCupon(
    @Req() req: AuthenticatedRequest,
    @Query('codigo') codigo?: string,
    @Query('subtotal') subtotalRaw?: string,
  ) {
    let subtotal: number | undefined;
    if (subtotalRaw !== undefined && subtotalRaw.trim() !== '') {
      const parsed = Number(subtotalRaw);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new BadRequestException('El subtotal debe ser un número válido mayor o igual a 0.');
      }
      subtotal = parsed;
    }
    return this.pedidosService.consultarValidezCupon(usuarioId(req), codigo, subtotal);
  }

  @Get(':id')
  detalle(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pedidosService.miPedido(usuarioId(req), id);
  }

  @Patch(':id/cancelar')
  cancelar(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelarPedidoCompradorDto,
  ) {
    return this.pedidosService.cancelarComoComprador(usuarioId(req), id, dto.motivo);
  }
}

/** Pedidos que recibe la tienda del vendedor. */
@Controller('vendedor/pedidos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('vendedor')
export class VendedorPedidosController {
  constructor(private readonly pedidosService: PedidosService) {}

  @Get()
  listar(@Req() req: AuthenticatedRequest, @Query('estado') estado?: string) {
    if (estado && !ESTADOS.includes(estado as EstadoPedido)) {
      throw new BadRequestException(`estado debe ser uno de: ${ESTADOS.join(', ')}.`);
    }
    return this.pedidosService.pedidosDeTienda(usuarioId(req), estado as EstadoPedido | undefined);
  }

  @Patch(':id/estado')
  avanzar(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AvanzarPedidoDto,
  ) {
    return this.pedidosService.avanzar(usuarioId(req), id, dto);
  }

  @Patch(':id/cancelar')
  cancelar(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelarPedidoVendedorDto,
  ) {
    return this.pedidosService.cancelarComoVendedor(usuarioId(req), id, dto.motivo);
  }

  @Get('penalizaciones')
  penalizaciones(@Req() req: AuthenticatedRequest) {
    return this.pedidosService.penalizacionesDeTienda(usuarioId(req));
  }

  @Post(':id/nota-credito')
  emitirNotaCredito(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EmitirNotaCreditoPedidoDto,
  ) {
    return this.pedidosService.emitirNotaCreditoPorDevolucion(usuarioId(req), id, dto);
  }
}
