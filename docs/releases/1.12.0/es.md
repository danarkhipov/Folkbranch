# Folkbranch 1.12.0 · 2026-12-24

Tu árbol a mano. Incluso sin conexión.

### En el móvil, la tableta y el ordenador

Toca un retrato para abrir la ficha. Para moverla, mantén el dedo sobre el retrato hasta que la ficha se levante y arrástrala. Desliza las pestañas hacia los lados. Las listas largas se abren en un panel que puedes cerrar deslizando el dedo hacia abajo.

Al girar la tableta, los paneles ya no se tapan entre sí. El teclado deja visible la línea que escribes. En el ordenador, selecciona texto para darle formato o abre el menú Más para mover un párrafo, convertirlo en título o añadir una fuente.

### Sin conexión o con internet lento

Antes de salir, abre el árbol y espera a que se preparen los archivos. Deja la pestaña abierta. Podrás recorrer el árbol, usar las ventanas que ya abriste y guardar el gráfico en PDF para imprimirlo o en PNG para compartirlo.

Si corriges un nombre sin conexión, deja la pestaña abierta hasta que vuelva internet y se guarde el cambio. La aplicación vuelve a intentar cargar las fotos. Si faltan datos en una ventana, puedes volver a cargarlos desde allí.

Necesitas conexión para volver a abrir el archivo familiar o recargar la página. Una vez preparada, la demo se puede volver a abrir sin conexión en el mismo dispositivo. Al recargarla, la familia vuelve a su estado inicial.

### Más novedades del árbol y del archivo

- Los familiares aparecen más juntos. Las líneas más cortas facilitan seguir una rama y evitan cruces en árboles sencillos.
- Los nombres se alinean sobre fechas compactas. Toca un marcador del genograma para ver sus detalles.
- Los árboles grandes cargan primero los retratos visibles y responden más rápido al hacer zoom.
- «Buscar» muestra primero una pantalla de resultados y carga más al desplazarte. Las listas de personas muestran retratos y años, y puedes buscar por nombre, apellido de soltera o año.
- «Historial» muestra qué cambió. Las notificaciones más compactas te permiten deshacer el cambio que describen.
- Elige entre 48 nuevos marcadores del genograma, incluidos vínculos familiares, fortalezas y fe.
- Exporta tu árbol en GEDCOM 7.0 o 5.5.1.
- Con permisos de edición, el chat de IA y MCP ya pueden leer y modificar los campos adicionales de los hechos y las fuentes. No reciben los marcadores sensibles de las fichas personales.
- Vuelve a ser posible vincular Yandex ID en «Mi cuenta». Gracias a `dpolyakov`.

### Actualización

- Vuelve a ejecutar el instalador o ejecuta `docker compose pull && docker compose up -d` en tu carpeta de Compose. Conserva el mismo volumen de datos.
- En un servicio de Railway con la imagen lista para usar, pulsa el botón de actualizar imagen en los ajustes del servicio. Si Railway o Render compilan desde tu repositorio, actualiza primero tu copia.
- La actualización directa funciona desde las versiones 0.1.0 hasta 1.11.0 sin pérdida de datos. Esta versión no añade migraciones de base de datos.
- Las capas ocultas del árbol siguen ocultas. Si ocultaste «Roles en la familia», «Vínculo con la familia» también empieza oculta. Si ocultaste «Identidad, fe, nombre», las nuevas capas «Fe y religión» y «Sexualidad y género» empiezan ocultas. Puedes volver a activarlas en «Capas».
- Comprueba la visibilidad de los marcadores antes de volver a una versión anterior. La versión 1.11.0 puede mostrar a los lectores un marcador «LGBTQ+» o «Transgénero» que hubieras compartido antes con ellos.

### Seguridad

- **Solo para editores.** Los lectores ya no pueden ver los marcadores «LGBTQ+» ni «Transgénero», aunque un editor hubiera elegido antes «También los lectores». La misma restricción se aplica a todos los marcadores de «Sexualidad y género», incluidos los propios, y al marcador «Testigos de Jehová».
- El servidor filtra estos marcadores en las vistas de solo lectura y rechaza las peticiones para compartirlos con lectores. El propietario debe activar en «Ajustes» los marcadores integrados de sexualidad y género antes de que los editores puedan usarlos.
- **Seguridad de dependencias.** Se actualizó Vite de 8.3.5 a 8.3.7 por un aviso de seguridad. Se eliminó la excepción de auditoría para `GHSA-fc5q-39xc-vjpf`. Una auditoría diaria de dependencias señala ahora las vulnerabilidades altas y críticas.

