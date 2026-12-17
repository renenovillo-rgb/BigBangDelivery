import { MigrationInterface, QueryRunner } from "typeorm";

export class SolicitudesServicio1797545908536 implements MigrationInterface {
    name = 'SolicitudesServicio1797545908536'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Numeración legible SRV-000001.
        await queryRunner.query(`CREATE SEQUENCE IF NOT EXISTS "solicitudes_servicio_numero_seq"`);
        await queryRunner.query(`CREATE TABLE "solicitudes_servicio" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "numero_solicitud" character varying(20) NOT NULL, "servicio_id" uuid, "tienda_id" uuid NOT NULL, "comprador_id" uuid NOT NULL, "nombre_servicio" character varying(150) NOT NULL, "unidad_medida" character varying(50) NOT NULL, "tarifa_referencial" numeric(10,2) NOT NULL, "tarifa_iva" integer NOT NULL DEFAULT '15', "modalidad" character varying(20), "nombre_cliente" character varying(150) NOT NULL, "email_cliente" character varying(255) NOT NULL, "telefono_cliente" character varying(20) NOT NULL, "direccion_servicio" character varying(300), "plazo" character varying(20) NOT NULL, "detalle" text NOT NULL, "estado" character varying(20) NOT NULL DEFAULT 'PENDIENTE', "precio_acordado" numeric(10,2), "respuesta_vendedor" text, "motivo_cancelacion" text, "cancelado_por" character varying(20), "fecha_creacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "fecha_actualizacion" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_8fc30687f1d3512ac5310adf587" UNIQUE ("numero_solicitud"), CONSTRAINT "PK_15cccf87d705bcad9bd920e58ba" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_1ed90fdf13670435ebd29debf0" ON "solicitudes_servicio"  ("comprador_id", "estado") `);
        await queryRunner.query(`CREATE INDEX "IDX_9e4e805221ce07d908c89e8130" ON "solicitudes_servicio"  ("tienda_id", "fecha_creacion") `);
        await queryRunner.query(`ALTER TABLE "solicitudes_servicio" ADD CONSTRAINT "FK_98084890f5cb4c2b716e93d61cc" FOREIGN KEY ("servicio_id") REFERENCES "productos"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "solicitudes_servicio" ADD CONSTRAINT "FK_81a4cdb39d080721185163e207c" FOREIGN KEY ("tienda_id") REFERENCES "tiendas"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "solicitudes_servicio" ADD CONSTRAINT "FK_85848faf9f5e3b375198019566e" FOREIGN KEY ("comprador_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "solicitudes_servicio" DROP CONSTRAINT "FK_85848faf9f5e3b375198019566e"`);
        await queryRunner.query(`ALTER TABLE "solicitudes_servicio" DROP CONSTRAINT "FK_81a4cdb39d080721185163e207c"`);
        await queryRunner.query(`ALTER TABLE "solicitudes_servicio" DROP CONSTRAINT "FK_98084890f5cb4c2b716e93d61cc"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_9e4e805221ce07d908c89e8130"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_1ed90fdf13670435ebd29debf0"`);
        await queryRunner.query(`DROP TABLE "solicitudes_servicio"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "solicitudes_servicio_numero_seq"`);
    }

}
