# Folkbranch 1.12.0 · 2026-12-24

L’arbre a mà. Fins i tot sense connexió.

### Al mòbil, a la tauleta i a l’ordinador

Toca un retrat per obrir la fitxa. Per moure-la, mantén el dit sobre el retrat fins que la fitxa s’aixequi i arrossega-la. Fes lliscar les pestanyes cap als costats. Les llistes llargues s’obren en un plafó que pots tancar fent-lo lliscar cap avall.

Quan gires la tauleta, els plafons ja no se superposen. El teclat deixa a la vista la línia que escrius. A l’ordinador, selecciona text per donar-li format o obre el menú Més per moure un paràgraf, convertir-lo en títol o afegir-hi una font.

### Sense connexió o amb internet lent

Abans de sortir, obre l’arbre i espera que es preparin els fitxers. Deixa la pestanya oberta. Podràs recórrer l’arbre, fer servir les finestres que ja has obert i desar l’esquema en PDF per imprimir-lo o en PNG per compartir-lo.

Si corregeixes un nom sense connexió, deixa la pestanya oberta fins que torni internet i es desi el canvi. L’aplicació torna a provar de carregar les fotos. Si falten dades en una finestra, pots tornar a carregar-les des d’allà mateix.

Cal connexió per tornar a obrir l’arxiu familiar o recarregar la pàgina. Un cop preparada, la demo es pot tornar a obrir sense connexió al mateix dispositiu. Quan la recarregues, la família torna a l’estat inicial.

### Més novetats de l’arbre i de l’arxiu

- Els familiars apareixen més a prop. Les línies més curtes faciliten seguir una branca i eviten encreuaments en arbres senzills.
- Els noms s’alineen sobre dates compactes. Toca una marca del genograma per veure’n els detalls.
- Els arbres grans carreguen primer els retrats visibles i responen més de pressa en fer zoom.
- «Cerca» mostra primer una pantalla de resultats i en carrega més mentre et desplaces. Les llistes de persones mostren retrats i anys, i pots cercar per nom, cognom de soltera o any.
- «Historial» mostra què ha canviat. Les notificacions més compactes et permeten desfer el canvi que descriuen.
- Tria entre 48 marques noves del genograma, com ara vincles familiars, punts forts i fe.
- Exporta el teu arbre en GEDCOM 7.0 o 5.5.1.
- Amb permisos d’edició, el xat d’IA i MCP ja poden llegir i modificar els camps addicionals dels fets i les fonts. No reben les marques sensibles de les fitxes personals.
- Torna a funcionar vincular Yandex ID a «El meu compte». Gràcies a `dpolyakov`.

### Actualització

- Torna a executar l’instal·lador o executa `docker compose pull && docker compose up -d` a la carpeta de Compose. Conserva el mateix volum de dades.
- En un servei de Railway amb la imatge preparada, fes servir el botó d’actualitzar imatge als ajustos del servei. Si Railway o Render compilen des del teu repositori, actualitza primer la teva còpia.
- L’actualització directa funciona des de les versions 0.1.0 fins a 1.11.0 sense pèrdua de dades. Aquesta versió no afegeix migracions de base de dades.
- Les capes amagades de l’arbre continuen amagades. Si vas amagar «Rols a la família», «Vincle amb la família» també comença amagada. Si vas amagar «Identitat, fe, nom», les capes noves «Fe i religió» i «Sexualitat i gènere» comencen amagades. Les pots tornar a activar a «Capes».
- Revisa la visibilitat de les marques abans de tornar enrere. La versió 1.11.0 pot mostrar als lectors una marca «LGBTQ+» o «Transgènere» que haguessis compartit abans amb ells.

### Seguretat

- **Només per als editors.** Els lectors ja no poden veure les marques «LGBTQ+» ni «Transgènere», encara que un editor hagués triat abans «També els lectors». La mateixa restricció s’aplica a totes les marques de «Sexualitat i gènere», incloses les pròpies, i a la marca «Testimonis de Jehovà».
- El servidor filtra aquestes marques a les vistes de només lectura i rebutja les peticions per compartir-les amb lectors. El propietari ha d’activar a «Ajustos» les marques integrades de sexualitat i gènere abans que els editors les puguin fer servir.
- **Seguretat de dependències.** S’ha actualitzat Vite de 8.3.5 a 8.3.7 per un avís de seguretat. S’ha eliminat l’excepció d’auditoria per a `GHSA-fc5q-39xc-vjpf`. Una auditoria diària de dependències assenyala ara les vulnerabilitats altes i crítiques.

