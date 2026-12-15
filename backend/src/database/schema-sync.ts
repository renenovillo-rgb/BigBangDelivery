/**
 * El esquema se gestiona con migraciones. `synchronize` solo se activa si se pide
 * explícitamente con DB_SYNCHRONIZE=true y nunca en producción.
 */
export function debeSincronizarEsquema(
  nodeEnv: string | undefined,
  dbSynchronize: string | undefined,
): boolean {
  return nodeEnv !== 'production' && dbSynchronize === 'true';
}
