---
name: funtec-brand
description: Reglas de marca, tono, vocabulario y contenido de FUNTEC – Inoxidable JF para la web. Úsala antes de escribir textos, elegir colores, colocar el logo, la tipografía o fotos, o revisar cualquier pantalla del sitio.
---

# Marca FUNTEC – Inoxidable JF

> **Estado:** v3.1, aprobada por Cristian el 6 de diciembre de 2026. El código de FUNTEC WEB todavía no existe. Lo marcado *(propuesto)* es un nombre o una ubicación que se confirma al crearlo; no es un archivo que ya exista.

## De qué se encarga esta Skill
- **Es responsable de:** identidad visual (logo, símbolo, color, tipografía), fotografías, tono, vocabulario del gremio, llamados a la acción y reglas de contenido (lo que nunca se inventa, material, marcas de vehículos).
- **No se encarga de:** títulos, metadatos, palabras clave y alt para SEO (**technical-seo**), ni de cómo se prueba el contraste o el foco (**webapp-testing**). Esas Skills aplican las reglas de contenido de esta.

## Fuente de los datos
- Los datos de contacto y del negocio (WhatsApp, redes, dirección, horario, correo y dominio) están **solo en PROJECT_BRIEF.md**. No los copies a otros documentos ni los escribas de memoria.
- En el código salen de un único archivo: `frontend/src/app/core/business-info.ts`, que se llena con lo de PROJECT_BRIEF.md. Ningún componente, metadato, JSON-LD ni prueba escribe el número o la dirección a mano.
- Si PROJECT_BRIEF.md marca un dato como pendiente, no lo publiques ni lo reemplaces por uno parecido.

## Qué es FUNTEC
- Un taller de fabricación a la medida de **lujos en acero inoxidable** para tractomulas, camiones, volquetas y otros vehículos pesados.
- FUNTEC **fabrica**; no es un almacén que revende. Es su diferencial y se puede decir.
- Eslogan: **"Acero que define la potencia"**. Nunca dentro del logo.

## Materiales: el fuerte es el acero inoxidable (decidido el 23 de noviembre de 2026)
- **El acero inoxidable es el material que se destaca** en textos, imágenes, títulos, metadatos y mensajes comerciales.
- FUNTEC también trabaja hierro pintado, aluminio y otros materiales, pero **no se promocionan como líneas comerciales**:
  - No son categorías del catálogo, filtros, secciones, servicios destacados, páginas, títulos, H1, metadatos ni mensajes publicitarios.
  - Pueden quedar registrados en los datos del producto para la gestión interna (postgresql-prisma).
  - En la página de un producto, como mucho, una línea informativa sin tono de venta (por ejemplo, "También lo fabricamos en otros materiales; pregúntanos").
- **Nunca digas que una pieza es de acero inoxidable si sus datos no lo dicen.** Que el inoxidable sea el fuerte no significa que todo el catálogo lo sea.
- "Acero inoxidable", "inox" y "acabado espejo" solo para lo que sea de inoxidable.
- No inventes características, propiedades, ventajas ni especificaciones de ningún material (resistencia, duración, aleación, grado).

## Nombre
- Siempre **FUNTEC**, con C. Nunca "Funtech", "Funtex" ni "JF Inoxidable" como marca principal.
- Nombre completo: **FUNTEC – Inoxidable JF**. En el logo, "funtec" va en minúscula, y eso solo pasa en el logo.

