import { MigrationInterface, QueryRunner } from "typeorm";

export class ModeracionProductos1797372983188 implements MigrationInterface {
    name = 'ModeracionProductos1797372983188'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "productos" ADD "pausado" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "productos" ADD "revisado_por" uuid`);
        await queryRunner.query(`ALTER TABLE "productos" ADD "fecha_revision" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "productos" ADD CONSTRAINT "FK_c7eeabcccb24f75b97af417b776" FOREIGN KEY ("revisado_por") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "productos" DROP CONSTRAINT "FK_c7eeabcccb24f75b97af417b776"`);
        await queryRunner.query(`ALTER TABLE "productos" DROP COLUMN "fecha_revision"`);
        await queryRunner.query(`ALTER TABLE "productos" DROP COLUMN "revisado_por"`);
        await queryRunner.query(`ALTER TABLE "productos" DROP COLUMN "pausado"`);
    }

}