### Añadido

- **48 marcadores nuevos elevan el total a 128.** Cubren fe, sexualidad y género, lazos familiares, fortalezas personales, salud y herencia — por ejemplo, conservar tradiciones familiares, acoger a familiares, vivir con diabetes y conservar la lengua materna.
- Tres grupos nuevos organizan los marcadores por tema: «Fortalezas», «Fe y religión» y «Sexualidad y género».
- **La exportación a GEDCOM 7.0** está disponible junto a 5.5.1. Las citas de fuentes enlazan con sus registros de fuente, y los nombres y notas conservan los signos `@` literales.
- La subida de fotos muestra el progreso y un botón «Cancelar». Puedes cerrar la ficha y seguir la subida desde una notificación.
- «Historial» permite comparar los párrafos que cambiaron en una biografía.

### Cambiado

- **Disposición del árbol.** Los hijos quedan más cerca del centro de la línea de sus padres. La disposición mantiene juntas las ramas y reduce los quiebros en las líneas de conexión. En familias complejas aún puede haber cruces.
- Los nombres y las fechas van en líneas separadas. Las fechas cortas mantienen compactos los rótulos, mientras que la ficha de la persona muestra todos los datos.
- El esquema solicita juntos los retratos visibles, calcula el orden de familias grandes en segundo plano y dibuja el árbol en pasos más pequeños.
- Los retratos se generan en cinco tamaños, de 32 a 512 píxeles. Al acercar el zoom, la imagen actual permanece visible hasta que esté lista una más nítida.
- La pantalla de carga muestra el paso actual y una barra de progreso. En cuanto se abre el árbol, la aplicación carga el resto de paneles en segundo plano.
- «Buscar» muestra primero una pantalla de resultados y carga más al desplazarte. Las listas de personas muestran retratos y años, y puedes buscar por nombre, apellido de soltera o año.
- **Navegación en teléfono.** La barra inferior reúne «Buscar», «A quién mostrar», el asistente, «Revisión» y «Más». El menú «Más» muestra el estado de guardado y enlaza con «Acerca de Folkbranch».
- Los menús y tarjetas pequeñas no se salen de la pantalla. Al abrir otro menú se cierra el anterior. En pantallas táctiles, desliza las pestañas para llegar a las que quedan fuera del borde.
- **Edición.** El menú de bloque agrupa las acciones sobre párrafos. En un teléfono puedes abrir la lista de páginas, trabajar con páginas anidadas y volver al texto sin perder el sitio.
- «Detalles» reúne fechas, lugares, fuentes y distintas versiones de un mismo hecho. En teléfono o tableta, elige «Editar» para cambiar los «Datos básicos».
- «Historial» indica el campo que cambió y reúne las acciones en un menú por fila. Las notificaciones ocupan menos espacio en pantallas estrechas.
- **Grupos de marcadores.** «Quien une a la familia» y «Pacificador» pasaron a «Vínculo con la familia». «Sacerdote» y «Cambio de fe» pasaron a «Fe y religión». «LGBTQ+» y «Transgénero» pasaron a «Sexualidad y género».
- «Identidad, fe, nombre» ahora se llama «Origen, idioma, nombre». Los marcadores existentes permanecen en sus fichas.

### Corregido

