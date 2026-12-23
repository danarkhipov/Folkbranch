# Folkbranch 1.12.0 · 2026-12-24

Votre arbre à portée de main. Même hors ligne.

### Sur téléphone, tablette et ordinateur

Touche un portrait pour ouvrir la fiche. Pour la déplacer, garde le doigt sur le portrait jusqu’à ce que la fiche se soulève, puis fais-la glisser. Fais défiler les onglets horizontalement. Les longues listes s’ouvrent dans un volet que tu peux faire glisser vers le bas pour le fermer.

Quand tu tournes la tablette, les volets ne se recouvrent plus. La ligne que tu écris reste visible au-dessus du clavier. Sur ordinateur, sélectionne le texte pour le mettre en forme. Le menu Plus permet de déplacer un paragraphe, de le transformer en titre ou de lui ajouter une source.

### Hors ligne ou avec une connexion lente

Avant de partir, ouvre l’arbre et attends que les fichiers soient prêts. Garde l’onglet ouvert. Tu pourras parcourir l’arbre, utiliser les fenêtres déjà ouvertes et enregistrer le schéma en PDF pour l’imprimer ou en PNG pour le partager.

Si tu corriges un nom hors ligne, garde l’onglet ouvert jusqu’au retour de la connexion et à l’enregistrement de la modification. En cas d’échec, l’application tente de charger la photo à nouveau. Tu peux relancer le chargement des données dans la fenêtre concernée.

Il faut une connexion pour rouvrir les archives familiales ou recharger la page. Une fois prête, la démo peut se rouvrir hors ligne sur le même appareil. La recharger rétablit la famille d’origine.

### Autres nouveautés de l’arbre et des archives

- Les proches sont placés plus près les uns des autres. Des lignes plus courtes facilitent le suivi d’une branche et évitent les croisements dans les arbres simples.
- Les noms s’alignent au-dessus de dates compactes. Touche un marqueur du génogramme pour voir ses détails.
- Les grands arbres chargent d’abord les portraits visibles et répondent plus vite lors du zoom.
- « Rechercher » affiche d’abord un premier écran de résultats, puis la suite au défilement. Les listes de personnes affichent portraits et années, et la recherche porte sur le nom, le nom de naissance ou l’année.
- « Historique » indique ce qui a changé. Des notifications plus compactes permettent d’annuler la modification qu’elles décrivent.
- Choisis parmi 48 nouveaux marqueurs du génogramme, dont les liens familiaux, les atouts et la foi.
- Exporte ton arbre en GEDCOM 7.0 ou 5.5.1.
- Avec les droits de modification, le chat IA et MCP peuvent désormais lire et modifier les champs supplémentaires des faits et les sources. Ils ne reçoivent pas les marqueurs sensibles des fiches personnelles.
- Tu peux de nouveau associer Yandex ID dans « Mon compte ». Merci à `dpolyakov`.

### Mise à jour

- Relance l’installateur ou exécute `docker compose pull && docker compose up -d` dans ton dossier Compose. Conserve le même volume de données.
- Pour un service Railway utilisant l’image prête à l’emploi, utilise le bouton de mise à jour d’image dans les réglages du service. Si Railway ou Render compile depuis ton dépôt, mets d’abord ta copie à jour.
- Tu peux passer directement à cette version depuis les versions 0.1.0 à 1.11.0. Aucune migration de la base de données n’est nécessaire.
- Les couches masquées de l’arbre restent masquées. Si tu avais masqué « Rôles dans la famille », « Lien avec la famille » démarre aussi masquée. Si tu avais masqué « Identité, foi, nom », les nouvelles couches « Foi et religion » et « Sexualité et genre » démarrent masquées. Tu peux les réactiver dans « Couches ».
- Vérifie la visibilité des marqueurs avant de revenir à une version précédente. La version 1.11.0 peut montrer aux lecteurs un marqueur « LGBTQ+ » ou « Transgenre » que tu avais partagé avec eux auparavant.

### Sécurité

