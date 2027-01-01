# Folkbranch 1.13.0 · 2027-01-01

Un archivo familiar más bonito y más seguro.

### Copias diarias en la unidad que elijas

- **Siete fechas verificadas.** El servidor copia todo el archivo, fotos incluidas, en una unidad o recurso compartido montado una vez al día. Comprueba cada copia antes de conservarla y guarda las últimas siete. Puedes restaurar cualquier fecha desde la pantalla de configuración inicial o desde «Ajustes».
- **Las fotos ocupan sitio una sola vez.** Una foto que no ha cambiado se guarda una vez para las siete fechas, en cualquier unidad, incluidas FAT32 y exFAT, donde los archivos grandes se dividen en partes.
- **Una contraseña, si quieres.** Activa «Cifrar con contraseña» y una unidad robada no se podrá leer. Una contraseña olvidada no se puede recuperar.

### Un árbol que puedes moldear e imprimir

- En árboles grandes, las personas siguen a la vista al acercar y alejar la imagen. Al ir al mapa se libera la memoria de las fichas ocultas.
- **Elige el aspecto del árbol** y usa los nuevos ajustes para imprimir y guardar imágenes.
- **Salud familiar en el genograma.** Los marcadores de salud tienen su propio grupo: 15 habituales y 49 más que se encuentran con la búsqueda en cualquier idioma. Los lectores nunca los ven. Un archivo GEDCOM los omite salvo que un editor active «Incluir datos de salud».

### Pantallas más ordenadas

Los retratos de la lista «Relaciones» vuelven a ser redondos. El aviso sobre una copia completa ya no se coloca sobre menús y ventanas ni junto a otro aviso, y los avisos largos muestran cinco líneas antes de cortarse. Las opciones como juntos, separados, divorciados y viudez, y las pestañas de «Leyenda», se mantienen en una sola línea y se desplazan cuando no caben. Los pies de foto se ajustan en lugar de cortarse y ninguna palabra se divide con guion. Los menús de ajustes y de fichas, los mosaicos de uso, las etiquetas de «Detalles» y la lista de personas de una foto muestran los nombres y las etiquetas completos en todos los idiomas. Los botones que parecen enlaces solo se subrayan cuando pasas el puntero por encima.

Las indicaciones del genograma aparecen junto a la persona correspondiente. Los árboles grandes se pueden guardar en PDF en formato A3 con fondo de puntos.

### Actualización

