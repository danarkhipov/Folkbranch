<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="Logotip de Folkbranch" width="96" height="96">
  </picture>
</p>

# Folkbranch: programari gratuït d'arbre genealògic al teu propi servidor

Les fonts oficials són [github.com/danarkhipov/folkbranch](https://github.com/danarkhipov/folkbranch) i [folkbranch.com](https://folkbranch.com/). Els repositoris amb el mateix nom d’altres comptes són còpies. Comprova l’etiqueta a [Releases](https://github.com/danarkhipov/folkbranch/releases) i compara el SHA-256 del fitxer amb el que consta al fitxer `.sha256` adjunt.

*Aquesta és una traducció del README en anglès. Si hi ha alguna diferència, preval el que diu l'original en anglès ([README.md](README.md)).*

**Construeix el teu arbre genealògic, guarda les fotos antigues i conserva els relats en veu dels teus familiars, en un arxiu privat que controla la teva família.**

Convida els teus familiars amb un enllaç. Ells miren l'arbre des del mòbil i envien un relat amb un sol botó, sense instal·lar res. Folkbranch és gratuït, de codi obert i funciona al teu propi ordinador o servidor.

<div align="center">

[Lloc web](https://folkbranch.com/ca/) · [Comença](#install) · [Mira el recorregut](docs/images/demo.webp) · [Versions](https://github.com/danarkhipov/folkbranch/releases/latest)

Idiomes del README: [English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Deutsch](README.de.md) · [Español](README.es.md) · **Català** · [Polski](README.pl.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Français](README.fr.md) · [Ajuda a traduir](docs/TRANSLATING.md)

</div>

![L'arbre genealògic de Folkbranch: els familiars apareixen anomenats des d'una persona, amb marques de genograma al costat dels retrats i línies de relació entre les persones, i la fitxa de la persona oberta a la pestanya Biografia](docs/images/hero-ca.png)

[![CI](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml/badge.svg)](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/danarkhipov/folkbranch)](https://github.com/danarkhipov/folkbranch/releases) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

| Construeix l'arbre | Recull els relats | Conserva la teva història |
|:--|:--|:--|
| Generacions, parentius i retrats, amb marques de genograma i línies de relació, i els llocs on van viure els teus familiars, en una sola pantalla o en un mapa any per any. | Envia a un familiar un enllaç amb les teves preguntes. Prem Enregistra i tu revises el relat abans que entri a l'arxiu. | Biografies, documents escanejats, fonts i fotos en un únic fitxer SQLite i una carpeta que són teus, amb un historial de canvis. |

**Vés a:** [Instal·lació](#install) · [Funcions](#features) · [Comparativa](#how-it-compares) · [El que no fa](#what-it-does-not-do) · [Agents d'AI](#ai-agents) · [Preguntes freqüents](#faq)

<a id="install"></a>
## Instal·lació

Una persona de la família guarda l'arxiu i l'instal·la. Els altres només obren un enllaç al navegador. Durant la configuració pots carregar una família fictícia per explorar.

### 1. Una ordre en un Mac o un ordinador amb Linux

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh
```

No calen ni Docker ni Node: porta el seu. Et mostra un enllaç; obre'l, posa nom a la teva família i, si vols fer-hi un cop d'ull abans, carrega la família de demostració inventada.

Prefereixes llegir abans l'script? [`install.sh`](install.sh) és un sol script de shell corrent, i a les [versions](https://github.com/danarkhipov/folkbranch/releases/latest) hi ha els arxius i les seves sumes de verificació.

### 2. Una ordre en un servidor Linux, perquè els teus familiars hi puguin accedir

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sudo sh -s -- --server
```

L'instal·lador natiu per a servidor requereix systemd i els ports 80 i 443 accessibles. HTTPS es configura sol i l'aplicació s'inicia amb el servidor. Afegeix `--domain family.example.com` per fer servir el teu propi domini. Provat en contenidors amb 512 MB de memòria, reinici inclòs, a Ubuntu, Debian, AlmaLinux, Rocky, Fedora i Amazon Linux.

### 3. O demana a la teva AI que l'instal·li (Claude Code, Codex, Cursor)

Enganxa aquesta línia al teu agent:

```text
Instal·la Folkbranch https://github.com/danarkhipov/folkbranch/blob/main/skills/folkbranch/SKILL.md
```

Llegeix la guia d'instal·lació oberta d'aquest repositori, et pregunta si vols instal·lar-lo en aquest ordinador o en un servidor, l'instal·la, obre l'arxiu i es connecta per si mateix. S'atura abans de qualsevol pas que requereixi la teva contrasenya o diners.

A **Claude Code** també pots afegir el plugin i després demanar *"Instal·la Folkbranch"*:

```text
/plugin marketplace add danarkhipov/folkbranch
/plugin install folkbranch@folkbranch
```

<details>
<summary>Altres maneres: Docker, Windows, Railway i altres allotjaments</summary>

- Amb Docker en un servidor: `curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh -s -- --domain family.example.com` executa la imatge amb HTTPS automàtic.
- Windows: amb cada versió es compilen i s'executen en un servidor de compilació Windows un arxiu i un instal·lador, `install.ps1`, però encara ningú no els ha provat en un ordinador Windows real. Docker és la via segura allà.
- Railway, Render, Fly.io i altres allotjaments, una pàgina per a cadascun: [desplegament](docs/DEPLOY.md).

</details>

Còpies de seguretat, actualitzacions i servidors: la [guia d'autoallotjament](docs/SELF_HOSTING.md). Necessita poca memòria: uns 70 MB en la nostra prova petita i prop de 130 MB amb 1.000 persones i 20 lectors alhora.

![Arbre familiar, biografia, marques i línia de relació al genograma, mapa amb línia de temps i previsualització de la impressió](docs/images/demo.webp)

## Una mirada a l'interior

| La família en un mapa | Un familiar al mòbil, a qui es demana un relat |
|:--|:--|
| ![La família en un mapa en un moment concret: les persones situades on vivien, amb una línia de temps a sota](docs/images/map-en.png) | <img src="docs/images/story-phone-en.png" alt="Un mòbil que mostra un enllaç obert per un familiar: una pregunta i un gran botó Comença a enregistrar" width="260"> |
| Prem Reprodueix i les persones es mouen entre els llocs de la seva vida. Totes les persones d'aquestes imatges són inventades. | Sense compte i sense aplicació: una pregunta, un botó, i el relat espera la teva revisió. |


## Per què la trien les famílies

- **Els familiars s'hi afegeixen amb un enllaç.** Sense contrasenyes per recordar. Veuen l'arbre amb els noms des d'on són ells: «el teu avi», «la teva tia». Després inicien sessió amb Google, codi per correu, Telegram, Yandex ID o VK ID, el que tu activis.
- **Una àvia pot explicar un relat amb un sol botó.** Envia-li un enllaç: sense compte, un botó gran, i la seva veu espera la teva revisió abans d'entrar a l'arxiu.
- **Els familiars reben una còpia que no necessita res.** Un únic fitxer amb l'arbre, les fitxes i les fotos s'obre en qualsevol navegador, sense servidor i sense internet, i les persones vives queden amagades.
- **Les persones vives continuen sent privades.** Els lectors, els convidats i els agents de només lectura no reben els familiars vius, ni ningú ni cap relat que decideixis mantenir privat. Ho filtra el servidor, no la pàgina; el que algú ha escrit en una pàgina o en un peu de foto es mostra tal com està escrit.
- **Marca el que porta una família, com fa un genograma.** Marques a les persones i línies que mostren com s'avenen dues persones, amb les seves pròpies regles de privadesa i una sola llegenda que les explica.
- **Escriu una pàgina amb altres.** Dues o més persones poden escriure a la mateixa pàgina i veure els cursors de les altres, i res del que s'ha escrit es perd si es cau la xarxa.
- Obre **Historial de canvis** a la fitxa per veure qui ha canviat una data. Si hi apareix **Desfés**, pots recuperar la dada anterior. Cada versió conserva la font.

<a id="features"></a>
## Funcions

- **Arbre genealògic.** Tria una persona per veure quin parentiu té amb les altres. Mostra només els avantpassats o els descendents, obre el ventall o segueix el camí entre dues persones. Desa la vista per tornar-hi.
- **Impressió.** Desa l’arbre com a imatge o PDF. Un cop carregades les eines d’impressió, ho pots fer sense connexió.
- **Dates i llocs.** Afegeix aniversaris al calendari del mòbil. Segueix al mapa una persona o diverses generacions any rere any. Si cerques Tsaritsyn, trobaràs Volgograd.
- **Genograma.** Afegeix símbols al costat dels retrats i línies per indicar vincles estrets o conflictes. La llegenda explica l’arbre i el mapa. Els lectors no veuen les marques privades.
- **Biografia.** Dedica pàgines als estudis, la feina i la família. Insereix fotos i fes servir `@` per enllaçar familiars i pàgines. Els canvis se sincronitzen quan recuperes la connexió.
- **Esdeveniments i fonts.** Anota els testimonis d’un casament o els padrins d’una criatura. Conserva dates diferents amb les seves fonts. Imprimeix la fitxa o desa-la en PDF.
- **El teu arxiu.** Tu conserves les dades i les fotos. El servidor fa una còpia diària de la base de dades. A la configuració pots baixar una còpia completa amb les fotos. Només amb el permís del propietari s’envia un [resum diari d’ús](docs/PRIVACY.md), sense noms, llocs ni contingut de l’arxiu.
- **Importació i exportació.** Revisa les dades de [Gramps o webtrees](docs/MOVING.md), GEDCOM, Excel, CSV, JSON o text net abans d’importar-les. Combina registres amb fitxes existents o substitueix l’arbre. Exporta en GEDCOM 5.5.1.
- **En aquest dispositiu, si ho vols.** Els rostres de les fotos es troben i es reconeixen a partir dels que ja has etiquetat. Un nom apareix només quan tu el confirmes. La veu es converteix en text per als relats i per parlar amb l'assistent, amb GigaAM per al rus o amb Whisper. El propietari pot connectar un servei de veu perquè els editors triïn dictar-hi. L'àudio s'envia al proveïdor triat, i s'apliquen les seves polítiques de conservació de dades. El reconeixement facial i la transcripció es poden executar en local. Si un editor tria un servei al núvol configurat, les fotos o l'àudio s'envien a aquest proveïdor. Consulta [AI i formats](docs/AI_AND_FORMATS.md).

<details>
<summary>Totes les funcions</summary>

**L'arbre**
- Totes les generacions en una pantalla, amb cada familiar anomenat des de la persona que obres.
- Afegeix un familiar des de qualsevol costat d'una fitxa, o arrossega una línia entre dues persones. Arrossega qualsevol dels extrems d'una línia per moure-la, o arrossega la nansa d'un fill fins a un progenitor, o fins al punt entre dos progenitors, per canviar de qui és fill.
- Unions i fills dibuixats com en un genograma: les parelles no casades amb línia discontínua, un divorci amb dues barres, una separació amb una, i els fills adoptats, acollits i d'una altra relació, cadascun amb el seu propi estil, amb una llegenda a l'arbre.
- Marques de genograma a les persones, d'un catàleg de 176 o pròpies amb qualsevol icona, color o imatge, cadascuna amb anys, una nota i una font, i línies de relació entre dues persones (40 tipus: estreta, trencada, de conflicte, de cura i més). Traça una línia mantenint premuda Alt i arrossegant entre dues persones. Les delicades, entre elles la salut familiar, queden amagades als lectors i fora dels fitxers GEDCOM tret que un editor les inclogui, i una sola llegenda explica l'arbre i el mapa.
- Capes de l'arbre: activa i desactiva les marques, les línies, la llegenda, les fotos, els anys i els noms de parentiu. La impressió i la imatge porten les marques, les línies i la llegenda, i poden portar una petita clau emmarcada.
- Mira com es relacionen dues persones i el camí que les uneix.
- Un ventall d'avantpassats per a qualsevol: tota la línia en una sola imatge.
- Llocs amb allò de què formaven part, els seus noms antics i un punt al mapa, de manera que cercar el nom històric d'un lloc troba les persones associades amb el seu nom posterior.
- La família en un mapa, any per any: prem Reprodueix i les persones es mouen entre els llocs de la seva vida; segueix el recorregut complet d'una persona, o la línia des d'un avantpassat fins a tu. El mapa ve inclòs a l'aplicació, així que no demana res a un altre servidor.
- Una crònica afegeix entrades datades al costat del mapa de la família. Les entrades poden incloure llocs, rutes i regions que canvien.
- Dates i xifres: aniversaris de naixement i de casament dels dos mesos següents, la família en números i un fitxer per al calendari del mòbil.
- Desa vistes d'una branca. Imprimeix l'arbre en PDF en un sol full o repartit en diversos.
- Clic dret a l'arbre: sobre una persona, per obrir-la, afegir un progenitor, una parella o un fill, o eliminar-la; sobre un espai buit, per afegir-hi algú o carregar un fitxer. Posa el cursor sobre una persona i tota la seva línia s'il·lumina.

**Una pàgina per a cada familiar**
- Un quadern: una pàgina principal per persona amb les altres pàgines a dins, una ruta de navegació sobre una pàgina niada, `@` per a persones i pàgines, i marques (sense verificar, font) al menú d'un paràgraf.
- Un editor de blocs amb títols, fotos dins del text i enllaços a altres familiars, pàgines ordenades en un arbre que pots arrossegar, un índex de continguts i un índex de totes les pàgines.
- Edita una pàgina amb altres i continua treballant sense connexió: dues o més persones escriuen a la mateixa pàgina, res del que s'ha escrit es perd si es cau la xarxa, i es desa sola quan la xarxa torna.
- Un desat de confiança: un indicador a la barra principal, una llista de Recuperació als Ajustos, i una pàgina que es deixa oberta mentre el servidor s'actualitza conserva tot el que s'ha escrit.
- Una vida en ordre, llegida de la fitxa: naixement, matrimoni, fills, fets i defunció, i els seus llocs en un mapa.
- Versions discrepants d'una data o un lloc, cadascuna amb la seva font, de manera que res no se sobreescriu.
- Fets amb camps propis (una unitat i un rang per al servei militar) i les persones presents en un esdeveniment amb el seu paper: padrins, testimonis, un sacerdot.
- Fonts amb el número de registre, la data del document, una transcripció i l'arxiu que el conserva.
- Etiqueta persones a les fotos, enregistra relats en veu o escriu el que algú t'ha explicat.
- Imprimeix una persona o desa-la en PDF: vida, família, fets, biografia, relats i fonts en una o dues pàgines.
- Cerca i fusiona fitxes duplicades, amb opció de desfer.

**Per a tota la família**
- Demana un relat amb fins a cinc preguntes, des de la fitxa de la persona de qui tracta. El familiar en tria una, respon i passa a la següent, i l'enregistrament espera a la fitxa que l'acceptis.
- Rols de propietari, editor i lector. Els lectors suggereixen correccions perquè tu les acceptis.
- L'assistent es desplaça al costat de l'arbre i es pot desactivar per a cada persona.
- Inicia sessió amb Google, codi per correu, Telegram, Yandex ID o VK ID; cadascun s'activa als ajustos amb els seus passos a la pantalla. Consulta les [maneres d'iniciar sessió](docs/SIGN_IN.md).
- Mantén fora de l'abast dels lectors una persona traspassada o un relat concret. Les adreces i els telèfons de les persones vives són només per als editors.
- Un enllaç de només lectura, amb contrasenya opcional i data de caducitat.
- Funciona al navegador, al mòbil o a l'ordinador. La interfície està disponible en anglès, castellà, català i rus, i en portuguès del Brasil, francès, alemany, italià, ucraïnès i polonès en versió beta. En els idiomes beta, les etiquetes de parentiu apareixen de moment en anglès. [Ajuda a revisar una traducció](docs/TRANSLATING.md). Una guia breu presenta l'aplicació a la primera visita.

**Les teves dades continuen sent teves**
- Un fitxer SQLite i una carpeta de fotos al teu servidor. Sense telemetria, i tancat als cercadors. L'única crida que el servidor fa per si mateix pregunta a GitHub si hi ha una versió nova, quan el propietari obre l'aplicació (com a molt cada 12 hores, o cada hora mentre no hi hagi resposta) i sense res sobre el teu arxiu; `FOLKBRANCH_UPDATE_CHECK=off` l'atura.
- Importa GEDCOM 5.5.1 i 7.0, fitxers de Gramps (.gramps i Gramps XML), Excel, CSV, JSON i text sense format: afegeix a la família, fusiona amb les persones que ja hi són o reemplaça-ho tot, i porta les fotos juntament amb el fitxer. Exporta GEDCOM o una còpia completa de l'arxiu. [Passar des de Gramps o webtrees](docs/MOVING.md) està comprovat amb els seus propis tipus de fitxer.
- El servidor copia la base de dades cada dia per si sol, i els ajustos indiquen quan ho va fer per última vegada.
- Incorpora un cas de recerca des de la [habilitat de parentiu de l'ex-URSS](https://github.com/DenisSergeevitch/ex-ussr-kinship-research): el que es va provar passa a l'arbre, la resta queda com a nota.

**En aquest dispositiu, si ho vols**
- Els rostres de les fotos es troben i es reconeixen a partir dels que ja has etiquetat. Un nom apareix només quan tu el confirmes.
- La veu es converteix en text per als relats i per parlar amb l'assistent, amb GigaAM per al rus o amb Whisper.
- El propietari pot connectar un servei de veu perquè els editors triïn dictar-hi. L'àudio s'envia al proveïdor triat, i s'apliquen les seves polítiques de conservació de dades.
- El reconeixement facial i la transcripció es poden executar en local. Si un editor tria un servei al núvol configurat, les fotos o l'àudio s'envien a aquest proveïdor. Consulta [AI i formats](docs/AI_AND_FORMATS.md).

![Tot l'arbre de la família en una pantalla, amb marques de genograma al costat dels retrats, línies de relació entre les persones i la llegenda oberta](docs/images/chart-en.png)

</details>

<a id="how-it-compares"></a>
## Comparativa

Folkbranch és per a una família que guarda la seva història junta en un servidor propi. [Gramps Web](https://www.grampsweb.org/) i [webtrees](https://webtrees.net/) són projectes de codi obert madurs, amb més eines per investigar. MyHeritage, Ancestry i FamilySearch són serveis als quals s'acut per les seves col·leccions de registres, i es comparen [més avall](#and-the-big-services).

| | Folkbranch | Gramps Web | webtrees |
|---|---|---|---|
| **Posar-lo en marxa** | | | |
| Què requereix | Una ordre en Mac o Linux, sense Docker. Un procés amb SQLite, uns 70 MB de memòria¹ | Docker Compose: l'aplicació, Celery i Valkey, o allotjament de pagament de Grampshub (des de 4 € al mes) | PHP i un servidor web, amb SQLite o una altra base de dades |
| **La família** | | | |
| Els familiars s'hi afegeixen | ✓ Amb un enllaç, sense contrasenya ni correu. Després Google, codi per correu, Telegram, Yandex ID o VK ID, el que activis | Una contrasenya, o un servei d'accés que configuris | Un nom d'usuari i una contrasenya |
| Llegir sense compte | ✓ Un enllaç, amb contrasenya i caducitat si vols | ✗ Cada lector inicia sessió | ✓ Pàgines públiques, obertes a tothom |
| Un familiar explica un relat | ✓ Un enllaç amb les teves preguntes, un botó per parlar, sense compte. Tu el revises abans | Pujar un enregistrament fet en un altre lloc | Pujar un enregistrament fet en un altre lloc |
| Una pàgina per a cada persona | ✓ Editor de blocs, fotos al text, enllaços a familiars | ✓ Notes amb format i imatges, i un blog | Notes i un bloc HTML |
| Les edicions suggerides esperen revisió | ✓ De lectors i agents | ✗ Els col·laboradors afegeixen directament | ✓ Edicions moderades, configurades per usuari |
| Historial i desfer | ✓ Es reverteix des de la fitxa, si no s'ha editat després | ✓ Canvis comparats i desfets | En part: historial, i les edicions pendents es poden rebutjar |
| Les persones vives, en privat | ✓ Al servidor, juntament amb qui o el que tu decideixis | ✓ Marques de privadesa als registres | ✓ Regles de privadesa, per persona i per parentiu |
| Una còpia que no necessita res | ✓ Un fitxer HTML amb l'arbre, les fitxes i les fotos, sense les persones vives | Informes en PDF i HTML | Informes en PDF i HTML |
| **AI, en les teves condicions** | | | |
| Agents d'AI per MCP | ✓ Integrat. Les edicions esperen revisió per defecte; els propietaris poden donar accés d'escriptura directa | Un servidor de tercers, llegeix i escriu | Un mòdul de tercers, les escriptures són moderades |
| Un assistent a l'aplicació | ✓ Llegeix i edita després de la teva confirmació. La teva clau o un model local | ✓ Respon preguntes i proposa edicions que apliques amb un clic quan l'administrador ho activa. La teva clau o un model local | ✗ |
| Rostres a les fotos | ✓ Trobats i reconeguts en local o amb un servei al núvol configurat. Tu confirmes cada nom | ✓ Trobats al servidor, anomenats a mà | Etiquetats a mà, amb un mòdul |
| Veu a text | ✓ Al teu dispositiu: GigaAM per al rus, Whisper per a altres idiomes, o un servei de veu de pagament | ✗ | ✗ |
| **On ells arriben més lluny** | | | |
| Gràfics | Tota la família en una pantalla, o els avantpassats o descendents d'una persona. Ventall d'avantpassats, camí de parentiu, PDF | ✓ Avantpassats, descendents, rellotge de sorra, ventall, parentius | ✓ Ventall, rellotge de sorra, parentius i més |
| Informes i llibres | L'arbre i la pàgina d'una persona en PDF. L'assistent redacta un esborrany de la vida a partir de les fonts, perquè el revisis | ✓ Molts informes | ✓ Molts informes |
| Mapes i línies de temps | ✓ La família en un mapa a través dels anys, amb les persones movent-se entre els llocs de la seva vida, i els llocs de cada vida en ordre. Aquest mapa ve inclòs a l'aplicació; el mapa de Llocs es mostra quan aquest dispositiu permet OpenStreetMap | ✓ Mapes i línies de temps | ✓ Mapes i línies de temps |
| Lectura de documents | ✓ L'assistent llegeix escanejats, també manuscrits, i proposa el que mostren amb el document com a font. Necessita un model que vegi imatges | ✓ Text d'escanejats (OCR) al servidor. L'assistent també pot llegir una captura d'una font i proposar registres, quan l'administrador activa un model que vegi imatges | ✗ |
| ADN | ✗ | ✓ Coincidències, explorador de cromosomes, ADN-Y | Només guarda notes d'ADN |

Comprovat el 6 de desembre de 2026 amb el codi i la documentació oficial: Gramps Web 26.11.3 amb la seva API 3.26, i webtrees 2.2.6. Els servidors i mòduls de tercers s'indiquen com a tals. «—» vol dir que no ho hem comprovat, no que hi falti. La documentació de cada projecte és la referència.

¹ Mesura pròpia, amb un límit de 256 MB, 8 pujades, 40 visites a pàgines i una importació. No hem mesurat els altres amb la mateixa càrrega, així que no donem xifres per a ells.

**Tria Gramps Web** si fas servir Gramps Desktop, necessites ADN o molts tipus d'informes, o vols que algú t'ho allotgi (Grampshub, un servei de pagament a part).
**Tria webtrees** si publiques la teva recerca per a altres, necessites regles d'accés detallades, diversos arbres, mòduls o molts idiomes.
**Tria Folkbranch** si l'arxiu és per a la família: funcionant en una màquina petita amb una sola ordre, familiars que s'hi afegeixen des del mòbil sense contrasenyes, i edicions d'agents revisades per defecte.

<a id="and-the-big-services"></a>
### I els grans serveis

MyHeritage, Ancestry i FamilySearch guarden milers de milions de registres, proves d'ADN i arbres d'altres persones. Folkbranch no té res d'això. Però també fan per les famílies més del que sovint es pensa:

- **Sense compte.** *Ask someone for info* d'Ancestry permet que qualsevol enviï dades o fotos amb un enllaç, perquè el propietari les accepti. Un lloc familiar de MyHeritage pot ser públic per als convidats, amb les persones vives amagades.
- **Veu.** MyStories de MyHeritage enregistra al navegador i escriu les paraules. FamilySearch enregistra fins a cinc minuts al navegador, i Ancestry a la seva aplicació.
- **AI.** GAIA de MyHeritage, disponible des del 4 de novembre de 2026, troba registres i et deixa triar què entra a l'arbre. FamilySearch i Ancestry suggereixen familiars i registres perquè els acceptis, i MyHeritage i Ancestry llegeixen documents manuscrits.

El que canvia és on viu l'arxiu i qui decideix. Aquí és el teu servidor, els teus familiars s'hi afegeixen sense comptes amb un servei, el processament de rostres i de veu es pot executar al dispositiu, i les edicions d'agents es revisen per defecte. Tots dos van bé junts: investiga allà, exporta GEDCOM i guarda aquí l'arxiu de la família.

<a id="what-it-does-not-do"></a>
## El que no fa

A propòsit, perquè necessita coses que un servidor familiar no té:

- **Sense col·leccions de registres ni suggeriments.** Requereixen milers de milions de registres escanejats i llicències. Cerca'ls a FamilySearch o Ancestry, o deixa que un agent ho faci per tu mitjançant servidors MCP de tercers.
- **Sense ADN.** Requereix una prova de laboratori i guarda les dades més sensibles que existeixen. Gramps Web ho fa bé.
- **Sense arbre mundial ni coincidències amb desconeguts.** Requereix milions d'usuaris, i aquest arxiu està tancat als cercadors i als desconeguts per disseny.
- **Sense versió allotjada.** L'executes tu, a casa o en un servidor.
- **Sense animació de fotos.** No ajuda una família a conservar la seva història i posa paraules a la boca dels morts.

Encara no, i potser més endavant:

- Sense informes a part de l'arbre i la pàgina d'una persona en PDF. Un llibre de família és al [full de ruta](docs/ROADMAP.md).
- Un arbre per instal·lació. La interfície és en anglès, rus, castellà i català, i en sis idiomes més com a traduccions automàtiques beta.
- Sense sincronització amb programes d'escriptori i sense connectors.

<a id="ai-agents"></a>
## Agents d'AI

```bash
cd ~/folkbranch && ./folkbranch connect
```

Això crea una clau i connecta per MCP el Claude Code o el Codex que trobi al teu ordinador. Per a Cursor, Windsurf i altres, l'aplicació et dona el text exacte per enganxar a **Ajustos → AI → Servidor MCP i tokens d'accés**.

Després demana al teu agent alguna cosa com *"Find what is missing in the archive and suggest sources"*. Cada edició proposada es mostra amb paraules, i tu l'acceptes o la rebutges. Un assistent opcional dins de l'aplicació fa servir la teva pròpia clau d'OpenRouter, Anthropic, OpenAI, Google, Yandex AI Studio, Cloud.ru (GigaChat), DeepSeek o Moonshot (Kimi). Mostra els models que el servei realment té, recomana models barats que hem provat ([resultats](docs/MODEL_BENCHMARK.md)), pot quedar-se sol amb els més recents i, si el servei retira un model, un altre ocupa el seu lloc. Els rols i les eines són a la [guia d'agents](docs/AGENTS.md).

<a id="faq"></a>
## Preguntes freqüents

**És gratuït?**
Sí, amb llicència AGPL-3.0. Només pagues el teu propi servidor, si en fas servir un. L'assistent opcional i la veu al núvol fan servir les teves pròpies claus amb els seus proveïdors, als quals pagues directament.

**Necessito un servidor propi o coneixements tècnics?**
No. La teva AI pot instal·lar-lo a l'ordinador que ja fas servir, o ho fa una sola ordre, i l'obres al navegador. Només cal un servidor si els familiars han d'accedir a l'arxiu des de qualsevol lloc, i la mateixa ordre o la teva AI també ho configura.

**Puc portar el meu arbre des d'Ancestry, MyHeritage o Gramps?**
Sí, si el servei exporta GEDCOM. Folkbranch mostra el que conté el fitxer abans de canviar res. GEDCOM porta persones, vincles, esdeveniments i fonts, però no les fotos en si: deixa anar les imatges juntament amb el fitxer i s'associaran a les persones correctes. Consulta [passar des de Gramps o webtrees](docs/MOVING.md).

**Qui pot veure les dades de la meva família?**
Poden iniciar sessió les persones que convides. Un enllaç de només lectura vàlid també dona accés al contingut que aquest enllaç permet, incloses les fotos. El lloc està tancat als cercadors i els lectors no veuen els familiars vius.

**Surt res del meu servidor?**
El servidor consulta GitHub per veure si hi ha versions noves, tret que `FOLKBRANCH_UPDATE_CHECK=off`. Connectar un proveïdor d'IA li envia el que llegeix l'assistent, incloses la foto o l'escaneig que mira. Quan se tria, la veu al núvol envia l'àudio al seu proveïdor, i el reconeixement facial al núvol envia la foto i els rostres etiquetats. Un model local es descarrega al navegador quan es demana, des de Hugging Face (o el seu mirall hf-mirror.com) i unpkg.com o jsDelivr. Si l'entrada amb Telegram està activada, la pàgina d'entrada carrega l'script de Telegram. El mapa de la família ve inclòs a l'aplicació. La pantalla de Llocs pot carregar un mapa d'OpenStreetMap, que veu la zona mostrada a la pantalla i l'adreça de la teva aplicació.

**Què necessita per funcionar?**
Un Mac o un ordinador amb Linux, o un servidor Linux compatible amb systemd i 512 MB de memòria. L'aplicació en si es va mantenir prop de 130 MB en una prova amb una família de 1000 persones i 20 usuaris mirant a la vegada.

**Com en faig una còpia de seguretat?**
El servidor copia la base de dades per si sol cada dia i en conserva les set últimes, i també abans de cada actualització que la canviï. Aquestes còpies són al mateix disc, així que configura a més una **Còpia completa diària** en una unitat muntada a **Ajustos → Dades i còpies de seguretat** (set dates verificades amb fotos, amb contrasenya opcional), o baixa-hi una còpia completa, o executa `./folkbranch backup`, i guarda-la en un altre lloc.

## Documentació

- [Traduccions](docs/TRANSLATING.md): revisar o millorar un idioma
- [Passar des d'una altra aplicació](docs/MOVING.md): importacions de GEDCOM i Gramps
- [Autoallotjament](docs/SELF_HOSTING.md): instal·lació, servidors, dominis, Railway, còpies de seguretat, actualitzacions
- [Maneres d'iniciar sessió](docs/SIGN_IN.md): Google, codi per correu, Telegram, Yandex ID i VK ID
- [Agents](docs/AGENTS.md): claus, rols, l'assistent
- [AI i formats](docs/AI_AND_FORMATS.md): eines MCP, API REST, el format de text, GEDCOM
- [Proves de models](docs/MODEL_BENCHMARK.md): quins models d'assistent es van provar i com els va anar
- [Arquitectura](docs/ARCHITECTURE.md): com està construït i per què
- [Publicació de versions](docs/RELEASING.md): com es tria una versió i es publica
- [Full de ruta](docs/ROADMAP.md) i [registre de canvis](CHANGELOG.md)

## Com contribuir

```bash
pnpm install && pnpm dev
```

L'aplicació s'obre a http://localhost:3417 amb les seves dades a `./data`. `main` és el que es publica, i el treball va a `develop`. Consulta [CONTRIBUTING.md](CONTRIBUTING.md). Has trobat una vulnerabilitat? Consulta [SECURITY.md](SECURITY.md). [Publicació de versions](docs/RELEASING.md) · [CHANGELOG.md](CHANGELOG.md).

## Com citar Folkbranch

Arkhipov, Daniel (2027-01-01). *Folkbranch* 1.13.0. [Versió oficial](https://github.com/danarkhipov/folkbranch/releases/tag/v1.13.0).

Per als gestors bibliogràfics fes servir [CITATION.cff](CITATION.cff). Si has fet servir una altra versió, indica’n l’etiqueta i la data de publicació.

## Llicència

Consulta [NOTICE](NOTICE) per a les condicions addicionals de la secció 7 de l’AGPL i [TRADEMARKS.md](TRADEMARKS.md) per al nom dels projectes derivats.

[AGPL-3.0](LICENSE). Els noms d'empreses i productes i els logotips de l'aplicació pertanyen als seus propietaris i només indiquen a quin servei es refereixen.
