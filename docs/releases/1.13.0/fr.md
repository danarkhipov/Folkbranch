# Folkbranch 1.13.0 · 2027-01-01

Des archives familiales plus belles et plus sûres.

### Des copies quotidiennes sur le disque de ton choix

- **Sept dates vérifiées.** Le serveur copie toute l’archive, photos comprises, sur un disque ou un partage monté, une fois par jour. Il vérifie chaque copie avant de la garder et conserve les sept dernières. Tu peux restaurer n’importe quelle date depuis l’écran de configuration initiale ou depuis les Réglages.
- **Les photos ne prennent de la place qu’une fois.** Une photo qui n’a pas changé n’est stockée qu’une seule fois pour les sept dates, sur n’importe quel disque, y compris FAT32 et exFAT, où les gros fichiers sont découpés en parties.
- **Un mot de passe, si tu veux.** Active « Chiffrer avec un mot de passe » et un disque volé devient illisible. Un mot de passe oublié ne peut pas être récupéré.

### Un arbre que tu peux façonner et imprimer

- Dans les grands arbres, les personnes restent visibles quand vous zoomez puis dézoomez. Le passage à la carte libère la mémoire des fiches masquées.
- **Choisis l’aspect de l’arbre** et utilise les nouveaux réglages pour imprimer et enregistrer des images.
- **La santé de la famille dans le génogramme.** Les marqueurs de santé ont leur propre groupe : 15 courants et 49 autres que tu trouves par la recherche, dans n’importe quelle langue. Les lecteurs ne les voient jamais. Un fichier GEDCOM les laisse de côté, sauf si un éditeur active « Inclure les données de santé ».

### Des écrans plus nets

Les portraits de la liste « Relations » sont de nouveau ronds. Le rappel d’une copie complète ne s’affiche plus par-dessus les menus et les fenêtres ni à côté d’un autre message, et les longs messages montrent cinq lignes avant d’être coupés. Les choix comme ensemble, séparés, divorcés et veuvage, et les onglets de la « Légende », restent sur une seule ligne et défilent quand ils ne tiennent pas. Les légendes de photos passent à la ligne au lieu d’être coupées, et aucun mot n’est coupé par un trait d’union. Les menus de réglages et de fiches, les tuiles d’utilisation, les libellés des « Informations » et la liste des personnes d’une photo gardent les noms et les libellés entiers dans toutes les langues. Les boutons qui ressemblent à des liens ne sont soulignés que lorsque tu les survoles.

Les infobulles du génogramme apparaissent à côté de la personne concernée. Les grands arbres s’exportent en PDF au format A3 sur fond pointillé.

### Mise à jour

