---
title: "Enrutadores"
description: "Conecta las subredes de tenant a la puerta de enlace externa del proyecto."
publishedAt: 2026-05-20
updatedAt: 2027-01-02
kind: reference
---

# Enrutadores

Un enrutador es lo que da acceso a internet a una **red de tenant** (y a sus subredes). Las VMs conectadas a una subred de tenant no pueden llegar a internet pública por sí solas — están en un segmento L2 privado. Un enrutador une ese segmento con la red externa de la región, hace NAT para el tráfico saliente y (opcionalmente) aloja IPs flotantes para el entrante.

## Cuándo necesitas un enrutador {#when-needed}

- **VMs expuestas al público en una red de tenant.** Conecta un enrutador y después reserva + asocia una [IP flotante](/docs/api/floating-ips). El tráfico saliente pasa por el NAT del enrutador; el entrante por la IP flotante se enruta de vuelta a la VM.
- **Capas de aplicación mixtas, privadas y públicas.** La capa web está detrás de un enrutador con una IP flotante; las capas de aplicación + BD siguen siendo privadas y llegan a internet (para cosas como las actualizaciones de paquetes) mediante el source-NAT del enrutador.
- **Enrutamiento entre varias subredes.** Un enrutador puede dar servicio a varias subredes a la vez. El tráfico entre dos subredes del mismo enrutador es interno a la VPC y nunca sale de NimbusNexus.

Si conectas las VMs directamente a la red externa, no necesitas un enrutador — la red externa ES la puerta de enlace.

## SNAT, DNAT e IPs flotantes {#nat}

Un enrutador tiene una conexión de puerta de enlace externa (a la red externa de la región) y cero o más conexiones internas (a subredes de tenant). Al configurar la puerta de enlace en `external_gateway_info`, también se indican `bandwidth_subscription` y `bandwidth_mbps` (un múltiplo de 10): la puerta de enlace queda limitada a ese ancho de banda, y el ancho de banda se factura (consulta [Datos de precios](/docs/api/pricing-data)).

- **Saliente desde una VM privada** → el enrutador hace source-NAT a la IP externa del enrutador. Varias VMs privadas comparten esa única IP externa para el tráfico saliente.
- **Entrante hacia una IP flotante** → el enrutador hace destination-NAT a la VM privada a la que está asociada la IP flotante. La VM privada ve la IP de origen original (conservamos la IP del cliente a través del NAT para el tráfico entrante; solo se aplica SNAT al saliente).

El source-NAT sigue `external_gateway_info.enable_snat`, que es un parámetro de la plataforma. No configuras el destination-NAT directamente; el enrutador se encarga de él según las IPs flotantes que tengas asociadas.

## Rutas estáticas {#static-routes}

Un enrutador tiene una tabla de rutas estáticas que puedes completar para destinos distintos del predeterminado. Cada ruta envía el tráfico hacia un CIDR `destination`, desde cualquier subred del enrutador, a una dirección `nexthop` — otra VM, como un dispositivo VPN o un proxy transparente. `PUT /api/v1/router/{router_id}/extraroutes` agrega rutas de forma atómica, y `DELETE` en el mismo endpoint las quita de forma atómica. La mayoría de los usuarios nunca lo tocan; está ahí para las topologías de VPC avanzadas que lo necesitan.

## Próximos pasos {#next-steps}

- [Redes](/docs/api/networks) y [Subredes](/docs/api/subnets) — lo que conectan los enrutadores.
- [IPs flotantes](/docs/api/floating-ips) — direcciones públicas de entrada que van sobre un enrutador.
- [Grupos de seguridad](/docs/api/security-groups) — la capa de firewall que se aplica en la interfaz de la VM (el enrutador en sí no filtra).
