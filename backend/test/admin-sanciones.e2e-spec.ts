import * as dotenv from 'dotenv';
import { resolve } from 'path';

dotenv.config({ path: resolve(process.cwd(), '../.env') });

import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { randomBytes } from 'crypto';
import { AppModule } from '../src/app.module';
import { User } from '../src/modules/users/entities/user.entity';
import { Tienda } from '../src/entities/tienda.entity';
import { Categoria } from '../src/entities/categoria.entity';
import { AuditoriaAdmin } from '../src/entities/auditoria-admin.entity';
import { PerfilVendedorEntity } from '../src/modules/seller/entities/perfil-vendedor.entity';
import {
  EstadoProducto,
  ProductoEntity,
  TipoItem,
} from '../src/modules/seller/entities/product.entity';
import { SellerService } from '../src/modules/seller/service/seller.service';
import { aplicarFiltroCatalogoPublico } from '../src/modules/catalogo/catalogo-visibilidad';

/**
 * Sanciones del administrador: suspender una tienda o desactivar una categoría oculta
 * sus productos del catálogo (sin tocar su estado), bloquea al vendedor y queda en la bitácora.
 * Crea sus propios datos con un sufijo aleatorio y los borra al terminar.
 */
describe('Sanciones del administrador (e2e)', () => {
  let app: INestApplication | undefined;
  let dataSource: DataSource;
  let jwtService: JwtService;

  const sufijo = randomBytes(4).toString('hex');
  const cedulaAleatoria = () => String(Math.floor(1e9 + Math.random() * 9e9));
  let admin: User;
  let vendedor: User;
  let tienda: Tienda;
  let categoria: Categoria;
  let perfil: PerfilVendedorEntity;
  let tokenAdmin: string;
  const productosIds: string[] = [];

  const visiblesDelVendedor = () =>
    aplicarFiltroCatalogoPublico(
      dataSource.getRepository(ProductoEntity).createQueryBuilder('p'),
      'p',
    )
      .andWhere('p.vendedorId = :id', { id: perfil.id })
      .getCount();

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    dataSource = app.get(DataSource);
    jwtService = app.get(JwtService, { strict: false });

    const users = dataSource.getRepository(User);
    const base = { telefono: '0999999999', password: 'no-se-usa', estado: 'activo' as const };
    admin = await users.save(
      users.create({
        ...base,
        numeroCedula: cedulaAleatoria(),
        nombres: 'Admin',
        apellidos: 'Sanciones',
        email: `admin.${sufijo}@e2e.test`,
        rol: 'administrador',
      }),
    );
    vendedor = await users.save(
      users.create({
        ...base,
        numeroCedula: cedulaAleatoria(),
        nombres: 'Vendedor',
        apellidos: 'Sanciones',
        email: `vendedor.${sufijo}@e2e.test`,
        rol: 'vendedor',
      }),
    );

    tienda = await dataSource.getRepository(Tienda).save({
      vendedorId: vendedor.id,
      nombreComercial: `Tienda ${sufijo}`,
      ruc: '1710034065001',
      categoriaPrincipal: 'Frutas',
      descripcion: 'Tienda de prueba',
      direccion: 'Cuenca',
      telefono: '0999999999',
      emailComercial: `tienda.${sufijo}@e2e.test`,
      estado: 'aprobado',
    });

    perfil = await dataSource.getRepository(PerfilVendedorEntity).save({
      usuarioId: vendedor.id,
      nombreCompleto: 'Vendedor Sanciones',
      identificacionFiscal: cedulaAleatoria().slice(0, 10) + '001',
      email: `perfil.${sufijo}@e2e.test`,
      telefono: '0999999999',
      direccionNegocio: 'Cuenca',
    });

    categoria = await dataSource
      .getRepository(Categoria)
      .save({ nombre: `Categoría ${sufijo}`, activa: true });

    const productos = dataSource.getRepository(ProductoEntity);
    const comun = {
      vendedorId: perfil.id,
      descripcion: 'Producto de prueba',
      precio: 1,
      tarifaIva: 0,
      tipo: TipoItem.NO_PERECIBLE,
      estado: EstadoProducto.PUBLICADO,
      stock: 10,
    };
    const creados = await productos.save([
      productos.create({ ...comun, nombre: 'En categoría', categoriaId: categoria.id }),
      productos.create({ ...comun, nombre: 'Sin categoría registrada' }),
      productos.create({
        ...comun,
        nombre: 'Vencido',
        tipo: TipoItem.PERECIBLE,
        fechaCaducidad: '2020-01-01',
      }),
      productos.create({ ...comun, nombre: 'Agotado', stock: 0 }),
      productos.create({ ...comun, nombre: 'Borrador', estado: EstadoProducto.BORRADOR }),
    ]);
    productosIds.push(...creados.map((p) => p.id));

    tokenAdmin = jwtService.sign({ sub: admin.id, email: admin.email, rol: 'administrador' });
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      // Nunca borrar con un criterio vacío: si el admin no llegó a crearse, no hay nada suyo.
      if (admin?.id) {
        await dataSource.getRepository(AuditoriaAdmin).delete({ adminId: admin.id });
      }
      if (productosIds.length) {
        await dataSource.getRepository(ProductoEntity).delete({ id: In(productosIds) });
      }
      if (categoria) await dataSource.getRepository(Categoria).delete({ id: categoria.id });
      // Borrar los usuarios elimina en cascada su perfil y su tienda.
      const usuarios = [admin?.id, vendedor?.id].filter((id): id is string => Boolean(id));
      if (usuarios.length) {
        await dataSource.getRepository(User).delete({ id: In(usuarios) });
      }
    }
    await app?.close();
  });

  it('el catálogo solo muestra publicados, vigentes y con stock', async () => {
    expect(await visiblesDelVendedor()).toBe(2);
  });

  it('suspender una tienda exige motivo', async () => {
    const res = await request(app!.getHttpServer())
      .patch(`/api/admin/stores/${tienda.id}/status`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ estado: 'suspendido' });
    expect(res.status).toBe(400);
  });

  it('suspender una tienda oculta sus productos sin cambiar su estado y queda auditado', async () => {
    const res = await request(app!.getHttpServer())
      .patch(`/api/admin/stores/${tienda.id}/status`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ estado: 'suspendido', motivo: 'Reclamos reiterados' });

    expect(res.status).toBe(200);
    expect(res.body.estado).toBe('suspendido');
    // Cuenta todos los PUBLICADOS, incluidos el vencido y el agotado.
    expect(res.body.productosPublicados).toBe(4);
    expect(await visiblesDelVendedor()).toBe(0);

    const enLaBase = await dataSource
      .getRepository(ProductoEntity)
      .countBy({ vendedorId: perfil.id, estado: EstadoProducto.PUBLICADO });
    expect(enLaBase).toBe(4);

    const registro = await dataSource
      .getRepository(AuditoriaAdmin)
      .findOneBy({ entidadId: tienda.id, accion: 'TIENDA_ESTADO' });
    expect(registro?.adminId).toBe(admin.id);
    expect(registro?.detalle).toMatchObject({
      estadoAnterior: 'aprobado',
      estado: 'suspendido',
      motivo: 'Reclamos reiterados',
    });
  });

  it('con la tienda suspendida el vendedor no puede crear productos', async () => {
    const seller = app!.get(SellerService);
    await expect(
      seller.createProducto(vendedor.id, {
        nombre: 'Nuevo',
        descripcion: 'x',
        precio: 1,
        tipo: TipoItem.NO_PERECIBLE,
      } as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('reactivar la tienda vuelve a mostrar sus productos', async () => {
    const res = await request(app!.getHttpServer())
      .patch(`/api/admin/stores/${tienda.id}/status`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ estado: 'aprobado' });
    expect(res.status).toBe(200);
    expect(await visiblesDelVendedor()).toBe(2);
  });

  it('desactivar una categoría oculta solo sus productos', async () => {
    const res = await request(app!.getHttpServer())
      .patch(`/api/admin/categories/${categoria.id}`)
      .set('Authorization', `Bearer ${tokenAdmin}`)
      .send({ activa: false });

    expect(res.status).toBe(200);
    expect(res.body.activa).toBe(false);
    expect(res.body.productosPublicados).toBe(1);
    expect(await visiblesDelVendedor()).toBe(1);
  });

  it('la bitácora lista las acciones con el nombre del administrador', async () => {
    const res = await request(app!.getHttpServer())
      .get('/api/admin/audit?limit=50')
      .set('Authorization', `Bearer ${tokenAdmin}`);

    expect(res.status).toBe(200);
    const propias = (res.body as AuditoriaAdmin[]).filter((r) => r.adminId === admin.id);
    expect(propias.map((r) => r.accion).sort()).toEqual([
      'CATEGORIA_ACTUALIZADA',
      'TIENDA_ESTADO',
      'TIENDA_ESTADO',
    ]);
    expect(propias[0].admin).toMatchObject({ nombres: 'Admin', apellidos: 'Sanciones' });
    expect(propias[0].admin).not.toHaveProperty('password');
  });
});
