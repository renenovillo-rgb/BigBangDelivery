import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SellerDashboardPage } from './pages/seller/DashboardPage';
import { SellerOrdersPage } from './pages/seller/OrdersPage';
import { SellerProfilePage } from './pages/seller/ProfilePage';
import { SellerSalesPage } from './pages/seller/SalesPage';
import { SellerSettingsPage } from './pages/seller/SettingsPage';
import { SellerStoriesPage } from './pages/seller/StoryRequestsPage';
import './App.css';
import { SellerLayout } from './pages/seller/SellerLayout';
import { SellerProductsPage } from './pages/seller/ProductPage';
import BuyerApp from './pages/buyer/BuyerApp';
import { PlatformProvider } from './platform/PlatformProvider';
import { SellerProvider } from './pages/seller/SellerProvider';
import { AuthProvider } from './context/AuthContext';
import LoginPage from './pages/auth/LoginPage';

// Admin Pages (conectadas al backend real vía adminService)
import AdminLayout from './pages/admin/AdminLayout';
import RequireAdminRoute from './pages/admin/components/RequireAdminRoute';
import DashboardPage from './pages/admin/DashboardPage';
import ApprovalsPage from './pages/admin/ApprovalsPage';
import StoresManagementPage from './pages/admin/StoresManagementPage';
import StoreDetailPage from './pages/admin/StoreDetailPage';
import CategoriesPage from './pages/admin/CategoriesPage';
import UsersPage from './pages/admin/UsersPage';
import OrdersPage from './pages/admin/OrdersPage';
import SubscriptionsPage from './pages/admin/SubscriptionsPage';

function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider>
        <PlatformProvider>
          <SellerProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/admin"
              element={
                <RequireAdminRoute>
                  <AdminLayout />
                </RequireAdminRoute>
              }
            >
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="approvals" element={<ApprovalsPage />} />
              <Route path="stores" element={<StoresManagementPage />} />
              <Route path="stores/:id" element={<StoreDetailPage />} />
              <Route
                path="stories"
                element={<Navigate to="/admin/approvals?tab=historias" replace />}
              />
              <Route path="categories" element={<CategoriesPage />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="subscriptions" element={<SubscriptionsPage />} />
              <Route index element={<Navigate to="/admin/dashboard" replace />} />
            </Route>

            <Route path="/" element={<Navigate to="/comprador" replace />} />

            <Route path="/vendedor" element={<SellerLayout />}>
              <Route path="resumen" element={<SellerDashboardPage />} />
              <Route path="pedidos" element={<SellerOrdersPage />} />
              <Route path="productos" element={<SellerProductsPage />} />
              <Route path="historias" element={<SellerStoriesPage />} />
              <Route path="ventas" element={<SellerSalesPage />} />
              <Route path="perfil" element={<SellerProfilePage />} />
              <Route path="ajustes" element={<SellerSettingsPage />} />
              <Route index element={<Navigate to="/vendedor/resumen" replace />} />
            </Route>

              <Route path="/comprador" element={<BuyerApp />} />
            </Routes>
          </SellerProvider>
        </PlatformProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;