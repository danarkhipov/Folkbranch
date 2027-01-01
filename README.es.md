<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="Logotipo de Folkbranch" width="96" height="96">
  </picture>
</p>

# Folkbranch: software gratuito de árbol genealógico en tu propio servidor

Las fuentes oficiales son [github.com/danarkhipov/folkbranch](https://github.com/danarkhipov/folkbranch) y [folkbranch.com](https://folkbranch.com/). Los repositorios homónimos de otras cuentas son copias. Comprueba la etiqueta en [Releases](https://github.com/danarkhipov/folkbranch/releases) y compara el SHA-256 del archivo con el que figura en el fichero `.sha256` adjunto.

*Esta es una traducción del README en inglés. Si hay alguna diferencia, vale lo que dice el original en inglés ([README.md](README.md)).*

**Construye tu árbol genealógico, guarda las fotos antiguas y conserva los relatos en voz de tus familiares, en un archivo privado que controla tu familia.**

Invita a tus familiares con un enlace. Ellos miran el árbol desde el móvil y envían un relato con un solo botón, sin instalar nada. Folkbranch es gratuito, de código abierto y funciona en tu propio ordenador o servidor.

<div align="center">

[Sitio web](https://folkbranch.com/es/) · [Empezar](#install) · [Ver el recorrido](docs/images/demo.webp) · [Versiones](https://github.com/danarkhipov/folkbranch/releases/latest)

Idiomas del README: [English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Deutsch](README.de.md) · **Español** · [Català](README.ca.md) · [Polski](README.pl.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Ayuda a traducir](docs/TRANSLATING.md)

</div>

![El árbol genealógico de Folkbranch: los familiares aparecen nombrados desde una persona, con marcadores de genograma junto a los retratos y líneas de relación entre las personas, y la ficha de la persona abierta en su pestaña Biografía](docs/images/hero-es.png)

[![CI](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml/badge.svg)](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/danarkhipov/folkbranch)](https://github.com/danarkhipov/folkbranch/releases) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

| Construye el árbol | Recoge los relatos | Conserva tu historia |
|:--|:--|:--|
| Generaciones, parentescos y retratos, con marcadores de genograma y líneas de relación, y los lugares donde vivieron tus familiares, en una sola pantalla o en un mapa año por año. | Envía a un familiar un enlace con tus preguntas. Pulsa Grabar y tú revisas el relato antes de que entre en el archivo. | Biografías, documentos escaneados, fuentes y fotos en un único archivo SQLite y una carpeta que son tuyos, con un historial de cambios. |

**Ir a:** [Instalación](#install) · [Funciones](#features) · [Comparativa](#how-it-compares) · [Lo que no hace](#what-it-does-not-do) · [Agentes de AI](#ai-agents) · [Preguntas frecuentes](#faq)

<a id="install"></a>
## Instalación

Una persona de la familia guarda el archivo y lo instala. Los demás solo abren un enlace en el navegador. Durante la configuración puedes cargar una familia ficticia para explorar.

### 1. Un comando en un Mac o un ordenador con Linux

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh
```

No hace falta Docker ni Node: trae el suyo. Te muestra un enlace; ábrelo, ponle nombre a tu familia y, si quieres echar un vistazo antes, carga la familia de demostración inventada.

¿Prefieres leer antes el script? [`install.sh`](install.sh) es un único script de shell corriente, y en las [versiones](https://github.com/danarkhipov/folkbranch/releases/latest) están los archivos y sus sumas de verificación.

### 2. Un comando en un servidor Linux, para que tus familiares puedan acceder

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sudo sh -s -- --server
```

El instalador nativo para servidor requiere systemd y los puertos 80 y 443 accesibles. HTTPS se configura solo y la aplicación arranca con el servidor. Añade `--domain family.example.com` para usar tu propio dominio. Probado en contenedores con 512 MB de memoria, reinicio incluido, en Ubuntu, Debian, AlmaLinux, Rocky, Fedora y Amazon Linux.

### 3. O pídele a tu AI que lo instale (Claude Code, Codex, Cursor)

Pega esta línea en tu agente:

```text
Instala Folkbranch https://github.com/danarkhipov/folkbranch/blob/main/skills/folkbranch/SKILL.md
```

Lee la guía de instalación abierta de este repositorio, te pregunta si quieres instalarlo en este ordenador o en un servidor, lo instala, abre el archivo y se conecta por sí mismo. Se detiene antes de cualquier paso que requiera tu contraseña o dinero.

En **Claude Code** también puedes añadir el plugin y luego pedir *"Instala Folkbranch"*:

```text
/plugin marketplace add danarkhipov/folkbranch
/plugin install folkbranch@folkbranch
```

<details>
<summary>Otras formas: Docker, Windows, Railway y otros alojamientos</summary>

- Con Docker en un servidor: `curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh -s -- --domain family.example.com` ejecuta la imagen con HTTPS automático.
- Windows: con cada versión se compilan y se ponen en marcha en un servidor de compilación Windows un archivo y un instalador, `install.ps1`, pero todavía nadie los ha probado en un ordenador Windows real. Docker es la vía segura allí.
- Railway, Render, Fly.io y otros alojamientos, una página para cada uno: [despliegue](docs/DEPLOY.md).

</details>

Copias de seguridad, actualizaciones y servidores: la [guía de autoalojamiento](docs/SELF_HOSTING.md). Necesita poca memoria: unos 70 MB en nuestra prueba pequeña y cerca de 130 MB con 1.000 personas y 20 lectores a la vez.

![Árbol familiar, biografía, marcadores y línea de relación en el genograma, mapa con línea de tiempo y vista previa de impresión](docs/images/demo.webp)

## Un vistazo por dentro

| La familia en un mapa | Un familiar en el móvil, al que se le pide un relato |
|:--|:--|
| ![La familia en un mapa en un momento dado: las personas situadas donde vivían, con una línea de tiempo debajo](docs/images/map-en.png) | <img src="docs/images/story-phone-en.png" alt="Un móvil que muestra un enlace abierto por un familiar: una pregunta y un gran botón Empezar a grabar" width="260"> |
| Pulsa Reproducir y las personas se mueven entre los lugares de su vida. Todas las personas de estas imágenes son inventadas. | Sin cuenta y sin aplicación: una pregunta, un botón, y el relato espera tu revisión. |


## Por qué la eligen las familias

- **Los familiares se unen con un enlace.** Sin contraseñas que recordar. Ven el árbol nombrado desde donde están ellos: «tu abuelo», «tu tía». Después inician sesión con Google, código por correo, Telegram, Yandex ID o VK ID, el que tú actives.
- **Una abuela puede contar un relato con un solo botón.** Envíale un enlace: sin cuenta, un botón grande, y su voz espera tu revisión antes de entrar en el archivo.
- **Los familiares reciben una copia que no necesita nada.** Un único archivo con el árbol, las fichas y las fotos se abre en cualquier navegador, sin servidor y sin internet, y las personas vivas quedan ocultas.
- **Las personas vivas siguen siendo privadas.** Los lectores, los invitados y los agentes de solo lectura no reciben a los familiares vivos, ni a nadie ni ningún relato que decidas mantener privado. Lo filtra el servidor, no la página; lo que alguien haya escrito en una página o en un pie de foto se muestra tal cual.
- **Marca lo que lleva una familia, como hace un genograma.** Marcadores en las personas y líneas que muestran cómo se llevan dos personas, con sus propias reglas de privacidad y una sola leyenda que los explica.
- **Escribe una página junto a otros.** Dos o más personas pueden escribir en la misma página y ver los cursores de las demás, y nada de lo escrito se pierde si se cae la red.
- Abre **Historial de cambios** en la ficha para ver quién cambió una fecha. Si aparece **Deshacer**, puedes recuperar el dato anterior. Cada versión conserva su fuente.

<a id="features"></a>
## Funciones

- **Árbol genealógico.** Elige a una persona para ver su parentesco con las demás. Muestra solo sus antepasados o descendientes, abre el abanico o sigue el camino entre dos personas. Guarda la vista para volver a ella.
- **Impresión.** Guarda el árbol como imagen o PDF. Una vez cargadas las herramientas de impresión, puedes hacerlo sin conexión.
- **Fechas y lugares.** Añade cumpleaños y aniversarios al calendario del móvil. Sigue en el mapa a una persona o a varias generaciones año a año. Si buscas Tsaritsyn, encontrarás Volgogrado.
- **Genograma.** Añade símbolos junto a los retratos y líneas para indicar vínculos estrechos o conflictos. La leyenda explica el árbol y el mapa. Los lectores no ven las marcas privadas.
- **Biografía.** Dedica páginas a los estudios, el trabajo y la familia. Inserta fotos y usa `@` para enlazar a familiares y páginas. Los cambios se sincronizan al recuperar la conexión.
- **Acontecimientos y fuentes.** Anota los testigos de una boda o los padrinos de un niño. Guarda fechas distintas con sus fuentes. Imprime la ficha o guárdala en PDF.
- **Tu archivo.** Tú guardas los datos y las fotos. El servidor copia la base de datos a diario. En Ajustes puedes descargar una copia completa con las fotos. Solo con permiso del propietario se envía un [resumen diario de uso](docs/PRIVACY.md), sin nombres, lugares ni contenido del archivo.
- **Importación y exportación.** Revisa los datos de [Gramps o webtrees](docs/MOVING.md), GEDCOM, Excel, CSV, JSON o texto sin formato antes de importarlos. Combina registros con fichas existentes o sustituye el árbol. Exporta en GEDCOM 5.5.1.
- **En este dispositivo, si lo quieres.** Los rostros de las fotos se encuentran y reconocen a partir de los que ya etiquetaste. Un nombre aparece solo cuando tú lo confirmas. La voz se convierte en texto para los relatos y para hablar con el asistente, con GigaAM para ruso o con Whisper. El propietario puede conectar un servicio de voz para que los editores elijan dictar con él. El audio se envía al proveedor elegido, y se aplican sus políticas de conservación de datos. El reconocimiento facial y la transcripción pueden ejecutarse en local. Si un editor elige un servicio en la nube configurado, las fotos o el audio se envían a ese proveedor. Consulta [AI y formatos](docs/AI_AND_FORMATS.md).

<details>
<summary>Todas las funciones</summary>

**El árbol**
- Todas las generaciones en una pantalla, con cada familiar nombrado desde la persona que abres.
- Añade un familiar desde cualquier lado de una ficha, o arrastra una línea entre dos personas. Arrastra cualquiera de los extremos de una línea para moverla, o arrastra el tirador de un hijo hasta un progenitor, o hasta el punto entre dos progenitores, para cambiar de quién es hijo.
- Uniones e hijos dibujados como en un genograma: las parejas no casadas con línea discontinua, un divorcio con dos barras, una separación con una, y los hijos adoptados, acogidos y de otra relación, cada uno con su propio estilo, con una leyenda en el árbol.
- Marcadores de genograma en las personas, de un catálogo de 176 o propios con cualquier icono, color o imagen, cada uno con años, una nota y una fuente, y líneas de relación entre dos personas (40 tipos: cercana, cortada, de conflicto, de cuidado y más). Traza una línea manteniendo pulsada Alt y arrastrando entre dos personas. Las delicadas, entre ellas la salud familiar, quedan ocultas para los lectores y fuera de los archivos GEDCOM salvo que un editor las incluya, y una sola leyenda explica el árbol y el mapa.
- Capas del árbol: activa y desactiva los marcadores, las líneas, la leyenda, las fotos, los años y los nombres de parentesco. La impresión y la imagen llevan los marcadores, las líneas y la leyenda, y pueden llevar una pequeña clave enmarcada.
- Mira cómo se relacionan dos personas y el camino que las une.
- Un abanico de antepasados para cualquiera: toda la línea en una sola imagen.
- Lugares con aquello de lo que formaban parte, sus nombres antiguos y un punto en el mapa, de modo que buscar el nombre histórico de un lugar encuentra a las personas asociadas con su nombre posterior.
- La familia en un mapa, año por año: pulsa Reproducir y las personas se mueven entre los lugares de su vida; sigue el recorrido completo de una persona, o la línea desde un antepasado hasta ti. El mapa viene incluido en la aplicación, así que no pide nada a otro servidor.
- Una crónica añade entradas fechadas junto al mapa de la familia. Las entradas pueden incluir lugares, rutas y regiones cambiantes.
- Fechas y cifras: cumpleaños y aniversarios de los dos próximos meses, la familia en números y un archivo para el calendario del móvil.
- Guarda vistas de una rama. Imprime el árbol en PDF en una sola hoja o repartido en varias.
- Clic derecho en el árbol: sobre una persona, para abrirla, añadir un progenitor, una pareja o un hijo, o eliminarla; sobre un espacio vacío, para añadir a alguien ahí o cargar un archivo. Pasa el cursor sobre una persona y toda su línea se ilumina.

**Una página para cada familiar**
- Un cuaderno: una página principal por persona con las demás páginas dentro, una ruta de navegación sobre una página anidada, `@` para personas y páginas, y marcas (sin verificar, fuente) en el menú de un párrafo.
- Un editor de bloques con títulos, fotos dentro del texto y enlaces a otros familiares, páginas ordenadas en un árbol que puedes arrastrar, un índice de contenidos y un índice de todas las páginas.
- Edita una página entre varios y sigue trabajando sin conexión: dos o más personas escriben en la misma página, nada de lo escrito se pierde si se cae la red, y se guarda sola cuando la red vuelve.
- Un guardado de fiar: un indicador en la barra principal, una lista de Recuperación en Ajustes, y una página que se deja abierta mientras el servidor se actualiza conserva todo lo escrito.
- Una vida en orden, leída de la ficha: nacimiento, matrimonio, hijos, hechos y fallecimiento, y sus lugares en un mapa.
- Versiones discrepantes de una fecha o un lugar, cada una con su fuente, de modo que nada se sobrescribe.
- Hechos con campos propios (una unidad y un rango para el servicio militar) y las personas presentes en un suceso con su papel: padrinos, testigos, un sacerdote.
- Fuentes con el número de registro, la fecha del documento, una transcripción y el archivo que lo conserva.
- Etiqueta a personas en las fotos, graba relatos en voz o escribe lo que alguien te contó.
- Imprime a una persona o guárdala en PDF: vida, familia, hechos, biografía, relatos y fuentes en una o dos páginas.
- Busca y une fichas duplicadas, con opción de deshacer.

**Para toda la familia**
- Pide un relato con hasta cinco preguntas, desde la ficha de la persona de la que trata. El familiar elige una, responde y pasa a la siguiente, y la grabación espera en la ficha a que la aceptes.
- Funciones de propietario, editor y lector. Los lectores sugieren correcciones para que tú las aceptes.
- El asistente se desliza junto al árbol y se puede desactivar para cada persona.
- Inicia sesión con Google, código por correo, Telegram, Yandex ID o VK ID; cada uno se activa en los ajustes con sus pasos en pantalla. Consulta las [formas de iniciar sesión](docs/SIGN_IN.md).
- Mantén fuera del alcance de los lectores a una persona fallecida o un relato concreto. Las direcciones y los teléfonos de las personas vivas son solo para editores.
- Un enlace de solo lectura, con contraseña opcional y fecha de caducidad.
- Funciona en el navegador, en el móvil o en el ordenador. La interfaz está disponible en inglés, español, catalán y ruso, y en portugués de Brasil, francés, alemán, italiano, ucraniano y polaco en versión beta. En los idiomas beta, las etiquetas de parentesco aparecen por ahora en inglés. [Ayuda a revisar una traducción](docs/TRANSLATING.md). Una guía breve presenta la aplicación en la primera visita.

**Tus datos siguen siendo tuyos**
- Un archivo SQLite y una carpeta de fotos en tu servidor. Sin telemetría, y cerrado a los buscadores. La única llamada que el servidor hace por sí mismo pregunta a GitHub si hay una versión nueva, cuando el propietario abre la aplicación (como mucho cada 12 horas, o cada hora mientras no haya respuesta) y sin nada sobre tu archivo; `FOLKBRANCH_UPDATE_CHECK=off` la detiene.
- Importa GEDCOM 5.5.1 y 7.0, archivos de Gramps (.gramps y Gramps XML), Excel, CSV, JSON y texto sin formato: añade a la familia, únelos con las personas que ya están o reemplaza todo, y trae las fotos junto con el archivo. Exporta GEDCOM o una copia completa del archivo. [Pasar desde Gramps o webtrees](docs/MOVING.md) está comprobado con sus propios tipos de archivo.
- El servidor copia la base de datos cada día por sí solo, y los ajustes indican cuándo lo hizo por última vez.
- Incorpora un caso de investigación desde la [habilidad de parentesco de la ex-URSS](https://github.com/DenisSergeevitch/ex-ussr-kinship-research): lo que se probó pasa al árbol, el resto queda como nota.

**En este dispositivo, si lo quieres**
- Los rostros de las fotos se encuentran y reconocen a partir de los que ya etiquetaste. Un nombre aparece solo cuando tú lo confirmas.
- La voz se convierte en texto para los relatos y para hablar con el asistente, con GigaAM para ruso o con Whisper.
- El propietario puede conectar un servicio de voz para que los editores elijan dictar con él. El audio se envía al proveedor elegido, y se aplican sus políticas de conservación de datos.
- El reconocimiento facial y la transcripción pueden ejecutarse en local. Si un editor elige un servicio en la nube configurado, las fotos o el audio se envían a ese proveedor. Consulta [AI y formatos](docs/AI_AND_FORMATS.md).

![Todo el árbol de la familia en una pantalla, con marcadores de genograma junto a los retratos, líneas de relación entre las personas y la leyenda abierta](docs/images/chart-en.png)

</details>

<a id="how-it-compares"></a>
## Comparativa

Folkbranch es para una familia que guarda su historia junta en un servidor propio. [Gramps Web](https://www.grampsweb.org/) y [webtrees](https://webtrees.net/) son proyectos de código abierto maduros, con más herramientas para investigar. MyHeritage, Ancestry y FamilySearch son servicios a los que se acude por sus colecciones de registros, y se comparan [más abajo](#and-the-big-services).

| | Folkbranch | Gramps Web | webtrees |
|---|---|---|---|
| **Ponerlo en marcha** | | | |
| Qué requiere | Un comando en Mac o Linux, sin Docker. Un proceso con SQLite, unos 70 MB de memoria¹ | Docker Compose: la aplicación, Celery y Valkey, o alojamiento de pago de Grampshub (desde 4 € al mes) | PHP y un servidor web, con SQLite u otra base de datos |
| **La familia** | | | |
| Los familiares se unen | ✓ Con un enlace, sin contraseña ni correo. Después Google, código por correo, Telegram, Yandex ID o VK ID, el que actives | Una contraseña, o un servicio de acceso que configures | Un nombre de usuario y una contraseña |
| Leer sin cuenta | ✓ Un enlace, con contraseña y caducidad si quieres | ✗ Cada lector inicia sesión | ✓ Páginas públicas, abiertas a cualquiera |
| Un familiar cuenta un relato | ✓ Un enlace con tus preguntas, un botón para hablar, sin cuenta. Tú lo revisas antes | Subir una grabación hecha en otro sitio | Subir una grabación hecha en otro sitio |
| Una página para cada persona | ✓ Editor de bloques, fotos en el texto, enlaces a familiares | ✓ Notas con formato e imágenes, y un blog | Notas y un bloque HTML |
| Las ediciones sugeridas esperan revisión | ✓ De lectores y agentes | ✗ Los colaboradores añaden directamente | ✓ Ediciones moderadas, configuradas por usuario |
| Historial y deshacer | ✓ Se revierte desde la ficha, si no se ha editado después | ✓ Cambios comparados y deshechos | En parte: historial, y las ediciones pendientes se pueden rechazar |
| Las personas vivas, en privado | ✓ En el servidor, junto con quien o lo que tú decidas | ✓ Marcas de privacidad en los registros | ✓ Reglas de privacidad, por persona y por parentesco |
| Una copia que no necesita nada | ✓ Un archivo HTML con el árbol, las fichas y las fotos, sin las personas vivas | Informes en PDF y HTML | Informes en PDF y HTML |
| **AI, en tus condiciones** | | | |
| Agentes de AI por MCP | ✓ Integrado. Las ediciones esperan revisión por defecto; los propietarios pueden dar acceso de escritura directa | Un servidor de terceros, lee y escribe | Un módulo de terceros, las escrituras son moderadas |
| Un asistente en la aplicación | ✓ Lee y edita tras tu confirmación. Tu clave o un modelo local | ✓ Responde preguntas y propone ediciones que aplicas con un clic cuando el administrador lo activa. Tu clave o un modelo local | ✗ |
| Rostros en las fotos | ✓ Encontrados y reconocidos en local o con un servicio en la nube configurado. Tú confirmas cada nombre | ✓ Encontrados en el servidor, nombrados a mano | Etiquetados a mano, con un módulo |
| Voz a texto | ✓ En tu dispositivo: GigaAM para ruso, Whisper para otros idiomas, o un servicio de voz de pago | ✗ | ✗ |
| **Donde ellos llegan más lejos** | | | |
| Gráficos | Toda la familia en una pantalla, o los antepasados o descendientes de una persona. Abanico de antepasados, camino de parentesco, PDF | ✓ Antepasados, descendientes, reloj de arena, abanico, parentescos | ✓ Abanico, reloj de arena, parentescos y más |
| Informes y libros | El árbol y la página de una persona en PDF. El asistente redacta un borrador de la vida a partir de las fuentes, para que lo revises | ✓ Muchos informes | ✓ Muchos informes |
| Mapas y líneas de tiempo | ✓ La familia en un mapa a través de los años, con las personas moviéndose entre los lugares de su vida, y los lugares de cada vida en orden. Ese mapa viene incluido en la aplicación; el mapa de Lugares se muestra cuando este dispositivo permite OpenStreetMap | ✓ Mapas y líneas de tiempo | ✓ Mapas y líneas de tiempo |
| Lectura de documentos | ✓ El asistente lee escaneos, también manuscritos, y propone lo que muestran con el documento como fuente. Necesita un modelo que vea imágenes | ✓ Texto de escaneos (OCR) en el servidor. El asistente también puede leer una captura de una fuente y proponer registros, cuando el administrador activa un modelo que vea imágenes | ✗ |
| ADN | ✗ | ✓ Coincidencias, explorador de cromosomas, ADN-Y | Solo guarda notas de ADN |

Comprobado el 6 de diciembre de 2026 con el código y la documentación oficial: Gramps Web 26.11.3 con su API 3.26, y webtrees 2.2.6. Los servidores y módulos de terceros se indican como tales. «—» significa que no lo hemos comprobado, no que falte. La documentación de cada proyecto es la referencia.

¹ Medición propia, con un límite de 256 MB, 8 subidas, 40 visitas a páginas y una importación. No hemos medido los demás con la misma carga, así que no damos cifras para ellos.

**Elige Gramps Web** si usas Gramps Desktop, necesitas ADN o muchos tipos de informes, o quieres que alguien lo aloje por ti (Grampshub, un servicio de pago aparte).
**Elige webtrees** si publicas tu investigación para otros, necesitas reglas de acceso detalladas, varios árboles, módulos o muchos idiomas.
**Elige Folkbranch** si el archivo es para la familia: funcionando en una máquina pequeña con un solo comando, familiares que se unen desde el móvil sin contraseñas, y ediciones de agentes revisadas por defecto.

<a id="and-the-big-services"></a>
### Y los grandes servicios

MyHeritage, Ancestry y FamilySearch guardan miles de millones de registros, pruebas de ADN y árboles de otras personas. Folkbranch no tiene nada de eso. Pero también hacen por las familias más de lo que se suele pensar:

- **Sin cuenta.** *Ask someone for info* de Ancestry permite que cualquiera envíe datos o fotos con un enlace, para que el propietario los acepte. Un sitio familiar de MyHeritage puede ser público para los invitados, con las personas vivas ocultas.
- **Voz.** MyStories de MyHeritage graba en el navegador y escribe las palabras. FamilySearch graba hasta cinco minutos en el navegador, y Ancestry en su aplicación.
- **AI.** GAIA de MyHeritage, disponible desde el 4 de noviembre de 2026, encuentra registros y te deja elegir qué entra en el árbol. FamilySearch y Ancestry sugieren familiares y registros para que los aceptes, y MyHeritage y Ancestry leen documentos manuscritos.

Lo que cambia es dónde vive el archivo y quién decide. Aquí es tu servidor, tus familiares se unen sin cuentas con un servicio, el procesamiento de rostros y de voz puede ejecutarse en el dispositivo, y las ediciones de agentes se revisan por defecto. Ambos van bien juntos: investiga allí, exporta GEDCOM y guarda aquí el archivo de la familia.

<a id="what-it-does-not-do"></a>
## Lo que no hace

A propósito, porque necesita cosas que un servidor familiar no tiene:

- **Sin colecciones de registros ni sugerencias.** Requieren miles de millones de registros escaneados y licencias. Búscalos en FamilySearch o Ancestry, o deja que un agente lo haga por ti mediante servidores MCP de terceros.
- **Sin ADN.** Requiere una prueba de laboratorio y guarda los datos más sensibles que existen. Gramps Web lo hace bien.
- **Sin árbol mundial ni coincidencias con desconocidos.** Requiere millones de usuarios, y este archivo está cerrado a los buscadores y a los desconocidos por diseño.
- **Sin versión alojada.** Lo ejecutas tú, en casa o en un servidor.
- **Sin animación de fotos.** No ayuda a una familia a conservar su historia y pone palabras en boca de los muertos.

Todavía no, y quizá más adelante:

- Sin informes aparte del árbol y la página de una persona en PDF. Un libro de familia está en la [hoja de ruta](docs/ROADMAP.md).
- Un árbol por instalación. La interfaz está en inglés, ruso, español y catalán, y en otros seis idiomas como traducciones automáticas beta.
- Sin sincronización con programas de escritorio y sin plugins.

<a id="ai-agents"></a>
## Agentes de AI

```bash
cd ~/folkbranch && ./folkbranch connect
```

Esto crea una clave y conecta por MCP el Claude Code o el Codex que encuentre en tu ordenador. Para Cursor, Windsurf y otros, la aplicación te da el texto exacto para pegar en **Ajustes → AI → Servidor MCP y tokens de acceso**.

Luego pídele a tu agente algo como *"Find what is missing in the archive and suggest sources"*. Cada edición propuesta se muestra con palabras, y tú la aceptas o la rechazas. Un asistente opcional dentro de la aplicación usa tu propia clave de OpenRouter, Anthropic, OpenAI, Google, Yandex AI Studio, Cloud.ru (GigaChat), DeepSeek o Moonshot (Kimi). Muestra los modelos que el servicio realmente tiene, recomienda modelos baratos que hemos probado ([resultados](docs/MODEL_BENCHMARK.md)), puede quedarse solo con los más recientes y, si el servicio retira un modelo, otro ocupa su lugar. Los roles y las herramientas están en la [guía de agentes](docs/AGENTS.md).

<a id="faq"></a>
## Preguntas frecuentes

**¿Es gratuito?**
Sí, con licencia AGPL-3.0. Solo pagas tu propio servidor, si usas uno. El asistente opcional y la voz en la nube usan tus propias claves con sus proveedores, a quienes pagas directamente.

**¿Necesito un servidor propio o conocimientos técnicos?**
No. Tu AI puede instalarlo en el ordenador que ya usas, o lo hace un solo comando, y lo abres en el navegador. Solo hace falta un servidor si los familiares deben acceder al archivo desde cualquier lugar, y el mismo comando o tu AI también lo configura.

**¿Puedo llevar mi árbol desde Ancestry, MyHeritage o Gramps?**
Sí, si el servicio exporta GEDCOM. Folkbranch muestra lo que contiene el archivo antes de cambiar nada. GEDCOM lleva personas, vínculos, sucesos y fuentes, pero no las fotos en sí: suelta las imágenes junto con el archivo y se asociarán a las personas correctas. Consulta [pasar desde Gramps o webtrees](docs/MOVING.md).

**¿Quién puede ver los datos de mi familia?**
Pueden iniciar sesión las personas que invitas. Un enlace de solo lectura válido también da acceso al contenido que ese enlace permite, incluidas las fotos. El sitio está cerrado a los buscadores y los lectores no ven a los familiares vivos.

**¿Sale algo de mi servidor?**
El servidor consulta GitHub para ver si hay versiones nuevas, salvo que `FOLKBRANCH_UPDATE_CHECK=off`. Conectar un proveedor de IA le envía lo que lee el asistente, incluida la foto o el escaneo que mire. Cuando se elige, la voz en la nube envía el audio a su proveedor, y el reconocimiento facial en la nube envía la foto y los rostros etiquetados. Un modelo local se descarga en el navegador cuando se pide, desde Hugging Face (o su espejo hf-mirror.com) y unpkg.com o jsDelivr. Con el acceso por Telegram activado, la página de acceso carga el script de Telegram. El mapa de la familia viene incluido en la aplicación. La pantalla de Lugares puede cargar un mapa de OpenStreetMap, que ve la zona mostrada en pantalla y la dirección de tu aplicación.

**¿Qué necesita para funcionar?**
Un Mac o un ordenador con Linux, o un servidor Linux compatible con systemd y 512 MB de memoria. La propia aplicación se mantuvo cerca de 130 MB en una prueba con una familia de 1000 personas y 20 usuarios viendo a la vez.

**¿Cómo hago una copia de seguridad?**
El servidor copia la base de datos por sí solo cada día y conserva las últimas siete, y también antes de cada actualización que la cambie. Esas copias están en el mismo disco, así que configura además una **Copia completa diaria** en una unidad montada en **Ajustes → Datos y copias de seguridad** (siete fechas verificadas con fotos, con contraseña opcional), o descarga allí una copia completa, o ejecuta `./folkbranch backup`, y guárdala en otro sitio.

## Documentación

- [Traducciones](docs/TRANSLATING.md): revisar o mejorar un idioma
- [Pasar desde otra aplicación](docs/MOVING.md): importaciones de GEDCOM y Gramps
- [Autoalojamiento](docs/SELF_HOSTING.md): instalación, servidores, dominios, Railway, copias de seguridad, actualizaciones
- [Formas de iniciar sesión](docs/SIGN_IN.md): Google, código por correo, Telegram, Yandex ID y VK ID
- [Agentes](docs/AGENTS.md): claves, roles, el asistente
- [AI y formatos](docs/AI_AND_FORMATS.md): herramientas MCP, API REST, el formato de texto, GEDCOM
- [Pruebas de modelos](docs/MODEL_BENCHMARK.md): qué modelos de asistente se probaron y cómo les fue
- [Arquitectura](docs/ARCHITECTURE.md): cómo está construido y por qué
- [Publicación de versiones](docs/RELEASING.md): cómo se elige una versión y se publica
- [Hoja de ruta](docs/ROADMAP.md) y [registro de cambios](CHANGELOG.md)

## Cómo contribuir

```bash
pnpm install && pnpm dev
```

La aplicación se abre en http://localhost:3417 con sus datos en `./data`. `main` es lo que se publica, y el trabajo va a `develop`. Consulta [CONTRIBUTING.md](CONTRIBUTING.md). ¿Has encontrado una vulnerabilidad? Consulta [SECURITY.md](SECURITY.md). [Publicación de versiones](docs/RELEASING.md) · [CHANGELOG.md](CHANGELOG.md).

## Cómo citar Folkbranch

Arkhipov, Daniel (2027-01-01). *Folkbranch* 1.13.0. [Versión oficial](https://github.com/danarkhipov/folkbranch/releases/tag/v1.13.0).

Para los gestores bibliográficos usa [CITATION.cff](CITATION.cff). Si usaste otra versión, indica su etiqueta y fecha de publicación.

## Licencia

Consulta [NOTICE](NOTICE) para las condiciones adicionales de la sección 7 de la AGPL y [TRADEMARKS.md](TRADEMARKS.md) para el nombre de los proyectos derivados.

[AGPL-3.0](LICENSE). Los nombres de empresas y productos y los logotipos de la aplicación pertenecen a sus propietarios y solo indican a qué servicio se refieren.
