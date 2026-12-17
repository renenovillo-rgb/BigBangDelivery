/**
 * Datos de conexión a PostgreSQL a partir de las variables de entorno.
 *
 * - Local: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD y DB_NAME, como siempre.
 * - Nube (Supabase): DB_URL con la cadena completa del "Session pooler".
 *   Si está definida, tiene prioridad sobre las DB_*.
 * - DB_SSL=true activa la conexión cifrada que exige Supabase.
 */
export function opcionesConexion(env: Record<string, string | undefined>) {
  const ssl = env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false;

  if (env.DB_URL) {
    return { url: env.DB_URL, ssl };
  }

  return {
    host: env.DB_HOST || 'localhost',
    port: parseInt(env.DB_PORT || '5432', 10),
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    ssl,
  };
}
