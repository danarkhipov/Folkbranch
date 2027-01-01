# Folkbranch 1.13.0 · 2027-01-01

Un arxiu familiar més bonic i més segur.

### Còpies diàries a la unitat que triïs

- **Set dates verificades.** El servidor copia tot l’arxiu, fotos incloses, en una unitat o recurs compartit muntat una vegada al dia. Comprova cada còpia abans de conservar-la i guarda les set darreres. Pots restaurar qualsevol data des de la pantalla de configuració inicial o des d’«Ajustos».
- **Les fotos ocupen lloc una sola vegada.** Una foto que no ha canviat es desa una vegada per a les set dates, en qualsevol unitat, també en FAT32 i exFAT, on els fitxers grans es divideixen en parts.
- **Una contrasenya, si vols.** Activa «Xifra amb contrasenya» i una unitat robada no es podrà llegir. Una contrasenya oblidada no es pot recuperar.

### Un arbre que pots modelar i imprimir

- Als arbres grans, les persones es mantenen visibles en apropar i allunyar la imatge. En passar al mapa, s’allibera la memòria de les fitxes ocultes.
- **Tria l’aspecte de l’arbre** i fes servir els nous ajustos per imprimir i desar imatges.
- **Salut familiar al genograma.** Les marques de salut tenen el seu propi grup: 15 d’habituals i 49 més que es troben amb la cerca en qualsevol llengua. Els lectors no les veuen mai. Un fitxer GEDCOM les omet tret que un editor activi «Inclou les dades de salut».

### Pantalles més ordenades

Els retrats de la llista «Relacions» tornen a ser rodons. L’avís sobre una còpia completa ja no se situa sobre els menús i les finestres ni al costat d’un altre avís, i els avisos llargs mostren cinc línies abans de tallar-se. Les opcions com junts, separats, divorciats i viduïtat, i les pestanyes de «Llegenda», es mantenen en una sola línia i es desplacen quan no hi caben. Els peus de foto s’ajusten en lloc de tallar-se i cap paraula es parteix amb guionet. Els menús d’ajustos i de fitxes, els mosaics d’ús, les etiquetes d’«Informació» i la llista de persones d’una foto mostren els noms i les etiquetes sencers en tots els idiomes. Els botons que semblen enllaços només se subratllen quan hi poses el punter a sobre.

Els indicadors del genograma apareixen al costat de la persona corresponent. Els arbres grans es poden desar en PDF en format A3 amb fons de punts.

### Actualització

