import { MigrationInterface, QueryRunner } from "typeorm";

export class TiendaAbierta1797547068691 implements MigrationInterface {
    name = 'TiendaAbierta1797547068691'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "tiendas" ADD "abierta" boolean NOT NULL DEFAULT true`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "tiendas" DROP COLUMN "abierta"`);
    }

}
