https://docs.deno.com/runtime/reference/cli/desktop/

Pensez vous qu'il serait possible, ou judicieux de créer une application pour
présenter avec videoprojecteur ses slides (format PDF) (qui fonctionne sur
Linux, peut être aussi mac/windows) qui pourrait remplacer pdf presenter console
(pdfpc) qui n'est plus très récent.

L'application devrait être disponible comme un binaire compilé facile à
installer pour les utilisateurs. Il y aurait une vue présentateur, et une vue en
plein écran pour les slides.

Je vais vérifier l’état actuel de Deno Desktop/CLI, les capacités de packaging,
et les contraintes autour du rendu PDF multi-fenêtre avant de conclure sur la
faisabilité et l’intérêt face à pdfpc.

Réflexion durant 10s Oui, c’est possible. Et oui, c’est potentiellement
judicieux, mais à condition de viser un périmètre initial plus simple que pdfpc.

Deno est devenu une option crédible pour ce type d’application parce que deno
desktop, disponible à partir de Deno 2.9, compile un projet Deno en application
desktop autonome, avec le code, le runtime Deno et un backend de rendu dans un
exécutable redistribuable par plateforme. La commande prévoit aussi des sorties
type .app, .dmg, .AppImage, et une compilation vers d’autres plateformes via
--target ou --all-targets.

Le modèle technique serait assez naturel : une application web locale emballée
en desktop, utilisant deux fenêtres. Une fenêtre “présentateur” afficherait la
slide courante, la slide suivante, les notes, le timer et les contrôles. Une
seconde fenêtre serait envoyée en plein écran sur le vidéoprojecteur. Pour le
rendu PDF, PDF.js est le candidat le plus évident : c’est une plateforme
JavaScript généraliste de parsing/rendu PDF, basée sur les standards web,
maintenue autour de Mozilla.

Le point très favorable avec Deno Desktop est le packaging. Par rapport à une
application GTK/Vala/CMake, l’installation utilisateur peut être beaucoup plus
simple : télécharger un binaire ou un paquet AppImage/DMG/EXE, sans installer
Deno ni les dépendances de build. Deno indique aussi que les permissions
accordées au moment de la compilation sont intégrées au binaire, ce qui convient
bien à une application qui n’a besoin que d’ouvrir des fichiers PDF locaux.

Il faut cependant nuancer l’idée de “remplacer pdfpc”. pdfpc n’est pas
complètement abandonné : son site annonce une version 4.7.0 en décembre 2024, et
le dépôt GitHub indique cette version comme latest release. Il reste aussi très
riche fonctionnellement : slide courante et suivante, notes, overlays Beamer,
timer/countdown, vue d’ensemble, gel/noir de l’écran de présentation, raccourcis
personnalisables et lecture vidéo. Une réécriture moderne devrait donc soit
assumer d’être plus simple au départ, soit réimplémenter progressivement
beaucoup de détails métier.

Le choix du backend Deno est important. Le backend WebView par défaut donne des
binaires plus petits, mais utilise WKWebView sur macOS, WebView2 sur Windows et
WebKitGTK sur Linux, donc le rendu et les fonctionnalités peuvent varier selon
l’OS. Pour une application de présentation, où la fidélité du rendu des slides
est critique, CEF/Chromium est probablement plus sûr, car Deno le présente comme
offrant un rendu identique macOS/Windows/Linux et un support web plus complet,
au prix d’un binaire nettement plus gros, environ 150 MB pour le framework seul.

Ma recommandation serait donc : oui, le projet est faisable et intéressant,
surtout si l’objectif est une alternative moderne, facile à installer,
cross-platform et centrée sur les PDF. Mais je ne viserais pas immédiatement une
parité complète avec pdfpc. Je viserais plutôt un MVP robuste :

ouvrir un PDF local ; afficher deux fenêtres synchronisées ; mettre la fenêtre
“slide” en plein écran sur un écran choisi ; navigation clavier/télécommande ;
slide courante/suivante ; timer ; mode noir/blanc ; support des notes simples,
idéalement via métadonnées ou fichier compagnon.

Ensuite seulement : notes Beamer/pdfpc, overlays, aperçu grille, annotations,
laser pointer, cache/prérendu des pages, support vidéo, profils de raccourcis,
export/import de configuration.

