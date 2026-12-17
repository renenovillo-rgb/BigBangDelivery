import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { Categoria } from '../../entities/categoria.entity';
import { Tienda } from '../../entities/tienda.entity';
import { ProductoEntity, TipoItem } from '../seller/entities/product.entity';
import { aplicarFiltroCatalogoPublico } from './catalogo-visibilidad';
import { ListarCatalogoDto } from './dto/listar-catalogo.dto';

/** Datos públicos de la tienda que vende un producto. Sin RUC, correo ni datos personales. */
export interface TiendaPublica {
  id: string;
  nombreComercial: string;
  descripcion: string;
  direccion: string;
  horarioAtencion: string | null;
  logotipoUrl: string | null;
  categoriaPrincipal: string;
  desde: string;
  /** false: la tienda está cerrada por ahora y no recibe pedidos ni solicitudes. */
  abierta: boolean;
}

/** Producto o servicio tal como lo ve el comprador. */
export interface ProductoCatalogo {
  id: string;
  nombre: string;
  descripcion: string;
  precio: number;
  tarifaIva: number;
  tipo: TipoItem;
  imagenUrl: string | null;
  categoriaId: string;
  categoriaNombre: string | null;
  stock: number | null;
  unidadMedida: string | null;
  fechaCaducidad: string | null;
  condicionesAlmacenamiento: string | null;
  duracionServicio: string | null;
  modalidadServicio: string | null;
  cuposDiarios: number | null;
  tienda: TiendaPublica;
}

type ProductoConTienda = ProductoEntity & { tienda?: Tienda };

/** Consultas públicas del catálogo (sin sesión). Solo devuelve datos visibles para el comprador. */
@Injectable()
export class CatalogoService {
  constructor(
    @InjectRepository(Categoria) private readonly categoriaRepo: Repository<Categoria>,
    @InjectRepository(ProductoEntity) private readonly productoRepo: Repository<ProductoEntity>,
  ) {}

  /** Categorías activas, para los filtros del comprador y los formularios del vendedor. */
  getCategorias() {
    return this.categoriaRepo.find({
      where: { activa: true },
      select: { id: true, nombre: true, descripcion: true, icono: true },
      order: { nombre: 'ASC' },
    });
  }

  async getProductos(filtros: ListarCatalogoDto) {
    const page = filtros.page ?? 1;
    const limit = filtros.limit ?? 24;
    const qb = this.consultaBase();

    if (filtros.tipo === 'servicios') {
      qb.andWhere('p.tipo = :servicio', { servicio: TipoItem.SERVICIO });
    } else if (filtros.tipo === 'productos') {
      qb.andWhere('p.tipo <> :servicio', { servicio: TipoItem.SERVICIO });
    }
    if (filtros.categoriaId) {
      qb.andWhere('p.categoriaId = :categoriaId', { categoriaId: filtros.categoriaId });
    }
    if (filtros.tiendaId) {
      qb.andWhere('t.id = :tiendaId', { tiendaId: filtros.tiendaId });
    }
    if (filtros.q) {
      // Se escapan % y _ para que se busquen como texto.
      const patron = `%${filtros.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      qb.andWhere('(p.nombre ILIKE :patron OR t.nombreComercial ILIKE :patron)', { patron });
    }

    const [productos, total] = await qb
      .orderBy('p.fechaRevision', 'DESC', 'NULLS LAST')
      .addOrderBy('p.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return { items: productos.map((p) => this.aPublico(p)), total, page, limit };
  }

  async getProducto(id: string): Promise<ProductoCatalogo> {
    const producto = await this.consultaBase().andWhere('p.id = :id', { id }).getOne();
    if (!producto) {
      throw new NotFoundException('Este producto no existe o ya no está disponible.');
    }
    return this.aPublico(producto);
  }

  /** Productos visibles con su tienda aprobada (la regla de visibilidad garantiza que exista). */
  private consultaBase(): SelectQueryBuilder<ProductoEntity> {
    const qb = this.productoRepo
      .createQueryBuilder('p')
      .innerJoin('p.vendedor', 'pv')
      .innerJoinAndMapOne('p.tienda', Tienda, 't', 't.vendedorId = pv.usuarioId')
      .where('1 = 1');
    return aplicarFiltroCatalogoPublico(qb, 'p');
  }

  private aPublico(p: ProductoConTienda): ProductoCatalogo {
    const t = p.tienda!;
    return {
      id: p.id,
      nombre: p.nombre,
      descripcion: p.descripcion,
      precio: p.precio,
      tarifaIva: p.tarifaIva,
      tipo: p.tipo,
      imagenUrl: p.imagenUrl ?? null,
      categoriaId: p.categoriaId,
      categoriaNombre: p.categoriaNombre ?? null,
      stock: p.stock ?? null,
      unidadMedida: p.unidadMedida ?? null,
      fechaCaducidad: p.fechaCaducidad ?? null,
      condicionesAlmacenamiento: p.condicionesAlmacenamiento ?? null,
      duracionServicio: p.duracionServicio ?? null,
      modalidadServicio: p.modalidadServicio ?? null,
      cuposDiarios: p.cuposDiarios ?? null,
      tienda: {
        id: t.id,
        nombreComercial: t.nombreComercial,
        descripcion: t.descripcion,
        direccion: t.direccion,
        horarioAtencion: t.horarioAtencion ?? null,
        logotipoUrl: t.logotipoUrl ?? null,
        categoriaPrincipal: t.categoriaPrincipal,
        desde: t.fechaCreacion.toISOString(),
        abierta: t.abierta,
      },
    };
  }
}
