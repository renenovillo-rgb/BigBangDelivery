import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AdminPanelService } from './admin-panel.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UpdateEstadoTiendaDto } from './dto/update-estado-tienda.dto';
import { ModerarHistoriaDto } from './dto/moderar-historia.dto';
import { CreateCategoriaDto, UpdateCategoriaDto } from './dto/categoria.dto';
import { UpdateEstadoUsuarioDto } from './dto/update-estado-usuario.dto';
import { ModerarProductoDto } from './dto/moderar-producto.dto';
import { ESTADOS_MODERACION, type EstadoModeracion } from './admin-panel.service';
import { ModerarSolicitudPerfilDto } from './dto/moderar-solicitud-perfil.dto';
import type { Response } from 'express';

// Declarada localmente (no importada) para ser segura con isolatedModules + emitDecoratorMetadata.
interface AuthenticatedRequest {
  user?: { id?: string };
}

function adminIdDe(req: AuthenticatedRequest): string {
  const id = req.user?.id;
  if (typeof id !== 'string' || id.length === 0) {
    // Falla cerrado: nunca ejecutar acciones administrativas sin identidad conocida.
    throw new UnauthorizedException('No se pudo determinar la identidad del administrador');
  }
  return id;
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('administrador')
export class AdminPanelController {
  constructor(private readonly adminService: AdminPanelService) {}

  @Get('dashboard-stats')
  getDashboardStats() {
    return this.adminService.getDashboardStats();
  }

  @Get('stores')
  getTiendas(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getTiendas(page, limit);
  }

  @Patch('stores/:id/status')
  updateEstadoTienda(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEstadoTiendaDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.updateEstadoTienda(id, dto.estado, adminIdDe(req), dto.motivo);
  }

  @Get('stories')
  getHistorias(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getHistorias(page, limit);
  }

  @Patch('stories/:id/moderate')
  moderarHistoria(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerarHistoriaDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.moderarHistoria(id, dto.estado, dto.observacionesAdmin, adminIdDe(req));
  }

  @Get('categories')
  getCategorias(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getCategorias(page, limit);
  }

  @Post('categories')
  crearCategoria(@Body() dto: CreateCategoriaDto, @Req() req: AuthenticatedRequest) {
    return this.adminService.crearCategoria(dto, adminIdDe(req));
  }

  @Patch('categories/:id')
  updateCategoria(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoriaDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.updateCategoria(id, dto, adminIdDe(req));
  }

  @Get('users')
  getUsuarios(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getUsuarios(page, limit);
  }

  @Patch('users/:id/status')
  updateEstadoUsuario(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEstadoUsuarioDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.updateEstadoUsuario(id, dto.estado, adminIdDe(req));
  }

  @Get('orders')
  getPedidos(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getPedidos(page, limit);
  }

  @Patch('orders/:id/cancel')
  cancelarPedido(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.adminService.cancelarPedido(id, adminIdDe(req));
  }

  @Get('products')
  getProductosModeracion(
    @Query('estado', new DefaultValuePipe('PENDIENTE_REVISION')) estado: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    if (!(ESTADOS_MODERACION as readonly string[]).includes(estado)) {
      throw new BadRequestException(
        `estado debe ser uno de: ${ESTADOS_MODERACION.join(', ')}`,
      );
    }
    return this.adminService.getProductosModeracion(estado as EstadoModeracion, page, limit);
  }

  @Patch('products/:id/moderate')
  moderarProducto(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerarProductoDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.moderarProducto(id, dto.decision, dto.motivo, adminIdDe(req));
  }

  @Get('audit')
  getAuditoria(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getAuditoria(page, limit);
  }

  @Get('subscriptions')
  getSuscripciones(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getSuscripciones(page, limit);
  }

  @Get('commissions')
  getComisiones(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(200), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getComisiones(page, limit);
  }

  @Patch('commissions/:id/liquidate')
  liquidarComision(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.liquidarComision(id, adminIdDe(req));
  }

  @Get('profile-requests')
  getSolicitudesPerfil(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
  ) {
    return this.adminService.getSolicitudesPerfil(page, limit);
  }

  @Patch('profile-requests/:id/moderate')
  moderarSolicitudPerfil(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerarSolicitudPerfilDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.moderarSolicitudPerfil(
      id,
      dto.estado,
      dto.respuestaAdmin,
      adminIdDe(req),
    );
  }

  @Get('commissions/:id/pdf')
  async descargarPdfComision(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.adminService.generarPdfComision(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }

  @Post('commissions/:id/emit-sri')
  emitirSriComision(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminService.emitirSriComision(id);
  }

  @Get('commissions/:id/sri-pdf')
  async descargarRideComision(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.adminService.generarRideComision(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': buffer.length,
    });
    res.end(buffer);
  }
}