- **Teléfonos y tabletas.** Ya puedes desplazarte hasta el último botón en las pantallas de inicio de sesión, invitación, configuración inicial y grabación de relatos.
- Girar una tableta ya no deja paneles laterales superpuestos. En pantallas estrechas, abrir «Historial», «Revisión» o el asistente cierra los demás paneles.
- Un solo toque abre la ficha de una persona. Deslizar el dedo sobre un retrato ya no muestra sus botones de edición.
- Los nombres largos ya no chocan con las pestañas. En horizontal, la ficha se desplaza completa para que puedas ver el nombre y la pestaña elegida tras una búsqueda.
- El visor de fotos y la ventana de importación de archivos caben en un teléfono en horizontal. Puedes leer un pie de foto largo sin perder el botón «Cerrar».
- El asistente ya no deja un segundo hueco sobre su título. Abrir una ventana desde «Más» ya no deja el menú visible debajo.
- En pantallas pequeñas, la línea de tiempo del mapa deja sitio para la ficha de la persona. Las notificaciones no tapan los controles del mapa.
- **Editor.** El teclado de la tableta ya no oculta la línea que estás escribiendo. La barra del texto seleccionado pasa a una segunda fila para mantener a mano enlaces, fuentes y «Deshacer».
- Los títulos largos de página se ajustan de forma más natural. Los menús largos de páginas hacen scroll y una página renombrada mantiene su nombre nuevo en la lista.
- **Árbol y fotos.** Los retratos y las líneas de conexión aparecen juntos. Mover o hacer zoom justo al abrir un árbol grande ya no deja huecos donde deberían estar los rostros.
- Las líneas siguen visibles al alejar el zoom. La cuadrícula de puntos acompaña al árbol durante el zoom, también en Safari.
- Las sugerencias de parentesco cerca de los bordes del árbol no se salen de la pantalla. Las fechas de los marcadores no se cortan y el botón de cierre queda al alcance.
- Si falta un retrato se muestra una silueta. Un fallo temporal de conexión dispara un nuevo intento de cargar la foto.
- Las fotos en las biografías reservan espacio mientras cargan para que el texto no salte. El visor de fotos mantiene fijos sus controles y ofrece reintentar si la imagen no carga.
- **Carga.** Una descarga fallida deja un botón para reintentar en la ventana afectada. Ya no provoca un aviso falso de actualización ni una demostración en blanco.
- Fotos, relatos e historial distinguen entre carga en curso, lista vacía y error de petición. Una subida lenta de foto ya no avisa demasiado pronto de un fallo al guardar.
- Los resultados de búsqueda indican en tu idioma el campo que coincidió. El historial de importación muestra «1 persona» cuando solo hay una entrada.
- **Deshacer y rehacer.** `Ctrl+Z` o `⌘Z` ahora deshace un cambio cada vez. Pulsarlo justo tras editar ya no salta a un cambio anterior.
- «Deshacer» en una notificación revierte el cambio que indica, aunque hayas hecho otra edición después.
- Los cambios en campos distintos de una ficha tienen pasos de deshacer separados. «Rehacer» puede restaurar en orden varios cambios deshechos.
- Mover una ficha y restablecer posiciones aparecen en «Historial». «Deshacer» devuelve las posiciones al instante.
- **Inicio de sesión.** Vincular Yandex ID vuelve a funcionar cuando lo eliges expresamente en «Mi cuenta».
- **Actualizaciones.** «Ajustes» muestra cómo volver a la versión anterior. Si una actualización no logra arrancar, el instalador imprime el comando de reversión.
- Las instrucciones de actualización distinguen las imágenes de Railway de las compilaciones desde repositorio, ofrecen un comando de PowerShell para Windows y muestran un único comando para Docker Compose.
- El tiempo de descarga ya no cuenta dentro del tiempo límite de reinicio. Instalar una versión más nueva que la anunciada ya no parece una actualización fallida.
- Un aviso de actualización solo enlaza a las notas de versión por HTTPS.

### Compatibilidad

- **GEDCOM API.** `GET /api/v1/gedcom/export` sigue usando 5.5.1 por defecto. Usa `?version=7.0` para pedir GEDCOM 7.0. El nombre de archivo es ahora `family-5.5.1.ged` o `family-7.0.ged` en lugar de `family.ged`. La cabecera `X-Export-Size` indica el tamaño del archivo en bytes.
- **Copias de seguridad del archivo.** Las copias creadas en las versiones 0.6.0 a 1.11.0 se restauran en 1.12.0. Las versiones 1.10.0 y 1.11.0 también pueden abrir copias creadas en 1.12.0.
- **Versiones anteriores.** La versión 1.11.0 no reconoce los 48 marcadores nuevos. Siguen guardados, pero en 1.11.0 no puedes editar la lista de marcadores de una ficha que contenga alguno de ellos.
