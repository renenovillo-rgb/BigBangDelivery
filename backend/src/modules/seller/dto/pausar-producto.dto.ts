import { IsBoolean } from 'class-validator';

export class PausarProductoDto {
  /** true oculta el producto del catálogo; false lo vuelve a mostrar sin nueva revisión. */
  @IsBoolean()
  pausado: boolean;
}
