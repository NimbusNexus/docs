---
title: "Entregas y reintentos"
description: "Lo que le pasa a cada evento después de repartirse — los estados de una entrega, el calendario de reintentos, la cola dead-letter y cómo volver a enviar."
publishedAt: 2026-10-19
updatedAt: 2027-01-02
kind: concept
---

# Entregas y reintentos

Publicar un evento crea una **entrega** por cada endpoint suscrito a su tipo. Una entrega es la unidad que enviamos, reintentamos y registramos: puedes ver cada intento que hizo y lo que se recibió como respuesta, y volver a enviarla siempre que lo necesites.

## Estados de una entrega {#states}

| Estado | Significado |
|---|---|
| `queued` | Esperando su primer intento. |
| `sending` | Hay un intento en curso. |
| `sent` | El endpoint respondió 2xx. Terminado. Una entrega que la [transformación](/docs/product-webhooks/transformations#dropped) de su endpoint decidió no enviar también es `sent`, con `"dropped": true`. |
| `failed` | El último intento falló y hay otro programado (`next_attempt_at`). También una entrega en espera (`"held": true`), por ejemplo porque su endpoint está [desactivado](#auto-disable) o la [transformación de su endpoint está en pausa](/docs/product-webhooks/transformations#versions). |
| `dead` | Sin intentos restantes, terminada por un `410 Gone` del endpoint, retenida sin enviar porque su endpoint debe pasar primero la [verificación](/docs/product-webhooks/endpoint-verification#gated), o fallida en la [transformación](/docs/product-webhooks/transformations#failures) de su endpoint. Se guarda en la cola dead-letter hasta que vuelvas a enviarla. |

Cualquier cosa que no sea un 2xx cuenta como una falla y se vuelve a intentar: un estado 4xx o 5xx, una redirección (nunca las seguimos), un timeout, un error de conexión o de TLS. La única respuesta después de la cual no volvemos a intentarlo es `410 Gone`, que indica que la dirección desapareció para siempre: la entrega termina de inmediato y su endpoint se [desactiva](#auto-disable). Cada intento espera una respuesta hasta 10 segundos, o el `delivery_timeout_ms` propio del endpoint (de 100 ms a 60 s).

## El calendario de reintentos {#retries}

Una entrega fallida se vuelve a intentar a los 5 segundos, después a los 5 minutos, 30 minutos, 2 horas, 5 horas y 10 horas, y a partir de ahí cada 10 horas. Cada espera es hasta un 20% más corta o más larga, para que los reintentos no lleguen todos a la vez. Un encabezado `Retry-After` en la respuesta de tu endpoint puede alargar una espera hasta una hora, pero nunca acortarla.

Los intentos terminan en el `max_attempts` del endpoint. Tu plan fija el número máximo, que es también el que recibe un endpoint nuevo si no indicas ninguno:

| Plan | Intentos | El último llega |
|---|---|---|
| Free | 5 | unas 2.5 horas después del primero |
| Starter | 8 | unas 27.5 horas después del primero |
| Pro | 10 | unos 2 días después del primero |

Si la curva predeterminada no le conviene al receptor, dale al endpoint un `retry_schedule` — la espera en segundos antes de cada reintento:

```bash
curl -sX PATCH {{WEBHOOKS_BASE_URL}}/v1/endpoints/ep_3f9a… \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Content-Type: application/json" \
  -d '{"retry_schedule": [10, 60, 300, 1800]}'
```

Cada intento envía los mismos bytes, firmados de nuevo con un timestamp nuevo, así que una entrega que llega con una hora de retraso sigue pasando la verificación.

## Cuando un endpoint no deja de fallar {#auto-disable}

Cuando todos los intentos a un endpoint llevan 5 días fallando, el endpoint se desactiva automáticamente, se registra el motivo y enviamos un [webhook operativo](#operational) `endpoint.disabled` para que te enteres. Antes llega un aviso, `endpoint.degraded`, una sola vez, después del primer día de fallas. Una sola entrega con éxito interrumpe la cuenta, y el número de intentos fallidos no influye, así que una caída de un fin de semana no desactiva tu endpoint. Un endpoint que responde `410 Gone` se desactiva de inmediato.

Mientras un endpoint está desactivado no se pierde nada. Lo que aún se estaba reintentando espera, y también cada evento nuevo al que está suscrito (`"held": true`), durante el tiempo que [se guardan los eventos](#retention). Estas entregas cuentan para tu [cuota mensual](/docs/product-webhooks#objects) como las demás. Arregla el receptor y después activa el endpoint (`POST /v1/endpoints/{id}/enable`, o **Enable** en la consola): todo lo que estaba en espera sale una vez, empezando por lo más antiguo. Un endpoint que desactivas tú mismo conserva sus entregas de la misma forma.

Si la solución es una URL nueva y la [verificación es obligatoria](/docs/product-webhooks/endpoint-verification#required), verifica el endpoint antes de activarlo: si no, lo que estaba en espera va a la cola dead-letter sin enviarse. Los eventos que publiques entre el cambio y la verificación no generan ninguna entrega.

Las entregas que ya habían terminado, porque agotaron sus intentos o recibieron un `410 Gone`, están en la cola dead-letter, para que las [vuelvas a enviar](#replay). Después de una caída de 5 días, suelen ser la mayor parte de lo que publicaste durante ella.

## Cómo ver lo que pasó {#attempts}

En la consola, **Deliveries** lista todas las entregas con su estado, sus intentos y su último error; abre una para ver cada intento — código de estado, error, duración — y el payload que se envió. Por la API:

```bash
curl -s "{{WEBHOOKS_BASE_URL}}/v1/deliveries?status=failed&endpoint_id=ep_3f9a…" \
  -H "Authorization: Bearer $READ_KEY"

curl -s {{WEBHOOKS_BASE_URL}}/v1/deliveries/dlv_…/attempts \
  -H "Authorization: Bearer $READ_KEY"
```

Cuando el despliegue los registra, un intento también incluye la primera parte del cuerpo de la respuesta del endpoint y los encabezados que enviamos (con las credenciales enmascaradas).

Cuando el endpoint tiene una [transformación](/docs/product-webhooks/transformations#deliveries), la entrega también muestra la ejecución que le dio forma — la versión, el cuerpo que se envió, sus logs o su error — y `GET /v1/deliveries/{id}/transform` la devuelve.

## Volver a enviar {#replay}

| Qué | Cómo |
|---|---|
| Una entrega | `POST /v1/deliveries/{id}/redeliver` — desde `dead`, `failed` o `sent`. |
| Todas las entregas muertas (o fallidas) | `POST /v1/deliveries/redeliver` con `{"status": "dead"}`, opcionalmente acotado por `endpoint_id` o `project_id`. |
| Entregas en una ventana de tiempo | `POST /v1/deliveries/replay` con `from`, `to` y `status` — para "el receptor estuvo caído de 02:00 a 04:00". Solo para claves admin; como máximo 10,000 por llamada. |
| Un evento, a un endpoint que elijas | `POST /v1/events/{id}/replay` con `{"endpoint_id": "ep_…"}` — incluso uno que no estaba suscrito. Solo para claves admin. |

Las cuatro crean nuevos intentos del evento guardado; no publican un evento nuevo, así que el id de evento por el que deduplica tu endpoint sigue siendo el mismo. Un endpoint que debe pasar la [verificación](/docs/product-webhooks/endpoint-verification#gated) y no la pasó se rechaza (`409 endpoint_not_verified`) o, en las dos formas en bloque, se omite y se cuenta en `skipped_unverified`.

Una entrega en espera (`"held": true`) sale por sí sola en cuanto desaparece el motivo de la espera, por ejemplo cuando activas su endpoint. No se puede volver a enviar manualmente: volver a entregarla se rechaza (`409 delivery_held`), y las dos formas en bloque la omiten y la cuentan en `skipped_held`.

## Webhooks operativos {#operational}

Para enterarte de los problemas de entrega sin vigilar la consola, suscribe un endpoint propio a nuestros eventos operativos: `endpoint.disabled`, `endpoint.degraded`, `endpoint.recovered`, `message.attempt.exhausted` (una entrega pasó a `dead`) y `transformation.disabled` (una [transformación](/docs/product-webhooks/transformations#failures) se desactivó después de fallar). Agrega uno en **Operational webhooks** en la consola, o con `POST /v1/operational-endpoints`. Se firman como cualquier otra entrega.

Donde la [verificación es obligatoria](/docs/product-webhooks/endpoint-verification#required), un endpoint operativo también debe pasarla y no recibe nada hasta entonces: elige **Verify** junto a él en la consola, o llama a `POST /v1/operational-endpoints/{id}/verify`. Si cambias su URL, vuelve a verificarlo.

Después de 20 intentos fallidos seguidos, un endpoint operativo se desactiva y enviamos un email al propietario del espacio de trabajo. Los avisos que ya estaban en cola para él esperan y salen cuando lo vuelves a activar (`PATCH /v1/operational-endpoints/{id}` con `{"status": "enabled"}`, o **Enable** en la consola); los que surgen mientras está desactivado no se le envían.

## Cuánto tiempo se guardan las entregas {#retention}

Los eventos, sus entregas y sus intentos se guardan durante 90 días.

## Próximos pasos {#next-steps}

- [Verificación de endpoints](/docs/product-webhooks/endpoint-verification) — por qué un endpoint que coincide puede no recibir ninguna entrega.
- [Verificación de firmas](/docs/product-webhooks/signatures) — cómo verificar cada entrega de tu lado.
- [Resumen de Webhooks](/docs/product-webhooks) — eventos, endpoints y suscripciones.
