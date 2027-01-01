import { MigrationInterface, QueryRunner } from "typeorm";

export class AddMontoPenalizacionesToLiquidaciones1798582501269 implements MigrationInterface {
  name = 'AddMontoPenalizacionesToLiquidaciones1798582501269';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" ADD COLUMN IF NOT EXISTS "monto_penalizaciones" numeric(10,2) NOT NULL DEFAULT '0'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "liquidaciones_comision" DROP COLUMN IF EXISTS "monto_penalizaciones"`,
    );
  }
}
