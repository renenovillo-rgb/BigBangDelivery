import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * MVP de la pasarela de pagos (User Flows v2, punto 4):
 * - Tabla pagos con la máquina de estados del diagrama 5.2.
 * - pedidos.checkout_id para la idempotencia del checkout (BR-04).
 * - Estado de pago resumido "anulado" (pago liberado o cobro anulado).
 */
export class PasarelaPagos1797560000000 implements MigrationInterface {
  name = 'PasarelaPagos1797560000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."pedidos_estadopago_enum" ADD VALUE IF NOT EXISTS 'anulado'`,
    );

    await queryRunner.query(`ALTER TABLE "pedidos" ADD COLUMN IF NOT EXISTS "checkout_id" uuid`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_pedidos_checkout_tienda" ON "pedidos" ("checkout_id", "tienda_id")`,
    );

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "public"."pagos_estado_enum" AS ENUM(
          'PENDIENTE', 'EN_VERIFICACION', 'RECHAZADO', 'AUTORIZADO', 'LIBERADO',
          'CAPTURADO_PARCIAL', 'CAPTURADO', 'REEMBOLSADO',
          'POR_COBRAR', 'COBRADO', 'CON_DIFERENCIA', 'ANULADO', 'CONCILIADO'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "pagos" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "pedido_id" uuid,
        "checkout_id" uuid NOT NULL,
        "intento" integer NOT NULL DEFAULT 1,
        "tienda_id" uuid NOT NULL,
        "comprador_id" uuid NOT NULL,
        "metodo" character varying(20) NOT NULL,
        "proveedor" character varying(20) NOT NULL,
        "estado" "public"."pagos_estado_enum" NOT NULL,
        "monto" numeric(10,2) NOT NULL,
        "monto_capturado" numeric(10,2) NOT NULL DEFAULT 0,
        "monto_reembolsado" numeric(10,2) NOT NULL DEFAULT 0,
        "paga_con" numeric(10,2),
        "monto_cobrado" numeric(10,2),
        "clave_idempotencia" character varying(120) NOT NULL,
        "referencia_proveedor" character varying(100),
        "escenario_prueba" character varying(40),
        "motivo_rechazo" character varying(300),
        "autorizacion_vence" TIMESTAMP WITH TIME ZONE,
        "historial" jsonb NOT NULL DEFAULT '[]',
        "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fecha_actualizacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_pagos" PRIMARY KEY ("id"),
        CONSTRAINT "FK_pagos_pedido" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_pagos_clave_idempotencia" ON "pagos" ("clave_idempotencia")`,
    );
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_pagos_pedido" ON "pagos" ("pedido_id")`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "IDX_pagos_checkout" ON "pagos" ("checkout_id")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "pagos"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "public"."pagos_estado_enum"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_pedidos_checkout_tienda"`);
    await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN IF EXISTS "checkout_id"`);
    // Postgres no permite quitar un valor de un enum: "anulado" se conserva (sin uso).
  }
}
