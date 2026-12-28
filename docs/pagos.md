# Pasarela de pagos (MVP)

Implementa el punto 4 de *User Flows · App móvil de delivery v2* (diagramas 4.1, 4.2 y 5.2) con un **proveedor simulado**: no cobra dinero real ni pide datos de tarjeta. Sirve para probar el flujo completo antes de contratar una pasarela.

## Cómo funciona

| Momento | Tarjeta | Efectivo / transferencia |
|---|---|---|
| El comprador confirma | Se **preautoriza** el total: el dinero queda retenido, sin cobrar (`AUTORIZADO`). | El pago nace `POR_COBRAR`. Efectivo: máximo \$100 por pedido (BR-10) y "¿con cuánto pagas?" para el cambio. |
| La tienda entrega | Se **captura** (se cobra) y se concilia (`CONCILIADO`). | El vendedor registra el monto cobrado. Si cuadra → `CONCILIADO`; si no → `CON_DIFERENCIA` y la resuelve el admin. |
| Rechazo, expiración o cancelación | Se **libera** la retención (`LIBERADO`). El cliente no paga nada. | Se anula el cobro (`ANULADO`). |
| Devolución (Nota de Crédito autorizada) | Se reembolsa a la tarjeta (`REEMBOLSADO` → `CONCILIADO`). | Se registra la devolución. |

El estado del pago es independiente del estado del pedido (BR-07). La columna `pedidos.estadoPago` guarda un resumen (`pendiente`, `pagado`, `anulado`, `reembolsado`, `rechazado`) para las pantallas.

### Checkout (diagrama 4.1)

1. Si el `checkoutId` ya creó pedidos, se devuelven (BR-04: reintentar nunca duplica).
2. Se revalidan precios, stock y tienda abierta (BR-03) y se calcula el total de cada pedido (uno por tienda).
3. Con tarjeta se preautoriza cada total:
   - **Rechazada** → `402 PAGO_RECHAZADO` con `intentosRestantes`. Al tercer rechazo (N2) → `INTENTOS_AGOTADOS`: el checkout se cancela y el carrito se conserva.
   - **Sin respuesta** → no se trata como rechazo: se **consulta la transacción** con la misma clave de idempotencia. Si estaba autorizada, se usa; si no existe, cuenta como rechazo; si tampoco hay respuesta, queda `EN_VERIFICACION` (`409 PAGO_EN_VERIFICACION`) y se bloquean nuevos cobros hasta resolverla.
4. En una transacción se revalida todo otra vez, se descuenta el stock y se crean los pedidos con su pago. Si algo falla, se libera la preautorización.

## Correcciones al documento

1. **Autorizado pero sin pedido.** El 4.1 no decía qué pasa si la autorización se aprueba y el pedido no se puede crear (por ejemplo, se agotó el stock en ese segundo). Ahora se libera de inmediato y, como respaldo, el cron libera las autorizaciones sin pedido después de 15 minutos.
2. **"Sin respuesta" dos veces.** Si la consulta tampoco responde, el diagrama permitía reintentar y eso podía cobrar dos veces. Ahora el pago queda `EN_VERIFICACION`, no se puede volver a pagar ese checkout y el cron lo resuelve.
3. **Reembolsado sin salida.** En el 5.2, `Reembolsado` no llegaba a `Conciliado`. Ahora se concilia, y un pago conciliado puede reembolsarse (devolución después de la entrega).
4. **Carrito de varias tiendas.** El documento supone un restaurante por carrito (BR-02), pero la app crea un pedido por tienda. Cada pedido tiene su propio pago, porque no todos los proveedores permiten capturar varias veces una misma autorización.
5. **BR-08 no se cumplía.** Antes, al cancelar el pago quedaba `pendiente` y al entregar se marcaba `pagado` sin verificar. Ahora cada estado final tiene su acción financiera.
6. **Política de cancelación (D-02) sin definir.** En el MVP el comprador cancela gratis mientras el pedido está pendiente y después no puede cancelar, así que `CAPTURADO_PARCIAL` existe pero no se usa todavía.

## Probarlo

En el checkout, elige **Tarjeta (modo prueba)** y un escenario:

| Escenario | Resultado |
|---|---|
| Aprobada | Se crea el pedido con el monto retenido. |
| Rechazada | "Fondos insuficientes", quedan 2 intentos. Al tercero, intentos agotados. |
| Sin respuesta → aprobada | Pasa por verificación y se crea el pedido sin cobrar dos veces. |
| Sin respuesta → no existe | Cuenta como rechazo. |
| Sin respuesta prolongada | Queda en verificación 1 minuto. Pulsa "Consultar de nuevo mi pago" pasado ese minuto: se crea el pedido con la misma autorización. |

Después:

- **Vendedor:** el pedido muestra "Monto retenido" o "Cobrar efectivo". Al confirmar la entrega en efectivo se pide el monto cobrado.
- **Admin:** *Pagos y conciliación* lista todos los pagos, su historial y los cobros con diferencia para resolver.

## Pasar a un proveedor real

El flujo solo habla con la interfaz `ProveedorPagos` (`backend/src/modules/pagos/proveedores/proveedor-pagos.ts`): `autorizar`, `consultar`, `capturar`, `liberar` y `reembolsar`. Para usar un proveedor real:

1. Implementar la interfaz (por ejemplo, PayPal con `intent: AUTHORIZE`; en la documentación de Kushki para Ecuador no aparece la preautorización).
2. Cambiar `useClass: ProveedorSimulado` en `pagos.module.ts`.
3. En el checkout, reemplazar el selector de escenarios por el formulario del proveedor (los datos de tarjeta nunca deben pasar por nuestro backend).
4. Revisar la validez de la autorización del proveedor (`VALIDEZ_AUTORIZACION_DIAS`): en PayPal se recomienda capturar dentro de 3 días.

## Pendiente

- **Entrega fallida:** la app todavía no tiene ese estado ni un rol de soporte, así que el caso "soporte decide reembolso o cargo" del 4.2 no está implementado.
- **Política de cancelación con costo (captura parcial).**
- **Vencimiento de autorizaciones:** si un pedido tarda más que la validez de la autorización, habría que volver a autorizar o liberar.
