import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  Res,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { EstadoProducto, TipoItem } from '../entities/product.entity';
import { UpdateProductDto } from '../dto/update-product.dto';
import { CreateStoryRequestDto } from '../dto/create-story-request.dto';
import { CreateProductDto } from '../dto/create-product.dto';
import { CreateProfileRequestDto } from '../dto/create-profile-request.dto';
import { SellerService } from '../service/seller.service';
import { UpdateStoryRequestDto } from '../dto/update-story-request.dto';
import { PausarProductoDto } from '../dto/pausar-producto.dto';
import { ConfigurarTiendaDto } from '../dto/configurar-tienda.dto';
import { CambiarAperturaDto } from '../dto/cambiar-apertura.dto';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import 'multer';
import { SriService } from '../sri/services/sri.service';
import { AdminPanelService } from '../../admin-panel/admin-panel.service';

@Controller('vendedor')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('vendedor')
export class SellerController {
  constructor(private readonly sellerService: SellerService, private readonly adminPanelService: AdminPanelService,
  private readonly sriService: SriService,) {}

  // Extrae el ID del usuario sin importar si jwt.strategy.ts lo guarda como 'id' o 'sub'
  private extractUserId(req: any): string {
    return req.user?.id || req.user?.sub || req.user?.userId;
  }

  // --- TIENDA (configuración inicial) ---
  @Get('tienda')
  getMiTienda(@Req() req: any) {
    return this.sellerService.getMiTienda(this.extractUserId(req));
  }

  @Post('tienda')
  configurarTienda(@Req() req: any, @Body() dto: ConfigurarTiendaDto) {
    return this.sellerService.configurarTienda(this.extractUserId(req), dto);
  }

  /** Interruptor "Tienda abierta": cerrada, no recibe pedidos ni solicitudes nuevas. */
  @Patch('tienda/abierta')
  cambiarApertura(@Req() req: any, @Body() dto: CambiarAperturaDto) {
    return this.sellerService.cambiarApertura(this.extractUserId(req), dto.abierta);
  }

  // --- PERFIL ---
  @Get('perfil')
  getPerfil(@Req() req: any) {
    return this.sellerService.getPerfil(this.extractUserId(req));
  }

  @Post('perfil/solicitud-cambio')
  solicitarCambioPerfil(@Req() req: any, @Body() dto: CreateProfileRequestDto) {
    return this.sellerService.crearSolicitudCambioPerfil(this.extractUserId(req), dto);
  }

  // --- PRODUCTOS ---
  @Get('productos')
  getProductos(
    @Req() req: any,
    @Query('tipo') tipo?: TipoItem,
    @Query('estado') estado?: EstadoProducto,
  ) {
    return this.sellerService.getProductos(this.extractUserId(req), tipo, estado);
  }

  @Get('productos/plantilla-excel')
  async descargarPlantillaExcel(@Res() res: Response) {
    const buffer = await this.sellerService.generarPlantillaProductosExcel();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="plantilla-productos.xlsx"',
    );
    res.send(buffer);
  }

  @Post('productos/importar-excel')
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: { fileSize: 5 * 1024 * 1024 }, // Máx 5 MB
    }),
  )
  importarProductosExcel(
    @Req() req: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Debes adjuntar un archivo Excel en el campo "archivo".');
    }
    const esXlsx =
      file.originalname.toLowerCase().endsWith('.xlsx') ||
      file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (!esXlsx) {
      throw new BadRequestException('Solo se permiten archivos .xlsx.');
    }
    return this.sellerService.importarProductosExcel(this.extractUserId(req), file.buffer);
  }

  /** Carga de inventario desde un CSV (una fila por producto, columna "tipo"). */
  @Post('productos/importar-csv')
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: { fileSize: 2 * 1024 * 1024 }, // Máx 2 MB
    }),
  )
  importarProductosCsv(
    @Req() req: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Debes adjuntar un archivo CSV en el campo "archivo".');
    }
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      throw new BadRequestException('Solo se permiten archivos .csv.');
    }
    return this.sellerService.importarProductosCsv(this.extractUserId(req), file.buffer);
  }

  @Post('productos')
  createProducto(@Req() req: any, @Body() dto: CreateProductDto) {
    return this.sellerService.createProducto(this.extractUserId(req), dto);
  }

  @Put('productos/:id')
  updateProducto(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.sellerService.updateProducto(this.extractUserId(req), id, dto);
  }

  @Patch('productos/:id/pausa')
  pausarProducto(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PausarProductoDto,
  ) {
    return this.sellerService.pausarProducto(this.extractUserId(req), id, dto.pausado);
  }

  @Delete('productos/:id')
  deleteProducto(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.sellerService.deleteProducto(this.extractUserId(req), id);
  }

  // --- HISTORIAS ---
  @Get('historias')
  getHistorias(@Req() req: any) {
    return this.sellerService.getHistorias(this.extractUserId(req));
  }

  @Post('historias')
  createHistoria(@Req() req: any, @Body() dto: CreateStoryRequestDto) {
    return this.sellerService.createHistoria(this.extractUserId(req), dto);
  }

  @Put('historias/:id')
  updateHistoria(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStoryRequestDto,
  ) {
    return this.sellerService.updateHistoria(this.extractUserId(req), id, dto);
  }

  // --- LIQUIDACIONES / COMISIONES ---
  @Get('comisiones')
  getMisComisiones(@Req() req: any) {
    return this.sellerService.getMisComisiones(this.extractUserId(req));
  }

  @Get('comisiones/:id/pdf')
  async descargarPdfComision(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    await this.sellerService.validarPropiedadComision(this.extractUserId(req), id);
    const { buffer, filename } = await this.adminPanelService.generarPdfComision(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  @Get('comisiones/:id/sri-pdf')
  async descargarRideComision(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const comision = await this.sellerService.validarPropiedadComision(
      this.extractUserId(req),
      id,
    );
    if (!comision.facturaSriId) {
      throw new BadRequestException('Esta liquidación aún no tiene factura emitida al SRI.');
    }
    const { buffer, filename } = await this.sriService.generarRideFacturaInterno(
      comision.facturaSriId,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }
}