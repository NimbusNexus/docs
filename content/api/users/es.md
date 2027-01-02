---
title: "Usuarios"
description: "Registros de identidad dentro de un espacio de trabajo — asigna roles y genera claves de API."
publishedAt: 2026-05-20
updatedAt: 2027-01-02
kind: reference
---

# Usuarios

Un usuario es una identidad dentro de un [espacio de trabajo](/docs/api/workspaces). Los usuarios tienen roles en los [proyectos](/docs/api/projects) del espacio de trabajo (que conceden permisos) y pueden generar claves de API (cada una pertenece al usuario y tiene el alcance de un único proyecto).

## Usuario ≠ inicio de sesión {#identity-model}

Un "usuario" en esta API es **el registro de identidad**, no la persona. Cada usuario pertenece a exactamente un espacio de trabajo, y su nombre es único en él. Dentro del espacio de trabajo, un mismo usuario puede tener roles distintos en proyectos distintos:

- Un rol en `prod` (el proyecto de producción)
- Otro rol en `staging`
- Ningún rol en `dev`

Lo que un usuario puede hacer en un proyecto depende de los roles que tiene en él, concedidos directamente o a través de un [grupo](/docs/api/user-groups). Ese es el límite en el que apoyarse para contener el radio de impacto: concede roles en `prod` solo a los usuarios que los necesitan.

## Qué puedes hacer con un usuario {#actions}

- **Crear** — agregar un usuario al espacio de trabajo de quien llama, con un `name` y, de forma opcional, un `password`, una `description` y el indicador `enabled`.
- **Obtener** — leer el registro de un usuario por su ID.
- **Actualizar** — cambiar el nombre, la descripción, el indicador de activado o la contraseña.
- **Eliminar** — quitarlo de forma permanente. Todas las asignaciones de rol y las claves de API del usuario se revocan de forma atómica.

Las cuatro requieren el rol `admin` y una sesión con el alcance del propio espacio de trabajo, no de uno de sus proyectos. Una clave de API siempre tiene el alcance de un único proyecto, así que una llamada con una clave a cualquiera de ellas responde `400`.

Una contraseña entra y nunca sale: el registro de un usuario solo contiene `id`, `name`, `description` y `enabled`.

No hay un "desactivar" separado de "eliminar". Si quieres una desactivación lógica (conservar el historial de auditoría, impedir el inicio de sesión), pon `enabled: false` con una actualización — esa es la vía de la desactivación lógica. Eliminar es una eliminación definitiva + revocarlo todo.

## Qué no puedes hacer {#cant-do}

- **Mover un usuario a otro espacio de trabajo.** Crea un usuario nuevo en el espacio de trabajo de destino, concédele allí los roles que quieras y elimina el anterior. Dentro de un mismo espacio de trabajo no hay nada que mover: concede al usuario un rol en el otro proyecto.
- **Llegar a un usuario de otro espacio de trabajo.** Obtener, actualizar y eliminar solo encuentran usuarios del espacio de trabajo de quien llama. Para cualquier otro responden `404`.

## Próximos pasos {#next-steps}

- [Espacios de trabajo](/docs/api/workspaces) — el contenedor en el que viven los usuarios.
- [Roles](/docs/api/roles) — qué conceder a un usuario una vez que existe.
- [Autenticación](/docs/authentication) — cómo funcionan las claves de API (que se emiten por usuario).
