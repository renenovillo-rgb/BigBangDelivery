/**
 * Máquina de estados del pago (User Flows v2, diagrama 5.2). Es independiente del
 * estado logístico del pedido (BR-07): solo se sincronizan en los estados finales.
 *
 * Correcciones respecto al documento:
 * - Reembolsado también se concilia (en el diagrama no tenía salida).
 * - Un pago conciliado puede reembolsarse (devolución después de la entrega) y se
 *   vuelve a conciliar.
 */

export const METODOS_ELECTRONICOS = ['tarjeta'] as const;
/** Efectivo y transferencia se cobran fuera de la plataforma: el vendedor registra el monto. */
export const METODOS_CONTRA_ENTREGA = ['efectivo', 'transferencia'] as const;

export type EstadoPagoElectronico =
  | 'PENDIENTE'
  | 'EN_VERIFICACION'
  | 'RECHAZADO'
  | 'AUTORIZADO'
  | 'LIBERADO'
  | 'CAPTURADO_PARCIAL'
  | 'CAPTURADO'
  | 'REEMBOLSADO';

export type EstadoPagoContraEntrega = 'POR_COBRAR' | 'COBRADO' | 'CON_DIFERENCIA' | 'ANULADO';

export type EstadoPagoDetalle = EstadoPagoElectronico | EstadoPagoContraEntrega | 'CONCILIADO';

export const ESTADOS_PAGO: EstadoPagoDetalle[] = [
  'PENDIENTE',
  'EN_VERIFICACION',
  'RECHAZADO',
  'AUTORIZADO',
  'LIBERADO',
  'CAPTURADO_PARCIAL',
  'CAPTURADO',
  'REEMBOLSADO',
  'POR_COBRAR',
  'COBRADO',
  'CON_DIFERENCIA',
  'ANULADO',
  'CONCILIADO',
];

const TRANSICIONES: Record<EstadoPagoDetalle, EstadoPagoDetalle[]> = {
  // Electrónico
  PENDIENTE: ['AUTORIZADO', 'RECHAZADO', 'EN_VERIFICACION'],
  EN_VERIFICACION: ['AUTORIZADO', 'RECHAZADO'],
  AUTORIZADO: ['LIBERADO', 'CAPTURADO', 'CAPTURADO_PARCIAL'],
  CAPTURADO: ['CONCILIADO', 'REEMBOLSADO'],
  CAPTURADO_PARCIAL: ['CONCILIADO'],
  REEMBOLSADO: ['CONCILIADO'],
  RECHAZADO: [],
  LIBERADO: [],
  // Contra entrega
  POR_COBRAR: ['COBRADO', 'ANULADO'],
  COBRADO: ['CONCILIADO', 'CON_DIFERENCIA'],
  CON_DIFERENCIA: ['CONCILIADO'],
  ANULADO: [],
  // Común
  CONCILIADO: ['REEMBOLSADO'],
};

export function puedeTransicionar(de: EstadoPagoDetalle, a: EstadoPagoDetalle): boolean {
  return TRANSICIONES[de]?.includes(a) ?? false;
}

/** Lanza si la transición no está permitida: evita, por ejemplo, capturar un pago liberado. */
export function validarTransicion(de: EstadoPagoDetalle, a: EstadoPagoDetalle): void {
  if (!puedeTransicionar(de, a)) {
    throw new Error(`Transición de pago no permitida: ${de} → ${a}.`);
  }
}

/** Estados en los que el pago ya no necesita ninguna acción financiera más. */
export const ESTADOS_PAGO_CERRADOS: EstadoPagoDetalle[] = [
  'CONCILIADO',
  'LIBERADO',
  'ANULADO',
  'RECHAZADO',
];

/** Resumen que se guarda en pedidos.estado_pago (columna que ya usaban las pantallas). */
export type EstadoPagoResumen = 'pendiente' | 'pagado' | 'rechazado' | 'reembolsado' | 'anulado';

export function resumenEstadoPago(
  estado: EstadoPagoDetalle,
  montoReembolsado = 0,
): EstadoPagoResumen {
  if (estado === 'REEMBOLSADO' || montoReembolsado > 0) return 'reembolsado';
  switch (estado) {
    case 'CAPTURADO':
    case 'CAPTURADO_PARCIAL':
    case 'COBRADO':
    case 'CON_DIFERENCIA':
    case 'CONCILIADO':
      return 'pagado';
    case 'LIBERADO':
    case 'ANULADO':
      return 'anulado';
    case 'RECHAZADO':
      return 'rechazado';
    default:
      return 'pendiente';
  }
}

/** Diferencia (cobrado − esperado) redondeada a centavos. Positiva: sobró dinero. */
export function diferenciaCobro(esperado: number, cobrado: number): number {
  const dif = Math.round((cobrado - esperado) * 100) / 100;
  return dif === 0 ? 0 : dif; // evita -0
}
