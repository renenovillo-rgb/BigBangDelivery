import { MigrationInterface, QueryRunner } from 'typeorm';

export class IndiceSecuencialPlataformaSri1798590000000 implements MigrationInterface {
  name = 'IndiceSecuencialPlataformaSri1798590000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_facturas_sri_plataforma_secuencial
      ON facturas_sri (tipo_comprobante, secuencial)
      WHERE vendedor_id IS NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS uq_facturas_sri_plataforma_secuencial;
    `);
  }
}