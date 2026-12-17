/**
 * Orígenes permitidos por CORS a partir de FRONTEND_URL: una o varias URL
 * separadas por coma. Un `*` acepta cualquier texto en esa parte, útil para
 * las versiones de prueba de Vercel, p. ej. `https://bigban-*.vercel.app`.
 */
export function origenesPermitidos(frontendUrl: string | undefined): (string | RegExp)[] {
  const lista = (frontendUrl || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return lista.map((origen) => {
    if (!origen.includes('*')) return origen;
    const patron = origen
      .split('*')
      .map((parte) => parte.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('[a-z0-9-]*');
    return new RegExp(`^${patron}$`);
  });
}