## Logo y símbolo
- **Logo vigente:** el aprobado el 15 de noviembre de 2026. El emblema cromado "JF" anterior **ya no es la marca**: no se usa.
- **Origen:** carpeta de marca de Cristian, `Videos\FUNTEC Redes\Marca FUNTEC\Logo\`, con la subcarpeta `redes` (a color, la de la web) y `trabajos` (una tinta), cada una con SVG y PNG, y las instrucciones en `LEEME.md`. **Destino en el repo:** `frontend/public/images/brand/` *(propuesto)*.
- **Archivos previstos.** ⚠ Los nombres exactos y las extensiones **no están verificados** archivo por archivo (ver "Pendiente de aprobación"). Cuando se verifiquen, esta tabla se corrige y se quita el aviso:

  | Uso | Nombre previsto | Formatos previstos |
  |---|---|---|
  | Horizontal sobre fondo oscuro | `funtec-redes-horizontal-fondo-oscuro` | `.svg` y `.png` |
  | Horizontal sobre fondo claro | `funtec-redes-horizontal-fondo-claro` | `.svg` y `.png` |
  | Símbolo (espacios pequeños y favicon) | `funtec-redes-simbolo` | `.svg` y `.png` |

- Mientras no estén verificados, usa solo los archivos que existan de verdad en la carpeta del repo. **No inventes rutas ni nombres.**
- En la web va el SVG. El PNG solo donde el SVG no sirva (por ejemplo, la imagen de Open Graph).
- **El símbolo es la gota.** Debe seguir reconocible y simplificado: no lo redibujes, no le agregues detalles, brillos ni texturas, y no lo reemplaces por otro ícono. En tamaños pequeños usa el archivo del símbolo, nunca el logo horizontal reducido. Si falta una versión para favicon, se pide; no se dibuja.
- Nunca estires, recolorees, sombrees, delinees ni pongas degradados al logo, ni lo reescribas con la fuente.

## Color
- Verde marca `#A4D600`, negro `#000000`, blanco `#FFFFFF`. Ámbar `#FFB81C` **solo** en la cruz de la f del logo.
- Neutros permitidos: grises acero, definidos como tokens en `frontend/src/styles/` *(propuesto)*.
- Contraste: el verde sobre negro funciona (unos 12:1). **El verde sobre blanco nunca va como texto** (unos 1,7:1).
- Botones principales: fondo verde con texto negro.

## Tipografía
- Títulos: Archivo en ancho Expanded y peso ExtraBold (ejes `wdth` 125 y `wght` 800 de la versión variable). Texto: Archivo.
- **Licencia (verificada el 17 de noviembre de 2026):** la familia Archivo es de Omnibus-Type, con SIL Open Font License 1.1, que permite autoalojarla. Al incorporarla:
  - Descárgala solo de una fuente oficial (Google Fonts o el repositorio de Omnibus-Type).
  - Comprueba que el paquete descargado trae su `OFL.txt` y guárdalo en el repo junto a las fuentes.
  - Si la vas a recortar (subset) a mano, revisa en ese `OFL.txt` si declara un "Reserved Font Name"; si lo declara, la versión modificada no puede llamarse igual. Los archivos ya recortados de Google Fonts no tienen ese problema.
- Las fuentes se alojan en el propio sitio, en `woff2`. Su carga (precarga y `font-display`) la define technical-seo.
- La palabra "funtec" del logo usa Alfa Slab One, pero **siempre va desde el archivo del logo**: no se carga esa fuente en la web ni se escribe el nombre con ella.

## Fotografías
- **Solo fotos reales del taller y de los trabajos de FUNTEC.** Nunca imágenes generadas con IA ni fotos de stock, ni siquiera como relleno temporal.
- Se permite corregir luz, color y encuadre, y tapar placas. No se permite cambiar la pieza, agregar o quitar elementos ni "embellecerla" con IA.
- Si falta una foto, va un placeholder rotulado "Foto pendiente".
- Las placas de los vehículos van tapadas.
- La foto corresponde al producto y al material que dice el texto que la acompaña.

## Tono y vocabulario
- Directo, de taller, orgulloso del trabajo. Español de Colombia, con el lenguaje real del transporte de carga pesada.
- Los clientes dicen **"lujos"**, no "accesorios". Úsalo.
- Di **"camiones"** además de "tractomulas": es la familia de búsquedas más grande.
- Términos del gremio: mula, tractomula, volqueta, chasis, cabezote.
- **Bumper** es el término principal. "Bomper" se puede usar como variante coloquial donde suene natural para el público colombiano (por ejemplo, una pregunta frecuente o un texto de apoyo), nunca en lugar de "bumper" en títulos, H1 ni nombres de producto. "Mataburros" también vale como sinónimo.
- En títulos, nunca "bumper" solo: "bumper para tractomula" o "para camión". El "bumper" suelto se asocia a carros particulares.
- Otros nombres reales: cajas de herramientas (también "cajones"), guardabarros (también "guardapolvos"), tanques de combustible, viseras, estribos, persianas, baberos y culatas.
- **Nada de texto corporativo genérico:** ni "soluciones integrales", ni "calidad de clase mundial", ni "nos apasiona", ni "líderes del mercado", ni superlativos vacíos.

## Llamados a la acción
- Las secciones con intención comercial terminan en una acción clara (cotizar por WhatsApp o con el formulario): hero, productos, cada página de producto, servicios y contacto.
- Las secciones informativas (por ejemplo, la política de datos) no llevan CTA. No pongas uno en cada bloque solo por ponerlo.
- El botón flotante de WhatsApp cubre el resto del recorrido.

