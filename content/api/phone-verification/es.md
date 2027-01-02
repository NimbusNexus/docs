---
title: "Verificación telefónica"
description: "Agrega un número de teléfono a tu usuario y verifícalo con un código enviado por SMS."
publishedAt: 2026-05-21
updatedAt: 2027-01-02
kind: reference
openapiTag: phone-verification
---

# Verificación telefónica

La verificación telefónica agrega un número de teléfono a tu usuario y confirma que puedes recibir mensajes en él. La verificación es el flujo estándar de "te enviamos un código por SMS y lo ingresas".

`POST /api/v1/phone/` recibe un `phone_code` (el código telefónico del país, solo dígitos) y un `phone_number`, y envía por SMS un código de seis dígitos a ese número. El código es válido durante 10 minutos. `POST /api/v1/phone/phone_passcode_validation` con ese `passcode` marca el número como verificado. `GET /api/v1/phone/` muestra el número verificado, y `DELETE /api/v1/phone/` lo elimina. Para cambiar el número, empieza de nuevo con `POST /api/v1/phone/`.

Un número verificado no es un segundo factor ni un canal de recuperación. La [verificación en dos pasos](/docs/api/two-factor-auth) usa un código TOTP, y una contraseña perdida se restablece por correo (consulta [Resumen de la cuenta](/docs/api/account-overview)).

## Próximos pasos {#next-steps}

- [Verificación en dos pasos](/docs/api/two-factor-auth) — el segundo factor TOTP.
- [Usuarios](/docs/api/users) — el recurso al que se asocian los números de teléfono.
