---
title: "Webhooks"
description: "La plataforma de webhooks administrada — publica un evento una vez y nosotros firmamos, reintentamos y reenviamos cada entrega a tus suscriptores."
publishedAt: 2026-08-05
updatedAt: 2027-01-02
kind: concept
---

# Webhooks

NimbusNexus Webhooks es un producto independiente para enviar webhooks a *tus* suscriptores. Publicas un evento una vez; nosotros lo repartimos entre todos los endpoints suscritos a ese tipo, firmamos cada entrega, reintentamos las que fallan y guardamos lo que nunca llega en una cola dead-letter que puedes reenviar.

> **¿No es la página que buscabas?** Este producto entrega eventos que *tú* envías a tus propios clientes. NimbusNexus no envía webhooks sobre *tu propia infraestructura*: para seguir una VM o un volumen, lee el recurso y vigila su `status` ([Operaciones de larga duración](/docs/conventions#operations)), y para los mensajes dirigidos a ti, consulta [Notificaciones](/docs/api/notifications).

## Para qué sirve {#what-for}

Administrar tú mismo la entrega de webhooks parece fácil hasta que deja de serlo. La entrega en sí es un POST — el trabajo es todo lo que la rodea: firmar para que los suscriptores puedan confiar en el payload, reintentar sin saturar un endpoint que ya está caído, mantener un cuerpo idéntico byte a byte entre reintentos para que las firmas sigan siendo válidas, desactivar los endpoints que llevan días fallando y darle a soporte una forma de responder "¿se envió?" con pruebas.

Este producto es esa maquinaria que lo rodea. También recibe en el otro sentido — las [fuentes](/docs/product-webhooks/sources) aceptan webhooks de Stripe, GitHub o cualquier otro servicio que firme sus payloads — así que un solo sistema se encarga de los dos lados de tu tráfico de webhooks.

## Los objetos {#objects}

| Objeto | Qué es |
|---|---|
| **Espacio de trabajo** | Tu cuenta. Todo lo que tienes queda dentro de él y aislado de los demás espacios de trabajo. |
| **Proyecto** | Una agrupación dentro del espacio de trabajo. Separar staging de producción son dos proyectos; también lo es tener dos productos en paralelo. Se identifica por id (`prj_…`). |
| **Evento** | Algo que ocurrió — un tipo como `order.created`, más un payload JSON. Lo publicas tú, o lo recibe una fuente. |
| **Fuente** | Una URL a la que un proveedor envía webhooks. Cada petición firmada se convierte en un evento. Consulta [Fuentes](/docs/product-webhooks/sources). |
| **Endpoint** | Una URL HTTPS registrada para recibir webhooks, con una o varias suscripciones. |
| **Suscripción** | Una regla de coincidencia de un endpoint: `exact`, `prefix`, `suffix` o `all`, más un patrón como `order.`. |
| **Transformación** | Lo que un endpoint hace con cada entrega antes de que se firme y se envíe: filtrarla, recortarla, adaptarla o agregarle credenciales. Un pipeline de pasos declarativos funciona en todos los planes, Free incluido; un script de JavaScript, en Starter, Pro y Custom. Consulta [Transformaciones](/docs/product-webhooks/transformations). |
| **Entrega** | Un envío, con seguimiento de sus intentos, de un evento a un endpoint que coincide. Va firmada, se reintenta y se puede observar. Consulta [Entregas y reintentos](/docs/product-webhooks/deliveries). |
| **Tipo de evento** | Una entrada del catálogo de nombres de tipo, con un JSON Schema opcional. Consulta [Tipos de evento](/docs/product-webhooks/event-types). |
| **Secreto de firma** | Secreto propio de cada endpoint con el que se firma con HMAC cada entrega. Se muestra **una sola vez**, al crearlo. |

Al publicar un evento, se compara con todos los endpoints cuyas suscripciones cubren ese tipo, y se crea una entrega por cada coincidencia; las de un endpoint desactivado esperan hasta que lo actives. Si el espacio de trabajo exige la [verificación de endpoints](/docs/product-webhooks/endpoint-verification), solo cuentan los endpoints verificados.

Sobre eso funcionan dos contadores, y la diferencia importa cuando eliges un plan. Una publicación es siempre un **evento**, y ese conteo, que no depende del reparto, es lo que `GET /v1/usage` muestra como `messages_used`. Pero la cuota mensual que **se aplica** cuenta *entregas* — una por cada endpoint que coincide — y por eso repartir un solo evento entre diez endpoints consume diez. El contador por evento se registra y pasará a ser la unidad de facturación; la cuota de entregas es el tope que de verdad rechaza una publicación hoy.

## Cómo se comporta una entrega {#delivery}

- **El cuerpo se construye una sola vez.** El sobre se serializa al publicar y se guarda byte a byte, así que cada reintento envía bytes idénticos. Cada *intento* se vuelve a firmar con un timestamp nuevo, lo que permite a tus suscriptores aplicar una ventana de replay estricta sin que falle la verificación de una entrega que tiene éxito una hora más tarde.
- **Al menos una vez.** Los reintentos son reales; el mismo evento puede llegar dos veces. Deduplica por el id del evento, que viaja tanto en el cuerpo como en el encabezado `X-Webhook-Event-Id`.
- **Los reintentos se espacian.** Las entregas fallidas se vuelven a intentar después de esperas cada vez más largas, [de 5 segundos a 10 horas](/docs/product-webhooks/deliveries#retries), hasta llegar al `max_attempts` del endpoint. Un endpoint puede llevar un `retry_schedule` personalizado — una lista explícita de esperas en segundos — cuando la curva predeterminada no le conviene al otro lado.
- **Las entregas agotadas se guardan, no se descartan.** Van a la cola dead-letter, donde puedes filtrarlas y reenviarlas en bloque cuando el receptor esté sano.
- **Los endpoints que fallan de forma persistente se desactivan** automáticamente, [después de 5 días en los que no hubo más que fallas](/docs/product-webhooks/deliveries#auto-disable), y se registra el motivo. Mientras están desactivados, sus entregas esperan. Enviamos un [webhook operativo](/docs/product-webhooks/deliveries#operational) `endpoint.disabled` a los endpoints operativos del espacio de trabajo, así que suscribe uno para enterarte. Volver a activarlos es una acción explícita, y envía lo que estaba en espera.

## Cómo orientarte en la consola {#console}

| Sección | Páginas | Para qué |
|---|---|---|
| **Build** | Sources, Endpoints, Event types, Pipeline | Configurar de dónde vienen los eventos y adónde van; Pipeline muestra a qué endpoints llega cada fuente, con la transformación que hay por el camino. |
| **Observe** | Events, Deliveries, Captured requests | Ver lo que llegó, lo que salió y lo que falló. |
| **Manage** | Operational webhooks, Audit log, Settings | Dónde recibes un aviso cuando algo se rompe; quién cambió qué; tu plan y tu consumo de Webhooks, la verificación y las herramientas para desarrolladores. |

La página Overview tiene botones para agregar una fuente o un endpoint y para enviar un evento de prueba, y guía a un espacio de trabajo nuevo hasta su primera entrega.

## Publicar sin riesgos {#publishing}

Envía el encabezado `Idempotency-Key` en cada publicación. Así, una publicación reintentada devuelve el evento original en lugar de repartirse por segunda vez, lo que importa sobre todo justo en la situación que provoca los reintentos — un timeout en el que nunca supiste si la primera llamada funcionó.

La misma clave con un cuerpo *distinto* se rechaza, no se acepta sin avisar; así, una colisión de claves aparece como un error y no como un evento descartado en silencio.

Para los productores que no pueden permitirse perder un evento cuando la API no está accesible, los SDKs incluyen un outbox de escritura previa: `enqueue()` guarda localmente y regresa sin hacer ninguna llamada de red, y un proceso de vaciado envía después lo pendiente con la misma garantía de idempotencia. Consulta [SDKs](/docs/product-webhooks/sdks).

## Cómo obtener acceso {#access}

Regístrate en Webhooks y obtendrás un espacio de trabajo en el plan gratuito, que se crea la primera vez que inicias sesión en la consola. Los precios están en la [página de Webhooks](/webhooks).

Las claves no vienen con el espacio de trabajo, y la API de Webhooks no las emite. La emites tú en la consola de tu cuenta de NimbusNexus, en **API keys**, eligiendo **Webhooks** como producto — Identity es el único emisor de claves de API para todos los productos. Una clave emitida por Identity es un JWT, así que empieza por `eyJ` en lugar de llevar un prefijo de producto. Se envía exactamente igual que antes: `Authorization: Bearer <key>`, o `X-API-Key: <key>`.

Elige el alcance al emitirla. `admin` da control total; `publish` puede producir eventos y no puede leer nada; `read` puede leerlo todo y no puede producir nada. `publish` y `read` son disjuntos, no una escala — una clave `publish` no puede listar entregas, y una clave `read` no puede publicar, así que una tarea que haga ambas cosas necesita `admin`. Al emitirla, una clave también se puede limitar a un solo proyecto.

> **Una clave `whsk_…` existente ya no sirve para autenticarse.** La familia `whsk_` ya no existe, y una petición que lleve una se rechaza como cualquier otra credencial no reconocida. Si tienes una, emite un reemplazo en la consola de la cuenta.

## Próximos pasos {#next-steps}

- [Inicio rápido](/docs/product-webhooks/quickstart) — registra un endpoint, publica un evento y verifica la entrega.
- [Fuentes](/docs/product-webhooks/sources) — recibe webhooks de Stripe, GitHub o cualquier emisor que firme con HMAC.
- [Entregas y reintentos](/docs/product-webhooks/deliveries) — estados, el calendario de reintentos y cómo volver a enviar.
- [Verificación de endpoints](/docs/product-webhooks/endpoint-verification) — el desafío que responde un endpoint antes de recibir eventos.
- [Transformaciones](/docs/product-webhooks/transformations#pipeline) — filtra, recorta, adapta o agrega credenciales a cada entrega con un pipeline, en todos los planes.
- [Slack, Teams y Discord](/docs/product-webhooks/chat-apps) — envía eventos a un canal con una plantilla de la galería.
- [Tipos de evento](/docs/product-webhooks/event-types) — el catálogo, la política para los tipos desconocidos y los esquemas de payload.
- [Peticiones capturadas](/docs/product-webhooks/captured-requests) — las peticiones en bruto que llegaron a una fuente.
- [Verificación de firmas](/docs/product-webhooks/signatures) — el contrato de firma y las tres reglas para verificarlo.
- [SDKs](/docs/product-webhooks/sdks) — clientes tipados para Python, TypeScript y Go.
- [CLI](/docs/product-webhooks/cli) — `nn-webhooks`, un único binario estático.
