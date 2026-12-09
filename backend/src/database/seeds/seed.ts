import 'reflect-metadata';
import { AppDataSource } from '../typeorm.config';
import { User } from '../../modules/users/entities/user.entity';
import { Categoria } from '../../entities/categoria.entity';
import { PlanSuscripcion } from '../../entities/plan-suscripcion.entity';
import { Tienda } from '../../entities/tienda.entity';
import {
  ProductoEntity,
  TipoItem,
  EstadoProducto,
} from '../../modules/seller/entities/product.entity';
import { PerfilVendedorEntity } from '../../modules/seller/entities/perfil-vendedor.entity';
import * as bcrypt from 'bcrypt';

async function seed() {
  await AppDataSource.initialize();

  const userRepository = AppDataSource.getRepository(User);
  const catRepository = AppDataSource.getRepository(Categoria);
  const planRepository = AppDataSource.getRepository(PlanSuscripcion);
  const tiendaRepository = AppDataSource.getRepository(Tienda);
  const perfilVendedorRepository =
    AppDataSource.getRepository(PerfilVendedorEntity);
  const prodRepository = AppDataSource.getRepository(ProductoEntity);

  // 1. Usuarios
  const password = await bcrypt.hash('password123', 10);
  const users = [
    {
      numeroCedula: '0102030400',
      nombres: 'Admin',
      apellidos: 'Sys',
      email: 'admin@bigban.com',
      telefono: '0999999999',
      rol: 'administrador' as const,
      estado: 'activo' as const,
      password,
      fechaConsentimientoLopdp: new Date(),
    },
    {
      numeroCedula: '1710034065',
      nombres: 'Vendedor',
      apellidos: 'Test',
      email: 'vendedor@bigban.com',
      telefono: '0999999998',
      rol: 'vendedor' as const,
      estado: 'activo' as const,
      password,
      fechaConsentimientoLopdp: new Date(),
    },
    {
      numeroCedula: '0926687856',
      nombres: 'Comprador',
      apellidos: 'Test',
      email: 'comprador@bigban.com',
      telefono: '0999999997',
      rol: 'comprador' as const,
      estado: 'activo' as const,
      password,
      fechaConsentimientoLopdp: new Date(),
    },
  ];

  for (const u of users) {
    const existing = await userRepository.findOne({ where: { email: u.email } });
    if (!existing) {
      await userRepository.save(userRepository.create(u));
    }
  }

  // 2. Categorías
  const cats = [{ nombre: 'Frutas' }, { nombre: 'Verduras' }];
  for (const c of cats) {
    const existing = await catRepository.findOne({
      where: { nombre: c.nombre },
    });
    if (!existing) {
      await catRepository.save(catRepository.create({ ...c, activa: true }));
    }
  }

  // 3. Planes
  const plan = {
    nombre: 'Básico',
    precioMensual: 10,
    duracionDias: 30,
    limiteProductos: 10,
    comisionPorcentaje: 5,
    activo: true,
  };
  const existingPlan = await planRepository.findOne({
    where: { nombre: plan.nombre },
  });
  if (!existingPlan) {
    await planRepository.save(planRepository.create(plan));
  }

  // 4. Perfil de Vendedor, Tienda y Productos
  const vendedor = await userRepository.findOne({
    where: { email: 'vendedor@bigban.com' },
  });
  const catFrutas = await catRepository.findOne({
    where: { nombre: 'Frutas' },
  });

  if (vendedor && catFrutas) {
    let tienda = await tiendaRepository.findOne({
      where: { nombreComercial: 'Mi Tienda' },
    });
    if (!tienda) {
      tienda = await tiendaRepository.save(
        tiendaRepository.create({
          vendedorId: vendedor.id,
          nombreComercial: 'Mi Tienda',
          ruc: '0102030400001',
          categoriaPrincipal: 'Frutas',
          descripcion: 'Productos frescos locales',
          direccion: 'Cuenca',
          telefono: '0999999998',
          emailComercial: 'tienda@bigban.com',
          estado: 'aprobado',
        }),
      );
    }

    let perfilVendedor = await perfilVendedorRepository.findOne({
      where: { usuarioId: vendedor.id },
    });
    if (!perfilVendedor) {
      const nuevoPerfil = perfilVendedorRepository.create({
        usuarioId: vendedor.id,
        nombreCompleto: `${vendedor.nombres} ${vendedor.apellidos}`,
        nombreComercial: 'Mi Tienda',
        identificacionFiscal: '0102030400001',
        email: 'tienda@bigban.com',
        telefono: '0999999998',
        direccionNegocio: 'Cuenca',
      });
      perfilVendedor = await perfilVendedorRepository.save(nuevoPerfil);
    }

    if (perfilVendedor) {
      const vendedorPerfilId = perfilVendedor.id;

      const productos = [
        {
          vendedorId: vendedorPerfilId,
          categoriaId: catFrutas.id,
          categoriaNombre: catFrutas.nombre,
          nombre: 'Manzana',
          descripcion: 'Manzana roja fresca',
          precio: 0.5,
          tarifaIva: 0,
          imagenUrl: 'https://placehold.co/400x300?text=Manzana',
          tipo: TipoItem.PERECIBLE,
          estado: EstadoProducto.PUBLICADO,
          stock: 100,
          unidadMedida: 'unidad',
        },
        {
          vendedorId: vendedorPerfilId,
          categoriaId: catFrutas.id,
          categoriaNombre: catFrutas.nombre,
          nombre: 'Pera',
          descripcion: 'Pera verde orgánica',
          precio: 0.6,
          tarifaIva: 0,
          imagenUrl: 'https://placehold.co/400x300?text=Pera',
          tipo: TipoItem.PERECIBLE,
          estado: EstadoProducto.PUBLICADO,
          stock: 80,
          unidadMedida: 'unidad',
        },
        {
          vendedorId: vendedorPerfilId,
          categoriaId: catFrutas.id,
          categoriaNombre: catFrutas.nombre,
          nombre: 'Plátano',
          descripcion: 'Plátano maduro de cosecha local',
          precio: 0.2,
          tarifaIva: 0,
          imagenUrl: 'https://placehold.co/400x300?text=Platano',
          tipo: TipoItem.PERECIBLE,
          estado: EstadoProducto.PUBLICADO,
          stock: 200,
          unidadMedida: 'unidad',
        },
      ];

      for (const p of productos) {
        const existing = await prodRepository.findOne({
          where: { nombre: p.nombre, vendedorId: vendedorPerfilId },
        });
        if (!existing) {
          await prodRepository.save(prodRepository.create(p));
        }
      }
    }
  }

  console.log('Seed completed successfully');
  await AppDataSource.destroy();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});