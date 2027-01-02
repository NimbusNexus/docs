---
title: "Suscripciones"
description: "Nivel de plan, ciclo de facturación y endpoints para cambiar a un plan superior o inferior."
publishedAt: 2026-05-21
updatedAt: 2027-01-02
kind: reference
openapiTag: subscriptions
---

# Suscripciones

Tu suscripción es el nivel del plan + el ciclo de facturación + la configuración de pago que determina todo lo facturable en la cuenta. Los niveles de plan (free, starter, production, enterprise) determinan el SLA de soporte, las cuotas predeterminadas, el crédito incluido y el acceso a ciertas regiones. El ciclo de facturación (mensual, anual) fija la periodicidad de las facturas; la facturación anual tiene un descuento con respecto a la mensual.

Los cambios a un plan superior se aplican de inmediato; los cambios a un plan inferior, al final del ciclo de facturación en curso, para evitar disputas por prorrateos a mitad de mes. Los planes Enterprise se negocian y se aprovisionan manualmente; la API admite hasta el plan Production, pero deriva las solicitudes de Enterprise al contacto de ventas.

## Próximos pasos {#next-steps}

- [Facturas](/docs/api/invoices) — lo que generan las suscripciones.
- [Métodos de pago](/docs/api/payment-methods) — a lo que se carga la suscripción.
- [Resumen de la cuenta](/docs/api/account-overview) — el contexto más amplio de la cuenta.
