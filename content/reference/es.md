---
title: "Referencia de la API"
description: "Todas las operaciones de todos los productos de NimbusNexus, apps e infraestructura, con la llamada REST y la del SDK en el lenguaje que elijas."
publishedAt: 2026-10-19
updatedAt: 2027-01-02
kind: reference
---

# Referencia de la API

Cada producto de NimbusNexus es una API REST, y aquí están todas sus operaciones. Las apps son los productos administrados que llamas desde tu código: Webhooks, Inboxes, códigos QR, Request Bins y Transforms. La infraestructura son los recursos en la nube de tus proyectos: VMs, almacenamiento, red y DNS.

Cada operación muestra su petición en el lenguaje elegido en la parte superior de la página. REST es `curl`. En TypeScript, Python y Go ves la llamada del SDK cuando el producto tiene SDK, y el cliente HTTP habitual de ese lenguaje cuando no lo tiene. Te autenticas con una clave de API, que se configura en [API REST](/docs/setup/rest): va en el encabezado `Authorization` en las apps y en el encabezado `X-API-Key` en infraestructura. En las apps, los errores comparten un único formato, descrito en [Errores](/docs/errors); en infraestructura, consulta [Convenciones](/docs/conventions#errors).
