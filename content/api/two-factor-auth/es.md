---
title: "Verificación en dos pasos"
description: "Un segundo factor TOTP, de una app de autenticación, además de tu contraseña."
publishedAt: 2026-05-21
updatedAt: 2027-01-02
kind: reference
openapiTag: two-factor-auth
---

# Verificación en dos pasos

La verificación en dos pasos agrega un segundo factor (un código TOTP de una app de autenticación) además del inicio de sesión con contraseña. Los endpoints de aquí la activan, informan su estado y la desactivan:

- `GET /api/v1/2fa/credential` — genera un secreto TOTP y devuelve su código QR como imagen. El secreto en sí llega en el encabezado de respuesta `X-Secret-Key`.
- `POST /api/v1/2fa/totp_passcode_validation` — envía ese secreto como `secretKey`, con un `passcode` actual de seis dígitos de la app. Si el código coincide, la verificación en dos pasos queda activada.
- `GET /api/v1/2fa/status` — `two_factor_enabled` indica si la verificación en dos pasos está activada.
- `POST /api/v1/2fa/off` — desactiva la verificación en dos pasos.

Cada usuario tiene un solo secreto TOTP; si vuelves a registrarte, el nuevo reemplaza al anterior.

Para los usuarios del panel, la verificación en dos pasos se administra desde el navegador, en la página de configuración de la cuenta. A través de la API, cada llamada lee o cambia solo la verificación en dos pasos propia de quien llama con una sesión iniciada, nunca la de otro usuario. Quienes llaman con una clave de API no necesitan verificación en dos pasos — las claves ya son en sí un factor de "algo que tienes".

Recomendación firme: activa la verificación en dos pasos en todas las cuentas de personas con roles concedidos en proyectos de producción. La mayoría de las veces, una cuenta se ve comprometida por reutilizar contraseñas + no tener un segundo factor.

## Próximos pasos {#next-steps}

- [Usuarios](/docs/api/users) — el recurso al que se asocia la verificación en dos pasos.
- [Autenticación](/docs/authentication) — cómo funcionan las claves de API (la vía sin verificación en dos pasos).
- [Modelo de seguridad](/docs/security) — el contexto más amplio.
