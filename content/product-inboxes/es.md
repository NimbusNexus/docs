---
title: "Inboxes"
description: "Direcciones de email desechables para pruebas — crea una, apunta a ella el sistema bajo prueba y lee lo que llega en la consola o por la API."
publishedAt: 2026-08-18
updatedAt: 2027-01-02
kind: concept
---

# Inboxes

NimbusNexus Inboxes te da **direcciones de email** desechables que aceptan correo real. Creas una, apuntas a ella un formulario de registro o una suite de pruebas y lees lo que llegó en la consola o por la API REST.

> **¿No es la página que buscabas?** Inboxes solo recibe email. Si quieres *enviar* correo desde tu aplicación, este no es el producto. Para capturar **peticiones HTTP** — los webhooks de un proveedor, o lo que envía tu propia aplicación — usa [Request Bins](/docs/product-bins).

## De un vistazo {#at-a-glance}

| | |
| --- | --- |
| Qué creas | Un **inbox**: una dirección de email desechable |
| URL base de la API | `{{INBOXES_BASE_URL}}` |
| Autenticación | `Authorization: Bearer <key>`, con una clave emitida en la consola de la cuenta con **Inboxes** como producto |
| Identificador que usan todas las rutas | El `id` del inbox, por ejemplo `inb_7f820a77f64ea18174499945` — nunca la dirección |
| Buscar un inbox por su dirección | `GET /v1/inboxes?address=<address>` |
| Leer lo que llegó | `GET /v1/inboxes/{id}/messages`, o `GET /v1/messages` para todos los inboxes a la vez (planes de pago; en el plan gratuito se lee en la consola) |
| Buscar en lo que llegó | `q` en cualquiera de las dos listas, acotado con `in` o `header` ([Búsqueda de mensajes](#search)) |
| Eliminar un inbox | `DELETE /v1/inboxes/{id}` — es permanente, y la dirección nunca se vuelve a emitir |
| Todas las rutas, con ejemplos | La [referencia de la API de Inboxes](/docs/reference/inboxes) |

## Cómo funciona {#how}

1. **Crea** un inbox — en la consola con **Create an inbox**, o con `POST /v1/inboxes`.
2. **Envía** correo a su dirección desde el sistema bajo prueba, con la `phrase` del inbox en el asunto si tiene una.
3. **Lee** lo que llegó. Aparece en la consola en cuestión de segundos y, en los planes de pago, en `GET /v1/inboxes/{id}/messages`. Para encontrar un mensaje entre muchos, busca en los asuntos, los remitentes, los encabezados y los cuerpos: **Search** encima de la lista en la consola, `q` en la API ([Búsqueda de mensajes](#search)). **All inboxes** en la consola, y `GET /v1/messages` en la API, listan lo que llegó a todos los inboxes a la vez.
4. **Elimínalo** cuando termines, o deja que expire.

El [inicio rápido](/docs/product-inboxes/quickstart) recorre los cuatro pasos con `curl`.

Usa la `address` exactamente como la devuelve la API. Las direcciones están en un dominio propio, no en `{{ROOT_DOMAIN}}`, para que el tráfico desechable nunca comparta reputación con el dominio que usa tu correo real.

## Cómo se acepta el correo {#acceptance}

El correo se rechaza en la puerta en lugar de aceptarse y ocultarse. Un mensaje solo se guarda si se cumple todo esto:

- la dirección del destinatario es un inbox vigente y activado;
- el **asunto contiene la frase de ese inbox**, si tiene una;
- el espacio de trabajo está dentro de su cupo mensual;
- el mensaje no supera los 5 MiB.

Todo lo demás se rechaza durante la conversación SMTP, así que el servidor emisor se entera y genera el rebote. Un mensaje rechazado nunca se guarda ni cuenta para tu consumo.

El correo que llega más rápido que la tasa del inbox (**Correo aceptado por minuto y por inbox** en [Límites por plan](#limits)) no se rechaza. Se aplaza con una respuesta temporal y el servidor emisor lo reintenta más tarde, como hacen los servidores de correo. No se pierde: se guarda cuando el reintento pasa.

El correo aceptado se sanea antes de guardarlo: el HTML pasa por un saneador con lista de permitidos, y la consola lo muestra en un marco con sandbox, con las imágenes remotas bloqueadas hasta que las pidas. Cualquiera puede enviar correo a una dirección desechable, así que el contenido se trata como si lo hubiera escrito un atacante.

## Límites por plan {#limits}

| | Free | Starter | Pro | Custom |
| --- | --- | --- | --- | --- |
| Inboxes a la vez | 1 | 5 | 25 | 250 |
| Mensajes al mes | 1,000 | 25,000 | 250,000 | 5,000,000 |
| Se guardan durante (retención) | 1 día | 7 días | 30 días | 90 días |
| Vida útil del inbox | 24 horas | hasta que lo elimines, o hasta 7 días si fijas una | hasta que lo elimines, o hasta 30 días | hasta que lo elimines, o cualquier vida útil |
| Frase en el asunto | siempre obligatoria | opcional | opcional | opcional |
| Lectura por la API | no (solo consola) | sí | sí | sí |
| Correo aceptado por minuto y por inbox | 60 | 300 | 1,200 | 6,000 |

Los límites de tamaño son los mismos en todos los planes:

| | Límite |
| --- | --- |
| Un email | 5 MiB. Un correo más grande se rechaza, nunca se trunca. |
| Cuerpo de texto o HTML | Se guardan 256K caracteres de cada uno; el resto se corta y el mensaje se marca con `truncated: true`. |
| Adjuntos | Se guardan el nombre, el tipo de contenido, el tamaño y el resumen criptográfico. El archivo en sí no se guarda, en ningún plan. |

La retención queda fijada cuando se guarda un mensaje. Un plan superior se aplica al correo que llega después del cambio; no alarga el tiempo del correo que ya está guardado.

## Qué cuenta como mensaje, y el crédito {#usage}

Cada **destinatario** de un correo cuenta como un mensaje. Un email enviado a tres de tus inboxes a la vez se guarda tres veces y cuenta como tres en **Mensajes al mes**.

Cuando un espacio de trabajo agota su asignación mensual, el correo se rechaza. Para evitarlo, un espacio de trabajo que usa crédito compra más automáticamente: **un bloque de 1,000 mensajes por $1**. El siguiente bloque se compra **antes** de llegar al límite, para que el correo siga entrando, y antes aún cuando el correo llega rápido. Los bloques se compran para el mes en que se compran. `GET /v1/usage` muestra cuántos mensajes se compraron (`purchased_messages`).

## Quién puede leer tu correo {#who-reads}

Todas las personas del espacio de trabajo pueden leer **todo** su correo, en cualquier inbox, y un viewer no es una excepción. Eso incluye los códigos de inicio de sesión, los enlaces para restablecer contraseñas y todo lo demás que contenga un mensaje. Inboxes no puede ocultar un mensaje a una parte de las personas de un espacio de trabajo, así que guarda en otro espacio de trabajo lo que una persona no deba ver.

## Cómo termina un inbox {#lifecycle}

| | Qué ocurre | ¿Puedes deshacerlo? |
| --- | --- | --- |
| **Desactivar** | El inbox deja de aceptar correo y conserva lo que tiene; el correo que se le envía se rechaza. | Sí — vuelve a activarlo |
| **Eliminar** | El inbox y su correo se eliminan, y su dirección se retira: nunca se vuelve a emitir, ni para ti ni para nadie. | No |
| **Expiración** | En `expires_at`, lo mismo que Eliminar. Todos los inboxes del plan gratuito expiran, como máximo a las 24 horas; en un plan de pago, solo expira un inbox creado con una vida útil. | No |

En la consola, el menú ⋯ de la página de un inbox contiene **Rename…**, **Disable** o **Enable**, **Empty inbox…**, que elimina su correo y conserva el inbox, y **Delete inbox…**. Eliminar es `DELETE /v1/inboxes/{id}`; las versiones anteriores de esta documentación y el registro de auditoría de la API lo llaman *release*. Una dirección retirada nunca se vuelve a emitir, a propósito: una dirección reciclada entregaría el restablecimiento de contraseña de un desconocido a quien la tuviera después. [Direcciones y la frase](/docs/product-inboxes/addresses#lifecycle) tiene los detalles, incluida la relación entre la expiración y la retención.

## Lectura por la API {#reading}

Los mensajes se pueden leer en la consola en todos los planes, incluido el gratuito. Leerlos **de forma programática** es lo que agregan los planes de pago: `GET /v1/inboxes/{id}/messages` lista los mensajes de un inbox, del más reciente al más antiguo, con el remitente, el asunto y los veredictos de autenticación de cada uno y, con `extract=otp`, un campo `extracted` con cualquier código de un solo uso que hayamos encontrado — que suele ser lo único que quiere una prueba. `GET /v1/messages` reúne en una sola lista los mensajes de todos los inboxes del espacio de trabajo, cada uno con su `inbox_id`. `GET /v1/inboxes/{id}/messages/{message_id}` devuelve un mensaje completo: las dos partes del cuerpo, los detalles de sus adjuntos y sus [encabezados](#headers).

Todas las rutas usan el `id` del inbox. La consola lo muestra en la página del inbox, junto a **ID**, con un botón para copiarlo. Si solo tienes la dirección, búscalo:

```bash
curl "{{INBOXES_BASE_URL}}/v1/inboxes?address=ff25m3tue9vm@nninbox.com" \
  -H "Authorization: Bearer $INBOXES_API_KEY"
```

La respuesta es la lista habitual, con un elemento como máximo. `GET /v1/inboxes` y `GET /v1/inboxes/{id}` devuelven el `id`, la `address` y la `phrase` juntos, así que una sola llamada te da todo lo necesario para enviar y para leer.

## Búsqueda de mensajes {#search}

Las dos listas de mensajes aceptan una búsqueda: `GET /v1/inboxes/{id}/messages` para un inbox y `GET /v1/messages` para todos. El cuadro **Search** de la consola, encima de cada lista, envía los mismos parámetros:

| Parámetro | Qué es |
| --- | --- |
| `q` | Solo los mensajes que contienen este texto, de hasta 200 caracteres, sin distinguir mayúsculas de minúsculas. |
| `in` | Dónde busca `q`: `all`, el valor predeterminado, o solo `subject`, `from` (el remitente, tal como figura en su encabezado From), `headers` (cada encabezado como `name: value`) o `body` (el cuerpo de texto o, en un email que solo tiene cuerpo HTML, el texto de su HTML). |
| `header` | Solo los valores de este encabezado, con su nombre en mayúsculas o minúsculas, y cualquiera de ellos cuando el encabezado llegó más de una vez. Sin `q`, todos los mensajes que llevan el encabezado. Se combina con `in` `all` o `headers`. |

```bash
curl -G "{{INBOXES_BASE_URL}}/v1/inboxes/inb_7f820a77f64ea18174499945/messages" \
  --data-urlencode "q=verification code" \
  --data-urlencode "in=subject" \
  -H "Authorization: Bearer $INBOXES_API_KEY"
```

`since`, `until`, `extract` y `limit` funcionan igual con una búsqueda que sin ella. Un `header` con `in` igual a `subject`, `from` o `body` se rechaza con un `422` `validation_error` cuya entrada tiene el tipo `inboxes.search_conflict`.

Una búsqueda se pagina de forma distinta a la lista sin búsqueda. Lee los mensajes del más reciente al más antiguo y se detiene cuando tiene `limit` coincidencias o ya leyó 16 MiB de correo (o 5,000 mensajes), lo que ocurra primero, así que una página puede tener menos coincidencias que `limit`, o ninguna, aunque queden mensajes más antiguos sin leer. La página de una búsqueda tiene `next_offset` `null` y, hasta que la búsqueda haya leído el mensaje más antiguo de la lista, un `next_until`: devuélvelo como `until`, con la misma búsqueda y el mismo `since`, para seguir buscando desde donde se detuvo. Con una búsqueda, `offset` se salta ese número de mensajes antes de que la búsqueda empiece a leer. Sin búsqueda, `next_until` siempre es `null`, y la lista se pagina por `next_offset`.

Una búsqueda en los encabezados solo encuentra el correo que llegó después de que Inboxes empezara a guardar los encabezados ([Encabezados](#headers)).

## Encabezados {#headers}

`GET /v1/inboxes/{id}/messages/{message_id}` incluye las líneas de encabezado del email como `headers`: objetos con un `name` y un `value`, en orden de llegada, con los duplicados conservados, cada valor desplegado y sus palabras codificadas (RFC 2047) decodificadas. Se guardan hasta 256 líneas; un nombre se corta a 256 caracteres y un valor a 8,192. Las listas no incluyen los encabezados. En la consola, están en la sección **Headers** del mensaje.

`headers` es `null` en un email que llegó antes de que Inboxes empezara a guardar los encabezados: no se guardaron para él y no se pueden agregar después. El email en bruto no se guarda, solo sus partes analizadas.

## Cómo obtener acceso {#access}

Regístrate en Inboxes y obtendrás un espacio de trabajo en el plan gratuito: un inbox a la vez, retención de 24 horas y lectura en la consola. Los precios están en la [página de Inboxes](/inboxes).

Las claves no vienen con el espacio de trabajo, y la API de Inboxes no las emite. Emite una en tu consola de la cuenta de NimbusNexus, en **API keys**, eligiendo **Inboxes** como producto — Identity es el único emisor de claves de API para todos los productos. Una clave es un JWT, así que empieza con `eyJ`. Envíala como `Authorization: Bearer <key>` o `X-API-Key: <key>`.

Elige el alcance al emitirla: `admin` puede crear, modificar, vaciar y eliminar inboxes además de leer, y `read` solo puede leer. Una clave de Inboxes no se puede limitar a un solo proyecto.

> **Una clave `inbx_…` ya no sirve para autenticarse.** Antes, Inboxes emitía sus propias claves con ese prefijo. Si tienes una, emite una de reemplazo en la consola de la cuenta.

## Lo que no hace {#not}

- **No envía.** No hay API de envío ni de retransmisión. Una dirección que pudiera originar correo sería un servicio de spam.
- **No es un archivo histórico.** Un mensaje se elimina cuando se agota la retención del plan, y todo lo que hay en una dirección desaparece cuando la dirección se elimina o expira.
- **Todavía no reenvía.** El reenvío de lo que llega a una URL tuya está implementado, pero no activado. No está disponible en producción.
- **No captura HTTP.** Un inbox solo recibe correo. Para webhooks y otras peticiones HTTP, usa [Request Bins](/docs/product-bins), cuyas URLs registran cualquier petición que reciban.

## Próximos pasos {#next-steps}

- [Inicio rápido](/docs/product-inboxes/quickstart) — crea un inbox, envíale un mensaje y léelo de vuelta.
- [Direcciones y la frase](/docs/product-inboxes/addresses) — el filtro del asunto, la expiración y la retención.
- [Referencia de la API de Inboxes](/docs/reference/inboxes) — todas las rutas, con la petición en curl, TypeScript, Python o Go.
