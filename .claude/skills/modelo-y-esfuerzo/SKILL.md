---
name: modelo-y-esfuerzo
description: Elección del modelo (haiku, sonnet, opus, opusplan, fable) y del esfuerzo (low a max) de Claude Code para cada tipo de tarea de FUNTEC WEB, incluidas las preguntas rápidas de Cristian. Úsala al empezar una tarea o una fase, cuando Cristian pregunte qué modelo o qué esfuerzo usar, o cuando la tarea sea mucho más simple o más compleja de lo que justifica la configuración de la sesión.
---

# Modelo y esfuerzo

> **Estado:** v1, creada el 6 de diciembre de 2026 a pedido de Cristian.

**Principio:** el modelo más liviano que haga bien la tarea. Opus y los esfuerzos altos gastan más del límite de uso del plan; se reservan para lo que de verdad los necesita. Por defecto, el trabajo diario va con **sonnet** y esfuerzo **medium**.

## Cómo se cambia

Claude no puede cambiar su propio modelo ni su esfuerzo: recomienda y Cristian escribe el comando.

| Qué | Comando |
|---|---|
| Cambiar el modelo | `/model sonnet` (o `/model` para el selector: `Enter` lo deja como predeterminado, `s` solo para esta sesión) |
| Cambiar el esfuerzo | `/effort medium` (o `/effort` para el control deslizante; `/effort auto` vuelve al valor del modelo) |
| Pregunta rápida sin tocar la sesión | `/rapida <pregunta>`: Haiku con esfuerzo low, solo para ese turno |
| Un turno con más razonamiento | escribir `ultrathink` en el mensaje; no cambia la sesión |

## Tabla por tipo de tarea

| Tipo de tarea | Ejemplos en FUNTEC WEB | Modelo | Esfuerzo |
|---|---|---|---|
| Pregunta rápida | qué hace `git fetch`, la sintaxis de un comando, la diferencia entre dos conceptos, en qué archivo está algo | haiku (`/rapida`) | low |
| Cambio pequeño | corregir un texto, renombrar, ajustar un estilo, actualizar el README | sonnet | low |
| Trabajo diario | un componente, un endpoint, un módulo, un esquema Zod, pruebas de algo ya diseñado | sonnet | medium |
| Bug o cambio delicado | pruebas que fallan, migraciones de Prisma, permisos de PostgreSQL, el script de carga, el worker | sonnet | high |
| Planear | el plan de una fase, el modelo de datos, el diseño de la API, comparar alternativas | opus (u `opusplan`: opus planea y sonnet ejecuta) | high |
| Revisar antes de cerrar una fase o desplegar | web-security-review, el formulario y los datos personales, el SEO antes del lanzamiento | opus | high |
| Bug difícil | sigue fallando después de dos intentos; fallos raros de build o del prerender | opus | xhigh |
| Excepcional | una causa raíz larga que opus no resolvió | fable, si el plan lo incluye | high |

`max` no se usa por defecto: puede pensar de más. Antes de subir a `max`, probar `xhigh` o `ultrathink`.

## Qué hace Claude con la tabla

1. Al empezar una tarea, la ubica en una fila de la tabla.
2. **Si la tarea pide más** modelo o esfuerzo que los de la sesión, lo dice en una línea con el comando exacto y pregunta si sigue así o si Cristian cambia primero. Ejemplo: "Esto es planear la fase 3. Conviene `/model opus` y `/effort high`. ¿Cambias o sigo así?"
3. **Si la tarea pide menos**, lo dice en una línea con el comando y sigue trabajando sin esperar.
4. Lo dice una sola vez por tarea, no en cada mensaje.
5. Si no sabe con qué esfuerzo está la sesión, recomienda sin suponer el actual.

## Preguntas rápidas

Una pregunta es rápida cuando se contesta en pocas líneas sin cambiar archivos del repo: un comando, un concepto, una sintaxis, un sí o un no.

- La respuesta va directa y corta: de 1 a 5 líneas, o un bloque de código si es un comando. Sin plan, sin lista de tareas y sin explorar el repo.
- Si Cristian la hace en una sesión con opus o con esfuerzo alto, Claude la contesta igual y, una vez por sesión, le recuerda que puede usar `/rapida`.
- Si al contestar resulta que hay que cambiar archivos o pensar un diseño, ya no es rápida: Claude lo dice y la trata como tarea normal.

## Errores comunes

- Dejar opus todo el tiempo "por si acaso": gasta el límite semanal en trabajo que sonnet hace bien.
- Usar haiku o esfuerzo low para cerrar una fase o para una revisión de seguridad.
- Subir a `max` de entrada.
- Cambiar de modelo a mitad de una tarea larga sin motivo.