- Relance l’installateur ou exécute `docker compose pull && docker compose up -d` dans ton dossier Compose existant. Conserve le même volume de données.
- Pour un service Railway utilisant l’image prête à l’emploi, utilise le bouton de mise à jour d’image dans les réglages du service. Si Railway ou Render compile depuis ton dépôt, mets d’abord ta copie à jour.
- Tu peux passer directement à cette version depuis les versions 0.1.0 à 1.12.0.
- Les copies quotidiennes sont désactivées tant que le propriétaire ne les a pas configurées. Définis `FOLKBRANCH_BACKUP_ROOT` sur un dossier d’un disque monté, puis choisis Réglages → Données et sauvegardes → Copie complète quotidienne. Avec Docker, monte un dossier distinct sur `/backups`. Sur Railway, il faut un second volume persistant. Voir [Self-hosting](docs/SELF_HOSTING.md#backups).
- Les fichiers GEDCOM laissent désormais de côté les marqueurs de santé. Active « Inclure les données de santé » dans la fenêtre d’export pour les inclure de nouveau.
- Copie tout le dossier de données (base et photos) avant la mise à jour.
- Pour revenir à 1.12.0, installe-la par-dessus les mêmes données. Tout reste. La version 1.12.0 ne connaît pas les 48 nouveaux marqueurs de santé : elle les conserve, mais ne peut pas modifier la liste des marqueurs d’une fiche qui en contient un, alors retire-les d’abord si tu comptes revenir en arrière. Elle ignore l’aspect de l’arbre et le calendrier des copies quotidiennes, et ne peut pas restaurer les copies quotidiennes. Voir Compatibilité.

### Sécurité

- **Les personnes vivantes restent masquées.** Un agent AI ne peut plus marquer une personne comme non vivante lorsque la fiche n’a pas de décès et que la naissance remonte à moins de 110 ans, ce qui aurait montré aux lecteurs le nom et l’année de naissance.
- **Les marqueurs de santé restent privés aussi pour l’accès des agents.** Les données de l’arbre que reçoit un jeton laissent de côté les marqueurs de santé, sensibles et réservés aux éditeurs, comme le faisaient déjà les outils de l’agent.
- Les requêtes de connexion, de partage et de liens de récits dont le corps est de taille inconnue ou très grande sont refusées avant d’être lues.

### Ajouté

- **Copie complète quotidienne** sur un disque ou un partage que tu montes, avec sept dates vérifiées, un stockage partagé pour les fichiers inchangés, des fichiers découpés en parties de 1 GiB pour FAT32, un mot de passe facultatif et un rappel dans l’application tant qu’aucune copie n’existe. Voir [Self-hosting](docs/SELF_HOSTING.md#backups).
- **Restauration depuis une copie quotidienne.** Choisis le dossier daté sur ton ordinateur et une date. Seuls les fichiers dont cette date a besoin sont envoyés. Aucun secret de l’ancien serveur n’est nécessaire, seulement le mot de passe si tu en as défini un.
- **Marqueurs de santé dans le génogramme.** Un groupe Santé avec 15 marqueurs courants et 49 autres par la recherche, couvrant le cœur et les vaisseaux, les poumons, les os et les articulations, l’immunité et les allergies, le psychisme et le développement, et les habitudes. La recherche comprend les noms dans les dix langues de l’application.
- **Inclure les données de santé** dans la fenêtre d’export GEDCOM. C’est désactivé par défaut.

### Modifié

- L’aspect de l’arbre et les nouveaux réglages d’impression et d’image sont activés pour tout le monde.
- L’onglet Génogramme liste les marqueurs par groupe.

### Corrigé

- **Les photos ne sont plus supprimées au démarrage** quand la base est vide ou plus ancienne que les fichiers photo qui l’accompagnent, par exemple après avoir remis un ancien `family.db`. Les fichiers qu’aucun enregistrement ne désigne sont déplacés dans `media-orphans` du dossier de données, jamais supprimés par l’application et remis en place d’eux-mêmes quand une base qui les connaît est utilisée.
- Les portraits de la liste « Relations » sont de nouveau ronds.
- Les messages ne couvrent plus les menus ni les fenêtres. Un long message montre cinq lignes.
- Les mots ne sont plus coupés ni césurés dans les légendes de photos, les menus, les tuiles d’utilisation, les libellés des « Informations » et la liste des personnes d’une photo. Un nom long se termine par des points de suspension là où la colonne est étroite, et le nom complet s’affiche dans l’infobulle.
- Les lignes de choix et les onglets de la « Légende » restent sur une seule ligne.
- Sur téléphone, la pastille « en cours de modification » se place à la fin de la ligne des pages au lieu de recouvrir son dernier bouton.
- L’anneau de focus du clavier sur la barre d’outils de l’arbre reste à l’intérieur de la barre.
- Les liens qui ressemblent à des boutons ne sont soulignés que sous le pointeur.
- Les panneaux latéraux ne sont plus transparents. Les étapes de configuration répondent à un clic, et la page « introuvable » ressemble aux autres pages de lien.
- « Masquer aux lecteurs » indique désormais qui est concerné : seuls les éditeurs voient la personne, et les personnes qui ont un lien de consultation ne la voient pas.

### Compatibilité

- Avant d’ajouter la table `assistant_chats` des conversations avec l’assistant, Folkbranch copie la base dans `backups/before-migration`. Avant la mise à jour, sauvegardez aussi le dossier de données complet, photos comprises.
- **Versions antérieures.** 1.12.0 ouvre un dossier de données qu’a utilisé 1.13.0 et continue de fonctionner. Elle ne reconnaît pas les 48 nouveaux marqueurs de santé : ils restent enregistrés (son historique les liste comme « ? »), mais il est impossible dans 1.12.0 de modifier la liste des marqueurs d’une fiche qui en contient un. Retire-les d’abord dans 1.13.0 si tu veux revenir en arrière. L’aspect de l’arbre choisi dans 1.13.0 reste enregistré et est ignoré par 1.12.0. Les copies complètes planifiées s’arrêtent, et leur fichier de réglages `full-backup.json` reste intact dans le dossier de données.
- **Copies de l’archive.** Une copie téléchargée depuis les Réglages dans 1.13.0 se restaure dans 1.12.0, et les copies faites de 0.6.0 à 1.12.0 se restaurent dans 1.13.0. Les dossiers de la copie complète quotidienne ne peuvent être restaurés que par 1.13.0 et les versions suivantes.
- **GEDCOM.** La même famille est désormais exportée sans marqueurs de santé par défaut ; auparavant, 1.12.0 les incluait.
- **Photos.** 1.12.0 et les versions antérieures suppriment au démarrage les fichiers photo dont la base n’a aucune trace (par exemple après avoir remis un ancien `family.db`). 1.13.0 les met de côté.
