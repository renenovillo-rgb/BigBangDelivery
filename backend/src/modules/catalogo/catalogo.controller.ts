import { Controller, Get } from '@nestjs/common';
import { CatalogoService } from './catalogo.service';

/** Rutas públicas del catálogo: no requieren sesión. */
@Controller('catalogo')
export class CatalogoController {
  constructor(private readonly catalogoService: CatalogoService) {}

  @Get('categorias')
  getCategorias() {
    return this.catalogoService.getCategorias();
  }
}
