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
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import type { EstadoPedido } from '../../entities/pedido.entity';
import { PedidosService } from './pedidos.service';
import { CrearPedidoDto } from './dto/crear-pedido.dto';
import {
  AvanzarPedidoDto,
  CancelarPedidoCompradorDto,
  CancelarPedidoVendedorDto,
} from './dto/gestion-pedido.dto';

const ESTADOS: EstadoPedido[] = ['PENDIENTE', 'CONFIRMADO', 'EN_PREPARACION', 'LISTO', 'COMPLETADO', 'CANCELADO'];

const usuarioId = (req: any): string => req.user?.id || req.user?.sub || req.user?.userId;

/** Pedidos del comprador: crear desde el carrito, ver su historial y cancelar. */
@Controller('comprador/pedidos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('comprador')
export class CompradorPedidosController {
  constructor(private readonly pedidosService: PedidosService) {}

  @Post()
  crear(@Req() req: any, @Body() dto: CrearPedidoDto) {
    return this.pedidosService.crearPedidos(usuarioId(req), dto);
  }

  @Get()
  listar(@Req() req: any) {
    return this.pedidosService.misPedidos(usuarioId(req));
  }

  @Get(':id')
  detalle(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.pedidosService.miPedido(usuarioId(req), id);
  }

  @Patch(':id/cancelar')
  cancelar(
    @Req() req: any,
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
  listar(@Req() req: any, @Query('estado') estado?: string) {
    if (estado && !ESTADOS.includes(estado as EstadoPedido)) {
      throw new BadRequestException(`estado debe ser uno de: ${ESTADOS.join(', ')}.`);
    }
    return this.pedidosService.pedidosDeTienda(usuarioId(req), estado as EstadoPedido | undefined);
  }

  @Patch(':id/estado')
  avanzar(@Req() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AvanzarPedidoDto) {
    return this.pedidosService.avanzar(usuarioId(req), id, dto);
  }

  @Patch(':id/cancelar')
  cancelar(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelarPedidoVendedorDto,
  ) {
    return this.pedidosService.cancelarComoVendedor(usuarioId(req), id, dto.motivo);
  }
}
