---
title: "Pipelines"
description: "Los pasos de un pipeline, sus rutas, valores y filtros, las plantillas para empezar y los límites de una ejecución."
publishedAt: 2026-11-06
updatedAt: 2027-01-02
kind: concept
---

# Pipelines

Un pipeline es un documento JSON, y esta página describe su lenguaje. Webhooks y Request Bins ejecutan el mismo lenguaje en el mismo motor, así que lo que aprendas aquí también vale allí, dentro de las reglas de encabezados propias de cada producto. Para probar todo esto sin cuenta, usa el [playground](/transforms/playground).

## El documento {#document}

Este pipeline conserva las facturas pagadas de $1,000 o más, quita el email del cliente y cualquier número de teléfono, agrega dos campos y un encabezado, e indica que la petición lleva un token bearer:

```json
{
  "version": 1,
  "steps": [
    { "filter": { "type": "invoice.paid", "data": { "amount": { "$gte": 100000 } } }, "note": "Paid invoices of $1,000 or more" },
    { "drop": ["data.customer.email", "**.phone"] },
    { "set": { "event_type": "{{ type }}", "amount_display": "{{ data.amount | money(data.currency) }}" } },
    { "headers": { "set": { "X-Event-Type": "{{ type }}" } } },
    { "auth": { "type": "bearer", "secret": "sec_…" } }
  ]
}
```

`version` es el formato del documento, siempre `1`; no es la versión del pipeline. Los pasos se ejecutan en el orden en que están escritos. Cada uno es un objeto con una clave de paso y, opcionalmente, una `note` de hasta 200 caracteres, que la consola muestra como nombre del paso y que un descarte incluye en su respuesta. Un `filter` también puede llevar una `action`.

Una ejecución ve una sola petición: un `body`, cualquier valor JSON; `headers`; y `meta`, de solo lectura. En la API de ejecución, los tres son lo que envíes. Cada paso ve el cuerpo tal como lo dejó el anterior. Los pasos se numeran desde 0 en la API y en los textos de error, y desde 1 en el editor de la consola.

| Paso | En la consola | Qué hace |
|---|---|---|
| `filter` | **Filter** | Conserva la petición solo si coincide o, con `"action": "drop"`, la descarta si coincide. |
| `drop` | **Remove fields** | Quita campos del cuerpo. |
| `set` | **Set fields** | Agrega o sobrescribe campos. |
| `map` | **Reshape the body** | Reemplaza el cuerpo por uno que construyes tú. |
| `headers` | **Headers** | Define, quita o renombra encabezados. |
| `auth` | **Credential** | Indica que la petición lleva un token bearer, autenticación básica o una clave de API, y nombra el slot del que sale. |

### `filter` {#step-filter}

Conserva la petición solo si coincide; si no, la ejecución responde `dropped`. Con `"action": "drop"` funciona al revés: lo que coincide se descarta.

```json
{ "filter": { "data": { "status": "paid", "amount": { "$gte": 100000 } } }, "note": "Paid, $1,000 or more" }
```

- Cada clave es una condición, y todas deben cumplirse. Un objeto anidado se compara por su forma, como `data` aquí.
- Un valor simple coincide por igualdad JSON: `1` es igual a `1.0`.
- Un array coincide si es igual al valor o si alguno de sus elementos coincide: `{"data": {"tags": "urgent"}}` se cumple para `["billing", "urgent"]`, y `{"data": {"items": {"sku": "A-1", "qty": 2}}}` necesita un elemento que tenga ambos.
- Un campo que la petición no tiene solo coincide con `{"$exists": false}` y con las negaciones, como `$neq`.
- Los operadores son `$eq`, `$neq`, `$gt`, `$gte`, `$lt`, `$lte` (números con números, texto con texto; las marcas de tiempo ISO se ordenan cronológicamente), `$in`, `$nin`, `$exists`, `$startsWith`, `$endsWith`, `$contains` (texto, o un array que contiene el valor), y `$and`, `$or` y `$not` para combinar filtros.
- `$headers`, `$meta` y `$body` evalúan esa parte de la petición: `{"$headers": {"x-github-event": "push"}}`.

### `drop` {#step-drop}

