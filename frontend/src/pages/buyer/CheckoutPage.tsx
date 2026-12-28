import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CreditCard,
  FileText,
  Landmark,
  Loader2,
  MapPin,
  Phone,
  Receipt,
  ShieldCheck,
  ShoppingBasket,
  Sprout,
  Store,
  UserRound,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import {
  WELCOME_COUPON_CODE,
  clearPendingCheckout,
  readPendingCheckout,
} from '../../context/cartStorage';
import type { CartItem, CartTotals, CheckoutBillingForm } from '../../context/cartStorage';
import type { UsuarioSesion } from '../../services/auth.service';
import { isValidEcuadorCedula, isValidEcuadorRuc } from '../utils/ecuadorIdValidator';
import { ApiError, pedidosApi } from './services/pedidosApi';
import {
  ESCENARIOS_PRUEBA,
  MONTO_MAXIMO_EFECTIVO,
  PAGO_ESTADO,
  type EscenarioPrueba,
} from '../../components/pagos';
import type { MedioPagoApi, PedidoApi } from './services/pedidosApi';
import { BUYER_INPUT_CLS, money } from './buyerFormat';
import { BuyerContainer, BuyerField, PrimaryButton, SummaryRow } from './buyerUi';

const CHECKOUT_MIN_LOADING_MS = 1600;

const PAY_METHODS: { id: MedioPagoApi; label: string; sub: string; icon: LucideIcon }[] = [
  {
    id: 'tarjeta',
    label: 'Tarjeta (modo prueba)',
    sub: 'Se retiene el monto y se cobra al entregar',
    icon: CreditCard,
  },
  {
    id: 'efectivo',
    label: 'Efectivo contra entrega',
    sub: 'Paga en efectivo al recibir tu pedido',
    icon: Banknote,
  },
  {
    id: 'transferencia',
    label: 'Transferencia directa',
    sub: 'La tienda te envía sus datos bancarios al confirmar',
    icon: Landmark,
  },
];

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });

const billingFromUser = (u: UsuarioSesion | null): CheckoutBillingForm => ({
  cedula: u?.numeroCedula ?? '',
  nombre: [u?.nombres, u?.apellidos].filter(Boolean).join(' '),
  telefono: u?.telefono ?? '',
  direccion: u?.direccionPrincipal ?? '',
  notas: '',
});

interface DemoReceipt {
  orderNumber: string;
  items: CartItem[];
  totals: CartTotals;
  billing: CheckoutBillingForm;
  medioPago: MedioPagoApi;
}

interface ConfirmedReceiptState {
  pedidos: PedidoApi[];
  demo?: DemoReceipt;
  billing: CheckoutBillingForm;
  medioPago: MedioPagoApi;
}

