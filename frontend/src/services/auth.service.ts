import type { RolUsuario } from '../types';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

export type RolRegistro = 'comprador' | 'vendedor';

export interface RegisterPayload {
  numeroCedula: string;
  nombres: string;
  apellidos: string;
  email: string;
  telefono: string;
  password: string;
  rol: RolRegistro;
  direccionPrincipal?: string;
  aceptaPrivacidad: boolean;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface UsuarioSesion {
  id: string;
  email: string;
  nombres?: string;
  apellidos?: string;
  rol: RolUsuario;
  /** El backend también los envía; el comprador los usa para prellenar la facturación. */
  numeroCedula?: string;
  telefono?: string;
  direccionPrincipal?: string;
}

export interface AuthResponse {
  tokenAcceso: string;
  usuario: UsuarioSesion;
}

const TOKEN_KEY = 'tokenAcceso';
const USER_KEY = 'usuario';

const persistirSesion = (data: AuthResponse): void => {
  localStorage.setItem(TOKEN_KEY, data.tokenAcceso);
  localStorage.setItem(USER_KEY, JSON.stringify(data.usuario));
};

const extractErrorMessage = (raw: unknown, status: number): string => {
  if (typeof raw === 'object' && raw !== null && 'message' in raw) {
    const message = (raw as { message?: unknown }).message;
    if (Array.isArray(message) && message.length > 0) {
      return message.map(String).join('. ');
    }
    if (typeof message === 'string' && message.trim()) {
      return message;
    }
  }
  if (status === 401) {
    return 'Correo electrónico o contraseña incorrectos.';
  }
  if (status === 409) {
    return 'Ya existe una cuenta registrada con ese correo o número de identificación.';
  }
  return `Error ${status} al procesar la solicitud.`;
};

const postJson = async <T>(path: string, body: unknown): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('No se pudo conectar con el servidor. Verifica que el backend esté activo.');
  }

  if (!response.ok) {
    const errorData: unknown = await response.json().catch(() => ({}));
    throw new Error(extractErrorMessage(errorData, response.status));
  }

  return (await response.json()) as T;
};

export const authService = {
  async registrar(payload: RegisterPayload): Promise<AuthResponse> {
    if (payload.aceptaPrivacidad !== true) {
      throw new Error('Debes aceptar la política de privacidad (LOPDP) para registrarte.');
    }

    const direccion = payload.direccionPrincipal?.trim();
    // Lista blanca estricta alineada con RegisterDto (forbidNonWhitelisted: true)
    const dto: RegisterPayload = {
      numeroCedula: payload.numeroCedula.trim(),
      nombres: payload.nombres.trim(),
      apellidos: payload.apellidos.trim(),
      email: payload.email.trim().toLowerCase(),
      telefono: payload.telefono.trim(),
      password: payload.password,
      rol: payload.rol,
      ...(direccion ? { direccionPrincipal: direccion } : {}),
      aceptaPrivacidad: true,
    };

    const data = await postJson<AuthResponse>('/auth/registro', dto);
    if (data.tokenAcceso && data.usuario) {
      persistirSesion(data);
    }
    return data;
  },

  async login(email: string, password: string): Promise<AuthResponse> {
    const body: LoginPayload = {
      email: email.trim().toLowerCase(),
      password,
    };
    const data = await postJson<AuthResponse>('/auth/login', body);
    persistirSesion(data);
    return data;
  },

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },

  getUsuario(): UsuarioSesion | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null) return null;
      const candidate = parsed as Partial<UsuarioSesion>;
      if (
        typeof candidate.id !== 'string' ||
        typeof candidate.email !== 'string' ||
        typeof candidate.rol !== 'string'
      ) {
        return null;
      }
      return {
        id: candidate.id,
        email: candidate.email,
        nombres: typeof candidate.nombres === 'string' ? candidate.nombres : undefined,
        apellidos: typeof candidate.apellidos === 'string' ? candidate.apellidos : undefined,
        rol: candidate.rol,
        numeroCedula: typeof candidate.numeroCedula === 'string' ? candidate.numeroCedula : undefined,
        telefono: typeof candidate.telefono === 'string' ? candidate.telefono : undefined,
        direccionPrincipal: typeof candidate.direccionPrincipal === 'string' ? candidate.direccionPrincipal : undefined,
      };
    } catch {
      return null;
    }
  },
};
