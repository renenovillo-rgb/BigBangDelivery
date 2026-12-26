import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  Res,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { SriService } from '../services/sri.service';
import { EmitirFacturaPruebaDto } from '../dto/emitir-factura-prueba.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../../common/guards/roles.guard';
import { Roles } from '../../../../common/decorators/roles.decorator';
import type { Response } from 'express';

@Controller('sri/facturas')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('vendedor')
export class SriController {
  constructor(private readonly sriService: SriService) {}

  private extractUserId(req: any): string {
    return req.user?.id || req.user?.sub || req.user?.userId;
  }

  @Post('emitir-prueba')
  emitirPrueba(@Req() req: any, @Body() dto: EmitirFacturaPruebaDto) {
    return this.sriService.emitirFacturaPrueba(this.extractUserId(req), dto);
  }

  @Get()
  listar(@Req() req: any) {
    return this.sriService.listarFacturas(this.extractUserId(req));
  } 

  @Get(':id/xml')
  obtenerXml(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.sriService.obtenerXmlFactura(this.extractUserId(req), id);
  }

  @Get(':id/ride')
  async descargarRide(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.sriService.generarRideFactura(
      this.extractUserId(req),
      id,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(buffer);
  }
}