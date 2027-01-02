---
title: "Direcciones y la frase"
description: "Por qué una dirección desechable rechaza el correo cuyo asunto no lleva su frase, y en qué se diferencian la expiración, la retención y la eliminación."
publishedAt: 2026-08-18
updatedAt: 2027-01-02
kind: concept
---

# Direcciones y la frase

Una dirección desechable es pública por su propia naturaleza: va a terminar en un formulario de registro, en un log de CI, quizá en una captura de pantalla. Cualquiera que la vea puede enviarle correo. Esta página trata de los dos mecanismos que hacen que eso sea seguro — la **frase**, y el hecho de que las direcciones **mueren**.

## La frase {#phrase}

Un inbox del plan gratuito siempre recibe un token corto junto con su dirección. En Starter, Pro y Custom solo recibe uno si lo pides, con `"phrase": true` al crearlo o en un `PATCH` posterior. Un inbox con frase solo acepta un mensaje si la frase aparece en el **asunto**; uno sin frase acepta cualquier asunto:

```text
Subject: nn-re89dr Your verification code   ← accepted
Subject: Your verification code             ← refused
```

La frase no es una contraseña ni un secreto — viaja en texto plano en la línea del asunto. En realidad, es *una molestia con forma de secreto compartido*: significa que una dirección filtrada no es, por sí sola, una dirección utilizable.

Esa distinción es el producto. Sin ella, una dirección desechable encontrada en un log público de CI podría usarse para registrar cuentas en otros servicios, recibir sus correos de confirmación y dar a alguien una cuenta que tú no puedes ver y que no creaste. La dirección sería un generador gratuito de identidades anónimas. Exigir la frase significa que quien tenga la dirección también necesita la frase que entregó la misma llamada a la API que la emitió — y quien rastrea la salida de tu compilación no la recibió.

También significa que **tú controlas lo que acepta la dirección**. Un sistema bajo prueba que configuras tú pondrá la frase en el asunto porque se lo indicaste. Un envío oportunista, no.

Dónde ponerla: en cualquier parte del asunto. La comparación se hace solo con el asunto — una frase en el cuerpo no cuenta, porque el cuerpo es la parte que un atacante puede llenar con cualquier cosa con más facilidad.

## El rechazo es visible {#refusal}

El correo que no cumple alguna regla de aceptación se rechaza **durante la conversación SMTP**, no se acepta y se oculta:

- la dirección es desconocida, expiró, se eliminó o está desactivada;
- el inbox tiene frase y el asunto no la contiene;
- el espacio de trabajo superó su cupo mensual;
- el mensaje supera los 5 MiB.

Esto importa más de lo que parece. La alternativa — aceptar y luego descartar en silencio — produce un inbox vacío que parece exactamente un emisor que nunca envió nada. Rechazar en la puerta significa que el emisor recibe un rechazo que puede registrar, y un inbox vacío en tu test significa que *no se envió nada*, que es una falla distinta de *se envió algo y se rechazó*.

El correo rechazado nunca se guarda ni cuenta para el consumo.

El correo que solo es demasiado rápido no se rechaza. Por encima de la tasa por minuto del inbox, el servidor emisor recibe una respuesta temporal y vuelve a intentarlo más tarde, así que el mensaje se pospone, no se pierde.

## Tres formas de que termine una dirección {#lifecycle}

Es fácil confundirlas, y se comportan de forma distinta.

| | Qué ocurre | Reversible |
| --- | --- | --- |
| **Expiración** | El inbox llega a `expires_at`, su dirección se retira y su correo guardado se elimina. | No |
| **Eliminar** | Lo terminas antes de tiempo: **Delete inbox…** en la consola, o `DELETE /v1/inboxes/{id}`. Se retira de inmediato, igual que con la expiración. | No |
| **Desactivar** | La dirección deja de aceptar correo y el inbox conserva lo que ya tiene: **Disable** en la consola, o `PATCH` con `{"status": "disabled"}`. | Sí — vuelve a activarla |

En la consola, estas opciones están en el menú ⋯ de la página del inbox, junto con **Rename…** y **Empty inbox…**, que elimina el correo del inbox y conserva el inbox y su dirección. Los miembros pueden renombrar, desactivar y activar un inbox; vaciarlo y eliminarlo corresponde a los propietarios y administradores del espacio de trabajo. La página de un inbox desactivado lo indica, con un botón **Enable**. La vida útil de un inbox se elige al crearlo y no se puede cambiar después; cuando expira o se elimina, su página dice "This inbox no longer exists".

Una dirección retirada **nunca se vuelve a emitir**, ni para ti ni para nadie: se registra cada dirección que alguna vez existió, y cada nueva se verifica contra ese registro antes de emitirse. Es una propiedad de seguridad, no un detalle de implementación — reciclar una dirección desechable terminaría entregando el restablecimiento de contraseña de un desconocido en la ejecución de tests de otra persona. Las direcciones no se agotan: una dirección son 12 caracteres de un alfabeto de 32, unas 1.15 × 10¹⁸ combinaciones.

Recurre a **desactivar** cuando una suite de tests esté inundando una dirección y quieras que pare durante una hora. Recurre a **vaciar** cuando quieras conservar la dirección y volver a empezar sin correo. Recurre a **eliminar** cuando termines y quieras recuperar ese lugar — los planes limitan cuántos inboxes puedes tener a la vez. Las versiones anteriores de esta documentación, y el registro de auditoría de la API, llaman *release* a eliminar.

## La expiración no es la retención {#expiry-vs-retention}

Son dos relojes distintos, y confundirlos es la causa habitual de "mi mensaje desapareció":

- La **expiración** (`expires_at`) es cuánto vive la **dirección**.
- La **retención** es cuánto tiempo sigue siendo legible un **mensaje** aceptado, y la fija tu plan.

Gana el más corto. En un plan con retención de 24 horas, un mensaje recibido hoy ya no se puede leer mañana aunque la propia dirección viva una semana. Cuando la dirección expira, todo lo que contiene desaparece a la vez, sea cual sea la retención.

La eliminación es real. No hay archivo histórico ni forma de recuperar lo eliminado, así que un test que verifique correo más antiguo que su ventana de retención fallará de una forma que parece un problema de entrega y no lo es.

La retención queda fijada cuando se guarda un mensaje. Un plan mayor se aplica al correo que llega después del cambio; no alarga el tiempo del correo que ya está guardado.

## Las direcciones están en su propio dominio {#domain}

Las direcciones creadas están en un dominio dedicado a los inboxes, no en `{{ROOT_DOMAIN}}` ni en el tuyo. Es deliberado: un dominio que acumula tráfico de direcciones desechables acumula la reputación que lo acompaña, y mantenerla lejos del dominio desde el que sale tu correo real bien vale un registro DNS adicional.

La consecuencia práctica es que nunca debes suponer el dominio de la dirección a partir del dominio del producto. Lee `address` de la respuesta de creación y úsala tal cual.