Le risque principal n’est pas Deno lui-même, mais la qualité opérationnelle en
présentation réelle : détection multi-écran fiable, plein écran sans surprise
sous Wayland/X11/macOS/Windows, latence faible, rendu PDF fidèle, gestion des
polices, préchargement des pages, et comportement prévisible avec des
télécommandes de présentation. Ces points demandent beaucoup de tests sur
machines réelles.

Conclusion : je le ferais si l’objectif est de créer une application moderne et
distribuable facilement, pas seulement pour “réécrire pdfpc”. Techniquement,
Deno Desktop + PDF.js + backend CEF forme une base cohérente. Pour Linux
uniquement, une approche native GTK/Qt resterait très solide ; pour
Linux/macOS/Windows avec installation simple, Deno Desktop est maintenant une
option sérieuse.

Mais je me dis que se baser sur des technologies "web" pourrait aider à avoir un
frontend plus travaillé ou accessible

Oui, c’est probablement l’un des meilleurs arguments en faveur d’une base “web”.

Pour une application de présentation PDF, les technologies web apportent surtout
trois avantages : une interface plus rapide à concevoir, une meilleure
accessibilité potentielle, et une portabilité plus naturelle. Une vue
présentateur n’est pas seulement un lecteur PDF : c’est une interface riche,
avec plusieurs zones synchronisées, raccourcis, timers, notes, miniatures,
indicateurs visuels, modes clair/sombre, configuration, éventuellement
annotations. HTML/CSS/JS est très adapté à ce type d’interface.

L’accessibilité est aussi un point fort. Une interface web peut bénéficier des
primitives ARIA, de la navigation clavier, du contraste CSS, du
redimensionnement de police, des préférences utilisateur comme
prefers-reduced-motion ou prefers-color-scheme, et d’une structure sémantique
plus facile à auditer. Pour une application comme pdfpc, cela peut être un vrai
différenciateur : rendre la vue présentateur lisible, configurable, compatible
avec des besoins visuels variés, et utilisable intégralement au clavier.

Le rendu visuel est également plus souple. On peut imaginer une interface très
soignée : thèmes, layout adaptatif selon le nombre d’écrans, panneau de notes
redimensionnable, aperçu de la slide suivante, timeline, barre de progression,
alertes discrètes de temps, mode “grande typographie”, ou encore vue simplifiée
pour petite tablette/écran externe. Ces choses sont généralement plus rapides à
prototyper avec CSS qu’avec une interface GTK/Qt native, même si GTK/Qt restent
capables.

Il y a toutefois une distinction importante : l’interface web ne garantit pas
automatiquement une bonne application de présentation. La partie critique reste
le “runtime desktop” : gestion multi-écran, plein écran fiable, latence,
raccourcis globaux ou quasi-globaux, rendu PDF stable, préchargement, absence de
clignotement lors des transitions. Le web aide surtout côté UI/UX ; il ne
supprime pas les contraintes système.

Je verrais donc l’architecture comme ceci : une couche “moteur de présentation”
très indépendante, qui gère le document, l’état courant, les slides, les notes,
le timing et les commandes ; puis une interface web au-dessus, avec deux vues
synchronisées : presenter view et audience view. Cela permettrait même, plus
tard, d’avoir une interface distante dans un navigateur local, par exemple pour
contrôler la présentation depuis un téléphone ou une tablette sur le même
réseau.

Le point d’attention avec PDF.js est que le rendu des slides doit être traité
sérieusement. Pour une présentation, il faut probablement pré-rendre ou
précharger la page courante, la suivante et la précédente, éviter les reflows,
gérer proprement le zoom selon la résolution du projecteur, et tester les PDF
contenant beaucoup de vecteurs, d’images, de transparences ou de polices
incorporées. Il faudrait aussi décider tôt si l’objectif est uniquement PDF
statique, ou si l’application doit supporter les overlays Beamer et les notes
façon pdfpc.

Donc oui : se baser sur des technologies web est judicieux, non seulement pour
faire “plus joli”, mais surtout pour faire une vue présentateur plus
configurable, plus accessible et plus moderne. Je garderais cependant une
frontière nette entre le moteur de présentation et l’UI web, afin de ne pas
enfermer toute la logique métier dans le frontend.
