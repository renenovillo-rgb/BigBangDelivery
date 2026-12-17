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
import { SolicitudesServicioService } from './solicitudes-servicio.service';
import {
  AceptarSolicitudDto,
  CancelarSolicitudCompradorDto,
  CrearSolicitudServicioDto,
  MotivoVendedorDto,
} from './dto/solicitud-servicio.dto';

interface AuthenticatedRequest {
  user?: { id?: string; sub?: string; userId?: string };
}

const usuarioId = (req: AuthenticatedRequest): string => {
  const id = req.user?.id ?? req.user?.sub ?? req.user?.userId;
  if (!id) throw new UnauthorizedException('No se pudo determinar la identidad del usuario.');
  return id;
};

/** El comprador pide servicios, ve sus solicitudes y puede cancelarlas. */
@Controller('comprador/solicitudes-servicio')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('comprador')
export class CompradorSolicitudesController {
  constructor(private readonly servicio: SolicitudesServicioService) {}

  @Post()
  crear(@Req() req: AuthenticatedRequest, @Body() dto: CrearSolicitudServicioDto) {
    return this.servicio.crear(usuarioId(req), dto);
  }

  @Get()
  listar(@Req() req: AuthenticatedRequest) {
    return this.servicio.misSolicitudes(usuarioId(req));
  }

  @Patch(':id/cancelar')
  cancelar(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelarSolicitudCompradorDto,
  ) {
    return this.servicio.cancelarComoComprador(usuarioId(req), id, dto.motivo);
  }
}

/** El prestador responde las solicitudes de los servicios de su tienda. */
@Controller('vendedor/solicitudes-servicio')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('vendedor')
export class VendedorSolicitudesController {
  constructor(private readonly servicio: SolicitudesServicioService) {}

  @Get()
  listar(@Req() req: AuthenticatedRequest, @Query('estado') estado?: string) {
    if (estado !== undefined && !SolicitudesServicioService.esEstado(estado)) {
      throw new BadRequestException('Estado no válido.');
    }
    return this.servicio.deTienda(usuarioId(req), estado);
  }

  @Patch(':id/aceptar')
  aceptar(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AceptarSolicitudDto,
  ) {
    return this.servicio.aceptar(usuarioId(req), id, dto);
  }

  @Patch(':id/rechazar')
  rechazar(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotivoVendedorDto,
  ) {
    return this.servicio.rechazar(usuarioId(req), id, dto.motivo);
  }

  @Patch(':id/completar')
  completar(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.completar(usuarioId(req), id);
  }

  @Patch(':id/cancelar')
  cancelar(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotivoVendedorDto,
  ) {
    return this.servicio.cancelarComoVendedor(usuarioId(req), id, dto.motivo);
  }
}
