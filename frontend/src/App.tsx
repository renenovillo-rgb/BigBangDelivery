import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SellerDashboardPage } from './pages/seller/DashboardPage';
import { SellerOrdersPage } from './pages/seller/OrdersPage';
import { SellerServiceRequestsPage } from './pages/seller/ServiceRequestsPage';
import { SellerProfilePage } from './pages/seller/ProfilePage';
import { SellerSalesPage } from './pages/seller/SalesPage';
import { SellerSettingsPage } from './pages/seller/SettingsPage';
import { SellerStoriesPage } from './pages/seller/StoryRequestsPage';
import './App.css';
import { SellerLayout } from './pages/seller/SellerLayout';
import { SellerProductsPage } from './pages/seller/ProductPage';
import { PlatformProvider } from './platform/PlatformProvider';
import { SellerProvider } from './pages/seller/SellerProvider';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import LandingPage from './pages/LandingPage';
import { AvisoServidor } from './components/AvisoServidor';
import LoginPage from './pages/auth/LoginPage';

// Buyer Pages (rutas reales de e-commerce)
import BuyerLayout from './pages/buyer/BuyerLayout';
import CatalogPage from './pages/buyer/CatalogPage';
import ProductDetailPage from './pages/buyer/ProductDetailPage';
import ServiceDetailPage from './pages/buyer/ServiceDetailPage';
import CartPage from './pages/buyer/CartPage';
import CheckoutPage from './pages/buyer/CheckoutPage';
import BuyerOrdersPage from './pages/buyer/OrdersPage';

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
import CommissionsPage from './pages/admin/CommissionsPage';
import PaymentsPage from './pages/admin/PaymentsPage';
import { RequireSellerRoute } from './pages/seller/components/RequireSellerRoute';
import { SellerCommissionsPage } from './pages/seller/SellerCommissionsPage';

function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AvisoServidor />
      <AuthProvider>
        <CartProvider>
          <PlatformProvider>
            <SellerProvider>
              <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />

                {/* Rutas públicas y de comprador del e-commerce */}
                <Route element={<BuyerLayout />}>
                  <Route path="/catalogo" element={<CatalogPage />} />
                  <Route path="/producto/:id" element={<ProductDetailPage />} />
                  <Route path="/servicio/:id" element={<ServiceDetailPage />} />
                  <Route path="/carrito" element={<CartPage />} />
                  <Route path="/checkout" element={<CheckoutPage />} />
                  <Route path="/mis-compras" element={<BuyerOrdersPage />} />
                </Route>

                {/* Compatibilidad con ruta anterior /comprador */}
                <Route path="/comprador/*" element={<Navigate to="/catalogo" replace />} />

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
                  <Route path="commissions" element={<CommissionsPage />} />
                  <Route path="payments" element={<PaymentsPage />} />
                  <Route index element={<Navigate to="/admin/dashboard" replace />} />
                </Route>

                <Route path="/vendedor" element={<RequireSellerRoute><SellerLayout /></RequireSellerRoute>}>
                  <Route path="resumen" element={<SellerDashboardPage />} />
                  <Route path="pedidos" element={<SellerOrdersPage />} />
                  <Route path="solicitudes" element={<SellerServiceRequestsPage />} />
                  <Route path="productos" element={<SellerProductsPage />} />
                  <Route path="historias" element={<SellerStoriesPage />} />
                  <Route path="ventas" element={<SellerSalesPage />} />
                  <Route path="comisiones" element={<SellerCommissionsPage />} />
                  <Route path="perfil" element={<SellerProfilePage />} />
                  <Route path="ajustes" element={<SellerSettingsPage />} />
                  <Route index element={<Navigate to="/vendedor/resumen" replace />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </SellerProvider>
          </PlatformProvider>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
