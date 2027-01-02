---
title: "Recibir reenvíos"
description: "Cómo revisa y procesa tu servidor lo que Inboxes le reenvía: la firma y cómo verificarla, los encabezados, las repeticiones, los reintentos y qué respuestas cuentan como entregadas."
publishedAt: 2026-12-28
updatedAt: 2027-01-02
kind: concept
---

# Recibir reenvíos

Un inbox con una URL de reenvío envía cada mensaje que guarda a tu propio servidor, como un `POST` con cuerpo JSON. Esta página es para el servidor que lo recibe: cómo distinguir un reenvío auténtico de uno falsificado, cómo detectar una repetición, cuándo se reintenta un reenvío y qué respuestas cuentan como entregadas.

> **El reenvío todavía no está activado.** No está disponible en producción, así que esta página describe lo que recibirá tu servidor cuando lo esté. Hoy nada de esto se puede probar con un inbox real.

## Qué llega {#sent}

```http
POST /hooks/mail HTTP/1.1
Host: your-app.example.com
Content-Type: application/json
X-Inboxes-Timestamp: 1763410800
X-Inboxes-Signature: sha256=4d2c8f19e6b07d3f...
X-Inboxes-Forward: fwd_...
X-Inboxes-Message: msg_...
X-Inboxes-Inbox: inb_...

{ "id": "...", "type": "email.received", "created_at": "...", "data": { "from": "...", "to": "...", "subject": "...", "text": "...", "auth": { "spf": "pass", "dkim": "pass", "dmarc": "pass" }, "truncated": false } }
```

| Encabezado | Qué contiene |
| --- | --- |
| `X-Inboxes-Timestamp` | El momento en que se firmó el reenvío, en segundos Unix. Forma parte de la firma. |
| `X-Inboxes-Signature` | `sha256=` y un HMAC-SHA256 en hexadecimal, descrito [más abajo](#signature). |
| `X-Inboxes-Forward` | El id del reenvío. Es el mismo en cada intento del mismo reenvío, así que es el id con el que [detectar una repetición](#repeats). |
| `X-Inboxes-Message` | El id del mensaje en el inbox, para leer el mensaje entero por la API. |
| `X-Inboxes-Inbox` | El id del inbox al que llegó. |
| `X-Inboxes-Truncated` | `true`, solo cuando el texto se cortó para que cupiera. |

Si el inbox tiene un pipeline, este puede cambiar el cuerpo, agregar encabezados y omitir mensajes, pero nunca cambiar estos encabezados: se ponen después del pipeline, sobre los bytes que realmente se envían.

## Verificar la firma {#signature}

La firma demuestra que un reenvío viene de Inboxes y que nadie lo cambió por el camino. Verifícala antes de hacer cualquier cosa con el cuerpo.

El **secreto de firma** del inbox se crea la primera vez que el inbox recibe una URL de reenvío, se muestra una sola vez y se reemplaza cuando pides uno nuevo. Empieza por `fwsec_`. Guárdalo en tu almacén de secretos, no en el código fuente: quien lo tenga puede falsificar reenvíos.

La firma se construye así:

1. Toma la hora de `X-Inboxes-Timestamp`, como el texto que se envió.
2. Une esa hora, un punto (`.`) y el cuerpo exactamente como llegó, byte a byte. Ese es el texto firmado: `<timestamp>.<body>`.
3. Calcula el HMAC-SHA256 del texto firmado con el secreto de firma como clave, y escribe el resultado en hexadecimal en minúsculas.
4. El encabezado contiene `sha256=` seguido de ese hexadecimal.

Por eso hay que verificarla sobre el **cuerpo sin procesar**, antes de analizar el JSON: un cuerpo que se analizó y se volvió a escribir ya no tiene los mismos bytes. Compara en tiempo constante y rechaza el reenvío cuando la hora del encabezado difiera más de 5 minutos del reloj de tu servidor, para que una copia que alguien grabó no se pueda volver a enviar más tarde.

```python
import hashlib
import hmac


def signature_ok(secret: str, body: bytes, timestamp: str, signature: str) -> bool:
    signed = timestamp.encode("ascii") + b"." + body
    digest = hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    return hmac.compare_digest(("sha256=" + digest).encode(), signature.encode())
```

```js
import { createHmac, timingSafeEqual } from 'node:crypto'

export function signatureOk(secret, body, timestamp, signature) {
  // body is the raw Buffer, not parsed JSON
  const digest = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex')
  const expected = Buffer.from(`sha256=${digest}`)
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}
```

Las dos devuelven `true` o `false`. Donde las llames, rechaza también una marca de tiempo que no venga en segundos enteros o que difiera más de 5 minutos de `time.time()` o `Date.now() / 1000`.

## El mismo reenvío puede llegar dos veces {#repeats}

Los reenvíos se envían **al menos una vez**. Si tu servidor responde demasiado lento, o la respuesta se pierde por el camino, el reenvío se envía otra vez, así que tu servidor puede verlo dos veces. Los intentos de un mismo reenvío llevan el mismo `X-Inboxes-Forward`. Guarda los ids que ya procesaste y, cuando vuelva uno, responde `200` y no hagas nada más.

Los reenvíos tampoco se mantienen en orden: uno que se reintenta puede llegarte después de uno de un mensaje que llegó más tarde.

## Qué respuestas cuentan {#answers}

Tu servidor tiene 10 segundos para responder, contados desde la conexión y otra vez desde la petición.

| Tu servidor | Qué pasa |
| --- | --- |
| Responde `2xx` | Entregado. |
| Responde con una redirección (`3xx`) | Falla de inmediato y no se reintenta. La redirección no se sigue. Pon como URL de reenvío la dirección final. |
| Responde `408`, `429` o `5xx`, no se puede alcanzar o excede el tiempo de espera | Se reintenta, hasta agotar los intentos del plan. |
| Responde con cualquier otro `4xx` | Falla de inmediato. Enviar el mismo reenvío otra vez no cambiaría un `400` ni un `404`. |

Un `Retry-After` en un `408`, `429` o `5xx` que pida una espera más larga se respeta, hasta una hora.

## Cuándo se reintenta {#retries}

Un intento fallido se repite 30 segundos después, luego 2 minutos, 10 minutos y 30 minutos después de cada intento siguiente, hasta agotar los intentos del plan:

| Plan | Intentos | Esperas entre ellos | El último intento llega aproximadamente |
| --- | --- | --- | --- |
| Starter | 3 | 30 segundos, 2 minutos | 2½ minutos después del primero |
| Pro | 5 | 30 segundos, 2 minutos, 10 minutos, 30 minutos | 43 minutos después del primero |
| Custom | 5 | igual que Pro | 43 minutos después del primero |

Free no tiene reenvío. Después del último intento, el reenvío queda como fallido; el mensaje sigue en el inbox.

## Quién fija la dirección {#owner}

Solo el **propietario** del espacio de trabajo puede fijar o cambiar la URL de reenvío y guardar un pipeline. Cualquiera que pueda escribir en el inbox puede quitar la URL, quitar un pipeline o reanudar un inbox en pausa. Reanudar responde `409` `forward_url_changed` si la URL cambió mientras tanto; vuelve a leer el inbox y reintenta. El propietario recibe un correo cada vez que la URL se fija, se cambia o se quita, donde solo aparece el host. Quien no puede cambiar la dirección ve el host, nunca la URL completa.

## Próximos pasos {#next-steps}

- [Inboxes](/docs/product-inboxes) — qué es un inbox y qué guarda.
- [Webhooks de la plataforma](/docs/webhooks) — el mismo tipo de firma, con otros nombres de encabezado.
