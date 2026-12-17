import { useEffect, useState } from 'react';
import { Loader2, WifiOff } from 'lucide-react';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:3000/api';

/** Tiempo sin respuesta a partir del cual se avisa que el servidor está despertando. */
const ESPERA_AVISO_MS = 2500;
/** Tiempo máximo que se intenta antes de dar el servidor por caído. */
const ESPERA_MAXIMA_MS = 90_000;

type Estado = 'ok' | 'despertando' | 'caido';

/**
 * El backend gratuito en Render se apaga tras 15 minutos sin uso y tarda cerca
 * de un minuto en volver. Este aviso explica la espera para que nadie piense que
 * la página está rota. Si el servidor responde rápido, no se muestra nada.
 */
export function AvisoServidor() {
  const [estado, setEstado] = useState<Estado>('ok');

  useEffect(() => {
    let activo = true;
    let avisado = false;
    const inicio = Date.now();
    const aviso = setTimeout(() => {
      if (!activo) return;
      avisado = true;
      setEstado('despertando');
    }, ESPERA_AVISO_MS);

    const intentar = async () => {
      while (activo) {
        try {
          const res = await fetch(API_URL, { cache: 'no-store' });
          if (res.ok) {
            clearTimeout(aviso);
            // Las pantallas que pidieron datos mientras el servidor dormía fallaron:
            // se recarga una vez para que los vuelvan a pedir.
            if (activo && avisado) window.location.reload();
            return;
          }
        } catch {
          // Mientras despierta, el servidor puede rechazar la conexión: se reintenta.
        }
        if (Date.now() - inicio > ESPERA_MAXIMA_MS) {
          clearTimeout(aviso);
          if (activo) setEstado('caido');
          return;
        }
        await new Promise((r) => setTimeout(r, 4000));
      }
    };
    void intentar();

    return () => {
      activo = false;
      clearTimeout(aviso);
    };
  }, []);

  if (estado === 'ok') return null;

  const despertando = estado === 'despertando';
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-4 z-[100] mx-auto flex w-[min(92vw,34rem)] items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg"
    >
      {despertando ? (
        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden />
      ) : (
        <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      )}
      <p>
        {despertando ? (
          <>
            <strong>Despertando el servidor…</strong> Tras un rato sin uso puede tardar hasta un
            minuto. La página se actualizará sola.
          </>
        ) : (
          <>
            <strong>No pudimos conectar con el servidor.</strong> Recarga la página en un momento.
          </>
        )}
      </p>
    </div>
  );
}
