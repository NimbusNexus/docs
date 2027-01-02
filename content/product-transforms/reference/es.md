---
title: "Referencia de Transforms"
description: "Todas las rutas de la API de Transforms, los objetos pipeline y ejecución, quién puede hacer qué, los límites de cada plan y los errores."
publishedAt: 2026-11-06
updatedAt: 2027-01-02
kind: reference
---

# Referencia de Transforms

La API en `https://transforms.nimbusnexus.net/v1` crea, versiona, prueba y ejecuta pipelines, solo para tu espacio de trabajo. Las peticiones y las respuestas son JSON. Envía una clave como `Authorization: Bearer <key>` o `X-API-Key: <key>` ([Cómo obtener acceso](/docs/product-transforms#access)). Las marcas de tiempo son ISO 8601 en UTC. El [resumen](/docs/product-transforms) explica el producto, y [Pipelines](/docs/product-transforms/pipelines), el documento.

## Rutas {#routes}

| Ruta | Qué hace | Requiere |
| --- | --- | --- |
| `POST /v1/pipelines` | Crea un pipeline y su versión 1; `201` con [el pipeline](#pipeline) | write; con un paso de credencial, admin |
| `GET /v1/pipelines` | Los pipelines del espacio de trabajo, del más reciente al más antiguo, cada uno sin su documento | read |
| `GET /v1/pipelines/{id}` | Un pipeline, con su documento actual y dónde se ejecuta | read |
| `PATCH /v1/pipelines/{id}` | Cambia su nombre, lo activa o lo desactiva, o [guarda una versión nueva](#versions) | write; con un paso de credencial nuevo, admin |
| `DELETE /v1/pipelines/{id}` | Elimina un pipeline y sus versiones, definitivamente; `204` | admin |
| `GET /v1/pipelines/{id}/versions` | Las versiones guardadas, de la más reciente a la más antigua, cada una sin su documento | read |
| `GET /v1/pipelines/{id}/versions/{version}` | Una versión, con su documento | read |
| `POST /v1/pipelines/{id}/run` | [Ejecuta](#run) un pipeline guardado con una petición | read |
| `POST /v1/pipelines/test` | [Prueba](#test) un documento con una petición, y no guarda ni cuenta nada | write |
| `GET /v1/pipelines/templates` | Las [plantillas](/docs/product-transforms/pipelines#templates) ya hechas para empezar | read |
| `POST /v1/templates` | Guarda una de [las plantillas de tu espacio de trabajo](#templates); `201` con la plantilla | admin |
| `GET /v1/templates`, `GET /v1/templates/{id}` | Las plantillas del espacio de trabajo, de la más reciente a la más antigua, cada una con su documento, o una de ellas | read |
| `PATCH /v1/templates/{id}` | Cambia el nombre de una plantilla o su descripción | admin |
| `DELETE /v1/templates/{id}` | Elimina una plantilla, definitivamente; `204` | admin |
| `POST /v1/slots` | Agrega un [slot de credenciales](#slots); `201` con el slot | admin |
| `GET /v1/slots`, `GET /v1/slots/{id}` | Los slots del espacio de trabajo, del más reciente al más antiguo, o uno de ellos | read |
| `PATCH /v1/slots/{id}` | Cambia el nombre de un slot | admin |
| `DELETE /v1/slots/{id}` | Elimina un slot; `204` | admin |
| `GET /v1/plan` | El plan del espacio de trabajo y sus límites | read |
| `GET /v1/usage` | Las ejecuciones de este mes y lo que tiene el espacio de trabajo | read |

**read**, **write** y **admin** se explican en [Quién puede hacer qué](#authority).

Las listas se paginan con `limit` (de 1 a 200, 50 de forma predeterminada) y `offset` (de 0 a 10,000). La respuesta es `{"items": [...], "next_offset": <offset>}`: pasa `next_offset` como `offset` para obtener la página siguiente. Es `null` en la última página. `GET /v1/pipelines/templates` es la excepción: no acepta `limit` ni `offset` y responde con todas las plantillas ya hechas en un solo array simple.

## El objeto pipeline {#pipeline}

| Campo | Qué es |
| --- | --- |
| `id` | `pipe_` y 24 caracteres hexadecimales. Todas las rutas lo reciben, y un producto hace referencia al pipeline con él. |
| `name` | El nombre que le das, de hasta 200 caracteres. |
| `status` | `enabled` o `disabled`: tu interruptor. Un pipeline desactivado no se ejecuta, ni aquí ni en ningún producto que haga referencia a él. |
| `current_version` | La versión que se ejecuta. |
| `pipeline` | El documento de la versión actual; `null` en la lista. |
| `destinations` | Los servicios que lo ejecutan por referencia, cada uno una sola vez; `null` en la lista ([Quién ejecuta un pipeline](#destinations)). |
| `consumers` | Qué ejecuta cada uno de ellos: `service`, `version`, `last_seen_at`, su última lectura de esa versión, y `pinned`, `true` cuando una referencia fija esa versión; `null` en la lista. |
| `created_at`, `updated_at` | Cuándo se creó y cuándo cambió por última vez. |

`POST /v1/pipelines` acepta `name` y `pipeline`. Un documento que nunca podría ejecutarse se rechaza con [`422` `invalid_pipeline`](#invalid-pipeline), y si se superan los pipelines del plan, la respuesta es `402` `quota_exceeded`, con `details.metric` `pipelines`, `details.limit` y `details.current`.

## Versiones {#versions}

`PATCH /v1/pipelines/{id}` acepta cualquiera de `name`, `status` y `pipeline`. Un `pipeline` nuevo se valida igual que al crear uno y se guarda como la versión siguiente.

- Una versión nunca cambia, así que un producto puede conservar su copia por id y versión.
- Guardar el mismo contenido no agrega ninguna versión.
- Restaurar una versión anterior es volver a guardar su contenido, lo que la convierte en la más reciente.
- Se conservan las versiones que permite el plan, empezando por las más recientes, y al guardar se eliminan las más antiguas que las superan. Una versión que un producto fija también se conserva, igual que las cinco versiones anteriores que más recientemente se vieron en ejecución en un producto en los últimos 30 días.

Cada versión en `GET /v1/pipelines/{id}/versions` tiene `version`, `created_by` y `created_at`; `GET /v1/pipelines/{id}/versions/{version}` agrega su `pipeline`. Una versión que ya no se conserva responde `404` `not_found`, `pipeline_version`.

## Ejecuta un pipeline {#run}

`POST /v1/pipelines/{id}/run` ejecuta la versión actual, o la versión guardada que nombre `version`, con lo que envías:

| Campo | Qué es |
| --- | --- |
| `body` | Cualquier valor JSON, de hasta 256 KiB como JSON compacto y con 32 niveles de anidamiento como máximo. |
| `headers` | Un valor por cada nombre, 256 como máximo. Un nombre tiene hasta 256 caracteres y un valor, hasta 8,192. Si se supera cualquiera de esos límites, la respuesta es `422` `validation_error`. |
| `meta` | Contexto de solo lectura para `$meta`: cualquier valor JSON, con 32 niveles de anidamiento como máximo. |
| `version` | La versión guardada que se ejecuta. Sin este campo, la actual. |

No se guarda nada de la petición, y la ejecución se cuenta. La respuesta es un `200`, haga lo que haga el pipeline:

| Campo | Qué es |
| --- | --- |
| `status` | `ok`, envía `body` y `headers`; `dropped`, un filtro descartó la petición, así que no envíes nada; `failed`, el pipeline no puede ejecutarse con esta petición. |
| `version` | La versión que se ejecutó; `null` en una [prueba](#test). |
| `body`, `body_changed` | El cuerpo que hay que enviar, y `true` cuando un paso lo reescribió. `null` salvo con `ok`. |
| `headers` | Los encabezados que hay que enviar, con el valor de una credencial enmascarado como `Bearer ••••`. |
| `query` | Lo que un paso `auth` agrega a la URL, enmascarado de la misma forma. |
| `step` | El paso que descartó la petición o la hizo fallar, contado desde 0; si no, `null`. |
| `note` | La nota del paso que descartó la petición. |
| `reason` | `no_match` para un filtro con el que la petición no coincidió, `matched` para un filtro de descarte con el que sí coincidió, o por qué falló, como `set_conflict` o `too_many_nodes`. Trátalo como una cadena abierta. |
| `error` | Lo mismo con palabras, como `step 2: set_conflict: …`. |
| `duration_ms` | Cuánto tardó la ejecución. |

El mismo pipeline falla de la misma forma con la misma petición, así que no reintentes un `failed`. Un pipeline desactivado responde `409` `conflict`, `pipeline_disabled`, y por encima de la tasa del plan, o con demasiadas ejecuciones o pruebas del espacio de trabajo en curso a la vez, una ejecución responde `429` `rate_limited`, con `details.retry_after`.

## Prueba un documento {#test}

`POST /v1/pipelines/test` acepta `pipeline`, un documento que no hace falta guardar, con `body`, `headers` y `meta`. Se valida igual que al guardarlo, se ejecuta una vez y no guarda ni cuenta nada, aunque comparte la tasa del plan. Un descarte o una falla es un `200` que lo indica.

## Slots de credenciales {#slots}

Un slot es lo que nombra un paso `auth`: un id y una etiqueta, sin ningún valor. Transforms no guarda ninguna credencial, y ninguna ruta acepta una. Un producto que ejecuta el pipeline por referencia asigna el slot a un secreto propio ([Credenciales](/docs/product-transforms#credentials)). `POST /v1/slots` acepta `label`, de hasta 200 caracteres, y responde `201`:

| Campo | Qué es |
| --- | --- |
| `id` | `sec_` seguido de letras y dígitos: lo que nombra un paso `auth`, y nunca cambia. |
| `label` | Para qué es la credencial. Los productos ven esta etiqueta cuando asignan el slot a un secreto. |
| `pipeline_count` | Cuántos pipelines lo nombran en su versión actual. |
| `created_at`, `updated_at` | Cuándo se agregó y cuándo se renombró por última vez. |

`PATCH /v1/slots/{id}` acepta `label`. `DELETE /v1/slots/{id}` responde `204`, o `409` `conflict` con `details.reason` `slot_in_use`, `details.id` y `details.pipelines`, el número de pipelines, mientras lo nombre la versión actual de un pipeline. Si se superan los slots del plan, agregar uno responde `402` `quota_exceeded`, con `details.metric` `slots`.

## Las plantillas de tu espacio de trabajo {#templates}

Además de las [plantillas ya hechas](/docs/product-transforms/pipelines#templates), un espacio de trabajo guarda plantillas propias: un nombre, una descripción y un documento. Cualquier asiento o clave puede leerlas, y guardar, cambiar o eliminar una requiere un propietario o administrador ([Quién puede hacer qué](#authority)). Una plantilla es una copia en los dos sentidos. Nada la vincula con el pipeline desde el que se guardó, y empezar un pipeline a partir de ella es guardar una copia de su `pipeline` con `POST /v1/pipelines`, con las reglas de esa ruta: un paso `auth` en ella requiere un propietario o administrador.

`POST /v1/templates` acepta `name`, de hasta 200 caracteres; `description`, opcional y de hasta 1,000; y exactamente uno de estos:

- `pipeline`, un documento, que se valida igual que al guardarlo;
- `from_pipeline`, el id de un pipeline, para copiar su versión actual o la versión guardada que nombre `version`.

Responde `201`:

| Campo | Qué es |
| --- | --- |
| `id` | `tpl_` y 24 caracteres hexadecimales. |
| `name`, `description` | Lo que muestra la galería; `description` es `""` si no hay ninguna. |
| `pipeline` | El documento, tal como lo acepta `POST /v1/pipelines`. Un paso `auth` nombra su slot por su id. |
| `slot_ids` | Los slots del espacio de trabajo que nombran sus pasos `auth`, ordenados. Un slot eliminado desde entonces no aparece, y al guardar un pipeline a partir de la plantilla, ese slot se rechaza con `unknown_slot`. |
| `created_by` | Quién la guardó. |
| `created_at`, `updated_at` | Cuándo se guardó y cuándo cambió por última vez. |

Enviar las dos fuentes, ninguna, o una `version` sin `from_pipeline` es un `422` `validation_error` con el tipo de entrada `transforms.template_source`. Un pipeline o una versión que el espacio de trabajo no tiene responde `404` `not_found`, `pipeline` o `pipeline_version`, y un documento que nunca podría ejecutarse responde [`422` `invalid_pipeline`](#invalid-pipeline). Un espacio de trabajo tiene como máximo 50 plantillas en cualquier plan, y una más responde `402` `quota_exceeded`, con `details.metric` `templates`.

`GET /v1/templates` pagina las plantillas del espacio de trabajo, de la más reciente a la más antigua, cada una con su `pipeline`. `PATCH /v1/templates/{id}` acepta `name` y `description`. Los pasos de una plantilla nunca cambian: empieza un pipeline a partir de ella, cámbialo y guárdalo como una plantilla nueva. `DELETE /v1/templates/{id}` responde `204`, y no cambia ningún pipeline creado a partir de la plantilla.

## Quién ejecuta un pipeline {#destinations}

Un producto hace referencia a un pipeline por su id y lo ejecuta en su propio proceso, con sus propios secretos. Webhooks es el primero: [Transformaciones](/docs/product-webhooks/transformations#reference). Cada vez que un producto obtiene el pipeline se anotan el servicio y la versión, así que al leer un pipeline se ven `destinations` y `consumers`.

Guardar una versión nueva con un paso `auth` llega a todos los productos que ejecutan el pipeline, y eliminarlo también. Cada una de esas llamadas tiene que nombrar en `confirm_destinations` todos los servicios que tienen una referencia o se vieron en los últimos 30 días, en el cuerpo de un `PATCH` y en la cadena de consulta de un `DELETE`. Si no, la respuesta es un `409` `conflict` con `details.reason` `destinations_unconfirmed` y `details.destinations`, y no cambia nada. Las URLs propias de un servicio nunca aparecen aquí: ese producto pide la misma confirmación para ellas.

## Quién puede hacer qué {#authority}

| | Leer pipelines, versiones, plantillas, slots, plan y consumo; ejecutar | Crear, cambiar y probar pipelines | Eliminar un pipeline; guardar un paso de credencial; agregar, renombrar o eliminar un slot; guardar, cambiar o eliminar una plantilla |
| --- | --- | --- | --- |
| Propietario o administrador del espacio de trabajo | sí | sí | sí |
| Miembro | sí | sí | no |
| Lector, o cualquier otro rol | sí | no | no |
| Clave con **Read & write** (alcance `admin`) | sí | sí | sí |
| Clave con **Read** (alcance `read`) | sí | no | no |

Una acción rechazada responde `403` `forbidden` con `details.reason` `role`, y `details.required` indica el rol que necesita. Un miembro sí puede renombrar un pipeline con un paso de credencial, ejecutarlo, probarlo y quitar ese paso. La consola de la cuenta crea claves **Read** y **Read & write**, y una clave con cualquier otro alcance, como `write`, se trata como **Read**.

Transforms da servicio a espacios de trabajo completos. Un asiento de invitado, o una clave limitada a un proyecto, se rechaza con `403` `project_confined`. Un espacio de trabajo tiene Transforms en cuanto un propietario o administrador abre la consola o lo agrega desde **Add a product**. Hasta entonces, a los demás miembros se les rechaza con `403` `product_not_enabled`.

## Planes y límites {#limits}

`GET /v1/plan` indica qué límites se aplican: `plan`, el plan registrado; `enforced_as`, el plan cuyos límites se aplican, `free` si no hay ninguno; `ceilings`, los límites por nombre; `past_due`, `suspended` y `system`.

| Clave de `ceilings` | Qué es | Free | Starter | Pro | Custom |
| --- | --- | --- | --- | --- | --- |
| `max_pipelines` | Pipelines que puede tener un espacio de trabajo | 5 | 25 | 100 | 1,000 |
| `max_secret_slots` | Slots de credenciales que puede tener un espacio de trabajo | 5 | 25 | 100 | 1,000 |
| `max_versions` | Versiones guardadas por pipeline | 10 | 25 | 50 | 100 |
| `run_rate_per_min` | Ejecuciones y pruebas por minuto, por espacio de trabajo | 60 | 600 | 3,000 | 12,000 |

Pueden llegar en rápida sucesión hasta el equivalente a diez segundos de ejecuciones, y siempre al menos 10. Además, un espacio de trabajo tiene como máximo dos ejecuciones o pruebas en curso a la vez en cada proceso del servidor, y una más no se pone en cola, sino que se rechaza con `429` `rate_limited` y `details.retry_after` 1. `GET /v1/usage` indica cuánto está en uso: `period`, el mes, expresado como su primer día; `runs`, `failures` y `dropped` de este mes, a través de la API de ejecución; `pipelines`, frente a `max_pipelines`; y `slots`, los slots que tienes, frente a `max_secret_slots`. Las ejecuciones se cuentan, no se facturan, y una ejecución en un producto que hace referencia al pipeline cuenta en el consumo de ese producto.

Mientras hay un cargo sin saldar, los cambios se rechazan con `402` `workspace_frozen`, y las ejecuciones y las pruebas siguen funcionando. Cuando termina el periodo de gracia, las ejecuciones y las pruebas también se rechazan, con `402` `workspace_suspended`. Las lecturas y las eliminaciones siguen permitidas.

## Errores {#errors}

Los errores de la API usan el formato descrito en [Errores](/docs/errors).

| Estado | `code` | Cuándo |
| --- | --- | --- |
| `400` | `bad_request` | Un cuerpo JSON que no es UTF-8 válido. |
| `401` | `unauthorized` | Sin credencial, con una credencial revocada o con una sesión de consola que terminó; `details.reason` indica cuál. |
| `401` | `invalid_credential` | Una clave que no se puede verificar, que expiró o que se creó para otro producto. |
| `402` | `quota_exceeded` | Crear un pipeline o agregar un slot cuando todos los pipelines o todos los slots del plan están en uso, o guardar una plantilla por encima de 50; `details.metric` es `pipelines`, `slots` o `templates`. |
| `402` | `workspace_frozen`, `workspace_suspended` | Un cambio mientras hay un cargo sin saldar, o cualquier operación que no sea una lectura o una eliminación después de que se interrumpió el servicio. |
| `403` | `forbidden` | `details.reason` es `role`, `project_confined`, `product_not_enabled`, `csrf` o `no_workspace`. |
| `404` | `not_found` | No existe ese pipeline, esa versión, ese slot o esa plantilla en tu espacio de trabajo; `details.reason` es `pipeline`, `pipeline_version`, `slot` o `template`. |
| `405` | `method_not_allowed` | La ruta existe, pero no para este método. |
| `409` | `conflict` | `details.reason` es `pipeline_disabled` ([Ejecuta un pipeline](#run)), `destinations_unconfirmed` ([Quién ejecuta un pipeline](#destinations)) o `slot_in_use` ([Slots de credenciales](#slots)). |
| `413` | `payload_too_large` | Un cuerpo de petición de más de 1 MiB. |
| `422` | `invalid_pipeline` | Un pipeline que nunca podría ejecutarse, al guardarlo o al probarlo. |
| `422` | `validation_error` | Un parámetro o un campo no pasó la validación. Un carácter NUL en la ruta, la cadena de consulta o un cuerpo JSON es el tipo de entrada `transforms.nul_character`, y una plantilla guardada con las dos fuentes o con ninguna, `transforms.template_source` ([Las plantillas de tu espacio de trabajo](#templates)). |
| `429` | `rate_limited` | Se superaron las ejecuciones por minuto del plan, o hay demasiadas ejecuciones o pruebas del espacio de trabajo en curso a la vez ([Planes y límites](#limits)); `details.retry_after` indica cuándo volver a intentarlo. |
| `500` | `internal_error` | Algo falló de nuestro lado. |

### Pipelines no válidos {#invalid-pipeline}

El rechazo nombra el primer problema: `details.reason`, `details.path` (un JSON Pointer hasta él) y `details.step` (contado desde 0), cada uno cuando corresponde.

```json
{ "error": { "code": "invalid_pipeline", "message": "…", "details": { "reason": "credential_header", "path": "/steps/0/headers/set/Authorization", "step": 0 }, "request_id": "…" } }
```

| `reason` | Qué está mal |
| --- | --- |
| `invalid_document` | No es un objeto con una `version` y una lista de `steps`. |
| `unsupported_version` | `version` no es `1`. |
| `no_steps` | No hay pasos. |
| `too_many_steps` | Hay más de 20 pasos. |
| `invalid_step` | Un paso no es un objeto con una sola clave de paso, sin nada más al lado que una `note` y, en un filtro, una `action`. |
| `unknown_step` | Una clave de paso no es `filter`, `drop`, `set`, `map`, `headers` ni `auth`. |
| `invalid_value` | Una opción no es de las que acepta su paso, como un `drop` vacío o una nota de más de 200 caracteres. |
| `invalid_path` | Una ruta no se puede interpretar, o lleva un comodín donde su paso no lo acepta. |
| `invalid_template` | Una expresión no se puede interpretar, o nombra un filtro que no existe. |
| `invalid_filter` | Un filtro no es válido, por ejemplo porque usa un operador desconocido. |
| `invalid_header` | Un nombre de encabezado no es válido o pertenece a la conexión, o un valor no es ASCII imprimible en una sola línea. |
| `invalid_secret` | El `secret` de un paso `auth` no es el id de un slot. Un valor pegado ahí nunca se repite en la respuesta. |
| `auth_not_last` | Hay un paso después de un paso `auth`. |
| `too_deep` | Algo está anidado a más de 32 niveles. |
| `too_large` | La configuración de un paso supera los 16 KiB, o el documento supera los 64 KiB. |
| `not_json` | Contiene un valor que no es JSON. |
| `forbidden_header` | Un paso define `Set-Cookie`, un encabezado que ninguna petición lleva. |
| `credential_header` | Un paso de encabezados define `Authorization`, `Cookie` o `X-Api-Key`, lo que guardaría la credencial en el pipeline. Agrégala con un paso `auth` en su lugar. |
| `unknown_slot` | Un paso `auth` nombra un slot que el espacio de trabajo no tiene. |

Trata `reason` como una cadena abierta y ten un caso predeterminado para un valor que no conozcas.

## Próximos pasos {#next-steps}

- [Inicio rápido](/docs/product-transforms/quickstart) — prueba un pipeline, guárdalo y ejecútalo.
- [Pipelines](/docs/product-transforms/pipelines) — todos los pasos, rutas, filtros y plantillas.
- [API de Transforms](/docs/reference/transforms) — todas las operaciones, con la petición en curl, TypeScript, Python o Go.
- [Errores](/docs/errors) — el formato de error, todas las claves de `details` y un patrón para manejarlos.
