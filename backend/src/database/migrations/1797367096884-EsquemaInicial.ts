/**
 * Esquema inicial generado desde las entidades (diciembre 2026).
 *
 * Las bases locales creadas antes con synchronize ya tienen estas tablas: en ese caso
 * la migración no hace nada y solo queda registrada, para que las siguientes se apliquen.
 */
import { MigrationInterface, QueryRunner } from "typeorm";

export class EsquemaInicial1797367096884 implements MigrationInterface {
    name = 'EsquemaInicial1797367096884'

    public async up(queryRunner: QueryRunner): Promise<void> {
        if (await queryRunner.hasTable('usuarios')) {
            console.log('EsquemaInicial: las tablas ya existen (base creada con synchronize); se marca como aplicada.');
            return;
        }
        // uuid_generate_v4() viene de esta extensión; synchronize la creaba sola, las migraciones no.
        await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
        await queryRunner.query(`CREATE TABLE "categorias" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "nombre" character varying NOT NULL, "descripcion" text, "icono" character varying, "activa" boolean NOT NULL DEFAULT true, CONSTRAINT "UQ_ccdf6cd1a34ea90a7233325063d" UNIQUE ("nombre"), CONSTRAINT "PK_3886a26251605c571c6b4f861fe" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."usuarios_rol_enum" AS ENUM('comprador', 'vendedor', 'administrador')`);
        await queryRunner.query(`CREATE TYPE "public"."usuarios_estado_enum" AS ENUM('activo', 'inactivo', 'pendiente', 'suspendido')`);
        await queryRunner.query(`CREATE TABLE "usuarios" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "numero_cedula" character varying NOT NULL, "nombres" character varying NOT NULL, "apellidos" character varying NOT NULL, "email" character varying NOT NULL, "telefono" character varying NOT NULL, "password" character varying NOT NULL, "rol" "public"."usuarios_rol_enum" NOT NULL DEFAULT 'comprador', "estado" "public"."usuarios_estado_enum" NOT NULL DEFAULT 'activo', "direccion_principal" character varying, "fecha_consentimiento_lopdp" TIMESTAMP, "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(), "fecha_actualizacion" TIMESTAMP DEFAULT now(), CONSTRAINT "UQ_a67ebdf1dcb5790cdae45ba3053" UNIQUE ("numero_cedula"), CONSTRAINT "UQ_446adfc18b35418aac32ae0b7b5" UNIQUE ("email"), CONSTRAINT "PK_d7281c63c176e152e4c531594a8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."tiendas_estado_enum" AS ENUM('pendiente', 'aprobado', 'suspendido')`);
        await queryRunner.query(`CREATE TABLE "tiendas" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "vendedor_id" uuid NOT NULL, "nombre_comercial" character varying NOT NULL, "ruc" character varying NOT NULL, "categoria_principal" character varying NOT NULL, "descripcion" text NOT NULL, "direccion" character varying NOT NULL, "telefono" character varying NOT NULL, "email_comercial" character varying NOT NULL, "logotipo_url" character varying, "horario_atencion" character varying, "estado" "public"."tiendas_estado_enum" NOT NULL DEFAULT 'pendiente', "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_865c2017807e09e078ae2b504af" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."pedidos_estadopedido_enum" AS ENUM('PENDIENTE', 'CONFIRMADO', 'EN_PREPARACION', 'LISTO', 'COMPLETADO', 'CANCELADO')`);
        await queryRunner.query(`CREATE TYPE "public"."pedidos_estadopago_enum" AS ENUM('pendiente', 'pagado', 'rechazado', 'reembolsado')`);
        await queryRunner.query(`CREATE TABLE "pedidos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "numero_pedido" character varying NOT NULL, "tienda_id" uuid NOT NULL, "comprador_id" uuid NOT NULL, "nombre_cliente" character varying NOT NULL, "identificacion_cliente" character varying NOT NULL, "email_cliente" character varying NOT NULL, "telefono_cliente" character varying NOT NULL, "direccion_entrega" character varying NOT NULL, "subtotal" numeric(10,2) NOT NULL, "monto_iva" numeric(10,2) NOT NULL, "costo_envio" numeric(10,2) NOT NULL, "descuento" numeric(10,2) NOT NULL, "total" numeric(10,2) NOT NULL, "medio_pago" character varying NOT NULL, "estadoPedido" "public"."pedidos_estadopedido_enum" NOT NULL DEFAULT 'PENDIENTE', "estadoPago" "public"."pedidos_estadopago_enum" NOT NULL DEFAULT 'pendiente', "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(), "fecha_actualizacion" TIMESTAMP DEFAULT now(), CONSTRAINT "UQ_9d2f557bccc81341b51b668efd4" UNIQUE ("numero_pedido"), CONSTRAINT "PK_ebb5680ed29a24efdc586846725" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "detalle_pedidos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "pedidoId" uuid NOT NULL, "productoId" character varying NOT NULL, "nombreProducto" character varying NOT NULL, "cantidad" integer NOT NULL, "precioUnitario" numeric NOT NULL, "subtotal" numeric NOT NULL, CONSTRAINT "PK_89574e815e366720ce00fd1b31f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."historias_productos_estado_enum" AS ENUM('EN_REVISION', 'PUBLICADA', 'RECHAZADA')`);
        await queryRunner.query(`CREATE TABLE "historias_productos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "codigo_historia" character varying NOT NULL, "producto_id" character varying NOT NULL, "nombre_producto" character varying NOT NULL, "vendedor_id" character varying NOT NULL, "historia_propuesta" text NOT NULL, "media_url" character varying, "estado" "public"."historias_productos_estado_enum" NOT NULL DEFAULT 'EN_REVISION', "observaciones_admin" text, "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(), "fecha_actualizacion" TIMESTAMP DEFAULT now(), CONSTRAINT "UQ_a4365bb7a00efbaf6d762fce730" UNIQUE ("codigo_historia"), CONSTRAINT "PK_f1868fa3cfdb5ed25a54e3a5c89" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "planes_suscripcion" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "nombre" character varying NOT NULL, "precioMensual" numeric NOT NULL, "duracionDias" integer NOT NULL, "limiteProductos" integer NOT NULL, "comisionPorcentaje" numeric NOT NULL, "activo" boolean NOT NULL DEFAULT true, CONSTRAINT "PK_3d9188344b0b0224ec0b83cedf3" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "perfiles_vendedor" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "usuario_id" uuid NOT NULL, "nombre_completo" character varying(150) NOT NULL, "nombre_comercial" character varying(150), "identificacion_fiscal" character varying(13) NOT NULL, "email_contacto" character varying(100) NOT NULL, "telefono" character varying(20) NOT NULL, "direccion_negocio" text NOT NULL, "establecimiento" character varying(3) NOT NULL DEFAULT '001', "punto_emision" character varying(3) NOT NULL DEFAULT '001', "obligado_contabilidad" boolean NOT NULL DEFAULT false, "contribuyente_rimpe" boolean NOT NULL DEFAULT true, "es_editable" boolean NOT NULL DEFAULT false, "foto_url" text, "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(), "fecha_actualizacion" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_3d707a03dfcf7b712d93fe6e07a" UNIQUE ("identificacion_fiscal"), CONSTRAINT "REL_46fe9cecfb0183be83cf4bd6b1" UNIQUE ("usuario_id"), CONSTRAINT "PK_472af2a78c64771e4bcc5553d92" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."productos_tipo_enum" AS ENUM('PERECIBLE', 'NO_PERECIBLE', 'SERVICIO')`);
        await queryRunner.query(`CREATE TYPE "public"."productos_estado_enum" AS ENUM('BORRADOR', 'PENDIENTE_REVISION', 'PUBLICADO', 'RECHAZADO', 'AGOTADO', 'DESACTIVADO')`);
        await queryRunner.query(`CREATE TYPE "public"."productos_modalidad_servicio_enum" AS ENUM('A_DOMICILIO', 'PRESENCIAL', 'VIRTUAL')`);
        await queryRunner.query(`CREATE TABLE "productos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "vendedor_id" uuid NOT NULL, "categoria_id" character varying(100) NOT NULL DEFAULT 'cat-general', "categoria_nombre" character varying(100), "nombre" character varying(150) NOT NULL, "descripcion" text NOT NULL, "precio" numeric(10,2) NOT NULL, "tarifa_iva" integer NOT NULL DEFAULT '15', "imagen_url" text, "tipo" "public"."productos_tipo_enum" NOT NULL DEFAULT 'NO_PERECIBLE', "estado" "public"."productos_estado_enum" NOT NULL DEFAULT 'PENDIENTE_REVISION', "motivo_rechazo" text, "stock" integer, "unidad_medida" character varying(50), "fecha_caducidad" date, "condiciones_almacenamiento" text, "duracion_servicio" character varying(50), "modalidad_servicio" "public"."productos_modalidad_servicio_enum", "cupos_diarios" integer, "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(), "fecha_actualizacion" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_04f604609a0949a7f3b43400766" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "producto_detalles" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "productoId" uuid NOT NULL, "marca" character varying, "garantia" character varying, "dimensiones" character varying, "peso" character varying, "caracteristicasAdicionales" jsonb, "especificacionesTecnicas" text, CONSTRAINT "REL_49dc129406baa5bd821edb60db" UNIQUE ("productoId"), CONSTRAINT "PK_624985da47be98ae721d51659b4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "servicios" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "prestadorId" character varying NOT NULL, "categoriaId" character varying NOT NULL, "nombre" character varying NOT NULL, "descripcion" text NOT NULL, "precioReferencial" numeric NOT NULL, "modalidadCotizacion" character varying NOT NULL, "zonaAtencion" character varying NOT NULL, "disponible" boolean NOT NULL DEFAULT true, "estado" character varying NOT NULL, "fechaCreacion" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_fefcdbfeaf506ca485a6dcfb0d8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."suscripciones_vendedores_estado_enum" AS ENUM('activa', 'vencida', 'cancelada')`);
        await queryRunner.query(`CREATE TABLE "suscripciones_vendedores" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "tienda_id" uuid NOT NULL, "plan_id" character varying NOT NULL, "fecha_inicio" TIMESTAMP NOT NULL, "fecha_fin" TIMESTAMP NOT NULL, "estado" "public"."suscripciones_vendedores_estado_enum" NOT NULL DEFAULT 'activa', CONSTRAINT "PK_12ff9ea667d6426370bdd54475a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."solicitudes_historia_producto_estado_enum" AS ENUM('EN_REVISION', 'PUBLICADA', 'RECHAZADA')`);
        await queryRunner.query(`CREATE TABLE "solicitudes_historia_producto" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "codigo_historia" character varying(20) NOT NULL, "producto_id" uuid NOT NULL, "vendedor_id" uuid NOT NULL, "historia_propuesta" text NOT NULL, "media_url" text, "estado" "public"."solicitudes_historia_producto_estado_enum" NOT NULL DEFAULT 'EN_REVISION', "observaciones_admin" text, "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(), "fecha_actualizacion" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_8e4bfb2e9734e226c6387ad7c14" UNIQUE ("codigo_historia"), CONSTRAINT "PK_cd182b1d321227dbecfb2713f98" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."facturas_sri_estado_sri_enum" AS ENUM('PENDIENTE', 'FIRMADA', 'RECIBIDA', 'AUTORIZADA', 'DEVUELTA', 'NO_AUTORIZADA')`);
        await queryRunner.query(`CREATE TABLE "facturas_sri" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "vendedor_id" uuid NOT NULL, "pedido_id" uuid, "secuencial" character varying(9) NOT NULL, "numero_factura" character varying(17) NOT NULL, "clave_acceso" character varying(49) NOT NULL, "ambiente" character varying(1) NOT NULL DEFAULT '1', "estado_sri" "public"."facturas_sri_estado_sri_enum" NOT NULL DEFAULT 'PENDIENTE', "cliente_tipo_identificacion" character varying(2) NOT NULL, "cliente_identificacion" character varying(20) NOT NULL, "cliente_razon_social" character varying(250) NOT NULL, "cliente_email" character varying(150), "subtotal_sin_impuestos" numeric(10,2) NOT NULL, "subtotal_iva_15" numeric(10,2) NOT NULL, "valor_iva" numeric(10,2) NOT NULL, "importe_total" numeric(10,2) NOT NULL, "xml_generado" text NOT NULL, "xml_autorizado" text, "fecha_autorizacion" TIMESTAMP, "mensajes_error" text, "fecha_emision" TIMESTAMP NOT NULL DEFAULT now(), "fecha_actualizacion" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_c2dbc0b4b54c362678f54012b50" UNIQUE ("clave_acceso"), CONSTRAINT "PK_986d85b40ed0d00fb14c3879cee" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_8fc77745465a55bf98cbf0dd35" ON "facturas_sri"  ("vendedor_id", "secuencial") `);
        await queryRunner.query(`CREATE TYPE "public"."solicitudes_actualizacion_perfil_estado_enum" AS ENUM('PENDIENTE', 'APROBADA', 'RECHAZADA')`);
        await queryRunner.query(`CREATE TABLE "solicitudes_actualizacion_perfil" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "vendedor_id" uuid NOT NULL, "campo_a_modificar" character varying(50) NOT NULL, "valor_actual" text NOT NULL, "nuevo_valor" text NOT NULL, "justificacion" text NOT NULL, "estado" "public"."solicitudes_actualizacion_perfil_estado_enum" NOT NULL DEFAULT 'PENDIENTE', "respuesta_admin" text, "fecha_creacion" TIMESTAMP NOT NULL DEFAULT now(), "fecha_actualizacion" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_e434bac823e956e10f2b3c2f3f0" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "tiendas" ADD CONSTRAINT "FK_3ffd14a5363577275a89e4e583c" FOREIGN KEY ("vendedor_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_15a592b323b46346de88ba3962a" FOREIGN KEY ("tienda_id") REFERENCES "tiendas"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_2e54b204f572dd9cadc48f9fbde" FOREIGN KEY ("comprador_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ADD CONSTRAINT "FK_4d984accb1f8f1c08c5e0f09b62" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "perfiles_vendedor" ADD CONSTRAINT "FK_46fe9cecfb0183be83cf4bd6b1f" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "productos" ADD CONSTRAINT "FK_879b7982bdbb1a7de22c1755c7c" FOREIGN KEY ("vendedor_id") REFERENCES "perfiles_vendedor"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "producto_detalles" ADD CONSTRAINT "FK_49dc129406baa5bd821edb60dbb" FOREIGN KEY ("productoId") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "suscripciones_vendedores" ADD CONSTRAINT "FK_bbd5fdb8f774856791db53697ba" FOREIGN KEY ("tienda_id") REFERENCES "tiendas"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "solicitudes_historia_producto" ADD CONSTRAINT "FK_ef01ebe2fb870a001f2dc7c261a" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "solicitudes_historia_producto" ADD CONSTRAINT "FK_2da434ee7e681febbd09c3d07d3" FOREIGN KEY ("vendedor_id") REFERENCES "perfiles_vendedor"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "facturas_sri" ADD CONSTRAINT "FK_cc34248e1c3f513ea7fe4a46052" FOREIGN KEY ("vendedor_id") REFERENCES "perfiles_vendedor"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "solicitudes_actualizacion_perfil" ADD CONSTRAINT "FK_e1c748e578d3fe71365dfcb8756" FOREIGN KEY ("vendedor_id") REFERENCES "perfiles_vendedor"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "solicitudes_actualizacion_perfil" DROP CONSTRAINT "FK_e1c748e578d3fe71365dfcb8756"`);
        await queryRunner.query(`ALTER TABLE "facturas_sri" DROP CONSTRAINT "FK_cc34248e1c3f513ea7fe4a46052"`);
        await queryRunner.query(`ALTER TABLE "solicitudes_historia_producto" DROP CONSTRAINT "FK_2da434ee7e681febbd09c3d07d3"`);
        await queryRunner.query(`ALTER TABLE "solicitudes_historia_producto" DROP CONSTRAINT "FK_ef01ebe2fb870a001f2dc7c261a"`);
        await queryRunner.query(`ALTER TABLE "suscripciones_vendedores" DROP CONSTRAINT "FK_bbd5fdb8f774856791db53697ba"`);
        await queryRunner.query(`ALTER TABLE "producto_detalles" DROP CONSTRAINT "FK_49dc129406baa5bd821edb60dbb"`);
        await queryRunner.query(`ALTER TABLE "productos" DROP CONSTRAINT "FK_879b7982bdbb1a7de22c1755c7c"`);
        await queryRunner.query(`ALTER TABLE "perfiles_vendedor" DROP CONSTRAINT "FK_46fe9cecfb0183be83cf4bd6b1f"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" DROP CONSTRAINT "FK_4d984accb1f8f1c08c5e0f09b62"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_2e54b204f572dd9cadc48f9fbde"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_15a592b323b46346de88ba3962a"`);
        await queryRunner.query(`ALTER TABLE "tiendas" DROP CONSTRAINT "FK_3ffd14a5363577275a89e4e583c"`);
        await queryRunner.query(`DROP TABLE "solicitudes_actualizacion_perfil"`);
        await queryRunner.query(`DROP TYPE "public"."solicitudes_actualizacion_perfil_estado_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_8fc77745465a55bf98cbf0dd35"`);
        await queryRunner.query(`DROP TABLE "facturas_sri"`);
        await queryRunner.query(`DROP TYPE "public"."facturas_sri_estado_sri_enum"`);
        await queryRunner.query(`DROP TABLE "solicitudes_historia_producto"`);
        await queryRunner.query(`DROP TYPE "public"."solicitudes_historia_producto_estado_enum"`);
        await queryRunner.query(`DROP TABLE "suscripciones_vendedores"`);
        await queryRunner.query(`DROP TYPE "public"."suscripciones_vendedores_estado_enum"`);
        await queryRunner.query(`DROP TABLE "servicios"`);
        await queryRunner.query(`DROP TABLE "producto_detalles"`);
        await queryRunner.query(`DROP TABLE "productos"`);
        await queryRunner.query(`DROP TYPE "public"."productos_modalidad_servicio_enum"`);
        await queryRunner.query(`DROP TYPE "public"."productos_estado_enum"`);
        await queryRunner.query(`DROP TYPE "public"."productos_tipo_enum"`);
        await queryRunner.query(`DROP TABLE "perfiles_vendedor"`);
        await queryRunner.query(`DROP TABLE "planes_suscripcion"`);
        await queryRunner.query(`DROP TABLE "historias_productos"`);
        await queryRunner.query(`DROP TYPE "public"."historias_productos_estado_enum"`);
        await queryRunner.query(`DROP TABLE "detalle_pedidos"`);
        await queryRunner.query(`DROP TABLE "pedidos"`);
        await queryRunner.query(`DROP TYPE "public"."pedidos_estadopago_enum"`);
        await queryRunner.query(`DROP TYPE "public"."pedidos_estadopedido_enum"`);
        await queryRunner.query(`DROP TABLE "tiendas"`);
        await queryRunner.query(`DROP TYPE "public"."tiendas_estado_enum"`);
        await queryRunner.query(`DROP TABLE "usuarios"`);
        await queryRunner.query(`DROP TYPE "public"."usuarios_estado_enum"`);
        await queryRunner.query(`DROP TYPE "public"."usuarios_rol_enum"`);
        await queryRunner.query(`DROP TABLE "categorias"`);
    }

}
