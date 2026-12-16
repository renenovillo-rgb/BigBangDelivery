import { MigrationInterface, QueryRunner } from "typeorm";

export class PedidosComprador1797377012565 implements MigrationInterface {
    name = 'PedidosComprador1797377012565'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" DROP CONSTRAINT "FK_4d984accb1f8f1c08c5e0f09b62"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_15a592b323b46346de88ba3962a"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_2e54b204f572dd9cadc48f9fbde"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ADD "unidad_medida" character varying(50)`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ADD "descuento" numeric(10,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ADD "tarifa_iva" integer NOT NULL DEFAULT '15'`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ADD "valor_iva" numeric(10,2) NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD "notas" text`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD "motivo_cancelacion" text`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD "cancelado_por" character varying(20)`);
        // Se convierte en lugar de borrar y crear la columna, para conservar los datos existentes.
        // Los valores que no son UUID (no debería haber) quedan en NULL.
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ALTER COLUMN "productoId" DROP NOT NULL`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ALTER COLUMN "productoId" TYPE uuid USING (CASE WHEN "productoId" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN "productoId"::uuid END)`);
        // Las líneas cuyo producto ya no existe no pueden cumplir la FK: se desvinculan.
        await queryRunner.query(`UPDATE "detalle_pedidos" d SET "productoId" = NULL WHERE "productoId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "productos" p WHERE p.id = d."productoId")`);
        // Numeración legible de pedidos (PED-000001…), sin carreras entre peticiones simultáneas.
        await queryRunner.query(`CREATE SEQUENCE IF NOT EXISTS "pedidos_numero_seq"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ALTER COLUMN "precioUnitario" TYPE numeric(10,2)`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ALTER COLUMN "subtotal" TYPE numeric(10,2)`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ADD CONSTRAINT "FK_4d984accb1f8f1c08c5e0f09b62" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ADD CONSTRAINT "FK_4190c146ce5b69a30c658e6d246" FOREIGN KEY ("productoId") REFERENCES "productos"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_15a592b323b46346de88ba3962a" FOREIGN KEY ("tienda_id") REFERENCES "tiendas"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_2e54b204f572dd9cadc48f9fbde" FOREIGN KEY ("comprador_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_2e54b204f572dd9cadc48f9fbde"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP CONSTRAINT "FK_15a592b323b46346de88ba3962a"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" DROP CONSTRAINT "FK_4190c146ce5b69a30c658e6d246"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" DROP CONSTRAINT "FK_4d984accb1f8f1c08c5e0f09b62"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ALTER COLUMN "subtotal" TYPE numeric`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ALTER COLUMN "precioUnitario" TYPE numeric`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "pedidos_numero_seq"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ALTER COLUMN "productoId" TYPE character varying USING COALESCE("productoId"::text, '')`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ALTER COLUMN "productoId" SET NOT NULL`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN "cancelado_por"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN "motivo_cancelacion"`);
        await queryRunner.query(`ALTER TABLE "pedidos" DROP COLUMN "notas"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" DROP COLUMN "valor_iva"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" DROP COLUMN "tarifa_iva"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" DROP COLUMN "descuento"`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" DROP COLUMN "unidad_medida"`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_2e54b204f572dd9cadc48f9fbde" FOREIGN KEY ("comprador_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "pedidos" ADD CONSTRAINT "FK_15a592b323b46346de88ba3962a" FOREIGN KEY ("tienda_id") REFERENCES "tiendas"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "detalle_pedidos" ADD CONSTRAINT "FK_4d984accb1f8f1c08c5e0f09b62" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

}
