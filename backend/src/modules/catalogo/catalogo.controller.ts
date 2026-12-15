import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { CatalogoService } from './catalogo.service';
import { ListarCatalogoDto } from './dto/listar-catalogo.dto';

/** Rutas públicas del catálogo: no requieren sesión. */
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogoService: CatalogoService) {}

  @Get('categorias')
  getCategorias() {
    return this.catalogoService.getCategorias();
  }

  @Get('productos')
  getProductos(@Query() filtros: ListarCatalogoDto) {
    return this.catalogoService.getProductos(filtros);
  }

  @Get('productos/:id')
  getProducto(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogoService.getProducto(id);
  }
}
