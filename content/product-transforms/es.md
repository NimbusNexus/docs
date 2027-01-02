---
title: "Transforms"
description: "Pipelines declarativos que filtran, recortan y adaptan una petición. Constrúyelos, versiónalos y pruébalos en un solo lugar, y después ejecútalos a través de la API o por referencia desde el producto que envía."
publishedAt: 2026-11-06
updatedAt: 2027-01-02
kind: concept
---

# Transforms

NimbusNexus Transforms convierte los **pipelines** en objetos propios. Un pipeline es una lista corta de pasos declarativos que descartan una petición si no coincide, quitan o agregan campos, reconstruyen el cuerpo a partir de una plantilla y definen encabezados. Constrúyelo en la consola o a través de la API REST, pruébalo, conserva sus versiones, ejecútalo a través de la API o haz referencia a él por su id desde el producto que envía.

> **¿No es la página que buscabas?** Transforms no envía nada por sí mismo. Para cambiar lo que recibe un endpoint en cada entrega, consulta [Transformaciones](/docs/product-webhooks/transformations) en Webhooks, y para cambiar lo que reenvía un bin, consulta [Un pipeline antes de cada reenvío](/docs/product-bins/forwarding#pipeline) en Request Bins. Prueba un pipeline sin cuenta en el [playground](/transforms/playground).

## De un vistazo {#at-a-glance}

| | |
| --- | --- |
| Qué creas | Un **pipeline**: un documento JSON de hasta 20 pasos, como `{"version": 1, "steps": [{"drop": ["**.email"]}]}` |
| Qué hace | Filtra una petición, quita o agrega campos, reconstruye el cuerpo a partir de una plantilla y define encabezados |
| Qué no hace | Enviar nada ni guardar nada de lo que procesa. No es un servicio de reenvío |
| Consola | `https://transforms.nimbusnexus.net` |
| URL base de la API | `https://transforms.nimbusnexus.net/v1` |
| Autenticación | `Authorization: Bearer <key>`, con una clave creada en la consola de la cuenta con **Transforms** como producto |
| Identificador | El `id` del pipeline, por ejemplo `pipe_8e27d40b19c3f6a5e0d71b42` |
| Probar un documento | `POST /v1/pipelines/test`, que no guarda ni cuenta nada |
| Ejecutar un pipeline guardado | `POST /v1/pipelines/{id}/run`, que responde con lo que hizo |
| Todos los pasos, rutas y filtros | [Pipelines](/docs/product-transforms/pipelines) |
| Todas las rutas, los roles y los límites | La [referencia de Transforms](/docs/product-transforms/reference) |

## Cómo funciona {#how}

1. **Construye** un pipeline: agrega pasos en el formulario de la consola, pégalos como JSON o empieza con una [plantilla](/docs/product-transforms/pipelines#templates). Un documento que nunca podría ejecutarse se rechaza al guardarlo, con un `422` `invalid_pipeline` que indica su paso, su ruta y el motivo.
2. **Pruébalo**. Ejecuta lo que hay en el editor con una petición que pegues, y mira el cuerpo y los encabezados que enviaría, el paso que la descartó o por qué falló.
3. **Guárdalo**. Guardar contenido nuevo agrega una versión, y una versión nunca cambia. Guardar el mismo contenido no agrega ninguna, y restaurar una versión anterior es volver a guardar su contenido.
4. **Ejecútalo**, de una de estas dos formas:
   - **A través de la API.** Envía una petición a `POST /v1/pipelines/{id}/run`. La API ejecuta el pipeline con lo que envías, responde con el resultado y no guarda nada. Enviar el resultado a algún lugar depende de ti.
   - **Por referencia.** [Haz referencia al pipeline por su id desde Webhooks](/docs/product-webhooks/transformations#reference), que lo ejecuta antes de cada entrega en su propio proceso. Cada versión nueva le llega sin cambiar ningún endpoint.

El [inicio rápido](/docs/product-transforms/quickstart) hace los pasos 1 a 4 a través de la API.

## Qué responde una ejecución {#answers}

Un pipeline no tiene bucles, ni reloj, ni red, así que el mismo pipeline hace siempre lo mismo con la misma petición. Una ejecución responde `200` con uno de tres estados, porque en todos los casos el pipeline se ejecutó:

| `status` | Qué significa | Qué hacer |
| --- | --- | --- |
| `ok` | `body`, `headers` y `query` son la petición que hay que enviar. | Envíala. |
| `dropped` | Un filtro descartó la petición. `step`, `note` y `reason` indican cuál y por qué. | No envíes nada. |
| `failed` | El pipeline no puede ejecutarse con esta petición. `step`, `reason` y `error` indican por qué, como un tope que superó. | Cambia el pipeline o la petición. La misma petición falla de la misma forma, así que no reintentes. |

## Credenciales {#credentials}

Transforms no guarda credenciales. El paso `auth` de un pipeline indica que la petición lleva un token bearer, autenticación básica o una clave de API, y nombra un **slot** para ello. Un slot es un id y una etiqueta, sin ningún valor: agrega uno en la consola, en **Credential slots**, o con `POST /v1/slots`. El documento contiene el id del slot y nada más, así que consultar un pipeline nunca muestra una credencial, y ninguna ruta acepta ni devuelve el valor de una credencial.

Para enviar una, ejecuta el pipeline [por referencia](/docs/product-webhooks/transformations#reference) desde el producto que envía. Ese producto asigna el slot a un secreto de su propio almacén, con su propia clave, y lo envía a sus propias URLs. Fuera de ese producto, el slot no significa nada.

Test y la API de ejecución muestran lo que agregaría el paso, con el valor enmascarado: `Authorization: Bearer ••••`. No pueden enviar una credencial, porque Transforms no tiene ninguna que enviar.

Primero se ve dónde se ejecuta un pipeline. Al consultarlo, se listan los productos que lo ejecutan por referencia y la versión que ejecuta cada uno. Para guardar una versión nueva con un paso `auth`, o para eliminar el pipeline, hay que nombrar cada uno de ellos en `confirm_destinations`; de lo contrario, la petición se rechaza con `409` `conflict`, `destinations_unconfirmed` ([Quién ejecuta un pipeline](/docs/product-transforms/reference#destinations)).

### Ejemplo: un encabezado Authorization desde un slot {#credentials-example}

Tu CRM solo acepta eventos con `Authorization: Bearer <token>`, y Webhooks los entrega. El pipeline y su slot se guardan en Transforms. El token se guarda en Webhooks, que es quien lo envía.

**1. Agrega un slot.** En la consola, abre **Credential slots**, elige **New slot** y ponle la etiqueta `CRM token`. Con la API:

```bash
curl -X POST https://transforms.nimbusnexus.net/v1/slots \
  -H "Authorization: Bearer $TRANSFORMS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"label": "CRM token"}'
```

```json
{ "id": "sec_1f0a…", "label": "CRM token", "pipeline_count": 0, "created_at": "…", "updated_at": "…" }
```

**2. Nómbralo en un paso `auth`.** En el editor del pipeline, elige **Add a step** y luego **Credential**. Deja **Bearer token** como **Credential type**, elige `CRM token` en **Credential slot** y guarda. El documento contiene el id del slot y nada más:

```json
{
  "version": 1,
  "steps": [
    { "filter": { "type": "invoice.paid" } },
    { "drop": ["data.customer.email"] },
    { "auth": { "type": "bearer", "secret": "sec_1f0a…" } }
  ]
}
```

Test y la API de ejecución responden con `"Authorization": "Bearer ••••"` en `headers`: el encabezado que agrega el paso, con el valor enmascarado.

**3. Asigna el slot a un secreto en Webhooks.** Guarda el token como [secreto](/docs/product-webhooks/transformations#credentials) de Webhooks, leyéndolo de una variable de entorno:

```bash
curl -sX POST {{WEBHOOKS_BASE_URL}}/v1/secrets \
  -H "Authorization: Bearer $NIMBUS_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"project_id\": \"prj_…\", \"name\": \"CRM token\", \"value\": \"$CRM_TOKEN\"}"
```

```json
{ "id": "sec_9c4e…", "project_id": "prj_…", "name": "CRM token", "transformation_count": 0, "created_at": "…", "updated_at": "…" }
```

Luego, crea una transformación que ejecute el pipeline [por referencia](/docs/product-webhooks/transformations#reference). Su `secrets` asigna el id del slot, `sec_1f0a…`, al id del secreto, `sec_9c4e…`:

```bash
curl -sX POST {{WEBHOOKS_BASE_URL}}/v1/transformations \
  -H "Authorization: Bearer $NIMBUS_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name": "Paid invoices to the CRM", "project_id": "prj_…",
       "pipeline_ref": {"id": "pipe_…", "secrets": {"sec_1f0a…": "sec_9c4e…"}}}'
```

Después, [apunta el endpoint del CRM a la transformación](/docs/product-webhooks/transformations#set-up).

**4. Lo que recibe el CRM.** Cada entrega lleva `Authorization: Bearer` y el token guardado en Webhooks. Para rotar el token, reemplaza el valor del secreto en Webhooks: el siguiente intento envía el nuevo, y el pipeline no cambia. Una versión posterior del pipeline que nombre otro slot falla con `secret_missing` hasta que la transformación asigne también ese slot.

La autenticación básica, una clave de API en un encabezado, un esquema `Token` y una clave como parámetro de consulta tienen cada uno su paso en [`auth`](/docs/product-transforms/pipelines#step-auth).

## Planes y límites {#limits}

| | Free | Starter | Pro | Custom |
| --- | --- | --- | --- | --- |
| Precio | $0 | $9 al mes, o $86.40 al año | $29 al mes, o $278.40 al año | por contrato |
| Pipelines | 5 | 25 | 100 | 1,000 |
| Slots de credenciales | 5 | 25 | 100 | 1,000 |
| Versiones guardadas por pipeline | 10 | 25 | 50 | 100 |
| Ejecuciones por minuto | 60 | 600 | 3,000 | 12,000 |

Los seis pasos, las plantillas, Test, la API de ejecución y la ejecución por referencia están en todos los planes, Free incluido.

Las ejecuciones se cuentan, no se facturan. `GET /v1/usage` muestra las del mes. Por encima de la tasa del plan, que Test comparte, o con [demasiadas ejecuciones o pruebas del espacio de trabajo en curso a la vez](/docs/product-transforms/reference#limits), una ejecución responde `429` `rate_limited` e indica cuánto hay que esperar. Una ejecución en un producto que hace referencia al pipeline cuenta en el consumo de ese producto. Una versión que un producto fija se conserva aunque supere el número del plan, y también las cinco versiones anteriores que más recientemente se vieron en ejecución en un producto en los últimos 30 días.

## Cómo obtener acceso {#access}

Abre la consola en `https://transforms.nimbusnexus.net` e inicia sesión con tu cuenta de NimbusNexus, o agrega Transforms desde **Add a product** en cualquier consola de NimbusNexus. La primera visita de un propietario o administrador del espacio de trabajo agrega Transforms al espacio de trabajo; a partir de entonces, los demás miembros pueden abrirlo.

La API de Transforms no emite claves. Crea una en tu [consola de la cuenta]({{ACCOUNT_BASE_URL}}/api-keys?product=transforms), en **API keys**, con **Transforms** como producto. Una clave es un JWT, así que empieza con `eyJ`. Envíala como `Authorization: Bearer <key>` o `X-API-Key: <key>`.

Elige su permiso al crearla: **Read** lee y ejecuta pipelines, y **Read & write** además puede crearlos, cambiarlos, probarlos y eliminarlos. [Quién puede hacer qué](/docs/product-transforms/reference#authority) tiene la tabla completa, roles del espacio de trabajo incluidos.

## Lo que no hace {#not}

- **No envía.** No tiene destino, ni reintentos, ni registro de entregas. Webhooks entrega eventos y Request Bins reenvía peticiones.
- **No guarda lo que procesa.** La petición y la respuesta de una ejecución desaparecen cuando termina la llamada. Solo queda el conteo.
- **No guarda credenciales.** Una credencial proviene del producto que ejecuta el pipeline por referencia.
- **No ejecuta código.** Para la lógica que los pasos no pueden expresar, un endpoint de Webhooks puede ejecutar en su lugar un [script](/docs/product-webhooks/transformations#script), en un plan de pago.

## Próximos pasos {#next-steps}

- [Inicio rápido](/docs/product-transforms/quickstart) — prueba un pipeline, guárdalo, ejecútalo y guarda una versión nueva.
- [Pipelines](/docs/product-transforms/pipelines) — todos los pasos, rutas, filtros y plantillas, y los límites de una ejecución.
- [Referencia de Transforms](/docs/product-transforms/reference) — todas las rutas y campos, roles, límites y errores.
- [API de Transforms](/docs/reference/transforms) — todas las operaciones, con la petición en curl, TypeScript, Python o Go.
- [Ejecútalo desde Webhooks](/docs/product-webhooks/transformations#reference) — asigna sus slots a secretos y vincúlalo a un endpoint.
- [Playground](/transforms/playground) — ejecuta un pipeline de ejemplo sin cuenta.
