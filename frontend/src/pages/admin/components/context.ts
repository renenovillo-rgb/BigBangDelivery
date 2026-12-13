import { useOutletContext } from 'react-router-dom';

export interface AdminOutletContext {
  pendingCount: number;
  refreshPendingCount: () => Promise<void>;
}

export const useAdminOutletContext = (): AdminOutletContext =>
  useOutletContext<AdminOutletContext>();
