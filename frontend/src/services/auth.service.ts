const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

export interface RegisterPayload {
  numeroCedula: string;
  nombres: string;
  apellidos: string;
  email: string;
  telefono: string;
  password?: string;
  rol: 'comprador' | 'vendedor';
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
  rol: 'comprador' | 'vendedor' | 'administrador';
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

const postJson = async <T>(path: string, body: unknown): Promise<T> => {
  const response = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorData = (await response.json().catch(() => ({}))) as {
      message?: string | string[];
    };
    const message = Array.isArray(errorData.message)
      ? errorData.message.join(', ')
      : errorData.message;
    throw new Error(message || 'Error en la solicitud');
  }

  return (await response.json()) as T;
};

export const authService = {
  async registrar(payload: RegisterPayload): Promise<AuthResponse> {
    if (payload.aceptaPrivacidad !== true) {
      throw new Error('Debes aceptar la política de privacidad (LOPDP) para registrarte');
    }

    const data = await postJson<AuthResponse>('/auth/registro', payload);
    if (data.tokenAcceso && data.usuario) {
      persistirSesion(data);
    }
    return data;
  },

  async login(email: string, password: string): Promise<AuthResponse> {
    const body: LoginPayload = { email, password };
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
};