- Vuelve a ejecutar el instalador o ejecuta `docker compose pull && docker compose up -d` en tu carpeta de Compose. Conserva el mismo volumen de datos.
- En un servicio de Railway con la imagen lista para usar, pulsa el botón de actualizar imagen en los ajustes del servicio. Si Railway o Render compilan desde tu repositorio, actualiza primero tu copia.
- Puedes actualizar directamente desde las versiones 0.1.0 hasta 1.12.0.
- Las copias diarias están desactivadas hasta que el propietario las configure. Define `FOLKBRANCH_BACKUP_ROOT` con una carpeta de una unidad montada y elige Ajustes → Datos y copias de seguridad → Copia completa diaria. Con Docker, monta una carpeta aparte en `/backups`. En Railway hace falta un segundo volumen persistente. Consulta [Self-hosting](docs/SELF_HOSTING.md#backups).
- Los archivos GEDCOM ahora omiten los marcadores de salud. Activa «Incluir datos de salud» en el cuadro de exportación para incluirlos de nuevo.
- Copia toda la carpeta de datos (base de datos y fotos) antes de actualizar.
- Para volver a 1.12.0, instálala sobre los mismos datos. Todo se conserva. La versión 1.12.0 no conoce los 48 marcadores de salud nuevos: los conserva, pero no puede editar la lista de marcadores de una ficha que tenga alguno, así que quítalos antes si piensas volver. Ignora el aspecto del árbol y el calendario de copias diarias, y no puede restaurar las copias diarias. Consulta «Compatibilidad».

### Seguridad

- **Las personas vivas siguen ocultas.** Un agente de AI ya no puede marcar a una persona como fallecida cuando la ficha no tiene fallecimiento y el nacimiento fue hace menos de 110 años, lo que habría mostrado a los lectores el nombre y el año de nacimiento.
- **Los marcadores de salud también siguen privados con el acceso de agentes.** Los datos del árbol que recibe un token omiten los marcadores de salud, los sensibles y los solo para editores, como ya hacían las herramientas del agente.
- Las peticiones de inicio de sesión, de compartir y de enlaces de relatos con un cuerpo de tamaño desconocido o muy grande se rechazan antes de leerse.

### Añadido

- **Copia completa diaria** en una unidad o recurso compartido que montes, con siete fechas verificadas, almacenamiento compartido para los archivos sin cambios, archivos divididos en partes de 1 GiB para FAT32, una contraseña opcional y un aviso en la aplicación hasta que exista una copia. Consulta [Self-hosting](docs/SELF_HOSTING.md#backups).
- **Restaurar desde una copia diaria.** Elige la carpeta con fecha en tu ordenador y una fecha. Solo se suben los archivos que esa fecha necesita. No hace falta ningún secreto del servidor anterior, solo la contraseña si pusiste una.
- **Marcadores de salud en el genograma.** Un grupo «Salud» con 15 marcadores habituales y 49 más mediante la búsqueda, que cubren corazón y vasos sanguíneos, pulmones, huesos y articulaciones, inmunidad y alergias, mente y desarrollo, y hábitos. La búsqueda entiende los nombres en los diez idiomas de la aplicación.
- **Incluir datos de salud** en el cuadro de exportación de GEDCOM. Está desactivado por defecto.

### Cambiado

- El aspecto del árbol y los nuevos ajustes de impresión e imagen están activados para todos.
- La pestaña «Genograma» lista los marcadores por grupos.

### Corregido

- **Las fotos ya no se borran al arrancar** cuando la base de datos está vacía o es más antigua que los archivos de fotos que tiene al lado, por ejemplo tras volver a poner un `family.db` antiguo. Los archivos a los que no apunta ningún registro se mueven a `media-orphans` en la carpeta de datos, la aplicación nunca los borra y vuelven solos cuando se usa una base de datos que los conoce.
- Los retratos de la lista «Relaciones» vuelven a ser redondos.
- Los avisos ya no tapan menús ni ventanas. Un aviso largo muestra cinco líneas.
- Las palabras ya no se cortan ni se dividen con guion en pies de foto, menús, mosaicos de uso, etiquetas de «Detalles» y la lista de personas de una foto. Un nombre largo termina en puntos suspensivos donde la columna es estrecha, y el nombre completo aparece en el título.
- Las filas de opciones y las pestañas de «Leyenda» se mantienen en una sola línea.
- En un teléfono, el indicador «editando ahora» queda al final de la fila de páginas en lugar de sobre su último botón.
- El anillo de foco del teclado en la barra de herramientas del árbol se queda dentro de la barra.
- Los enlaces que parecen botones solo se subrayan bajo el puntero.
- Los paneles laterales ya no son transparentes. Los pasos de configuración responden a un clic, y la página «no encontrado» se parece a las demás páginas de enlace.
- «Ocultar a los lectores» ahora dice a quién afecta: solo los editores ven a la persona, y quienes tienen un enlace de solo lectura no.

### Compatibilidad

- Antes de añadir la tabla `assistant_chats` para las conversaciones con el asistente, Folkbranch copia la base de datos en `backups/before-migration`. Antes de actualizar, guarda aparte toda la carpeta de datos con las fotos.
- **Versiones anteriores.** 1.12.0 abre una carpeta de datos que haya usado 1.13.0 y sigue funcionando. No reconoce los 48 marcadores de salud nuevos: siguen guardados (su historial los muestra como «?»), pero en 1.12.0 no puedes editar la lista de marcadores de una ficha que contenga alguno. Quítalos antes en 1.13.0 si quieres volver. El aspecto del árbol elegido en 1.13.0 sigue guardado y 1.12.0 lo ignora. Las copias completas programadas se detienen, y su archivo de ajustes `full-backup.json` queda intacto en la carpeta de datos.
- **Copias del archivo.** Una copia descargada desde «Ajustes» en 1.13.0 se restaura en 1.12.0, y las copias hechas con 0.6.0 hasta 1.12.0 se restauran en 1.13.0. Las carpetas de la copia completa diaria solo pueden restaurarse con 1.13.0 y posteriores.
- **GEDCOM.** La misma familia ahora se exporta sin marcadores de salud por defecto; antes, 1.12.0 los incluía.
- **Fotos.** 1.12.0 y las versiones anteriores borran al arrancar los archivos de fotos de los que la base de datos no tiene registro (por ejemplo, tras volver a poner un `family.db` antiguo). 1.13.0 los aparta en su lugar.
