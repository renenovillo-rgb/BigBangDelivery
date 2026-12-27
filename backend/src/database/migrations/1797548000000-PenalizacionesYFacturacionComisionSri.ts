import { MigrationInterface, QueryRunner } from 'typeorm';

export class PenalizacionesYFacturacionComisionSri1797548000000 implements MigrationInterface {
  name = 'PenalizacionesYFacturacionComisionSri1797548000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Enums y tabla penalizaciones_vendedor
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."penalizaciones_vendedor_motivo_enum" AS ENUM('CANCELACION_VENDEDOR', 'SIN_RESPUESTA');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."penalizaciones_vendedor_estado_enum" AS ENUM('PENDIENTE_DESCUENTO', 'APLICADA', 'CONDONADA');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "penalizaciones_vendedor" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "tienda_id" uuid NOT NULL,
        "pedido_id" uuid NOT NULL,
        "motivo" "public"."penalizaciones_vendedor_motivo_enum" NOT NULL,
        "monto" numeric(10,2) NOT NULL,
        "estado" "public"."penalizaciones_vendedor_estado_enum" NOT NULL DEFAULT 'PENDIENTE_DESCUENTO',
        "detalle" text,
        "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_penalizaciones_vendedor_pedido" UNIQUE ("pedido_id"),
        CONSTRAINT "PK_penalizaciones_vendedor_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_penalizaciones_vendedor_tienda" FOREIGN KEY ("tienda_id") REFERENCES "tiendas"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "FK_penalizaciones_vendedor_pedido" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);

    // 2. pedidos: fecha_limite_aceptacion y timestamptz en fechas de auditoría
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "fecha_limite_aceptacion" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "pedidos" ALTER COLUMN "fecha_creacion" TYPE TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "pedidos" ALTER COLUMN "fecha_actualizacion" TYPE TIMESTAMP WITH TIME ZONE`,
    );

    // 3. liquidaciones_comision: columnas de facturación SRI de comisiones
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" ADD COLUMN IF NOT EXISTS "factura_sri_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" ADD COLUMN IF NOT EXISTS "sri_numero_factura" character varying(20)`,
    );
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" ADD COLUMN IF NOT EXISTS "sri_clave_acceso" character varying(49)`,
    );
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" ADD COLUMN IF NOT EXISTS "sri_estado" character varying(20)`,
    );

    // 4. facturas_sri: permitir vendedor_id nullable y asegurar timestamptz
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ALTER COLUMN "vendedor_id" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ALTER COLUMN "fecha_autorizacion" TYPE TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ALTER COLUMN "fecha_emision" TYPE TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ALTER COLUMN "fecha_actualizacion" TYPE TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 4. Revertir facturas_sri
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ALTER COLUMN "fecha_actualizacion" TYPE TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ALTER COLUMN "fecha_emision" TYPE TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ALTER COLUMN "fecha_autorizacion" TYPE TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ALTER COLUMN "vendedor_id" SET NOT NULL`,
    );

    // 3. Revertir liquidaciones_comision
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" DROP COLUMN IF EXISTS "sri_estado"`,
    );
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" DROP COLUMN IF EXISTS "sri_clave_acceso"`,
    );
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" DROP COLUMN IF EXISTS "sri_numero_factura"`,
    );
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" DROP COLUMN IF EXISTS "factura_sri_id"`,
    );

    // 2. Revertir pedidos
    await queryRunner.query(
      `ALTER TABLE "pedidos" ALTER COLUMN "fecha_actualizacion" TYPE TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "pedidos" ALTER COLUMN "fecha_creacion" TYPE TIMESTAMP`,
    );
    await queryRunner.query(
      `ALTER TABLE "pedidos" DROP COLUMN IF EXISTS "fecha_limite_aceptacion"`,
    );

    // 1. Revertir penalizaciones_vendedor
    await queryRunner.query(`DROP TABLE IF EXISTS "penalizaciones_vendedor"`);
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."penalizaciones_vendedor_estado_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."penalizaciones_vendedor_motivo_enum"`,
    );
  }
}