- Torna a executar l’instal·lador o executa `docker compose pull && docker compose up -d` a la carpeta de Compose. Conserva el mateix volum de dades.
- En un servei de Railway amb la imatge preparada, fes servir el botó d’actualitzar imatge als ajustos del servei. Si Railway o Render compilen des del teu repositori, actualitza primer la teva còpia.
- Pots actualitzar directament des de les versions 0.1.0 fins a 1.12.0.
- Les còpies diàries estan desactivades fins que el propietari les configuri. Defineix `FOLKBRANCH_BACKUP_ROOT` amb una carpeta d’una unitat muntada i tria Ajustos → Dades i còpies de seguretat → Còpia completa diària. Amb Docker, munta una carpeta a part a `/backups`. A Railway cal un segon volum persistent. Consulta [Self-hosting](docs/SELF_HOSTING.md#backups).
- Els fitxers GEDCOM ara ometen les marques de salut. Activa «Inclou les dades de salut» al quadre d’exportació per incloure-les de nou.
- Copia tota la carpeta de dades (base de dades i fotos) abans d’actualitzar.
- Per tornar a 1.12.0, instal·la-la sobre les mateixes dades. Tot es conserva. La versió 1.12.0 no coneix les 48 marques de salut noves: les conserva, però no pot editar la llista de marques d’una fitxa que en tingui alguna, així que treu-les abans si penses tornar enrere. Ignora l’aspecte de l’arbre i la programació de les còpies diàries, i no pot restaurar les còpies diàries. Consulta «Compatibilitat».

### Seguretat

- **Les persones vives continuen amagades.** Un agent d’AI ja no pot marcar una persona com a no viva quan la fitxa no té defunció i el naixement va ser fa menys de 110 anys, cosa que hauria mostrat als lectors el nom i l’any de naixement.
- **Les marques de salut també continuen privades amb l’accés d’agents.** Les dades de l’arbre que rep un token ometen les marques de salut, les sensibles i les només per a editors, com ja feien les eines de l’agent.
- Les peticions d’inici de sessió, de compartició i d’enllaços de relats amb un cos de mida desconeguda o molt gran es rebutgen abans de llegir-se.

### Afegit

- **Còpia completa diària** en una unitat o recurs compartit que muntis, amb set dates verificades, emmagatzematge compartit per als fitxers sense canvis, fitxers dividits en parts d’1 GiB per a FAT32, una contrasenya opcional i un avís a l’aplicació fins que hi hagi una còpia. Consulta [Self-hosting](docs/SELF_HOSTING.md#backups).
- **Restaura des d’una còpia diària.** Tria la carpeta amb data al teu ordinador i una data. Només es pugen els fitxers que aquella data necessita. No cal cap secret del servidor anterior, només la contrasenya si en vas posar una.
- **Marques de salut al genograma.** Un grup «Salut» amb 15 marques habituals i 49 més mitjançant la cerca, que cobreixen cor i vasos sanguinis, pulmons, ossos i articulacions, immunitat i al·lèrgies, ment i desenvolupament, i hàbits. La cerca entén els noms en els deu idiomes de l’aplicació.
- **Inclou les dades de salut** al quadre d’exportació de GEDCOM. Està desactivat per defecte.

### Canviat

- L’aspecte de l’arbre i els nous ajustos d’impressió i d’imatge estan activats per a tothom.
- La pestanya «Genograma» llista les marques per grups.

### Corregit

- **Les fotos ja no s’esborren en arrencar** quan la base de dades és buida o més antiga que els fitxers de fotos que té al costat, per exemple després de tornar a posar un `family.db` antic. Els fitxers als quals no apunta cap registre es mouen a `media-orphans` a la carpeta de dades, l’aplicació no els esborra mai i tornen sols quan s’usa una base de dades que els coneix.
- Els retrats de la llista «Relacions» tornen a ser rodons.
- Els avisos ja no tapen menús ni finestres. Un avís llarg mostra cinc línies.
- Les paraules ja no es tallen ni es parteixen amb guionet als peus de foto, menús, mosaics d’ús, etiquetes d’«Informació» i la llista de persones d’una foto. Un nom llarg acaba en punts suspensius on la columna és estreta, i el nom complet es veu al títol.
- Les files d’opcions i les pestanyes de «Llegenda» es mantenen en una sola línia.
- En un telèfon, l’indicador «s’està editant» queda al final de la fila de pàgines en lloc de sobre el seu darrer botó.
- L’anell de focus del teclat a la barra d’eines de l’arbre es manté dins de la barra.
- Els enllaços que semblen botons només se subratllen sota el punter.
- Els plafons laterals ja no són transparents. Els passos de configuració responen a un clic, i la pàgina «no trobat» s’assembla a les altres pàgines d’enllaç.
- «Amaga als lectors» ara diu a qui afecta: només els editors veuen la persona, i els qui tenen un enllaç de només lectura no.

### Compatibilitat

- Abans d’afegir la taula `assistant_chats` per a les converses amb l’assistent, Folkbranch copia la base de dades a `backups/before-migration`. Abans d’actualitzar, desa a part tota la carpeta de dades amb les fotos.
- **Versions anteriors.** 1.12.0 obre una carpeta de dades que hagi fet servir 1.13.0 i continua funcionant. No reconeix les 48 marques de salut noves: continuen desades (el seu historial les mostra com a «?»), però a 1.12.0 no pots editar la llista de marques d’una fitxa que en contingui alguna. Treu-les abans a 1.13.0 si vols tornar enrere. L’aspecte de l’arbre triat a 1.13.0 continua desat i 1.12.0 l’ignora. Les còpies completes programades s’aturen, i el seu fitxer d’ajustos `full-backup.json` queda intacte a la carpeta de dades.
- **Còpies de l’arxiu.** Una còpia baixada des d’«Ajustos» a 1.13.0 es restaura a 1.12.0, i les còpies fetes amb 0.6.0 fins a 1.12.0 es restauren a 1.13.0. Les carpetes de la còpia completa diària només es poden restaurar amb 1.13.0 i posteriors.
- **GEDCOM.** La mateixa família ara s’exporta sense marques de salut per defecte; abans, 1.12.0 les incloïa.
- **Fotos.** 1.12.0 i les versions anteriors esborren en arrencar els fitxers de fotos dels quals la base de dades no té cap registre (per exemple, després de tornar a posar un `family.db` antic). 1.13.0 els aparta en lloc d’esborrar-los.
