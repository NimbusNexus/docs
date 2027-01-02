---
title: "Espacios de trabajo"
description: "El nivel de aislamiento por encima de los proyectos. Un espacio de trabajo contiene proyectos; los proyectos contienen recursos."
publishedAt: 2026-05-21
updatedAt: 2027-01-02
kind: reference
openapiTag: workspaces
---

# Espacios de trabajo

Un **espacio de trabajo** es el nivel de aislamiento superior en el modelo de cuentas de NimbusNexus. Cada proyecto pertenece exactamente a un espacio de trabajo; el acceso de cada usuario se limita a determinados espacios de trabajo (y a proyectos específicos dentro de ellos). La jerarquía es **espacio de trabajo → proyecto → recurso**.

Para la mayoría de las cuentas, basta con un único espacio de trabajo. Las organizaciones más grandes usan varios espacios de trabajo para separar la facturación, el acceso y los límites de recursos a nivel de unidad organizativa — p. ej. un espacio de trabajo por unidad de negocio, o uno por entidad legal. La facturación es por espacio de trabajo, y el acceso solo cruza el límite de un espacio de trabajo cuando tú lo abres: invitas a alguien a entrar, o compartes una red o una zona DNS con otro proyecto.

No confundas un espacio de trabajo con una zona DNS — es la misma palabra en algunos contextos (OpenStack llama "domains" a los espacios de trabajo). La API conserva la palabra de OpenStack: los endpoints de espacios de trabajo están en `/api/v1/domains/`, y sus campos también usan domain (`domain_id`, `domain_name`, `domain_description`).

## Próximos pasos {#next-steps}

- [Proyectos](/docs/api/projects) — la siguiente capa por debajo; lo que contienen los espacios de trabajo.
- [Usuarios](/docs/api/users) y [Roles](/docs/api/roles) — las concesiones de IAM tienen alcance dentro de un espacio de trabajo.
- [Confianza entre proyectos](/docs/api/cross-project-trusts) — delegaciones de corta duración que permiten a NimbusNexus terminar un trabajo por ti en un proyecto.
