---
title: "Política de versionado"
description: "Cómo hacemos evolucionar la API sin romper tu código."
publishedAt: 2026-05-20
updatedAt: 2027-01-02
kind: concept
---

# Política de versionado

La API de NimbusNexus está en la **v1** y seguirá en la v1 indefinidamente. Los cambios incompatibles no se publican sobre la v1 — se publicarían detrás de una versión nueva (`v2`, etc.), y la v1 seguiría funcionando sin cambios. Es la misma postura de versionado que adoptan Stripe, Twilio y AWS con sus APIs principales.

## Qué es un cambio incompatible {#breaking}

Cualquier cosa que pueda hacer que el código existente deje de funcionar:

- Eliminar un endpoint
- Eliminar un campo de una respuesta
- Eliminar un código de estado de las respuestas posibles de un endpoint
- Renombrar un campo
- Cambiar el tipo de un campo (p. ej. `string` → `number`)
- Cambiar el comportamiento predeterminado de un endpoint existente
- Endurecer la validación de las peticiones (un cuerpo que antes se aceptaba y ahora se rechaza)
- Agregar un nuevo parámetro obligatorio en la petición

Esto nunca ocurre en `v1`. Y punto.

> **Actualizado el 2026-10-15.** Antes del lanzamiento de la v1, los cambios de nombre de errores que ya estaban en curso, y algunos cambios que iban con ellos, se aplicaron sin el periodo de 12 meses que se describe más abajo. En Inboxes: `invalid_request`, el `unauthorized` que enviaba para una clave que no reconoce o no puede verificar, su `error` a secas, el motivo `project` de `forbidden` y las claves de `details` `max_inboxes`, `max_http_bins`, `monthly_messages`, `plan` e `inbox_id`. En Webhooks: `internal`, `unprocessable` y `plan_violation`, el `402` que enviaba para un `max_attempts` por encima del tope del plan y su `409` del reenvío en bloque (ahora ambos son un `422`), y los `details` y tipos de entrada de sus errores de validación. También se eliminaron dos campos de respuesta de Inboxes: `paid_plans_enabled` en `GET /v1/plan`, que para entonces era `true` en todos los espacios de trabajo, y el `project_id` de un inbox, que la API había dejado de asignar. [Errores](/docs/errors#renames) detalla cada cambio de error. Desde el lanzamiento de la v1, todo cambio sigue esta página.

## Qué es un cambio aditivo {#additive}

Cosas que publicaremos en `v1` sin previo aviso:

- Endpoints nuevos
- Parámetros de petición opcionales nuevos
- Campos nuevos en las respuestas (deberías ignorar los campos desconocidos al parsear)
- Códigos de error nuevos (deberías tratar los valores desconocidos de `error.code` según la familia del código de estado)
- Tipos de evento de webhook nuevos
- Valores de enum nuevos (deberías tratar los valores de enum desconocidos como opacos)
- Códigos de estado nuevos de la familia que el endpoint ya devuelve

Documentamos los cambios aditivos en el [changelog](/changelog), pero no los ocultamos detrás de ningún flag. El código existente sigue funcionando; el código nuevo puede adoptarlos cuando quiera.

## Compatibilidad hacia adelante — cómo escribir código que sobreviva {#forward-compat}

Tres reglas:

**1. Ignora los campos desconocidos al parsear.** Que una respuesta gane un campo nuevo no debería ser un error en tu cliente. La mayoría de las bibliotecas JSON se comportan así de forma predeterminada.

```ts
// Correct
const { id, name, status } = await res.json()

// Wrong (will reject responses with new fields)
const allowedKeys = ['id', 'name', 'status']
for (const k of Object.keys(json)) {
  if (!allowedKeys.includes(k)) throw new Error('unknown field')
}
```

**2. Trata los enums desconocidos como opacos.** Si decides según `status`, maneja los valores conocidos; para los desconocidos, muestra la cadena sin procesar y no falles.

```ts
switch (vm.status) {
  case 'ACTIVE': return 'green'
  case 'SHUTOFF': return 'gray'
  case 'BUILD': return 'amber'
  default: return 'gray' // Don't throw, don't assume: there are others, such as 'VERIFY_RESIZE'
}
```

**3. En las APIs de las apps, decide según `error.code`, no según el estado.** Los códigos de estado agrupan los errores (`4xx` frente a `5xx`); `error.code` los distingue. Podemos agregar códigos nuevos a códigos de estado existentes; tu código debería caer en el caso predeterminado en lugar de tratar los códigos no reconocidos como bugs fatales. La API de infraestructura no tiene códigos de error: allí, decide según el estado ([Convenciones](/docs/conventions#errors)).

## Política de obsolescencia {#deprecation}

Nos esforzamos por no necesitarla en la v1. Si alguna vez marcamos un endpoint o un campo como obsoleto:

- El endpoint o el campo sigue funcionando sin cambios durante **al menos 12 meses**
- Se agrega un encabezado `Deprecation` a las respuestas (RFC 9745)
- Un encabezado `Sunset` lleva la fecha de fin de vida
- El panel muestra el uso de los endpoints obsoletos por proyecto

Doce meses es mucho tiempo. En la práctica, desde el lanzamiento nunca se marcó nada como obsoleto en la v1 — la evolución aditiva cubre la mayoría de las necesidades.

## Cuando se publique la v2 {#v2}

Si algún día publicamos la v2 (no tenemos intención de hacerlo pronto), el despliegue sería así:

- La v2 se lanzaría en rutas nuevas junto a la v1 (`/api/v2/` junto a `/api/v1/` en la API de infraestructura, `/v2/` junto a `/v1/` en las APIs de las apps) — las dos activas en paralelo
- La v1 seguiría recibiendo correcciones de bugs y funciones nuevas (aditivas) durante al menos 24 meses
- Las URLs de la v2 llevarían la versión, como `{{API_BASE_URL}}/api/v2/...`, para que la propia URL la indique

Migrarías cuando estuvieras listo, no cuando te obligaran. El camino es empezar a usar los endpoints de la v2 en el código nuevo y migrar el código anterior a tu ritmo — no hay un cutover de golpe en una fecha fijada.

## Por qué importa {#why}

Una plataforma en la nube cuya API se rompe cada dos años no es una infraestructura confiable. El motivo por el que la v1 sobrevivirá a la mayoría de los demás contratos de la plataforma: el código de los clientes, las integraciones de los partners y la distribución de los SDKs dependen de que esta superficie sea estable. Romperla sin aviso sería la forma más rápida de perder la confianza.

Si alguna vez ves un cambio incompatible real en `v1` que no estaba detrás de una versión nueva: es un bug. Repórtalo a soporte y lo corregiremos.

## Próximos pasos {#next-steps}

- [Changelog](/changelog) — el registro continuo de los cambios aditivos.
- [Autenticación](/docs/authentication) — la interfaz más estable de la API.
- [Convenciones](/docs/conventions) — el formato de las peticiones, los códigos de estado y las familias de errores.