### Afegit

- **48 marques noves porten el total a 128.** Cobreixen fe, sexualitat i gènere, vincles familiars, punts forts personals, salut i herència — per exemple, conservar tradicions familiars, acollir familiars, viure amb diabetis i conservar la llengua materna.
- Tres grups nous organitzen les marques per tema: «Punts forts», «Fe i religió» i «Sexualitat i gènere».
- **L’exportació a GEDCOM 7.0** està disponible juntament amb 5.5.1. Les cites de fonts enllacen amb els seus registres de font, i els noms i les notes conserven els signes `@` literals.
- La pujada de fotos mostra el progrés i un botó «Cancel·la». Pots tancar la fitxa i seguir la pujada en una notificació.
- «Historial» permet comparar els paràgrafs que han canviat en una biografia.

### Canviat

- **Disposició de l’arbre.** Els fills se situen més a prop del centre de la línia dels pares. La disposició manté juntes les branques i redueix els colzes a les línies de connexió. En famílies complexes encara hi pot haver encreuaments.
- Els noms i les dates van en línies separades. Les dates curtes mantenen compactes els rètols, mentre que la fitxa de la persona mostra tots els detalls.
- L’esquema demana junts els retrats visibles, calcula l’ordre de famílies grans en segon pla i dibuixa l’arbre en passos més petits.
- Els retrats es generen en cinc mides, de 32 a 512 píxels. Quan fas zoom endins, la imatge actual es manté al lloc fins que n’hi ha una de més nítida a punt.
- La pantalla de càrrega mostra el pas actual i una barra de progrés. Un cop s’obre l’arbre, l’aplicació carrega la resta de plafons en segon pla.
- «Cerca» mostra primer una pantalla de resultats i en carrega més mentre et desplaces. Les llistes de persones mostren retrats i anys, i pots cercar per nom, cognom de soltera o any.
- **Navegació en telèfon.** La barra inferior reuneix «Cerca», «Qui es mostra», l’assistent, «Revisió» i «Més». El menú «Més» mostra l’estat de desat i enllaça amb «Quant a Folkbranch».
- Els menús i les targetes petites no surten de la pantalla. Obrir un altre menú tanca l’anterior. En pantalles tàctils, llisca les pestanyes per arribar a les que queden fora de la vora.
- **Edició.** El menú de bloc agrupa les accions sobre paràgrafs. En un telèfon pots obrir la llista de pàgines, treballar amb pàgines niuades i tornar al text sense perdre el punt on eres.
- «Informació» agrupa dates, llocs, fonts i versions diferents d’un mateix fet. En telèfon o tauleta, tria «Edita» per canviar les «Dades bàsiques».
- «Historial» indica el camp que ha canviat i posa les accions en un menú a cada fila. Les notificacions ocupen menys espai en pantalles estretes.
- **Grups de marques.** «Qui uneix la família» i «Pacificador» han passat a «Vincle amb la família». «Sacerdot» i «Canvi de fe» han passat a «Fe i religió». «LGBTQ+» i «Transgènere» han passat a «Sexualitat i gènere».
- «Identitat, fe, nom» ara es diu «Origen, llengua, nom». Les marques existents continuen a les seves fitxes.

### Corregit

