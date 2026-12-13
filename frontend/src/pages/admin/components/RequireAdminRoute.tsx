import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import { BrandInline, Card, LinkButton } from './ui';

function hasAdminSession(): boolean {
  try {
    const token = localStorage.getItem('tokenAcceso');
    if (!token || !token.trim()) return false;
    const rawUser = localStorage.getItem('usuario');
    if (!rawUser) return false;
    const parsed: unknown = JSON.parse(rawUser);
    if (typeof parsed !== 'object' || parsed === null) return false;
    const role = (parsed as { rol?: unknown }).rol;
    return typeof role === 'string' && role.trim().toLowerCase() === 'administrador';
  } catch {
    return false;
  }
}

export const RequireAdminRoute = ({ children }: { children: ReactNode }) => {
  if (hasAdminSession()) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F5EC] px-4 py-12">
      <div className="mb-6">
        <BrandInline subtitle="Administración" />
      </div>
      <Card className="w-full max-w-md p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#F2D9D0] text-[#9A3F2A]">
          <ShieldAlert className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-xl font-extrabold text-[#2F3A2F]">Acceso restringido</h1>
        <p className="mt-2 text-sm leading-relaxed text-[#2F3A2F]/65">
          Esta sección es exclusiva para cuentas con rol de <b>administrador</b>. Inicia sesión con
          una cuenta autorizada para continuar.
        </p>
        <div className="mt-6 flex justify-center">
          <LinkButton to="/comprador" variant="primary" size="md">
            Volver a la tienda
          </LinkButton>
        </div>
      </Card>
    </div>
  );
};

export default RequireAdminRoute;