## Contenido: reglas duras
- **Nunca escribas el número del grado del acero**, ni en textos, alt, metadatos ni Schema.
- **Material:** cada producto declara sus materiales en los datos del catálogo. No supongas el material de una pieza (ver "Materiales").
- El calibre de la lámina solo aparece si viene en los datos del producto.
- **No inventes:** certificaciones, años de experiencia, cifras, clientes, testimonios, reseñas, valoraciones, garantías, plazos de entrega, precios, especificaciones de materiales ni trabajos realizados.
- Lo que un cliente escribe en el formulario (por ejemplo, la marca y el modelo de su camión) es privado: nunca se publica.

## Marcas de vehículos (esta Skill es la dueña de esta regla; las demás la aplican)
- **La sección de marcas está aprobada** (23 de noviembre de 2026). **La lista todavía no**: falta que Cristian confirme en qué marcas ha trabajado FUNTEC de verdad.
- La lista vive en PROJECT_BRIEF.md y en el código sale de `business-info.ts`, como el resto de datos del negocio.
- **Mientras la lista esté vacía, la sección no se muestra** (ni vacía, ni con texto de relleno, ni con enlace en el menú).
- Cuando se confirme:
  - Solo las marcas de la lista, **solo como texto**. Nunca logos de fabricantes, salvo autorización escrita del fabricante.
  - Texto sencillo y verdadero, por ejemplo: "Hemos fabricado lujos para camiones de estas marcas". Nunca "especialistas en…", "distribuidores de…" ni nada que sugiera una relación con el fabricante.
  - Modelos de vehículo solo si la lista también los confirma.
  - **Sin páginas por marca o por modelo** hasta una aprobación aparte.
- Mientras tanto, en el resto del sitio: no afirmes experiencia con ninguna marca, y si una foto muestra la marca del vehículo, ni el texto ni el alt la nombran. Sí puedes hablar de tipos de vehículo: tractomulas, camiones y volquetas.

## Formulario de cotización (textos)
- Marca y modelo del vehículo: **opcionales**, con la palabra "(opcional)" en la etiqueta. No se exige ninguno para cotizar.
- **Dos casillas separadas, ninguna marcada de entrada:**
  - **Obligatoria:** autorización para tratar los datos y responder la cotización, con enlace a `/politica-de-datos`.
  - **Opcional:** recibir información comercial de FUNTEC. Su texto deja claro que es opcional y que sin ella la cotización se envía igual.
- El texto legal exacto de cada casilla sale de la política de datos aprobada; esta Skill no lo inventa.

## Personalidad visual
- Industrial, fuerte, auténtica y orgullosa del trabajo. Nada de plantilla corporativa, tecnológica ni minimalista.
- Fotos reales grandes, bordes rectos, pocas tarjetas redondeadas, sin degradados decorativos ni emojis.
- Lo visual, el texto y las fotos cuentan lo mismo: si el texto dice "acero inoxidable", la foto muestra inoxidable.
- Movimiento mínimo y respetando `prefers-reduced-motion`.

## Pendiente de aprobación
1. **Nombres y extensiones exactos del logo y del símbolo.** Hay que listar `Marca FUNTEC\Logo\redes` y corregir la tabla. Falta el acceso a esa carpeta.
2. **Lista de marcas (y modelos, si aplica) de vehículos** con trabajos reales de FUNTEC, para PROJECT_BRIEF.md. Hasta entonces la sección no se muestra.
3. **Versión del símbolo para favicon:** confirmar si existe una versión simplificada para tamaños muy pequeños o si hay que pedirla.
4. **Texto legal de las dos casillas del formulario**, que sale de la política de datos revisada por un abogado.

## Antes de entregar una pantalla o un texto
- [ ] FUNTEC bien escrito; el logo y el símbolo desde sus archivos reales.
- [ ] Datos de contacto tomados de `business-info.ts`, nunca escritos a mano.
- [ ] Ningún grado de acero, dato inventado, marca de vehículo sin confirmar ni material supuesto.
- [ ] El acero inoxidable es el que se destaca; ningún material secundario aparece como línea comercial.
- [ ] Solo fotos reales, con placas tapadas.
- [ ] Contraste correcto: verde nunca como texto sobre blanco.
- [ ] CTA donde hay intención comercial, sin forzarlo en el resto.
- [ ] Lenguaje del gremio, sin frases corporativas genéricas.