export const CheckoutPage = () => {
  const { isAuthenticated, usuario, token, logout } = useAuth();
  const { items, couponApplied, totals, clearCart, saveForLoginRedirect } = useCart();
  const navigate = useNavigate();

  const isBuyerSession = Boolean(token && usuario?.rol === 'comprador');
  const [pending] = useState(() => readPendingCheckout());

  const [form, setForm] = useState<CheckoutBillingForm>(() => {
    const base = billingFromUser(usuario);
    const saved = pending?.billing;
    if (!saved) return base;
    return {
      cedula: saved.cedula || base.cedula,
      nombre: saved.nombre || base.nombre,
      telefono: saved.telefono || base.telefono,
      direccion: saved.direccion || base.direccion,
      notas: saved.notas || '',
    };
  });

  const [medioPago, setMedioPago] = useState<MedioPagoApi>(pending?.medioPago ?? 'efectivo');
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ConfirmedReceiptState | null>(null);

  // Pasarela (diagrama 4.1): el mismo checkoutId en cada reintento evita pedidos y cobros duplicados.
  const [checkoutId, setCheckoutId] = useState(() => crypto.randomUUID());
  const [escenario, setEscenario] = useState<EscenarioPrueba>('aprobada');
  const [pagaCon, setPagaCon] = useState('');
  const [verificando, setVerificando] = useState(false);
  const [intentosAgotados, setIntentosAgotados] = useState(false);

  // Si no hay sesión y hay productos en el carrito, guardamos en sessionStorage y redirigimos a /login
  useEffect(() => {
    if (receipt) return;
    if (items.length > 0 && !isAuthenticated) {
      saveForLoginRedirect({ medioPago, billing: form });
      navigate('/login', { replace: true });
    }
  }, [items.length, isAuthenticated, receipt, saveForLoginRedirect, medioPago, form, navigate]);

  // Una vez que el comprador autenticado retoma /checkout, limpiamos la marca pendiente
  useEffect(() => {
    if (isBuyerSession) {
      clearPendingCheckout();
    }
  }, [isBuyerSession]);

  // Cerrar modal de confirmación con Escape cuando no se está enviando
  useEffect(() => {
    if (!confirmModalOpen || submitting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmModalOpen, submitting]);

  const updateField =
    (field: keyof CheckoutBillingForm) =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = field === 'cedula' ? e.target.value.replace(/\D/g, '') : e.target.value;
      setForm((prev) => ({ ...prev, [field]: value }));
      setError(null);
    };

  const handleSwitchToBuyer = () => {
    saveForLoginRedirect({ medioPago, billing: form });
    logout();
    navigate('/login');
  };

  const validateBilling = (): string | null => {
    const cedula = form.cedula.trim();
    const nombre = form.nombre.trim();
    const telefono = form.telefono.replace(/[\s-]/g, '');
    const direccion = form.direccion.trim();

    if (!cedula) return 'Ingresa tu número de cédula (10 dígitos) o RUC (13 dígitos).';
    if (cedula.length === 10 && !isValidEcuadorCedula(cedula)) {
      return 'La cédula ecuatoriana ingresada no es válida.';
    }
    if (cedula.length === 13 && !isValidEcuadorRuc(cedula)) {
      return 'El RUC ecuatoriano ingresado no es válido.';
    }
    if (cedula.length !== 10 && cedula.length !== 13) {
      return 'La identificación debe tener 10 dígitos (cédula) o 13 dígitos (RUC).';
    }
    if (nombre.length < 3) return 'Ingresa tu nombre completo o razón social (mínimo 3 caracteres).';
    if (!/^\+?\d{7,15}$/.test(telefono)) {
      return 'Ingresa un teléfono válido (entre 7 y 15 dígitos).';
    }
    if (direccion.length < 5) {
      return 'Ingresa tu dirección de entrega completa (mínimo 5 caracteres).';
    }
    return null;
  };

  const pagaConNumero = pagaCon.trim() ? Number(pagaCon.replace(',', '.')) : undefined;
  const unaTienda = totals.storeCount <= 1;

  /** BR-10: reglas del efectivo; el backend las vuelve a validar. */
  const validatePayment = (): string | null => {
    if (medioPago !== 'efectivo') return null;
    if (unaTienda && totals.total > MONTO_MAXIMO_EFECTIVO) {
      return `El efectivo está disponible para pedidos de hasta ${money(MONTO_MAXIMO_EFECTIVO)}. Elige tarjeta o transferencia.`;
    }
    if (pagaConNumero !== undefined) {
      if (!Number.isFinite(pagaConNumero) || pagaConNumero <= 0) return 'Ingresa un monto válido en "¿Con cuánto pagas?".';
      if (pagaConNumero < totals.total) {
        return `El monto con el que pagas debe ser al menos ${money(totals.total)}.`;
      }
    }
    return null;
  };

  const handleOpenConfirmation = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isBuyerSession || !token) {
      saveForLoginRedirect({ medioPago, billing: form });
      navigate('/login');
      return;
    }

    const validationError = validateBilling() ?? validatePayment();
    if (validationError) {
      setError(validationError);
      return;
    }

    setConfirmModalOpen(true);
  };

  const executeOrderCreation = async () => {
    if (!isBuyerSession || !token) {
      saveForLoginRedirect({ medioPago, billing: form });
      navigate('/login');
      return;
    }

    setError(null);

    const cleanBilling: CheckoutBillingForm = {
      cedula: form.cedula.trim(),
      nombre: form.nombre.trim(),
      telefono: form.telefono.replace(/[\s-]/g, ''),
      direccion: form.direccion.trim(),
      notas: form.notas.trim(),
    };

    const itemNotes = items
      .filter((i) => i.notes)
      .map((i) => `${i.short}: ${i.notes}`)
      .join(' | ');
    const combinedNotes = [cleanBilling.notas, itemNotes].filter(Boolean).join(' · ').slice(0, 500);

    const allReal = items.every((i) => i.real);

    if (!allReal) {
      setSubmitting(true);
      try {
        await delay(CHECKOUT_MIN_LOADING_MS);
        const demoReceipt: DemoReceipt = {
          orderNumber: `BB-${Math.floor(100000 + Math.random() * 900000)}`,
          items: [...items],
          totals,
          billing: cleanBilling,
          medioPago,
        };
        setConfirmModalOpen(false);
        setReceipt({ pedidos: [], demo: demoReceipt, billing: cleanBilling, medioPago });
        clearCart();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    setIntentosAgotados(false);
    try {
      const [{ pedidos }] = await Promise.all([
        pedidosApi.crear(token, {
          items: items.map((i) => ({ productoId: i.productId, cantidad: i.qty })),
          facturacion: {
            identificacion: cleanBilling.cedula,
            nombre: cleanBilling.nombre,
            telefono: cleanBilling.telefono,
            direccion: cleanBilling.direccion,
          },
          medioPago,
          checkoutId,
          ...(medioPago === 'tarjeta' ? { escenarioPrueba: escenario } : {}),
          ...(medioPago === 'efectivo' && unaTienda && pagaConNumero !== undefined
            ? { pagaCon: pagaConNumero }
            : {}),
          ...(couponApplied ? { cupon: WELCOME_COUPON_CODE } : {}),
          ...(combinedNotes ? { notas: combinedNotes } : {}),
        }),
        delay(CHECKOUT_MIN_LOADING_MS),
      ]);
      setConfirmModalOpen(false);
      setVerificando(false);
      setReceipt({ pedidos, billing: cleanBilling, medioPago });
      clearCart();
    } catch (err) {
      setConfirmModalOpen(false);
      const codigo = err instanceof ApiError ? err.codigo : undefined;
      // Sin respuesta del banco: no se reintenta a ciegas, se vuelve a consultar el mismo checkout.
      setVerificando(codigo === 'PAGO_EN_VERIFICACION' || codigo === 'PAGO_EN_PROCESO');
      if (codigo === 'INTENTOS_AGOTADOS') {
        // Se cancela este checkout; el carrito se conserva y el próximo empieza de cero.
        setIntentosAgotados(true);
        setCheckoutId(crypto.randomUUID());
      }
      setError(
        err instanceof Error ? err.message : 'No se pudo confirmar tu pedido. Inténtalo de nuevo.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Vista de recibo digital confirmado
  if (receipt) {
    const methodLabel =
      PAY_METHODS.find((m) => m.id === receipt.medioPago)?.label ?? receipt.medioPago;
    const docType = receipt.billing.cedula.length === 13 ? 'RUC' : 'Cédula';
    const isRealOrders = receipt.pedidos.length > 0;
    const grandTotal = isRealOrders
      ? receipt.pedidos.reduce((acc, p) => acc + p.total, 0)
      : receipt.demo?.totals.total ?? 0;

    return (
      <BuyerContainer className="pt-8">
        <div className="mx-auto max-w-2xl">
          <div className="flex flex-col items-center text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#4F6F52] shadow-lg shadow-[#4F6F52]/25">
              <CheckCircle2 className="h-9 w-9 text-[#F7F3E8]" />
            </div>
            <span className="mt-3 rounded-full bg-[#DCE8D2] px-3.5 py-1 text-xs font-bold uppercase tracking-wide text-[#3E5C41]">
              {isRealOrders ? 'Pedido registrado' : 'Pedido de demostración'}
            </span>
            <h1 className="mt-3 text-2xl font-extrabold text-[#2F3A2F] sm:text-3xl">
              ¡Gracias por tu compra!
            </h1>
            <p className="mt-1.5 max-w-md text-sm text-[#2F3A2F]/65">
              {isRealOrders
                ? receipt.pedidos.length > 1
                  ? `Se generaron ${receipt.pedidos.length} pedidos (uno por cada tienda). Puedes seguir su estado en "Mis compras".`
                  : `${receipt.pedidos[0].tienda?.nombreComercial ?? 'La tienda'} revisará y confirmará tu pedido pronto. Puedes seguirlo en "Mis compras".`
                : 'Recibo generado con catálogo de demostración.'}
            </p>
          </div>

          <div className="mt-6 space-y-4">
            {isRealOrders
              ? receipt.pedidos.map((pedido) => (
                  <article
                    key={pedido.id}
                    className="rounded-3xl bg-[#FFFFFF] p-5 shadow-sm ring-1 ring-black/5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-[#2F3A2F]/15 pb-3">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#2F3A2F]">
                        <Receipt className="h-4 w-4 text-[#4F6F52]" />
                        Recibo digital · {pedido.tienda?.nombreComercial ?? 'Tienda'}
                      </div>
                      <span className="font-mono text-sm font-bold text-[#4F6F52]">
                        #{pedido.numeroPedido}
                      </span>
                    </div>

                    {pedido.pago && (
                      <p className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[#F7F3E8] px-3 py-2 text-xs text-[#2F3A2F]/75">
                        <span className="font-bold text-[#2F3A2F]">
                          {PAGO_ESTADO[pedido.pago.estado].label}
                        </span>
                        · {PAGO_ESTADO[pedido.pago.estado].ayuda}
                        {pedido.pago.cambio !== null && pedido.pago.cambio > 0 && (
                          <> · Cambio: <b>{money(pedido.pago.cambio)}</b></>
                        )}
                        {pedido.pago.referenciaProveedor && (
                          <span className="font-mono text-[11px] text-[#2F3A2F]/50">
                            Ref. {pedido.pago.referenciaProveedor}
                          </span>
                        )}
                      </p>
                    )}

                    <div className="space-y-1.5 py-3 text-sm">
                      {pedido.items.map((linea) => (
                        <div key={linea.id} className="flex justify-between gap-3">
                          <span className="text-[#2F3A2F]">
                            {linea.cantidad} × {linea.nombreProducto}
                            {linea.unidadMedida && (
                              <span className="text-[#2F3A2F]/50"> ({linea.unidadMedida})</span>
                            )}
                          </span>
                          <span className="font-semibold">{money(linea.subtotal)}</span>
                        </div>
                      ))}
                      {pedido.descuento > 0 && (
                        <div className="flex justify-between text-[#4F6F52]">
                          <span>Descuento</span>
                          <span>-{money(pedido.descuento)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-[#2F3A2F]/65">
                        <span>Envío</span>
                        <span>{pedido.costoEnvio === 0 ? 'Gratis' : money(pedido.costoEnvio)}</span>
                      </div>
                      <div className="flex justify-between text-[#2F3A2F]/65">
                        <span>IVA</span>
                        <span>{money(pedido.montoIva)}</span>
                      </div>
                      <div className="flex justify-between border-t border-[#2F3A2F]/10 pt-2 text-base font-extrabold">
                        <span>Total del pedido</span>
                        <span>{money(pedido.total)}</span>
                      </div>
                    </div>
                  </article>
                ))
              : receipt.demo && (
                  <article className="rounded-3xl bg-[#FFFFFF] p-5 shadow-sm ring-1 ring-black/5 sm:p-6">
                    <div className="flex items-center justify-between border-b border-dashed border-[#2F3A2F]/15 pb-3">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#2F3A2F]">
                        <Receipt className="h-4 w-4 text-[#4F6F52]" /> Recibo digital
                      </div>
                      <span className="font-mono text-sm font-bold text-[#4F6F52]">
                        #{receipt.demo.orderNumber}
                      </span>
                    </div>
                    <div className="space-y-1.5 py-3 text-sm">
                      {receipt.demo.items.map((item) => (
                        <div key={item.key} className="flex justify-between gap-3">
                          <span>
                            {item.qty} × {item.name}{' '}
                            <span className="text-[#2F3A2F]/50">({item.optionLabel})</span>
                          </span>
                          <span className="font-semibold">{money(item.price * item.qty)}</span>
                        </div>
                      ))}
                      {receipt.demo.totals.discount > 0 && (
                        <div className="flex justify-between text-[#4F6F52]">
                          <span>Descuento</span>
                          <span>-{money(receipt.demo.totals.discount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-[#2F3A2F]/65">
                        <span>Envío</span>
                        <span>
                          {receipt.demo.totals.delivery === 0
                            ? 'Gratis'
                            : money(receipt.demo.totals.delivery)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[#2F3A2F]/65">
                        <span>IVA</span>
                        <span>{money(receipt.demo.totals.iva)}</span>
                      </div>
                      <div className="flex justify-between border-t border-[#2F3A2F]/10 pt-2 text-base font-extrabold">
                        <span>Total</span>
                        <span>{money(receipt.demo.totals.total)}</span>
                      </div>
                    </div>
                  </article>
                )}

            {/* Datos de facturación */}
            <div className="rounded-3xl bg-[#FFFFFF] p-5 text-sm text-[#2F3A2F]/80 shadow-sm ring-1 ring-black/5 sm:p-6">
              <p className="text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
                Datos de facturación y entrega
              </p>
              <div className="mt-2.5 space-y-1">
                <p className="font-bold text-[#2F3A2F]">{receipt.billing.nombre}</p>
                <p>
                  {docType}: {receipt.billing.cedula}
                </p>
                <p>Tel: {receipt.billing.telefono}</p>
                <p className="flex items-start gap-1.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#4F6F52]" />
                  {receipt.billing.direccion}
                </p>
                <p className="pt-1 text-xs text-[#2F3A2F]/60">
                  Método de pago: <b>{methodLabel}</b> · Total general: <b>{money(grandTotal)}</b>
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/mis-compras"
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#4F6F52] px-5 py-3.5 text-sm font-bold text-[#F7F3E8] shadow-md transition hover:bg-[#435E46]"
            >
              <Receipt className="h-4 w-4" />
              Ver mis compras
            </Link>
            <Link
              to="/catalogo"
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#FFFFFF] px-5 py-3.5 text-sm font-bold text-[#2F3A2F] ring-1 ring-black/10 transition hover:bg-[#DCE8D2]/50"
            >
              <Store className="h-4 w-4 text-[#4F6F52]" />
              Seguir comprando
            </Link>
          </div>
        </div>
      </BuyerContainer>
    );
  }

  // Carrito vacío
  if (items.length === 0) {
    return (
      <BuyerContainer className="pt-8">
        <div className="mx-auto max-w-lg rounded-3xl bg-[#FFFFFF] p-10 text-center shadow-sm ring-1 ring-black/5">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#DCE8D2] text-[#4F6F52]">
            <ShoppingBasket className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-xl font-extrabold text-[#2F3A2F]">
            No tienes productos para pagar
          </h1>
          <p className="mt-1.5 text-sm text-[#2F3A2F]/60">
            Agrega productos desde el catálogo antes de completar el pago.
          </p>
          <Link
            to="/catalogo"
            className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-[#4F6F52] px-6 py-3 text-sm font-bold text-[#F7F3E8] hover:bg-[#435E46]"
          >
            Ir al catálogo
          </Link>
        </div>
      </BuyerContainer>
    );
  }

  // Redirigiendo a /login si no hay sesión
  if (!isAuthenticated) {
    return (
      <BuyerContainer className="pt-12">
        <div
          role="status"
          className="mx-auto flex max-w-md items-center justify-center gap-2.5 rounded-3xl bg-[#FFFFFF] p-8 text-sm text-[#2F3A2F]/70 ring-1 ring-black/5"
        >
          <Loader2 className="h-5 w-5 animate-spin text-[#4F6F52]" />
          Guardando tu carrito y redirigiendo a iniciar sesión…
        </div>
      </BuyerContainer>
    );
  }

  // Sesión iniciada con otro rol (vendedor / administrador)
  if (!isBuyerSession && usuario) {
    return (
      <BuyerContainer className="pt-8">
        <div className="mx-auto max-w-lg rounded-3xl bg-[#FFFFFF] p-8 text-center shadow-sm ring-1 ring-black/5">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#F6E7C1] text-[#7A5A12]">
            <UserRound className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-xl font-extrabold text-[#2F3A2F]">
            Inicia sesión como comprador
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#2F3A2F]/65">
            Actualmente estás conectado con una cuenta de <b>{usuario.rol}</b>. Para confirmar un
            pedido necesitas una cuenta de <b>comprador</b>. Guardaremos tu carrito automáticamente.
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={handleSwitchToBuyer}
              className="rounded-2xl bg-[#4F6F52] px-5 py-3 text-sm font-bold text-[#F7F3E8] hover:bg-[#435E46]"
            >
              Cambiar a cuenta comprador
            </button>
            <Link
              to="/carrito"
              className="rounded-2xl bg-[#F7F3E8] px-5 py-3 text-sm font-bold text-[#2F3A2F] ring-1 ring-black/10"
            >
              Volver al carrito
            </Link>
          </div>
        </div>
      </BuyerContainer>
    );
  }

  const ivaSummaryLabel =
    totals.iva15Base > 0 && totals.iva0Base > 0
      ? 'IVA (0% / 15%)'
      : totals.iva15Base > 0
        ? 'IVA (15%)'
        : 'IVA (0%)';

  const selectedMethodLabel =
    PAY_METHODS.find((m) => m.id === medioPago)?.label ?? 'Efectivo contra entrega';

  return (
    <BuyerContainer className="pt-6 sm:pt-8">
      <Link
        to="/carrito"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F6F52] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Volver al carrito
      </Link>
      <h1 className="mt-1 text-2xl font-extrabold text-[#2F3A2F] sm:text-3xl">
        Facturación y pago
      </h1>

      <form
        onSubmit={handleOpenConfirmation}
        noValidate
        className="mt-6 grid gap-6 lg:grid-cols-[1fr_24rem] lg:items-start lg:gap-10"
      >
        <div className="space-y-6">
          {/* Datos de facturación y entrega */}
          <section className="rounded-3xl bg-[#FFFFFF] p-5 shadow-sm ring-1 ring-black/5 sm:p-6">
            <h2 className="text-base font-extrabold text-[#2F3A2F]">
              Datos de facturación y entrega
            </h2>
            <p className="mt-1 text-xs text-[#2F3A2F]/55">
              Usamos estos datos para tu comprobante y coordinar la entrega.
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <BuyerField label="Cédula o RUC" icon={FileText}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={13}
                  value={form.cedula}
                  onChange={updateField('cedula')}
                  placeholder="10 o 13 dígitos"
                  className={`${BUYER_INPUT_CLS} font-mono`}
                  required
                />
              </BuyerField>

              <BuyerField label="Teléfono de contacto" icon={Phone}>
                <input
                  type="tel"
                  value={form.telefono}
                  onChange={updateField('telefono')}
                  placeholder="0991234567"
                  className={BUYER_INPUT_CLS}
                  required
                />
              </BuyerField>

              <div className="sm:col-span-2">
                <BuyerField label="Nombre completo o razón social" icon={UserRound}>
                  <input
                    type="text"
                    value={form.nombre}
                    onChange={updateField('nombre')}
                    placeholder="María Elena Pérez"
                    className={BUYER_INPUT_CLS}
                    required
                  />
                </BuyerField>
              </div>

              <div className="sm:col-span-2">
                <BuyerField label="Dirección de entrega" icon={MapPin}>
                  <input
                    type="text"
                    value={form.direccion}
                    onChange={updateField('direccion')}
                    placeholder="Av. Principal N12-34 y Secundaria, referencia…"
                    className={BUYER_INPUT_CLS}
                    required
                  />
                </BuyerField>
              </div>

              <div className="sm:col-span-2">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[#6B7A6B]">
                    Indicaciones de entrega (opcional)
                  </span>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={form.notas}
                    onChange={updateField('notas')}
                    placeholder="Ej: Llamar al llegar, dejar en recepción…"
                    className="w-full resize-none rounded-2xl bg-[#FFFFFF] p-3.5 text-sm text-[#2F3A2F] outline-none ring-1 ring-[#2F3A2F]/10 placeholder:text-[#2F3A2F]/35 focus:ring-2 focus:ring-[#4F6F52]"
                  />
                </label>
              </div>
            </div>
          </section>

          {/* Método de pago: tarjeta (pasarela simulada), efectivo o transferencia */}
          <section className="rounded-3xl bg-[#FFFFFF] p-5 shadow-sm ring-1 ring-black/5 sm:p-6">
            <h2 className="text-base font-extrabold text-[#2F3A2F]">Método de pago</h2>
            <p className="mt-1 text-xs text-[#2F3A2F]/55">
              Elige cómo prefieres pagar al recibir o confirmar tu pedido.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {PAY_METHODS.map((m) => {
                const Icon = m.icon;
                const active = medioPago === m.id;
                return (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => {
                      setMedioPago(m.id);
                      setError(null);
                    }}
                    aria-pressed={active}
                    className={`flex items-center gap-3.5 rounded-2xl bg-[#F7F3E8]/50 p-4 text-left transition ${
                      active
                        ? 'bg-[#FFFFFF] ring-2 ring-[#4F6F52]'
                        : 'ring-1 ring-black/10 hover:ring-[#4F6F52]/40'
                    }`}
                  >
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                        active ? 'bg-[#4F6F52] text-[#F7F3E8]' : 'bg-[#DCE8D2] text-[#4F6F52]'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-[#2F3A2F]">{m.label}</span>
                      <span className="block text-xs text-[#2F3A2F]/55">{m.sub}</span>
                    </span>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                        active ? 'border-[#4F6F52]' : 'border-[#2F3A2F]/20'
                      }`}
                    >
                      {active && <span className="h-2.5 w-2.5 rounded-full bg-[#4F6F52]" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {medioPago === 'tarjeta' ? (
              <div className="mt-4 space-y-3 rounded-2xl bg-[#F7F3E8] p-4 text-sm text-[#2F3A2F]/80">
                <div className="flex gap-3">
                  <CreditCard className="h-5 w-5 shrink-0 text-[#4F6F52]" />
                  <p>
                    Al confirmar se <b>retiene {money(totals.total)}</b> en tu tarjeta, pero no se
                    cobra. Se cobra cuando recibes tu pedido; si la tienda lo rechaza o se cancela,
                    la retención se libera.
                  </p>
                </div>
                <fieldset className="rounded-2xl bg-[#FFFFFF] p-3 ring-1 ring-black/5">
                  <legend className="px-1 text-xs font-bold uppercase tracking-wide text-[#6B7A6B]">
                    Tarjeta de prueba · resultado del banco
                  </legend>
                  <p className="mb-2 text-xs text-[#2F3A2F]/55">
                    Pasarela simulada: no ingreses datos de una tarjeta real.
                  </p>
                  <div className="space-y-1.5">
                    {ESCENARIOS_PRUEBA.map((e) => (
                      <label
                        key={e.id}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 transition ${escenario === e.id ? 'bg-[#DCE8D2]/70' : 'hover:bg-[#F7F3E8]'}`}
                      >
                        <input
                          type="radio"
                          name="escenario-prueba"
                          value={e.id}
                          checked={escenario === e.id}
                          onChange={() => {
                            setEscenario(e.id);
                            setError(null);
                          }}
                          className="mt-0.5 accent-[#4F6F52]"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-[#2F3A2F]">{e.label}</span>
                          <span className="block text-xs text-[#2F3A2F]/55">{e.descripcion}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>
            ) : medioPago === 'transferencia' ? (
              <div className="mt-4 flex gap-3 rounded-2xl bg-[#F7F3E8] p-4 text-sm text-[#2F3A2F]/80">
                <Landmark className="h-5 w-5 shrink-0 text-[#4F6F52]" />
                <p>
                  Cuando la tienda confirme tu pedido, te enviará sus datos bancarios para que
                  transfieras <b>{money(totals.total)}</b>.
                </p>
              </div>
            ) : (
              <div className="mt-4 flex gap-3 rounded-2xl bg-[#F7F3E8] p-4 text-sm text-[#2F3A2F]/80">
                <Banknote className="h-5 w-5 shrink-0 text-[#4F6F52]" />
                <div className="min-w-0 flex-1 space-y-2">
                  <p>
                    Pagarás <b>{money(totals.total)}</b> en efectivo al recibir tu pedido. Disponible
                    para pedidos de hasta {money(MONTO_MAXIMO_EFECTIVO)}.
                  </p>
                  {unaTienda ? (
                    <label className="block">
                      <span className="text-xs font-semibold text-[#2F3A2F]/70">
                        ¿Con cuánto pagas? (opcional, para llevarte el cambio)
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        value={pagaCon}
                        onChange={(e) => {
                          setPagaCon(e.target.value);
                          setError(null);
                        }}
                        placeholder={`Ej: ${Math.ceil(totals.total / 5) * 5}`}
                        className={`${BUYER_INPUT_CLS} mt-1 rounded-xl !bg-[#FFFFFF] px-3 py-2 ring-1 ring-black/10 focus:ring-2 focus:ring-[#4F6F52]`}
                      />
                      {pagaConNumero !== undefined && pagaConNumero >= totals.total && (
                        <span className="mt-1 block text-xs font-semibold text-[#4F6F52]">
                          Cambio: {money(pagaConNumero - totals.total)}
                        </span>
                      )}
                    </label>
                  ) : (
                    <p className="text-xs text-[#2F3A2F]/55">
                      Tu carrito tiene varias tiendas y cada una cobra por separado: ten el valor
                      exacto de cada pedido.
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Resumen lateral */}
        <aside className="space-y-4 lg:sticky lg:top-24">
          <div className="space-y-3 rounded-3xl bg-[#FFFFFF] p-5 shadow-sm ring-1 ring-black/5">
            <p className="text-sm font-extrabold text-[#2F3A2F]">
              Tu pedido ({totals.itemCount} {totals.itemCount === 1 ? 'ítem' : 'ítems'})
            </p>
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {items.map((item) => (
                <div key={item.key} className="flex justify-between gap-3 text-sm text-[#2F3A2F]">
                  <span className="min-w-0 truncate">
                    {item.qty} × {item.short}{' '}
                    <span className="text-xs text-[#2F3A2F]/50">({item.optionLabel})</span>
                  </span>
                  <span className="shrink-0 font-semibold">{money(item.price * item.qty)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-dashed border-[#2F3A2F]/15 pt-3">
              <SummaryRow label="Subtotal" value={money(totals.subtotal)} />
              {couponApplied && (
                <SummaryRow
                  label="Descuento (10%)"
                  value={`-${money(totals.discount)}`}
                  green
                />
              )}
              <SummaryRow
                label="Envío"
                value={totals.delivery === 0 ? 'Gratis' : money(totals.delivery)}
                green={totals.delivery === 0}
              />
              <SummaryRow label={ivaSummaryLabel} value={money(totals.iva)} />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-[#DCE8D2] px-5 py-4">
            <span className="text-sm font-semibold text-[#3E5C41]">Total a pagar</span>
            <span className="text-xl font-extrabold text-[#2F3A2F]">{money(totals.total)}</span>
          </div>

          {error && (
            <div
              role="alert"
              className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-sm font-medium ${verificando ? 'bg-[#F8EBC2] text-[#6B5410]' : 'bg-[#F2D9D0] text-[#9A3F2A]'}`}
            >
              {verificando ? (
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div className="space-y-2">
                <span className="block">{error}</span>
                {verificando && (
                  <button
                    type="button"
                    onClick={() => void executeOrderCreation()}
                    disabled={submitting}
                    className="rounded-xl bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold text-[#6B5410] ring-1 ring-[#6B5410]/20 disabled:opacity-50"
                  >
                    Consultar de nuevo mi pago
                  </button>
                )}
                {intentosAgotados && (
                  <Link
                    to="/carrito"
                    className="inline-block rounded-xl bg-[#FFFFFF] px-3 py-1.5 text-xs font-bold text-[#9A3F2A] ring-1 ring-[#9A3F2A]/20"
                  >
                    Volver al carrito
                  </Link>
                )}
              </div>
            </div>
          )}

          <PrimaryButton type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" /> Confirmando pedido…
              </>
            ) : (
              <>
                <ShieldCheck className="h-5 w-5" /> Confirmar pedido · {money(totals.total)}
              </>
            )}
          </PrimaryButton>
        </aside>
      </form>

      {/* Modal previo de confirmación de compra */}
      {confirmModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar datos de tu pedido"
          onClick={() => {
            if (!submitting) setConfirmModalOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#2F3A2F]/55 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-[2rem] bg-[#F7F3E8] p-6 shadow-2xl ring-1 ring-[#4F6F52]/20 sm:rounded-[2rem] sm:p-8"
          >
            {submitting ? (
              <div aria-live="assertive" className="py-4 text-center">
                <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
                  <span className="absolute inset-0 animate-ping rounded-full bg-[#DCE8D2] opacity-60" />
                  <span className="relative flex h-20 w-20 items-center justify-center rounded-full bg-[#FFFFFF] shadow-md ring-2 ring-[#4F6F52]/25">
                    <Sprout className="h-8 w-8 text-[#4F6F52]" />
                    <Loader2
                      className="absolute h-16 w-16 animate-spin text-[#4F6F52]/70"
                      strokeWidth={1.75}
                    />
                  </span>
                </div>
                <h2 className="mt-5 text-lg font-extrabold text-[#2F3A2F]">
                  Confirmando tu pedido y verificando inventario...
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#2F3A2F]/65">
                  Estamos reservando tus productos en la tienda y generando tu comprobante digital.
                </p>
                <button
                  type="button"
                  disabled
                  className="mt-6 inline-flex w-full cursor-wait items-center justify-center gap-2 rounded-2xl bg-[#4F6F52] px-5 py-3.5 text-sm font-bold text-[#F7F3E8] opacity-80"
                >
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Procesando pedido…
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DCE8D2] px-3 py-1 text-xs font-bold text-[#3E5C41]">
                      <ShieldCheck className="h-3.5 w-3.5" /> Revisión final
                    </span>
                    <h2 className="mt-2.5 text-xl font-extrabold text-[#2F3A2F]">
                      ¿Confirmas tu pedido?
                    </h2>
                    <p className="mt-1 text-xs text-[#2F3A2F]/65">
                      Revisa el resumen antes de registrar tu compra en las tiendas seleccionadas.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmModalOpen(false)}
                    aria-label="Cerrar"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFFFFF] text-[#2F3A2F] ring-1 ring-black/5"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <dl className="mt-5 space-y-3 rounded-3xl bg-[#FFFFFF] p-5 text-sm ring-1 ring-black/5">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-[#2F3A2F]/65">Artículos</dt>
                    <dd className="font-bold text-[#2F3A2F]">
                      {totals.itemCount} {totals.itemCount === 1 ? 'unidad' : 'unidades'}
                      {totals.storeCount > 1 ? ` (${totals.storeCount} tiendas)` : ''}
                    </dd>
                  </div>
                  <div className="flex items-start justify-between gap-4 border-t border-[#2F3A2F]/10 pt-2.5">
                    <dt className="shrink-0 text-[#2F3A2F]/65">Dirección de entrega</dt>
                    <dd className="text-right font-semibold text-[#2F3A2F]">
                      {form.direccion.trim()}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-[#2F3A2F]/10 pt-2.5">
                    <dt className="text-[#2F3A2F]/65">Método de pago</dt>
                    <dd className="text-right font-semibold text-[#2F3A2F]">
                      {selectedMethodLabel}
                      {medioPago === 'tarjeta' && (
                        <span className="block text-xs font-normal text-[#2F3A2F]/55">
                          Prueba: {ESCENARIOS_PRUEBA.find((e) => e.id === escenario)?.label}
                        </span>
                      )}
                      {medioPago === 'efectivo' && unaTienda && pagaConNumero !== undefined && (
                        <span className="block text-xs font-normal text-[#2F3A2F]/55">
                          Pagas con {money(pagaConNumero)} · cambio {money(pagaConNumero - totals.total)}
                        </span>
                      )}
                    </dd>
                  </div>
                  {couponApplied && (
                    <div className="flex items-center justify-between gap-3 border-t border-[#2F3A2F]/10 pt-2.5">
                      <dt className="text-[#4F6F52]">Cupón {WELCOME_COUPON_CODE}</dt>
                      <dd className="font-bold text-[#4F6F52]">-{money(totals.discount)}</dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 border-t border-dashed border-[#2F3A2F]/15 pt-3 text-base">
                    <dt className="font-extrabold text-[#2F3A2F]">Total a pagar</dt>
                    <dd className="text-lg font-extrabold text-[#4F6F52]">{money(totals.total)}</dd>
                  </div>
                </dl>

                <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setConfirmModalOpen(false)}
                    className="rounded-2xl bg-[#FFFFFF] px-5 py-3 text-sm font-bold text-[#2F3A2F] ring-1 ring-[#2F3A2F]/15 transition hover:bg-[#DCE8D2]/50"
                  >
                    Revisar datos
                  </button>
                  <button
                    type="button"
                    onClick={() => void executeOrderCreation()}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#4F6F52] px-6 py-3 text-sm font-bold text-[#F7F3E8] shadow-md shadow-[#4F6F52]/20 transition hover:bg-[#435E46]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Sí, realizar pedido
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </BuyerContainer>
  );
};

export default CheckoutPage;