- **Éditeurs uniquement.** Les lecteurs ne voient plus les marqueurs « LGBTQ+ » et « Transgenre », même si un éditeur avait choisi « Les lecteurs aussi ». La même restriction s’applique à tous les marqueurs de « Sexualité et genre », y compris les marqueurs personnels, ainsi qu’au marqueur « Témoins de Jéhovah ».
- Le serveur retire ces marqueurs des vues en lecture seule et refuse les requêtes visant à les partager avec les lecteurs. Le propriétaire doit activer les marqueurs intégrés de sexualité et de genre dans « Réglages » avant que les éditeurs puissent les utiliser.
- **Sécurité des dépendances.** Vite est passé de 8.3.5 à 8.3.7 suite à un avis de sécurité. L’exception d’audit pour `GHSA-fc5q-39xc-vjpf` a été retirée. Un audit quotidien des dépendances signale désormais les vulnérabilités élevées et critiques.

### Ajouté

- **48 nouveaux marqueurs portent le total à 128.** Ils couvrent la foi, la sexualité et le genre, les liens familiaux, les atouts personnels, la santé et l’héritage — par exemple perpétuer les traditions familiales, accueillir des proches, vivre avec le diabète et conserver la langue d’origine.
- Trois nouveaux groupes classent les marqueurs par thème : « Atouts », « Foi et religion » et « Sexualité et genre ».
- **L’export GEDCOM 7.0** est proposé aux côtés de 5.5.1. Les citations de sources renvoient aux fiches de sources, et les noms et notes conservent les caractères `@` littéraux.
- L’envoi de photos affiche la progression et un bouton « Annuler ». Ferme la fiche pour suivre l’envoi dans une notification.
- « Historique » permet de comparer les paragraphes modifiés dans une biographie.

### Modifié

- **Mise en page de l’arbre.** Les enfants se placent plus près du milieu de la ligne de leurs parents. La mise en page regroupe les branches et réduit les coudes des lignes de liaison. Les familles complexes peuvent encore présenter des croisements.
- Les noms et les dates occupent des lignes distinctes. Des dates courtes gardent les légendes compactes, tandis que la fiche de la personne présente tous les détails.
- Le schéma demande ensemble les portraits visibles, calcule l’ordre des grandes familles en arrière-plan et dessine l’arbre par petites étapes.
- Les portraits existent en cinq tailles, de 32 à 512 pixels. Quand tu zoomes, l’image actuelle reste en place jusqu’à ce qu’une version plus nette soit prête.
- L’écran de chargement indique l’étape en cours et une barre de progression. Une fois l’arbre ouvert, l’application charge les autres panneaux en arrière-plan.
- « Rechercher » affiche d’abord un premier écran de résultats, puis la suite au défilement. Les listes de personnes affichent portraits et années, et la recherche porte sur le nom, le nom de naissance ou l’année.
- **Navigation sur téléphone.** La barre inférieure regroupe « Rechercher », « Qui montrer », l’assistant, « Vérification » et « Plus ». Le menu « Plus » affiche l’état d’enregistrement et mène à « À propos de Folkbranch ».
- Les menus et petites cartes restent dans les limites de l’écran. Ouvrir un menu ferme le précédent. Sur écran tactile, fais glisser les onglets pour atteindre ceux qui dépassent.
- **Édition.** Le menu de bloc regroupe les actions sur les paragraphes. Sur téléphone, tu peux ouvrir la liste des pages, travailler dans des pages imbriquées et revenir au texte sans perdre ta position.
- « Informations » rassemble dates, lieux, sources et versions différentes d’un même événement. Sur téléphone ou tablette, choisis « Modifier » pour éditer les « Informations générales ».
- « Historique » indique le champ modifié et place les actions dans un menu sur chaque ligne. Les notifications prennent moins de place sur les écrans étroits.
- **Groupes de marqueurs.** « Celui qui rassemble la famille » et « Artisan de paix » passent dans « Lien avec la famille ». « Clergé » et « Changement de religion » passent dans « Foi et religion ». « LGBTQ+ » et « Transgenre » passent dans « Sexualité et genre ».
- « Identité, foi, nom » devient « Origine, langue, nom ». Les marqueurs existants restent sur leurs fiches.

### Corrigé

