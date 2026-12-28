import { puedeTransicionar, resumenEstadoPago, diferenciaCobro } from './pago-estados';
import { DEMORA_VERIFICACION_MS, ProveedorSimulado } from './proveedores/proveedor-simulado';
import { ProveedorSinRespuestaError } from './proveedores/proveedor-pagos';

describe('Máquina de estados del pago (diagrama 5.2)', () => {
  it('permite el camino feliz electrónico', () => {
    expect(puedeTransicionar('PENDIENTE', 'AUTORIZADO')).toBe(true);
    expect(puedeTransicionar('AUTORIZADO', 'CAPTURADO')).toBe(true);
    expect(puedeTransicionar('CAPTURADO', 'CONCILIADO')).toBe(true);
  });

  it('no permite capturar un pago liberado ni rechazado', () => {
    expect(puedeTransicionar('LIBERADO', 'CAPTURADO')).toBe(false);
    expect(puedeTransicionar('RECHAZADO', 'AUTORIZADO')).toBe(false);
  });

  it('la verificación solo termina en autorizado o rechazado', () => {
    expect(puedeTransicionar('EN_VERIFICACION', 'AUTORIZADO')).toBe(true);
    expect(puedeTransicionar('EN_VERIFICACION', 'RECHAZADO')).toBe(true);
    expect(puedeTransicionar('EN_VERIFICACION', 'CAPTURADO')).toBe(false);
  });

  it('el efectivo con diferencia se concilia tras resolverla', () => {
    expect(puedeTransicionar('POR_COBRAR', 'COBRADO')).toBe(true);
    expect(puedeTransicionar('COBRADO', 'CON_DIFERENCIA')).toBe(true);
    expect(puedeTransicionar('CON_DIFERENCIA', 'CONCILIADO')).toBe(true);
    expect(puedeTransicionar('POR_COBRAR', 'CAPTURADO')).toBe(false);
  });

  it('corrección: reembolsado también se concilia', () => {
    expect(puedeTransicionar('REEMBOLSADO', 'CONCILIADO')).toBe(true);
  });

  it('resume el estado para el pedido', () => {
    expect(resumenEstadoPago('AUTORIZADO')).toBe('pendiente');
    expect(resumenEstadoPago('CONCILIADO')).toBe('pagado');
    expect(resumenEstadoPago('LIBERADO')).toBe('anulado');
    expect(resumenEstadoPago('CONCILIADO', 10)).toBe('reembolsado');
  });

  it('calcula la diferencia de cobro en centavos', () => {
    expect(diferenciaCobro(12.5, 12.5)).toBe(0);
    expect(diferenciaCobro(12.5, 12)).toBe(-0.5);
    expect(diferenciaCobro(0.1 + 0.2, 0.3)).toBe(0);
  });
});

describe('Proveedor simulado', () => {
  const proveedor = new ProveedorSimulado();
  const base = { claveIdempotencia: 'chk:1:tienda', monto: 10, creadoEn: new Date() };

  it('aprueba con una referencia estable (idempotencia)', async () => {
    const a = await proveedor.autorizar({ ...base, escenario: 'aprobada' });
    const b = await proveedor.autorizar({ ...base, escenario: 'aprobada' });
    expect(a.resultado).toBe('APROBADA');
    expect(a).toEqual(b);
  });

  it('rechaza con motivo', async () => {
    const r = await proveedor.autorizar({ ...base, escenario: 'rechazada' });
    expect(r).toMatchObject({ resultado: 'RECHAZADA' });
  });

  it('sin respuesta lanza un error propio, no un rechazo', async () => {
    await expect(proveedor.autorizar({ ...base, escenario: 'sin_respuesta_aprobada' })).rejects.toBeInstanceOf(
      ProveedorSinRespuestaError,
    );
  });

  it('la consulta resuelve cada escenario de falta de respuesta', async () => {
    expect((await proveedor.consultar({ ...base, escenario: 'sin_respuesta_aprobada' })).resultado).toBe('AUTORIZADA');
    expect((await proveedor.consultar({ ...base, escenario: 'sin_respuesta_rechazada' })).resultado).toBe('NO_EXISTE');
    expect((await proveedor.consultar({ ...base, escenario: 'sin_respuesta_persistente' })).resultado).toBe('DESCONOCIDO');
    const antes = new Date(Date.now() - DEMORA_VERIFICACION_MS - 1000);
    expect(
      (await proveedor.consultar({ ...base, creadoEn: antes, escenario: 'sin_respuesta_persistente' })).resultado,
    ).toBe('AUTORIZADA');
  });
});
