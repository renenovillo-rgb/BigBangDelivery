import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Categoria } from '../../entities/categoria.entity';

/** Consultas públicas del catálogo (sin sesión). Solo devuelve datos visibles para el comprador. */
@Injectable()
export class CatalogoService {
  constructor(
    @InjectRepository(Categoria) private readonly categoriaRepo: Repository<Categoria>,
  ) {}

  /** Categorías activas, para los filtros del comprador y los formularios del vendedor. */
  getCategorias() {
    return this.categoriaRepo.find({
      where: { activa: true },
      select: { id: true, nombre: true, descripcion: true, icono: true },
      order: { nombre: 'ASC' },
    });
  }
}
