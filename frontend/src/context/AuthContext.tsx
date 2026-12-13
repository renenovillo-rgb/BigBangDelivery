import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { authService } from '../services/auth.service';
import type { AuthResponse, RegisterPayload, UsuarioSesion } from '../services/auth.service';

export interface AuthContextValue {
  usuario: UsuarioSesion | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<AuthResponse>;
  registrar: (payload: RegisterPayload) => Promise<AuthResponse>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [token, setToken] = useState<string | null>(() => authService.getToken());
  const [usuario, setUsuario] = useState<UsuarioSesion | null>(() => authService.getUsuario());

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === 'tokenAcceso' || event.key === 'usuario') {
        setToken(authService.getToken());
        setUsuario(authService.getUsuario());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthResponse> => {
    const data = await authService.login(email, password);
    setToken(data.tokenAcceso);
    setUsuario(data.usuario);
    return data;
  }, []);

  const registrar = useCallback(async (payload: RegisterPayload): Promise<AuthResponse> => {
    const data = await authService.registrar(payload);
    setToken(data.tokenAcceso);
    setUsuario(data.usuario);
    return data;
  }, []);

  const logout = useCallback((): void => {
    authService.logout();
    setToken(null);
    setUsuario(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      usuario,
      token,
      isAuthenticated: Boolean(token && usuario),
      login,
      registrar,
      logout,
    }),
    [usuario, token, login, registrar, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de un AuthProvider');
  }
  return ctx;
};