Quita campos del cuerpo: una lista de 1 a 50 rutas. `*` coincide con un nivel cualquiera y `**`, con cualquier profundidad, así que `**.email` quita todos los campos `email`, estén donde estén. Una ruta que no coincide con nada no es un error.

```json
{ "drop": ["data.customer.email", "data.cards[*].number", "**.phone"] }
```

### `set` {#step-set}

Agrega o sobrescribe campos: de 1 a 50 pares de una ruta y un [valor](#values). Crea por el camino los objetos que falten, y cada valor lee el cuerpo tal como lo encontró el paso. Una ruta que se topa con un valor que no es un objeto hace fallar la ejecución con `set_conflict`.

```json
{ "set": { "event_type": "{{ type }}", "data.total_cents": { "$ref": "data.amount" } } }
```

### `map` {#step-map}

Reemplaza el cuerpo por un [valor](#values) que escribes tú, normalmente un objeto.

```json
{ "map": {
    "invoice_id": "{{ data.id }}",
    "amount": { "$ref": "data.amount" },
    "amount_display": "{{ data.amount | money(data.currency) }}",
    "event": "{{ type }}"
} }
```

Con una petición `invoice.paid` cuyo `data` es `{"id": "in_42", "amount": 150000, "currency": "usd"}`, el cuerpo pasa a ser:

```json
{ "invoice_id": "in_42", "amount": 150000, "amount_display": "1,500.00 USD", "event": "invoice.paid" }
```

### `headers` {#step-headers}

Define encabezados con `set`, los quita con `remove` y los renombra con `rename`, en este orden: remove, rename, set. Los nombres coinciden sin importar mayúsculas y minúsculas, y al definir un encabezado se reemplazan todas las variantes de su nombre.

```json
{ "headers": { "set": { "X-Event-Type": "{{ type }}", "Content-Type": "application/json" } } }
```

Un paso de encabezados no puede definir un encabezado que pertenezca a la conexión, como `Host` o `Content-Length`, ni `Set-Cookie`. Tampoco puede definir `Authorization`, `Cookie` ni `X-Api-Key`, porque el valor quedaría en el documento, que cada lectura devuelve: una credencial va en un paso `auth`. Un producto que ejecuta el pipeline por referencia también le aplica sus propias reglas de encabezados.

### `auth` {#step-auth}

Indica que la petición lleva una credencial, y nombra el slot del que sale:

| `type` | Agrega |
|---|---|
| `bearer` | `Authorization: Bearer` y la credencial. |
| `basic` | `Authorization: Basic`, a partir de un `username` y de la credencial como contraseña. |
| `api_key`, `"in": "header"` | La credencial en el encabezado llamado `name`, después de un `prefix` opcional como `"Token "`. |
| `api_key`, `"in": "query"` | La credencial como parámetro de consulta `name`, en la URL del destino. |

```json
{ "auth": { "type": "api_key", "in": "header", "name": "X-Api-Key", "secret": "sec_…" } }
```

`secret` es el id de un [slot](/docs/product-transforms/reference#slots) del espacio de trabajo. Nunca es un valor: un valor pegado ahí se rechaza con `invalid_secret`, y el rechazo no lo repite. El producto que ejecuta el pipeline por referencia asigna el slot a un secreto propio ([Credenciales](/docs/product-transforms#credentials)). Test y la API de ejecución muestran el encabezado o el parámetro con el valor enmascarado.

Los pasos `auth` van después de todos los demás, así que ningún paso puede leer, copiar ni evaluar una credencial.

La tabla indica, para cada forma en que un receptor acepta una credencial, el paso que la envía y lo que Test y la API de ejecución muestran que agrega:

| El receptor espera | El paso | Test muestra |
|---|---|---|
| `Authorization: Bearer <token>` | `{ "auth": { "type": "bearer", "secret": "sec_…" } }` | `Authorization: Bearer ••••` |
| Autenticación básica, con un nombre de usuario y una contraseña | `{ "auth": { "type": "basic", "username": "billing", "secret": "sec_…" } }` | `Authorization: Basic ••••` |
| `X-Api-Key: <key>` | `{ "auth": { "type": "api_key", "in": "header", "name": "X-Api-Key", "secret": "sec_…" } }` | `X-Api-Key: ••••` |
| `Authorization: Token <token>` | `{ "auth": { "type": "api_key", "in": "header", "name": "Authorization", "prefix": "Token ", "secret": "sec_…" } }` | `Authorization: Token ••••` |
| `?api_key=<key>` en su URL | `{ "auth": { "type": "api_key", "in": "query", "name": "api_key", "secret": "sec_…" } }` | `"api_key": "••••"` en `query` |

En la consola, un paso **Credential** pide los mismos campos: **Credential type** es `type`, **Credential slot** es `secret`, **Username** es `username`, y **Send it in**, **Header name** o **Parameter name** y **Prefix** son `in`, `name` y `prefix`. [Un encabezado Authorization desde un slot](/docs/product-transforms#credentials-example) sigue el recorrido de uno de estos pasos, desde que se agrega el slot hasta la petición que envía un producto.

## Rutas y valores {#values}

Una ruta nombra un campo del cuerpo:

| Ruta | Nombra |
|---|---|
| `data.customer.email` | Un campo. |
| `data.items[0].sku` | Un elemento de una lista. |
| `data['first name']` | Una clave que contiene un espacio, un punto o un corchete. |
| `data.items[*].sku` | Cada elemento; en un valor, la lista de todos ellos. |
| `**.email` | `email` a cualquier profundidad; solo en un `drop`. |
| `$meta.source`, `$headers.x-name`, `$body.data` | Los metadatos de la petición, uno de sus encabezados o su cuerpo; solo en un valor. |

`set` acepta rutas simples, `drop` acepta `*` y `**`, y un valor lee con `*` pero no con `**`.

Un valor en `set`, `map` o un encabezado es JSON y se copia tal como está escrito, salvo dos cosas:

- **`{{ path }}`** dentro de una cadena inserta un valor como texto. Un valor que falta o `null` no inserta nada, y un objeto o una lista se insertan como JSON. `{{ 'text' }}` y `{{ 42 }}` son literales, así que un `{{` literal se escribe `{{ '{{' }}`.
- **`{"$ref": "path"}`** inserta el valor tal cual y conserva su tipo: un número sigue siendo un número, y una lista, una lista. Agrega `"default"` para cuando falte la ruta.

Una expresión puede pasar su valor por filtros, de izquierda a derecha: `{{ data.amount | money(data.currency) }}` da `1,500.00 USD` para un monto de 150000 en `usd`.

| Filtro | Da |
|---|---|
| `upper`, `lower` | El texto en mayúsculas o en minúsculas. |
| `default(x)` | `x` cuando el valor falta, es `null` o está vacío. |
| `truncate(n)` | Como máximo `n` caracteres, seguidos de `…`. |
| `join(sep)` | Una lista como texto, unida con `", "` a menos que indiques `sep`. |
| `length` | El número de elementos, claves o caracteres. |
| `json`, `json(indent)` | El valor como JSON compacto, o con una sangría de 1 a 8 espacios. |
| `number(digits)` | Un número con esa cantidad de decimales. |
| `money(currency)` | Un monto en unidades menores, con formato; incluye las monedas sin decimales y las de tres. |
| `date(format)` | Una fecha y hora ISO 8601 o segundos epoch, en UTC, con `%Y`, `%m`, `%d`, `%H`, `%M`, `%S` y otros. |
| `escape(target)` | Texto que no puede dar formato a un mensaje de chat: `slack` (predeterminado), `discord` o `markdown`. |
| `code(target, max, language)` | Texto como bloque de código en el marcado de `slack`, `discord` o `markdown`, que el texto no puede cerrar antes de tiempo, ajustado a `max` caracteres. |

No hay bucles, condiciones ni operaciones aritméticas: una condición es un paso `filter`, y una lista se convierte en texto con `[*]` y `join`.

## Plantillas {#templates}

La galería reúne pipelines ya hechos para empezar. En la consola están en **Start from a template**. A través de la API, `GET /v1/pipelines/templates` devuelve cada plantilla con su `pipeline`. Al guardar una, obtienes un pipeline propio: cámbialo como cualquier otro; nada lo vincula ya con la plantilla.

| `id` | Plantilla | Qué envía |
|---|---|---|
| `slack` | **Slack message** | Para un incoming webhook de Slack: el tipo del evento como encabezado, su id y su hora, y sus datos en un bloque de código. |
| `discord` | **Discord message** | Para el webhook de un canal de Discord: un embed con el tipo del evento, sus datos en un bloque de código, y su id y su hora. No menciona a nadie. |
| `teams` | **Microsoft Teams card** | Para el webhook de un flujo de trabajo de Teams: una Adaptive Card con el tipo del evento, su id y su hora, y sus datos en fuente monoespaciada. |
| `keep_fields` | **Keep only these fields** | El `id`, `type`, `created_at` y `version` del evento, y solo los campos de `data` que lista su `map`, empezando por `data.id`. Un campo de la lista que el evento no tiene se envía como `null`. |
| `drop_personal` | **Drop personal data** | El evento sin `email`, `phone`, `first_name`, `last_name`, `address`, `billing_address`, `shipping_address`, `date_of_birth` ni `ip_address`, a cualquier profundidad. Un `name` a secas se conserva, porque a menudo nombra un plan o un producto. |

Cada plantilla de chat es un paso `map` y un paso `headers` que define `Content-Type: application/json`, y funciona con cualquier evento. Un tipo que falta aparece como "Event" y un id o una hora que faltan, como "—"; los datos se recortan para caber en los límites de la app, y nada del evento puede dar formato al mensaje, mencionar a nadie ni cerrar antes de tiempo el bloque de código.

Tu espacio de trabajo también puede guardar hasta 50 plantillas propias, en cualquier plan. Un propietario o administrador guarda una con **Save as template** en la página de un pipeline guardado, lo que copia la versión que se ejecuta, o con [`POST /v1/templates`](/docs/product-transforms/reference#templates). La página **Templates** de la consola las muestra primero, en **Your templates**, y solo tu espacio de trabajo las ve. Quien puede crear pipelines puede empezar uno a partir de ellas y, como con una plantilla ya hecha, obtiene un pipeline propio. Un paso `auth` conserva el slot que nombra, así que guardar un pipeline a partir de esa plantilla requiere un propietario o administrador, como cualquier paso de credencial. Eliminar una plantilla es definitivo y no cambia ningún pipeline creado a partir de ella.

## Límites {#limits}

Un pipeline no tiene bucles, ni reloj, ni red, y unos límites fijos acotan cada ejecución. Al superar uno, la ejecución responde `failed` con el motivo, y un documento que supere uno se rechaza al guardarlo.

| Qué | Límite | Se rechaza como |
|---|---|---|
| Un documento, como JSON compacto | 64 KiB | `too_large` |
| Pasos | 20 | `too_many_steps` |
| Rutas en un `drop`, campos en un `set`, nombres en cada parte de un paso `headers` | 50 | `invalid_value` |
| La configuración de un paso, como JSON compacto | 16 KiB | `too_large` |
| La nota de un paso | 200 caracteres | `invalid_value` |
| Anidamiento, en un paso y en un cuerpo | 32 niveles | `too_deep`, `input_too_deep` |
| El cuerpo que lee un paso | 256 KiB | `input_too_large` |
| El cuerpo con el que responde una ejecución | 256 KiB | `output_too_large` |
| Un valor que genera un paso | 64 KiB | `value_too_large` |
| Trabajo en una ejecución | 100,000 valores leídos o copiados; el texto cuenta uno por cada 128 caracteres | `too_many_nodes` |
| Encabezados después de cada paso | 50, o tantos como traiga la petición si son más | `too_many_headers` |
| Un valor de encabezado | 8 KiB | `header_too_large` en una ejecución, para un valor con una expresión; `invalid_header` al guardar, para uno sin ella |

El playground tiene límites más bajos: un documento de 16 KiB, un cuerpo de 32 KiB, 16 KiB para un valor que genera un paso, 20 encabezados, 1 KiB para un valor de encabezado y 10,000 valores leídos o copiados en una ejecución.

## Próximos pasos {#next-steps}

- [Inicio rápido](/docs/product-transforms/quickstart) — prueba un pipeline, guárdalo y ejecútalo.
- [Referencia de Transforms](/docs/product-transforms/reference) — todas las rutas y campos, y qué significa cada rechazo.
- [Transformaciones en Webhooks](/docs/product-webhooks/transformations) — el mismo lenguaje en un endpoint de Webhooks.