- **Téléphones et tablettes.** Tu peux faire défiler jusqu’au dernier bouton sur les écrans de connexion, d’invitation, de configuration et d’enregistrement de récit.
- Tourner une tablette ne superpose plus les panneaux latéraux. Sur écran étroit, ouvrir « Historique », « Vérification » ou l’assistant ferme les autres panneaux.
- Un seul appui ouvre la fiche d’une personne. Faire glisser le doigt sur un portrait ne fait plus apparaître ses boutons d’édition.
- Les noms longs ne chevauchent plus les onglets. En mode paysage, la fiche défile en entier pour te laisser accéder au nom et à l’onglet actif après une recherche.
- La visionneuse de photos et la fenêtre d’import de fichiers s’adaptent à un téléphone tenu à l’horizontale. Tu peux lire une longue légende tout en gardant accès à « Fermer ».
- L’assistant ne laisse plus un second espace au-dessus de son titre. Ouvrir une fenêtre depuis « Plus » ne laisse plus le menu visible dessous.
- Sur petit écran, la chronologie de la carte laisse de la place à la fiche de la personne. Les notifications ne recouvrent plus les commandes de la carte.
- **Éditeur.** Le clavier de la tablette ne masque plus la ligne en cours de saisie. La barre du texte sélectionné passe sur une seconde ligne pour garder à portée les liens, les sources et « Annuler ».
- Les titres longs de pages reviennent à la ligne plus naturellement. Les menus de pages longs défilent, et une page renommée garde son nouveau titre dans la liste.
- **Arbre et photos.** Les portraits et les lignes de liaison apparaissent ensemble. Déplacer ou zoomer juste après l’ouverture d’un grand arbre ne laisse plus de vides à la place des visages.
- Les lignes restent visibles en dézoomant. La grille de points suit l’arbre pendant le zoom, y compris dans Safari.
- Les infobulles de parenté restent dans l’écran près des bords de l’arbre. Les dates des marqueurs ne se coupent pas et le bouton de fermeture reste accessible.
- Un portrait manquant affiche une silhouette. Une coupure temporaire déclenche une nouvelle tentative de chargement de la photo.
- Les photos dans les biographies réservent leur espace pendant le chargement afin que le texte ne bouge pas. La visionneuse garde ses commandes stables et propose de réessayer si l’image ne se charge pas.
- **Chargement.** Un téléchargement échoué laisse un bouton pour réessayer dans la fenêtre concernée. Il ne provoque plus de faux avis de mise à jour ni de démo vide.
- Photos, récits et historique distinguent le chargement, une liste vide et une requête échouée. Un envoi de photo lent ne signale plus trop tôt un échec d’enregistrement.
- Les résultats de recherche indiquent le champ correspondant dans ta langue. L’historique d’import affiche « 1 personne » pour une seule entrée.
- **Annuler et rétablir.** `Ctrl+Z` ou `⌘Z` annule désormais une modification à la fois. Appuyer juste après une édition ne revient plus à un changement antérieur.
- « Annuler » dans une notification défait bien la modification qu’elle cite, même si tu as fait un autre changement entre-temps.
- Les modifications de champs distincts d’une fiche ont des étapes d’annulation séparées. « Rétablir » peut restaurer plusieurs modifications annulées dans l’ordre.
- Déplacer une fiche et réinitialiser les positions apparaissent dans « Historique ». « Annuler » rétablit aussitôt les positions.
- **Connexion.** Associer Yandex ID fonctionne de nouveau quand tu le choisis explicitement dans « Mon compte ».
- **Mises à jour.** « Réglages » explique comment revenir à la version précédente. Si une mise à jour ne démarre pas, l’installateur affiche la commande de retour arrière.
- Les instructions de mise à jour distinguent les images Railway des compilations depuis un dépôt, donnent une commande PowerShell pour Windows et indiquent une seule commande pour Docker Compose.
- Le temps de téléchargement n’est plus décompté du délai de redémarrage. Installer une version plus récente que celle annoncée ne passe plus pour un échec de mise à jour.
- Un avis de mise à jour ne renvoie vers les notes de version qu’en HTTPS.

### Compatibilité

- **GEDCOM API.** `GET /api/v1/gedcom/export` utilise toujours 5.5.1 par défaut. Ajoute `?version=7.0` pour obtenir du GEDCOM 7.0. Le nom du fichier est désormais `family-5.5.1.ged` ou `family-7.0.ged` au lieu de `family.ged`. L’en-tête `X-Export-Size` donne la taille du fichier en octets.
- **Sauvegardes d’archive.** Les sauvegardes créées avec les versions 0.6.0 à 1.11.0 se restaurent dans 1.12.0. Les versions 1.10.0 et 1.11.0 peuvent aussi ouvrir des sauvegardes créées dans 1.12.0.
- **Versions antérieures.** La version 1.11.0 ne reconnaît pas les 48 nouveaux marqueurs. Ils restent enregistrés, mais il est impossible de modifier la liste des marqueurs d’une fiche qui en contient un dans 1.11.0.
