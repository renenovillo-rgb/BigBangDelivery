import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  ESTADOS_SOLICITUD_SERVICIO,
  SolicitudServicio,
  type EstadoSolicitudServicio,
} from '../../entities/solicitud-servicio.entity';
import { Tienda } from '../../entities/tienda.entity';
import { User } from '../users/entities/user.entity';
import {
  ModalidadServicio,
  ProductoEntity,
  TipoItem,
} from '../seller/entities/product.entity';
import { aplicarFiltroCatalogoPublico } from '../catalogo/catalogo-visibilidad';
import type {
  AceptarSolicitudDto,
  CrearSolicitudServicioDto,
} from './dto/solicitud-servicio.dto';

/** Solicitudes abiertas que un comprador puede tener a la vez (evita abusos). */
const MAX_PENDIENTES_POR_COMPRADOR = 5;
const ABIERTAS: EstadoSolicitudServicio[] = ['PENDIENTE', 'ACEPTADA'];

type ServicioConTienda = ProductoEntity & { tienda: Tienda };

@Injectable()
export class SolicitudesServicioService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(SolicitudServicio)
    private readonly solicitudRepo: Repository<SolicitudServicio>,
    @InjectRepository(Tienda)
    private readonly tiendaRepo: Repository<Tienda>,
  ) {}

  // ───────────────────────── Comprador ─────────────────────────

  async crear(compradorId: string, dto: CrearSolicitudServicioDto) {
    return this.dataSource.transaction(async (manager) => {
      // Bloquear al comprador serializa sus solicitudes: evita duplicados por doble clic.
      const comprador = await manager.findOne(User, {
        where: { id: compradorId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!comprador || comprador.estado !== 'activo') {
        throw new ForbiddenException('Tu cuenta no está activa para solicitar servicios.');
      }

      const servicio = await this.servicioVisible(manager, dto.servicioId);
      if (!servicio) {
        throw new NotFoundException('Este servicio ya no está disponible.');
      }
      if (!servicio.tienda.abierta) {
        throw new ConflictException(
          `${servicio.tienda.nombreComercial} está cerrada por ahora y no recibe solicitudes. Inténtalo más tarde.`,
        );
      }
      if (servicio.tipo !== TipoItem.SERVICIO) {
        throw new BadRequestException(
          `"${servicio.nombre}" es un producto: agrégalo al carrito para comprarlo.`,
        );
      }

      const direccion = dto.direccion?.trim() || null;
      if (servicio.modalidadServicio === ModalidadServicio.A_DOMICILIO && (!direccion || direccion.length < 5)) {
        throw new BadRequestException('Este servicio es a domicilio: indica la dirección donde lo necesitas.');
      }

      const abiertas = await manager.find(SolicitudServicio, {
        where: { compradorId, estado: In(ABIERTAS) },
        select: { id: true, servicioId: true, estado: true },
      });
      if (abiertas.some((s) => s.servicioId === servicio.id)) {
        throw new ConflictException(
          'Ya tienes una solicitud abierta para este servicio. Revísala en "Pedidos realizados".',
        );
      }
      if (abiertas.filter((s) => s.estado === 'PENDIENTE').length >= MAX_PENDIENTES_POR_COMPRADOR) {
        throw new ConflictException(
          `Tienes ${MAX_PENDIENTES_POR_COMPRADOR} solicitudes esperando respuesta. Espera a que te respondan o cancela alguna.`,
        );
      }

      const [{ numero }] = await manager.query<{ numero: string }[]>(
        `SELECT nextval('solicitudes_servicio_numero_seq') AS numero`,
      );

      const solicitud = manager.create(SolicitudServicio, {
        numeroSolicitud: `SRV-${String(numero).padStart(6, '0')}`,
        servicioId: servicio.id,
        tiendaId: servicio.tienda.id,
        compradorId,
        nombreServicio: servicio.nombre,
        unidadMedida: servicio.unidadMedida || 'servicio', // los servicios no siempre tienen unidad
        tarifaReferencial: Number(servicio.precio),
        tarifaIva: servicio.tarifaIva ?? 15,
        modalidad: servicio.modalidadServicio ?? null,
        nombreCliente: [comprador.nombres, comprador.apellidos].filter(Boolean).join(' '),
        emailCliente: comprador.email,
        telefonoCliente: dto.telefono,
        direccionServicio: direccion,
        plazo: dto.plazo,
        detalle: dto.detalle,
        estado: 'PENDIENTE',
      });
      const guardada = await manager.save(solicitud);
      guardada.tienda = servicio.tienda;
      return this.aVista(guardada);
    });
  }

  async misSolicitudes(compradorId: string) {
    const lista = await this.solicitudRepo.find({
      where: { compradorId },
      relations: { tienda: true },
      order: { fechaCreacion: 'DESC' },
      take: 200,
    });
    return lista.map((s) => this.aVista(s));
  }

  /** El comprador puede cancelar mientras el servicio no se haya completado. */
  cancelarComoComprador(compradorId: string, id: string, motivo?: string) {
    return this.cambiarEstado(
      { id, compradorId },
      ABIERTAS,
      'Esta solicitud ya terminó y no se puede cancelar.',
      (s) => {
        s.estado = 'CANCELADA';
        s.canceladoPor = 'comprador';
        s.motivoCancelacion = motivo?.trim() || null;
      },
    );
  }

  // ───────────────────────── Vendedor ─────────────────────────

  async deTienda(usuarioId: string, estado?: EstadoSolicitudServicio) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    const lista = await this.solicitudRepo.find({
      where: { tiendaId: tienda.id, ...(estado ? { estado } : {}) },
      order: { fechaCreacion: 'DESC' },
      take: 200,
    });
    return lista.map((s) => this.aVista(s));
  }

  async aceptar(usuarioId: string, id: string, dto: AceptarSolicitudDto) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    return this.cambiarEstado(
      { id, tiendaId: tienda.id },
      ['PENDIENTE'],
      'Solo puedes aceptar solicitudes pendientes.',
      (s) => {
        s.estado = 'ACEPTADA';
        s.precioAcordado = dto.precioAcordado ?? null;
        s.respuestaVendedor = dto.mensaje?.trim() || null;
      },
    );
  }

  async rechazar(usuarioId: string, id: string, motivo: string) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    return this.cambiarEstado(
      { id, tiendaId: tienda.id },
      ['PENDIENTE'],
      'Solo puedes rechazar solicitudes pendientes. Si ya la aceptaste, cancélala.',
      (s) => {
        s.estado = 'RECHAZADA';
        s.respuestaVendedor = motivo;
      },
    );
  }

  async completar(usuarioId: string, id: string) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    return this.cambiarEstado(
      { id, tiendaId: tienda.id },
      ['ACEPTADA'],
      'Solo puedes completar solicitudes que aceptaste.',
      (s) => {
        s.estado = 'COMPLETADA';
      },
    );
  }

  async cancelarComoVendedor(usuarioId: string, id: string, motivo: string) {
    const tienda = await this.tiendaDelVendedor(usuarioId);
    return this.cambiarEstado(
      { id, tiendaId: tienda.id },
      ['ACEPTADA'],
      'Solo puedes cancelar solicitudes que aceptaste. Si está pendiente, recházala.',
      (s) => {
        s.estado = 'CANCELADA';
        s.canceladoPor = 'vendedor';
        s.motivoCancelacion = motivo;
      },
    );
  }

  static esEstado(valor: string): valor is EstadoSolicitudServicio {
    return (ESTADOS_SOLICITUD_SERVICIO as readonly string[]).includes(valor);
  }

  // ───────────────────────── Internos ─────────────────────────

  /** Cambia el estado con la fila bloqueada, para que dos acciones a la vez no se pisen. */
  private async cambiarEstado(
    where: { id: string; compradorId?: string; tiendaId?: string },
    desde: EstadoSolicitudServicio[],
    mensajeConflicto: string,
    aplicar: (s: SolicitudServicio) => void,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const solicitud = await manager.findOne(SolicitudServicio, {
        where,
        lock: { mode: 'pessimistic_write' },
      });
      if (!solicitud) throw new NotFoundException('Solicitud no encontrada.');
      if (!desde.includes(solicitud.estado)) throw new ConflictException(mensajeConflicto);
      aplicar(solicitud);
      const guardada = await manager.save(solicitud);
      // FOR UPDATE no admite el lado opcional de un JOIN: la tienda se carga aparte.
      guardada.tienda = (await manager.findOne(Tienda, { where: { id: guardada.tiendaId } })) ?? undefined;
      return this.aVista(guardada);
    });
  }

  private async servicioVisible(
    manager: EntityManager,
    id: string,
  ): Promise<ServicioConTienda | null> {
    const qb = manager
      .getRepository(ProductoEntity)
      .createQueryBuilder('p')
      .innerJoin('p.vendedor', 'pv')
      .innerJoinAndMapOne('p.tienda', Tienda, 't', 't.vendedorId = pv.usuarioId')
      .where('p.id = :id', { id });
    return (await aplicarFiltroCatalogoPublico(qb, 'p').getOne()) as ServicioConTienda | null;
  }

  private async tiendaDelVendedor(usuarioId: string): Promise<Tienda> {
    const tienda = await this.tiendaRepo.findOne({ where: { vendedorId: usuarioId } });
    if (!tienda) {
      throw new NotFoundException('Primero configura tu tienda para recibir solicitudes.');
    }
    return tienda;
  }

  private aVista(s: SolicitudServicio) {
    return {
      id: s.id,
      numeroSolicitud: s.numeroSolicitud,
      servicioId: s.servicioId,
      nombreServicio: s.nombreServicio,
      unidadMedida: s.unidadMedida,
      tarifaReferencial: s.tarifaReferencial,
      tarifaIva: s.tarifaIva,
      modalidad: s.modalidad,
      nombreCliente: s.nombreCliente,
      emailCliente: s.emailCliente,
      telefonoCliente: s.telefonoCliente,
      direccionServicio: s.direccionServicio,
      plazo: s.plazo,
      detalle: s.detalle,
      estado: s.estado,
      precioAcordado: s.precioAcordado,
      respuestaVendedor: s.respuestaVendedor,
      motivoCancelacion: s.motivoCancelacion,
      canceladoPor: s.canceladoPor,
      fechaCreacion: s.fechaCreacion,
      fechaActualizacion: s.fechaActualizacion,
      tienda: s.tienda
        ? { id: s.tienda.id, nombreComercial: s.tienda.nombreComercial, telefono: s.tienda.telefono }
        : undefined,
    };
  }
}
