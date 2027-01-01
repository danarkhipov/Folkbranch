<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="Logo de Folkbranch" width="96" height="96">
  </picture>
</p>

# Folkbranch : un logiciel d’arbre généalogique gratuit, à héberger chez soi

Les sources officielles sont [github.com/danarkhipov/folkbranch](https://github.com/danarkhipov/folkbranch) et [folkbranch.com](https://folkbranch.com/). Les dépôts du même nom sur d’autres comptes sont des copies. Vérifiez le tag dans [Releases](https://github.com/danarkhipov/folkbranch/releases) et comparez le SHA-256 de l’archive au fichier `.sha256` fourni.

**Construisez votre arbre généalogique, gardez ensemble les vieilles photos et conservez la voix de vos proches racontant leurs souvenirs, dans une archive privée que votre famille contrôle.**

Invitez vos proches par un lien. Ils regardent l’arbre sur leur téléphone et envoient un récit d’un seul bouton, sans rien installer. Folkbranch est gratuit, open source et fonctionne sur votre propre ordinateur ou serveur.

<div align="center">

[Site web](https://folkbranch.com) · [Pour commencer](#install) · [Voir la visite guidée](docs/images/demo.webp) · [Versions](https://github.com/danarkhipov/folkbranch/releases/latest)

Langues du README : [English](README.md) · [Русский](README.ru.md) · [Українська](README.uk.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Català](README.ca.md) · [Polski](README.pl.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · **Français** · [Aider à traduire](docs/TRANSLATING.md)

</div>

![L’arbre généalogique de Folkbranch : les proches sont désignés à partir d’une personne, avec des marqueurs du génogramme à côté des portraits et des lignes de relation entre les personnes, et la fiche de la personne ouverte sur son onglet Biographie](docs/images/hero-fr.png)

[![CI](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml/badge.svg)](https://github.com/danarkhipov/folkbranch/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/danarkhipov/folkbranch)](https://github.com/danarkhipov/folkbranch/releases) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

| Construire l’arbre | Recueillir les récits | Garder votre histoire |
|:--|:--|:--|
| Générations, liens de parenté et portraits, avec des marqueurs du génogramme et des lignes de relation, et lieux où vivaient vos proches, sur un seul écran ou sur une carte, année après année. | Envoyez à un proche un lien avec vos questions. Il touche « Commencer l’enregistrement », et vous relisez le récit avant qu’il rejoigne l’archive. | Biographies, documents numérisés, sources et photos dans un fichier SQLite et un dossier qui vous appartiennent, avec l’historique des modifications. |

**Accès rapide :** [Installation](#install) · [Fonctionnalités](#features) · [Comparaison](#how-it-compares) · [Ce qu’il ne fait pas](#what-it-does-not-do) · [Agents AI](#ai-agents) · [FAQ](#faq)

<a id="install"></a>
## Installation

Une seule personne de la famille tient l’archive et l’installe. Les proches n’ont qu’à ouvrir un lien dans un navigateur. Pendant la configuration, vous pouvez charger une famille fictive pour explorer.

### 1. Une commande sur un Mac ou un ordinateur Linux

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh
```

Ni Docker ni Node ne sont nécessaires : il apporte ce qu’il lui faut. La commande affiche un lien ; ouvrez-le, donnez un nom à votre famille et, si vous voulez d’abord jeter un coup d’œil, chargez la famille de démonstration inventée.

Envie de lire le script d’abord ? [`install.sh`](install.sh) est un seul script shell ordinaire, et les [versions publiées](https://github.com/danarkhipov/folkbranch/releases/latest) contiennent les archives et leurs sommes de contrôle.

### 2. Une commande sur un serveur Linux, pour que vos proches puissent y accéder

```bash
curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sudo sh -s -- --server
```

L’installateur serveur natif requiert systemd et des ports 80 et 443 accessibles. Le HTTPS se configure tout seul et l’application démarre avec le serveur. Ajoutez `--domain family.example.com` pour utiliser votre propre domaine. Testé dans des conteneurs avec 512 Mo de mémoire, redémarrage compris, sur Ubuntu, Debian, AlmaLinux, Rocky, Fedora et Amazon Linux.

### 3. Ou demandez à votre AI de l’installer (Claude Code, Codex, Cursor)

Collez cette ligne dans votre agent :

```text
Installe Folkbranch https://github.com/danarkhipov/folkbranch/blob/main/skills/folkbranch/SKILL.md
```

Il lit le guide d’installation ouvert de ce dépôt, demande s’il faut installer sur cet ordinateur ou sur un serveur, installe, ouvre l’archive et s’y connecte lui-même. Il s’arrête avant tout ce qui demande votre mot de passe ou de l’argent.

Dans **Claude Code**, vous pouvez aussi ajouter le plugin, puis dire *« Installe Folkbranch »* :

```text
/plugin marketplace add danarkhipov/folkbranch
/plugin install folkbranch@folkbranch
```

<details>
<summary>Autres méthodes : Docker, Windows, Railway et autres hébergeurs</summary>

- Avec Docker sur un serveur : `curl -fsSL https://raw.githubusercontent.com/danarkhipov/folkbranch/main/install.sh | sh -s -- --domain family.example.com` lance l’image avec HTTPS automatique.
- Windows : une archive et un installateur, `install.ps1`, sont construits et exécutés sur un serveur de build Windows à chaque version, mais personne ne les a encore essayés sur un vrai ordinateur Windows. Docker y est la voie sûre.
- Railway, Render, Fly.io et autres hébergeurs, une page chacun : [déploiement](docs/DEPLOY.md).

</details>

Sauvegardes, mises à jour et serveurs : le [guide d’auto-hébergement](docs/SELF_HOSTING.md). L’application demande peu de mémoire : environ 70 Mo dans notre petit essai, près de 130 Mo avec 1 000 personnes et 20 lecteurs en même temps.

![Arbre généalogique, biographie, marqueurs et lien sur le génogramme, carte avec frise chronologique et aperçu avant impression](docs/images/demo.webp)

## Un aperçu de l’intérieur

| La famille sur une carte | Un proche sur son téléphone, à qui l’on demande un récit |
|:--|:--|
| ![La famille sur une carte à un instant donné : les personnes placées là où elles vivaient, avec une frise chronologique en dessous](docs/images/map-en.png) | <img src="docs/images/story-phone-en.png" alt="Un téléphone affichant un lien ouvert par un proche : une question et un grand bouton « Commencer l’enregistrement »" width="260"> |
| Appuyez sur « Lecture », et les personnes se déplacent entre les lieux de leur vie. Toutes les personnes de ces images sont inventées. | Ni compte ni application : une question, un bouton, et le récit attend votre relecture. |


## Pourquoi les familles le choisissent

- **Les proches arrivent par un lien.** Aucun mot de passe à retenir. Ils voient le schéma annoté depuis leur position : « votre grand-père », « votre tante ». Ensuite, ils se connectent avec Google, un code par e-mail, Telegram, Yandex ID ou VK ID, selon ce que vous activez.
- **Une grand-mère peut raconter une histoire d’un seul bouton.** Envoyez-lui un lien : pas de compte, un grand bouton, et sa voix attend votre relecture avant de rejoindre l’archive.
- **Les proches reçoivent une copie qui ne demande rien.** Un seul fichier avec le schéma, les fiches et les photos s’ouvre dans n’importe quel navigateur, sans serveur ni internet, et les personnes vivantes restent masquées.
- **Les personnes vivantes restent privées.** Les lecteurs, les invités et les agents en lecture seule ne reçoivent pas les proches vivants, ni les personnes et les récits que vous choisissez de garder privés. C’est le serveur qui filtre, pas la page ; ce que quelqu’un a écrit dans une page ou une légende s’affiche tel quel.
- **Marquez ce qu’une famille porte, à la manière d’un génogramme.** Des marqueurs sur les personnes et des lignes pour la façon dont deux personnes s’entendent, avec leurs propres règles de confidentialité, et une seule légende qui les explique.
- **Écrivez une page à plusieurs.** Deux personnes ou plus peuvent écrire dans la même page et voir le curseur des autres, et rien de ce qui est saisi n’est perdu quand le réseau tombe.
- Ouvrez **Historique des modifications** sur la fiche pour savoir qui a modifié une date. Le bouton **Annuler** permet de rétablir la valeur précédente. Chaque version garde sa source.

<a id="features"></a>
## Fonctionnalités

- **Arbre généalogique.** Choisissez une personne pour voir ses liens avec les autres. Affichez ses ascendants ou ses descendants, ouvrez l’éventail ou suivez le lien entre deux personnes. Enregistrez la vue pour y revenir.
- **Impression.** Enregistrez l’arbre en image ou en PDF. Une fois les outils d’impression chargés, vous pouvez le faire hors ligne.
- **Dates et lieux.** Ajoutez les anniversaires au calendrier du téléphone. Suivez une personne ou plusieurs générations sur la carte au fil des ans. Cherchez Tsaritsyne pour trouver Volgograd.
- **Génogramme.** Placez des symboles près des portraits et tracez les liens de proximité ou les conflits. La légende explique l’arbre et la carte. Les lecteurs ne voient pas les marques privées.
- **Biographie.** Consacrez des pages aux études, au travail et à la famille. Insérez des photos et utilisez `@` pour créer des liens vers des proches et des pages. Les modifications se synchronisent au retour de la connexion.
- **Événements et sources.** Notez les témoins d’un mariage ou les parrains et marraines. Gardez les dates contradictoires avec leurs sources. Imprimez la fiche ou enregistrez-la en PDF.
- **Vos archives.** Vous conservez vos données et vos photos. Le serveur sauvegarde la base chaque jour. Dans les réglages, téléchargez une copie complète avec les photos. Seul l’accord du propriétaire autorise l’envoi d’un [bilan quotidien d’utilisation](docs/PRIVACY.md), sans noms, lieux ni contenu de l’archive.
- **Importation et exportation.** Vérifiez les données de [Gramps ou webtrees](docs/MOVING.md), GEDCOM, Excel, CSV, JSON ou texte brut avant l’importation. Fusionnez les fiches ou remplacez l’arbre. Exportez en GEDCOM 5.5.1.
- **Sur cet appareil, si vous le souhaitez.** Les visages des photos sont repérés et reconnus à partir de ceux que vous avez déjà marqués. Un nom n’apparaît que lorsque vous le confirmez. La parole devient du texte pour les récits et pour discuter avec l’assistant, avec GigaAM pour le russe ou Whisper. Le propriétaire peut connecter un service de reconnaissance vocale, que les éditeurs peuvent alors choisir pour dicter. L’audio est envoyé au fournisseur choisi, dont les règles de conservation s’appliquent. La reconnaissance des visages et la transcription peuvent fonctionner en local. Si un éditeur choisit un service cloud configuré, les photos ou l’audio sont envoyés à ce fournisseur. Voir [AI et formats](docs/AI_AND_FORMATS.md).

<details>
<summary>Toutes les fonctionnalités</summary>

**L’arbre**
- Toutes les générations sur un seul écran, chaque proche désigné à partir de la personne que vous ouvrez.
- Ajoutez un proche depuis n’importe quel côté d’une fiche, ou tracez une ligne entre deux personnes. Faites glisser l’une des extrémités d’une ligne pour la déplacer, ou la poignée d’un enfant sur un parent, ou sur le point entre deux parents, pour changer de qui il est l’enfant.
- Unions et enfants dessinés comme dans un génogramme : partenaires non mariés en pointillés, un divorce avec deux barres obliques, une séparation avec une, et enfants adoptés, accueillis et beaux-enfants chacun dans son propre style, avec une légende sur le schéma.
- Des marqueurs du génogramme sur les personnes, pris dans un catalogue de 176 ou créés par vous avec n’importe quelle icône, couleur ou image, chacun avec des années, une note et une source, et des lignes de relation entre deux personnes (40 types : proches, rupture, conflit, soin et plus). Tracez une ligne en maintenant Alt et en faisant glisser entre deux personnes. Les plus sensibles, dont la santé de la famille, restent masquées aux lecteurs et hors des fichiers GEDCOM sauf si un éditeur les inclut, et une seule légende explique le schéma et la carte.
- Calques du schéma : activez ou désactivez les marqueurs, les lignes, la légende, les photos, les années et les termes de parenté. L’impression et l’image reprennent les marqueurs, les lignes et la légende, et peuvent y ajouter une petite légende encadrée.
- Voyez comment deux personnes sont apparentées, et le chemin qui les relie.
- Un éventail des ancêtres pour n’importe qui : toute la lignée en une seule image.
- Des lieux avec ce dont ils faisaient partie, leurs anciens noms et un point sur la carte, de sorte que la recherche d’un nom de lieu historique trouve les personnes associées à son nom actuel.
- La famille sur une carte, année après année : appuyez sur « Lecture » et les personnes se déplacent entre les lieux de leur vie, suivez tout le parcours d’une personne, ou la ligne d’un ancêtre jusqu’à vous. La carte est fournie avec l’application, elle ne demande donc rien à un autre serveur.
- Une chronique ajoute des entrées datées à la carte de la famille. Les entrées peuvent comporter des lieux, des itinéraires et des régions qui changent.
- Dates et chiffres : anniversaires de naissance et de mariage des deux mois à venir, la famille en chiffres, et un fichier pour l’agenda du téléphone.
- Enregistrez des vues d’une branche. Imprimez le schéma en PDF sur une feuille ou sur plusieurs.
- Clic droit sur le schéma : sur une personne, pour l’ouvrir, ajouter un parent, un conjoint ou un enfant, ou la supprimer ; sur un endroit vide, pour y ajouter quelqu’un ou charger un fichier. Survolez une personne et toute sa lignée s’illumine.

**Une page pour chaque proche**
- Un carnet : une page principale par personne avec les autres pages à l’intérieur, un fil d’Ariane au-dessus d’une page imbriquée, `@` pour les personnes et les pages, et des marques (non vérifié, source) dans le menu d’un paragraphe.
- Un éditeur de blocs avec des titres, des photos dans le texte et des liens vers d’autres proches, des pages rangées dans une arborescence que l’on peut faire glisser, un sommaire et un index de toutes les pages.
- Modifiez une page à plusieurs et continuez à travailler hors ligne : deux personnes ou plus écrivent dans la même page, rien de ce qui est saisi n’est perdu quand le réseau tombe, et tout s’enregistre tout seul au retour du réseau.
- Un enregistrement fiable : un indicateur dans la barre principale, une liste de Récupération dans les Réglages, et une page laissée ouverte pendant la mise à jour du serveur garde tout ce qui a été saisi.
- Une vie dans l’ordre, lue à partir de la fiche : naissance, mariage, enfants, faits et décès, avec ses lieux sur une carte.
- Des versions divergentes d’une date ou d’un lieu, chacune avec sa source, pour que rien ne soit écrasé.
- Des faits avec leurs propres champs (une unité et un grade pour le service militaire), et les personnes présentes à un événement avec leur rôle : parrains et marraines, témoins, un prêtre.
- Des sources avec le numéro de l’acte, la date du document, une transcription et le service d’archives qui le conserve.
- Marquez des personnes sur les photos, enregistrez des récits oraux, ou saisissez ce que quelqu’un vous a raconté.
- Imprimez une personne, ou gardez-la en PDF : vie, famille, faits, biographie, récits et sources sur une page ou deux.
- Trouvez et fusionnez les fiches en double, avec annulation possible.

**Pour toute la famille**
- Demandez un récit avec jusqu’à cinq questions, depuis la fiche de la personne concernée. Le proche en choisit une, répond, puis passe à la suivante, et l’enregistrement attend sur la fiche que vous l’acceptiez.
- Les rôles de propriétaire, d’éditeur et de lecteur. Les lecteurs proposent des corrections que vous acceptez.
- L’assistant s’ouvre à côté du schéma, et peut être désactivé pour chaque personne.
- Connexion avec Google, un code par e-mail, Telegram, Yandex ID ou VK ID, chacun activé dans les réglages avec ses étapes à l’écran. Voir les [façons de se connecter](docs/SIGN_IN.md).
- Gardez à l’abri des lecteurs une personne décédée, ou un seul récit. Les adresses et les téléphones des personnes vivantes ne sont visibles que des éditeurs.
- Un lien en lecture seule, avec un mot de passe et une date d’expiration facultatifs.
- Fonctionne dans un navigateur, sur téléphone comme sur ordinateur. L’interface existe en anglais, espagnol, catalan et russe, et en bêta en portugais du Brésil, français, allemand, italien, ukrainien et polonais. Dans les langues bêta, les termes de parenté apparaissent pour l’instant en anglais. [Aidez à relire une traduction](docs/TRANSLATING.md). Un court guide présente l’application à la première visite.

**Vos données restent les vôtres**
- Un fichier SQLite et un dossier de photos sur votre serveur. Aucune télémétrie, et fermé aux moteurs de recherche. Le seul appel que le serveur fait de lui-même demande à GitHub s’il existe une version plus récente, quand le propriétaire ouvre l’application (au plus toutes les 12 heures, ou toutes les heures tant qu’il n’y a pas de réponse) et sans rien révéler de votre archive ; `FOLKBRANCH_UPDATE_CHECK=off` le désactive.
- Importez du GEDCOM 5.5.1 et 7.0, des fichiers Gramps (.gramps et Gramps XML), Excel, CSV, JSON et du texte brut : ajoutez à la famille, fusionnez avec les personnes déjà présentes, ou remplacez tout, et apportez les photos avec le fichier. Exportez en GEDCOM ou en copie complète de l’archive. Le [passage depuis Gramps ou webtrees](docs/MOVING.md) est vérifié sur leurs propres types de fichiers.
- Le serveur copie la base de données chaque jour de lui-même, et les réglages indiquent quand il l’a fait pour la dernière fois.
- Importez un dossier de recherche issu du [skill ex-ussr-kinship-research](https://github.com/DenisSergeevitch/ex-ussr-kinship-research) : ce qui est prouvé va sur le schéma, le reste reste une note.

**Sur cet appareil, si vous le souhaitez**
- Les visages des photos sont repérés et reconnus à partir de ceux que vous avez déjà marqués. Un nom n’apparaît que lorsque vous le confirmez.
- La parole devient du texte pour les récits et pour discuter avec l’assistant, avec GigaAM pour le russe ou Whisper.
- Le propriétaire peut connecter un service de reconnaissance vocale, que les éditeurs peuvent alors choisir pour dicter. L’audio est envoyé au fournisseur choisi, dont les règles de conservation s’appliquent.
- La reconnaissance des visages et la transcription peuvent fonctionner en local. Si un éditeur choisit un service cloud configuré, les photos ou l’audio sont envoyés à ce fournisseur. Voir [AI et formats](docs/AI_AND_FORMATS.md).

![Tout l’arbre de la famille sur un seul écran, avec des marqueurs du génogramme à côté des portraits, des lignes de relation entre les personnes et la légende ouverte](docs/images/chart-en.png)

</details>

<a id="how-it-compares"></a>
## Comparaison

Folkbranch s’adresse à une famille qui garde son histoire ensemble sur un serveur à elle. [Gramps Web](https://www.grampsweb.org/) et [webtrees](https://webtrees.net/) sont des projets open source mûrs, avec davantage d’outils pour la recherche. MyHeritage, Ancestry et FamilySearch sont des services où l’on va pour leurs collections de documents, et ils sont comparés [plus bas](#and-the-big-services).

| | Folkbranch | Gramps Web | webtrees |
|---|---|---|---|
| **Mise en route** | | | |
| Ce qu’il faut | Une commande sur Mac ou Linux, sans Docker. Un seul processus avec SQLite, environ 70 Mo de mémoire¹ | Docker Compose : l’application, Celery et Valkey, ou l’hébergement payant de Grampshub (à partir de 4 € par mois) | PHP et un serveur web, avec SQLite ou une autre base de données |
| **La famille** | | | |
| Les proches rejoignent | ✓ Par un lien, sans mot de passe ni e-mail. Ensuite Google, code par e-mail, Telegram, Yandex ID ou VK ID, selon ce que vous activez | Un mot de passe, ou un service de connexion que vous configurez | Un nom d’utilisateur et un mot de passe |
| Lire sans compte | ✓ Un lien, avec mot de passe et expiration si vous le souhaitez | ✗ Chaque lecteur se connecte | ✓ Pages publiques, ouvertes à tous |
| Un proche raconte une histoire | ✓ Un lien avec vos questions, un bouton pour parler, pas de compte. Vous relisez d’abord | Téléverser un enregistrement fait ailleurs | Téléverser un enregistrement fait ailleurs |
| Une page pour chaque personne | ✓ Éditeur de blocs, photos dans le texte, liens vers les proches | ✓ Notes mises en forme avec images, et un blog | Notes et un bloc HTML |
| Les modifications proposées attendent une relecture | ✓ Venant des lecteurs et des agents | ✗ Les contributeurs ajoutent directement | ✓ Modifications modérées, réglables par utilisateur |
| Historique et annulation | ✓ Annulée depuis la fiche, sauf si modifiée depuis | ✓ Modifications comparées et annulées | En partie : historique, et les modifications en attente peuvent être rejetées |
| Les personnes vivantes restent privées | ✓ Sur le serveur, ainsi que toute personne ou tout récit que vous choisissez | ✓ Marques de confidentialité sur les enregistrements | ✓ Règles de confidentialité, par personne et par lien de parenté |
| Une copie qui ne demande rien | ✓ Un fichier HTML avec le schéma, les fiches et les photos, sans les personnes vivantes | Rapports en PDF et HTML | Rapports en PDF et HTML |
| **AI, selon vos conditions** | | | |
| Agents AI via MCP | ✓ Intégré. Les modifications attendent une relecture par défaut ; les propriétaires peuvent accorder l’écriture directe | Un serveur tiers, lecture et écriture | Un module tiers, les écritures sont modérées |
| Un assistant dans l’application | ✓ Lit et modifie après votre confirmation. Votre clé ou un modèle local | ✓ Répond aux questions et propose des modifications que vous appliquez d’un clic, quand l’administrateur l’active. Votre clé ou un modèle local | ✗ |
| Visages sur les photos | ✓ Repérés et associés en local ou avec un service cloud configuré. Vous confirmez chaque nom | ✓ Repérés sur le serveur, nommés à la main | Marqués à la main, avec un module |
| Parole en texte | ✓ Sur votre appareil : GigaAM pour le russe, Whisper pour les autres langues, ou un service vocal que vous payez | ✗ | ✗ |
| **Là où ils vont plus loin** | | | |
| Schémas | Toute la famille sur un écran, ou les ancêtres ou les descendants d’une personne. Éventail des ancêtres, chemin de parenté, PDF | ✓ Ancêtres, descendants, sablier, éventail, parenté | ✓ Éventail, sablier, parenté et plus |
| Rapports et livres | Le schéma et la page d’une personne en PDF. L’assistant rédige un récit de vie à partir des sources, que vous relisez | ✓ De nombreux rapports | ✓ De nombreux rapports |
| Cartes et frises chronologiques | ✓ La famille sur une carte au fil des ans, les personnes se déplaçant entre les lieux de leur vie, et les lieux de chaque vie dans l’ordre. Cette carte est fournie avec l’application ; la carte des lieux s’affiche une fois que cet appareil autorise OpenStreetMap | ✓ Cartes et frises chronologiques | ✓ Cartes et frises chronologiques |
| Lecture de documents | ✓ L’assistant lit les numérisations, écriture manuscrite comprise, et propose ce qu’elles montrent, avec le document comme source. Nécessite un modèle qui voit les images | ✓ Texte tiré des numérisations (OCR) sur le serveur. L’assistant peut aussi lire une capture d’écran d’une source et proposer des fiches, quand l’administrateur active un modèle qui voit les images | ✗ |
| ADN | ✗ | ✓ Correspondances, navigateur de chromosomes, ADN-Y | Ne stocke que des notes ADN |

Vérifié le 6 décembre 2026 d’après le code et la documentation officielle : Gramps Web 26.11.3 avec son API 3.26, et webtrees 2.2.6. Les serveurs et modules tiers sont désignés comme tels. « — » signifie que nous n’avons pas vérifié, pas que la fonction manque. La documentation propre à chaque projet fait foi.

¹ Notre propre mesure, sous une limite de 256 Mo avec 8 téléversements, 40 pages vues et un import. Nous n’avons pas mesuré les autres sur le même travail, nous ne donnons donc pas de chiffres pour eux.

**Choisissez Gramps Web** si vous utilisez Gramps Desktop, si vous avez besoin de l’ADN ou de nombreux types de rapports, ou si vous voulez que quelqu’un l’héberge pour vous (Grampshub, un service payant distinct).
**Choisissez webtrees** si vous publiez vos recherches pour d’autres, ou si vous avez besoin de règles d’accès fines, de plusieurs arbres, de modules ou de nombreuses langues.
**Choisissez Folkbranch** si l’archive est faite pour la famille : elle tourne sur une petite machine en une commande, les proches la rejoignent depuis leur téléphone sans mot de passe, et les modifications des agents sont relues par défaut.

<a id="and-the-big-services"></a>
### Et les grands services

MyHeritage, Ancestry et FamilySearch détiennent des milliards de documents, des tests ADN et les arbres d’autres personnes. Folkbranch n’a rien de tout cela. Ils font aussi plus pour les familles qu’on ne le croit souvent :

- **Sans compte.** La fonction *Ask someone for info* d’Ancestry permet à n’importe qui d’envoyer des informations ou des photos par un lien, que le propriétaire accepte. Un site familial MyHeritage peut être public pour les invités, avec les personnes vivantes masquées.
- **La voix.** MyHeritage MyStories enregistre dans le navigateur et transcrit les mots. FamilySearch enregistre jusqu’à cinq minutes dans le navigateur, Ancestry dans son application.
- **AI.** MyHeritage GAIA, sorti le 4 novembre 2026, trouve des documents et vous laisse choisir ce qui entre dans l’arbre. FamilySearch et Ancestry proposent des proches et des documents que vous acceptez, et MyHeritage et Ancestry lisent les documents manuscrits.

Ce qui change, c’est l’endroit où vit l’archive et qui décide. Ici, c’est votre serveur, vos proches la rejoignent sans compte auprès d’un service, le traitement des visages et de la parole peut se faire sur l’appareil, et les modifications des agents sont relues par défaut. Les deux vont ensemble : cherchez là-bas, exportez en GEDCOM, et gardez ici l’archive de la famille.

<a id="what-it-does-not-do"></a>
## Ce qu’il ne fait pas

Volontairement, car cela demande ce qu’un serveur familial n’a pas :

- **Pas de collections de documents ni de suggestions.** Elles exigent des milliards de documents numérisés et des licences. Cherchez sur FamilySearch ou Ancestry, ou laissez un agent le faire via des serveurs MCP tiers pour ces services.
- **Pas d’ADN.** Il faut un test en laboratoire, et ce sont les données les plus sensibles qui soient. Gramps Web le fait bien.
- **Pas d’arbre mondial ni de mise en correspondance avec des inconnus.** Cela demande des millions d’utilisateurs, et cette archive est fermée aux moteurs de recherche et aux inconnus par conception.
- **Pas de version hébergée.** Vous l’exécutez vous-même, chez vous ou sur un serveur.
- **Pas d’animation de photos.** Elle n’aide pas une famille à garder son histoire, et elle fait dire aux morts des paroles qui ne sont pas les leurs.

Pas encore, et peut-être plus tard :

- Pas de rapports au-delà du schéma et de la page d’une personne en PDF. Un livre de famille figure dans la [feuille de route](docs/ROADMAP.md).
- Un seul arbre par installation. L’interface existe en anglais, russe, espagnol et catalan, et dans six autres langues en traductions automatiques bêta.
- Pas de synchronisation avec les logiciels de bureau, et pas de plugins.

<a id="ai-agents"></a>
## Agents AI

```bash
cd ~/folkbranch && ./folkbranch connect
```

Cela crée une clé et connecte, via MCP, le Claude Code ou le Codex qu’il trouve sur votre ordinateur. Pour Cursor, Windsurf et les autres, l’application donne le texte exact à coller sous **Réglages → AI → Serveur MCP et jetons d’accès**.

Demandez ensuite à votre agent quelque chose comme *« Trouve ce qui manque dans l’archive et propose des sources »*. Chaque modification proposée s’affiche en toutes lettres, et vous l’acceptez ou la rejetez. Un assistant facultatif dans l’application utilise votre propre clé pour OpenRouter, Anthropic, OpenAI, Google, Yandex AI Studio, Cloud.ru (GigaChat), DeepSeek ou Moonshot (Kimi). Il liste les modèles que le service propose réellement, recommande des modèles bon marché que nous avons testés ([résultats](docs/MODEL_BENCHMARK.md)), peut se tenir tout seul au plus récent d’entre eux, et si le service retire un modèle, un autre prend sa place. Les rôles et les outils sont décrits dans le [guide des agents](docs/AGENTS.md).

<a id="faq"></a>
## FAQ

**Est-ce gratuit ?**
Oui, sous AGPL-3.0. Vous ne payez que votre propre serveur, si vous en utilisez un. L’assistant facultatif et la reconnaissance vocale dans le cloud utilisent vos propres clés auprès de leurs fournisseurs, que vous payez directement.

**Ai-je besoin de mon propre serveur ou de compétences techniques ?**
Non. Votre AI peut l’installer sur l’ordinateur que vous utilisez déjà, ou une seule commande s’en charge, et vous l’ouvrez dans le navigateur. Un serveur n’est nécessaire que si vos proches doivent accéder à l’archive de n’importe où, et la même commande ou votre AI s’en occupe aussi.

**Puis-je transférer mon arbre depuis Ancestry, MyHeritage ou Gramps ?**
Oui, si le service exporte du GEDCOM. Folkbranch montre ce que contient le fichier avant que quoi que ce soit change. Le GEDCOM transporte les personnes, les liens, les événements et les sources, mais pas les photos elles-mêmes : déposez les images avec le fichier et elles seront rattachées aux bonnes personnes. Voir [passer depuis Gramps ou webtrees](docs/MOVING.md).

**Qui peut voir les données de ma famille ?**
Les personnes que vous invitez peuvent se connecter. Un lien en lecture seule valide donne aussi accès au contenu qu’il autorise, photos comprises. Le site est fermé aux moteurs de recherche, et les lecteurs ne voient pas les proches vivants.

**Quelque chose quitte-t-il mon serveur ?**
Le serveur interroge GitHub pour les nouvelles versions, sauf si `FOLKBRANCH_UPDATE_CHECK=off`. Connecter un fournisseur d’IA lui envoie ce que l’assistant lit, y compris une photo ou un scan qu’il regarde. Lorsqu’elle est choisie, la reconnaissance vocale dans le cloud envoie l’audio à son fournisseur, et la reconnaissance des visages dans le cloud envoie la photo et les visages marqués. Un modèle local est téléchargé dans le navigateur à la demande, depuis Hugging Face (ou son miroir hf-mirror.com) et unpkg.com ou jsDelivr. Si la connexion par Telegram est activée, la page de connexion charge le script de Telegram. La carte de la famille est fournie avec l’application. L’écran « Lieux » peut charger une carte depuis OpenStreetMap, qui voit la zone affichée à l’écran et l’adresse de votre application.

**Que faut-il pour le faire fonctionner ?**
Un ordinateur Mac ou Linux, ou un serveur Linux pris en charge avec systemd et 512 Mo de mémoire. L’application elle-même est restée autour de 130 Mo lors d’un test avec une famille de 1 000 personnes et 20 lecteurs simultanés.

**Comment le sauvegarder ?**
Le serveur copie la base de données chaque jour de lui-même et conserve les sept dernières copies, ainsi qu’une avant chaque mise à jour qui la modifie. Ces copies sont sur le même disque : configurez donc aussi une **Copie complète quotidienne** sur un disque monté sous **Réglages → Données et sauvegardes** (sept dates vérifiées avec les photos, protégées au besoin par un mot de passe), ou téléchargez-y une copie complète, ou lancez `./folkbranch backup`, et gardez-la ailleurs.

## Documentation

- [Traductions](docs/TRANSLATING.md) : relire ou améliorer une langue
- [Venir d’une autre application](docs/MOVING.md) : imports GEDCOM et Gramps
- [Auto-hébergement](docs/SELF_HOSTING.md) : installation, serveurs, domaines, Railway, sauvegardes, mises à jour
- [Façons de se connecter](docs/SIGN_IN.md) : Google, code par e-mail, Telegram, Yandex ID et VK ID
- [Agents](docs/AGENTS.md) : clés, rôles, l’assistant
- [AI et formats](docs/AI_AND_FORMATS.md) : outils MCP, API REST, le format texte, GEDCOM
- [Tests de modèles](docs/MODEL_BENCHMARK.md) : quels modèles d’assistant ont été essayés, et leurs résultats
- [Architecture](docs/ARCHITECTURE.md) : comment c’est construit, et pourquoi
- [Publication](docs/RELEASING.md) : comment une version est choisie et une publication préparée
- [Feuille de route](docs/ROADMAP.md) et [journal des modifications](CHANGELOG.md)

## Contribuer

```bash
pnpm install && pnpm dev
```

L’application s’ouvre sur http://localhost:3417 avec ses données dans `./data`. `main` est ce qui est publié, et le travail va dans `develop`. Voir [CONTRIBUTING.md](CONTRIBUTING.md). Vous avez trouvé une faille de sécurité ? Voir [SECURITY.md](SECURITY.md). [Publication](docs/RELEASING.md) · [CHANGELOG.md](CHANGELOG.md).

## Comment citer Folkbranch

Arkhipov, Daniel (2027-01-01). *Folkbranch* 1.13.0. [Version officielle](https://github.com/danarkhipov/folkbranch/releases/tag/v1.13.0).

Pour les logiciels bibliographiques, utilisez [CITATION.cff](CITATION.cff). Pour toute autre version, indiquez son tag et sa date de publication.

## Licence

Voir [NOTICE](NOTICE) pour les conditions supplémentaires de la section 7 de l’AGPL et [TRADEMARKS.md](TRADEMARKS.md) pour le nom des projets dérivés.

[AGPL-3.0](LICENSE). Les noms d’entreprises et de produits et les logos présents dans l’application appartiennent à leurs propriétaires et servent seulement à indiquer de quel service il s’agit.
