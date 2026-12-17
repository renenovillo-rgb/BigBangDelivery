/**
 * Página a la que vuelve el comprador después de iniciar sesión (p. ej. la ficha del servicio
 * que quería solicitar). Se guarda en sessionStorage, no en la URL, para que nadie pueda armar
 * un enlace de login que redirija a otro sitio.
 */
const CLAVE = 'bigban.volverTrasLogin';

/** Solo rutas internas de la app: "/algo", nunca "//dominio" ni URLs absolutas. */
const esRutaInterna = (ruta: string) => ruta.startsWith('/') && !ruta.startsWith('//') && !ruta.includes('\\');

export const guardarRegreso = (ruta: string): void => {
  if (!esRutaInterna(ruta)) return;
  try {
    sessionStorage.setItem(CLAVE, ruta);
  } catch {
    // Sin sessionStorage (modo privado estricto): el comprador vuelve al catálogo.
  }
};

/** Devuelve la ruta guardada y la borra, para usarla una sola vez. */
export const tomarRegreso = (): string | null => {
  try {
    const ruta = sessionStorage.getItem(CLAVE);
    sessionStorage.removeItem(CLAVE);
    return ruta && esRutaInterna(ruta) ? ruta : null;
  } catch {
    return null;
  }
};
