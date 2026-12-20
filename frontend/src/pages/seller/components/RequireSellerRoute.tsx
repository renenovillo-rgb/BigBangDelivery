import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';

export const RequireSellerRoute = ({ children }: { children: ReactNode }) => {
  const { token, usuario } = useAuth();

  if (!token || usuario?.rol !== 'vendedor') {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
};