- **Telèfons i tauletes.** Ja pots desplaçar-te fins a l’últim botó a les pantalles d’inici de sessió, invitació, configuració inicial i gravació de relats.
- Girar una tauleta ja no deixa plafons laterals superposats. En pantalles estretes, obrir «Historial», «Revisió» o l’assistent tanca els altres plafons.
- Un sol toc obre la fitxa d’una persona. Lliscar el dit sobre un retrat ja no fa aparèixer els seus botons d’edició.
- Els noms llargs ja no xoquen amb les pestanyes. En horitzontal, la fitxa es desplaça sencera perquè puguis arribar al nom i a la pestanya seleccionada després d’una cerca.
- El visor de fotos i la finestra d’importació de fitxers caben en un telèfon en horitzontal. Pots llegir un peu de foto llarg sense perdre el botó «Tanca».
- L’assistent ja no deixa un segon espai sobre el títol. Obrir una finestra des de «Més» ja no deixa el menú visible a sota.
- En pantalles petites, la línia de temps del mapa deixa espai per a la fitxa de la persona. Les notificacions no tapen els controls del mapa.
- **Editor.** El teclat de la tauleta ja no amaga la línia que escrius. La barra del text seleccionat passa a una segona fila perquè enllaços, fonts i «Desfés» quedin a l’abast.
- Els títols llargs de pàgina s’ajusten d’una manera més natural. Els menús llargs de pàgines es desplacen i una pàgina canviada de nom manté el nom nou a la llista.
- **Arbre i fotos.** Els retrats i les línies de connexió apareixen junts. Moure o fer zoom tot just obrir un arbre gran ja no deixa buits on hi hauria d’haver rostres.
- Les línies continuen visibles en allunyar el zoom. La quadrícula de punts segueix l’arbre durant el zoom, també a Safari.
- Els suggeriments de parentiu a prop de les vores de l’arbre no surten de la pantalla. Les dates de les marques es mantenen juntes i el botó de tancar queda a l’abast.
- Si falta un retrat s’hi mostra una silueta. Una fallada temporal de connexió activa un nou intent de carregar la foto.
- Les fotos a les biografies reserven espai mentre es carreguen perquè el text no salti. El visor de fotos manté estables els controls i ofereix tornar-ho a provar si la imatge falla.
- **Càrrega.** Una baixada fallida deixa un botó per tornar-ho a provar a la finestra afectada. Ja no provoca un avís fals d’actualització ni una demostració en blanc.
- Fotos, relats i historial distingeixen entre càrrega en curs, llista buida i petició fallida. Una pujada lenta de foto ja no avisa massa aviat que no s’ha pogut desar.
- Els resultats de cerca indiquen en la teva llengua el camp que ha coincidit. L’historial d’importació mostra «1 persona» per a una sola entrada.
- **Desfés i refés.** `Ctrl+Z` o `⌘Z` ara desfà un canvi cada vegada. Prémer-ho tot just després d’editar ja no salta a un canvi anterior.
- «Desfés» en una notificació reverteix el canvi que hi consta, encara que hagis fet una altra edició després.
- Els canvis en camps diferents d’una fitxa tenen passos de desfer separats. «Refés» pot restaurar en ordre diversos canvis desfets.
- Moure una fitxa i restablir posicions apareixen a «Historial». «Desfés» recupera les posicions a l’instant.
- **Inici de sessió.** Vincular Yandex ID torna a funcionar quan ho tries expressament a «El meu compte».
- **Actualitzacions.** «Ajustos» mostra com tornar a la versió anterior. Si una actualització no aconsegueix arrencar, l’instal·lador imprimeix l’ordre de retorn.
- Les instruccions d’actualització distingeixen les imatges de Railway de les compilacions des de repositori, donen una ordre de PowerShell per a Windows i mostren una sola ordre per a Docker Compose.
- El temps de baixada ja no compta dins del límit de temps de reinici. Instal·lar una versió més nova que l’anunciada ja no sembla una actualització fallida.
- Un avís d’actualització només enllaça a les notes de la versió per HTTPS.

### Compatibilitat

- **GEDCOM API.** `GET /api/v1/gedcom/export` continua fent servir 5.5.1 per defecte. Fes servir `?version=7.0` per demanar GEDCOM 7.0. El nom del fitxer és ara `family-5.5.1.ged` o `family-7.0.ged` en lloc de `family.ged`. La capçalera `X-Export-Size` indica la mida del fitxer en bytes.
- **Còpies de seguretat de l’arxiu.** Les còpies creades en les versions 0.6.0 a 1.11.0 es restauren a 1.12.0. Les versions 1.10.0 i 1.11.0 també poden obrir còpies creades a 1.12.0.
- **Versions anteriors.** La versió 1.11.0 no reconeix les 48 marques noves. Continuen desades, però a 1.11.0 no pots editar la llista de marques d’una fitxa que en contingui alguna.
