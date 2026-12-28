import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Columnas de facturas_sri que agregó el PR #28 (notas de crédito) sin migración.
 * Sin ellas, en una base creada con migraciones, listar facturas responde 500
 * ("column FacturaSriEntity.tipo_comprobante does not exist").
 *
 * Además reemplaza el índice único (vendedor_id, secuencial) de EsquemaInicial por
 * (vendedor_id, secuencial, tipo_comprobante): el SRI numera facturas y notas de crédito
 * por separado, y con el índice viejo la nota de crédito 000000001 chocaba con la
 * factura 000000001 del mismo vendedor.
 *
 * Es idempotente (IF NOT EXISTS) por si alguna base ya tiene parte de los cambios, porque
 * en producción las migraciones corren al arrancar y un error dejaría el backend sin levantar.
 */
export class FacturasSriNotaCredito1797549000000 implements MigrationInterface {
  name = 'FacturasSriNotaCredito1797549000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 01 = factura, 04 = nota de crédito. Las filas existentes son facturas.
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ADD COLUMN IF NOT EXISTS "tipo_comprobante" character varying(2) NOT NULL DEFAULT '01'`,
    );
    // Factura que modifica una nota de crédito.
    await queryRunner.query(
      `ALTER TABLE "facturas_sri" ADD COLUMN IF NOT EXISTS "factura_modificada_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."facturas_sri_estado_sri_enum" ADD VALUE IF NOT EXISTS 'ANULADA'`,
    );

    await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_8fc77745465a55bf98cbf0dd35"`);

    // Secuencial único por vendedor y tipo de comprobante. Con el índice viejo no puede
    // haber repetidos, pero si una base no lo tenía y los hay, no se crea el índice
    // (fallar aquí tumbaría el arranque en producción): queda el aviso en el log.
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM "facturas_sri"
          WHERE "vendedor_id" IS NOT NULL
          GROUP BY "vendedor_id", "secuencial", "tipo_comprobante"
          HAVING COUNT(*) > 1
        ) THEN
          RAISE WARNING 'facturas_sri tiene secuenciales repetidos: no se creó UQ_facturas_sri_vendedor_secuencial_tipo';
        ELSE
          CREATE UNIQUE INDEX IF NOT EXISTS "UQ_facturas_sri_vendedor_secuencial_tipo"
            ON "facturas_sri" ("vendedor_id", "secuencial", "tipo_comprobante");
        END IF;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_facturas_sri_vendedor_secuencial_tipo"`);
    // Falla si ya hay notas de crédito con el mismo secuencial que una factura: es esperable,
    // porque el esquema viejo no permitía esos datos.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_8fc77745465a55bf98cbf0dd35" ON "facturas_sri" ("vendedor_id", "secuencial")`,
    );
    await queryRunner.query(`ALTER TABLE "facturas_sri" DROP COLUMN IF EXISTS "factura_modificada_id"`);
    await queryRunner.query(`ALTER TABLE "facturas_sri" DROP COLUMN IF EXISTS "tipo_comprobante"`);
    // Postgres no permite quitar un valor de un enum: 'ANULADA' se conserva.
  }
}
