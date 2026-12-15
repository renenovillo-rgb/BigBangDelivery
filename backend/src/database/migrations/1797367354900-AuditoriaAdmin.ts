import { MigrationInterface, QueryRunner } from "typeorm";

export class AuditoriaAdmin1797367354900 implements MigrationInterface {
    name = 'AuditoriaAdmin1797367354900'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auditoria_admin" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "admin_id" uuid, "accion" character varying(40) NOT NULL, "entidad" character varying(20) NOT NULL, "entidad_id" uuid NOT NULL, "detalle" jsonb NOT NULL DEFAULT '{}', "fecha" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_6fa88729b4a47e95eb28f6f4ef0" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_1d88bf018208ecefc2a85dc080" ON "auditoria_admin"  ("entidad", "entidad_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_e3bbfb0ff7aad35ed8b11df972" ON "auditoria_admin"  ("fecha") `);
        await queryRunner.query(`ALTER TABLE "auditoria_admin" ADD CONSTRAINT "FK_c96f3840434d0da7f09d507256c" FOREIGN KEY ("admin_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auditoria_admin" DROP CONSTRAINT "FK_c96f3840434d0da7f09d507256c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_e3bbfb0ff7aad35ed8b11df972"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_1d88bf018208ecefc2a85dc080"`);
        await queryRunner.query(`DROP TABLE "auditoria_admin"`);
    }

}
