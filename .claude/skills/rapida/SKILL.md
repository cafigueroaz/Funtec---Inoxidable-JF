---
name: rapida
description: Pregunta rápida de Cristian con Haiku y esfuerzo low, solo para ese turno y sin cambiar el modelo de la sesión. Se usa únicamente cuando Cristian escribe /rapida.
argument-hint: "[pregunta]"
model: haiku
effort: low
disable-model-invocation: true
disallowed-tools: Edit Write NotebookEdit
---

Contesta esta pregunta de Cristian: $ARGUMENTS

- En español, directo y corto: de 1 a 5 líneas, o un bloque de código si la respuesta es un comando.
- Sin plan, sin lista de tareas y sin explorar el repo. Si necesitas confirmar un dato del repo, lee solo el archivo exacto.
- Si la respuesta exige cambiar archivos o pensar un diseño, no la resuelvas aquí: dile que es una tarea normal y que la pida sin `/rapida`.
