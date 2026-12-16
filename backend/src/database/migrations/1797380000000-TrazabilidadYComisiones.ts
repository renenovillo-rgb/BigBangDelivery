import { MigrationInterface, QueryRunner } from 'typeorm';

export class TrazabilidadYComisiones1797380000000 implements MigrationInterface {
  name = 'TrazabilidadYComisiones1797380000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "historial_estados" jsonb NOT NULL DEFAULT '[]'::jsonb`,
    );

    // Poblar historial inicial en pedidos existentes que aún tengan el arreglo vacío.
    await queryRunner.query(`
      UPDATE "pedidos"
      SET "historial_estados" = jsonb_build_array(
        jsonb_strip_nulls(
          jsonb_build_object(
            'estado', "estadoPedido"::text,
            'fecha', to_char("fecha_creacion" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
            'actor', COALESCE("cancelado_por", 'comprador'),
            'nota', COALESCE("motivo_cancelacion", "notas")
          )
        )
      )
      WHERE jsonb_array_length("historial_estados") = 0
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."liquidaciones_comision_emisor_factura_cliente_enum" AS ENUM('COMERCIO', 'PLATAFORMA_TERCEROS');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."liquidaciones_comision_estado_liquidacion_enum" AS ENUM('PENDIENTE', 'LIQUIDADO');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`CREATE SEQUENCE IF NOT EXISTS "comisiones_numero_seq"`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "liquidaciones_comision" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "numero_factura_plataforma" character varying(30) NOT NULL,
        "pedido_id" uuid NOT NULL,
        "tienda_id" uuid NOT NULL,
        "monto_bruto_pedido" numeric(10,2) NOT NULL,
        "porcentaje_comision" numeric(5,2) NOT NULL,
        "monto_comision" numeric(10,2) NOT NULL,
        "monto_neto_comercio" numeric(10,2) NOT NULL,
        "emisor_factura_cliente" "public"."liquidaciones_comision_emisor_factura_cliente_enum" NOT NULL DEFAULT 'COMERCIO',
        "estado_liquidacion" "public"."liquidaciones_comision_estado_liquidacion_enum" NOT NULL DEFAULT 'PENDIENTE',
        "fecha_emision" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fecha_liquidacion" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "UQ_liquidaciones_comision_numero" UNIQUE ("numero_factura_plataforma"),
        CONSTRAINT "UQ_liquidaciones_comision_pedido" UNIQUE ("pedido_id"),
        CONSTRAINT "PK_liquidaciones_comision_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_liquidaciones_comision_pedido" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "FK_liquidaciones_comision_tienda" FOREIGN KEY ("tienda_id") REFERENCES "tiendas"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_liquidaciones_comision_tienda" ON "liquidaciones_comision" ("tienda_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_liquidaciones_comision_estado" ON "liquidaciones_comision" ("estado_liquidacion")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_liquidaciones_comision_estado"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_liquidaciones_comision_tienda"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "liquidaciones_comision"`);
    await queryRunner.query(`DROP SEQUENCE IF EXISTS "comisiones_numero_seq"`);
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."liquidaciones_comision_estado_liquidacion_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "public"."liquidaciones_comision_emisor_factura_cliente_enum"`,
    );
    await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN IF EXISTS "historial_estados"`);
  }
}
