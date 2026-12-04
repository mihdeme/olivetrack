# Phase 9 — V2 mobile
Objectif : actions directement accessibles, navigation par URL, pointage lisible, corrections explicites sans modifier les garanties SQL.

Première tranche : navigation et menu Ajouter, accueil orienté tâches, taille des commandes, reprise des présences uniquement (aucun salaire ni sac copié), restauration du renommage et de la suppression des groupes vides. Les transactions financières restent traçables.

Recette restante : paiement, correction financière atomique, annulation de stock, suppression sécurisée, tests navigateur et impression. Pas de migration ni déploiement en production avant validation.

Second lot: correction dialogs, payment search, cancellation from cash journal, undo new presence, date retained during session. Third lot: pending SQL for safe worker/day deletion, atomic group copy and linked stock reversals. No production schema change yet. Apply phase9_corrections.sql before publishing V2 only after SQL tests pass. Stock reversals use original effective date, preserve history, reject negative inventory. Worker/group histories are not deleted.
Fourth lot: correction financière atomique avec inverse à la date originale, nouvelle écriture à la date choisie, contrôles existants, clé d'idempotence; paiement modifiable pour le même ouvrier; suppression acheteur sans historique. Annulation simple (nouvel événement) conserve sa date actuelle. Aucun changement en production.
Fifth lot: payment batch uses explicit actual cash confirmation, only active workers with positive due, entire batch atomic and retry-safe; individual file opens payroll of selected worker. Browser CI uses 90 workers and 4 days; Chromium exports PDF, WebKit preview checked.

### 9.8 bis — lot 1
Socle de présentation mobile, actions rapides dans l’en-tête sans recouvrement, accueil compact, date native avec libellé lisible, onglets de récolte sur une ligne, liste de pointage prioritaire, actions secondaires repliables, statut textuel et paie inchangée. Sélection multiple accessible avant les 90 lignes. Dialogues React pour renommage, suppression et absence dans le carnet de récolte. Objectif CI : au moins trois lignes entièrement visibles à 390×844 et deux à 320×844 sur Chromium et WebKit. Aucun changement SQL ni production. Les autres écrans restent à harmoniser.

### 9.8 bis — lot 2
Groupes : membres repliés, recherche et filtre d’affectation. Production : collectif prioritaire, répartition détaillée repliée, confirmation intégrée des corrections. Registre : archivage confirmé dans l’application, accès direct au solde, gains cumulés repliés. Paie : date partagée visible avant la paie collective, recherche dans les lots, sélection individuelle sans deuxième liste, confirmation du versement et abandon de tentative dans des dialogues. Les quatre types de versement et les règles SQL restent inchangés. Tests navigateur étendus aux affectations, à la production, aux avances, à la date du lot et au raccourci de fiche.

### 9.8 bis — lot 3
Caisse : onglets et opérations prioritaires, indicateurs et soldes acheteurs repliés, confirmations intégrées des écritures et abandons. Stock : confirmations intégrées pour ajustements et production supplémentaire, filtre sur historique chargé. Bilans : contrôles plus compacts, impression intacte. Tests navigateur de confirmation sans écriture, filtre de stock et captures. Aucun changement des migrations ou du déploiement.

### 9.8 bis.8–9 — harmonisation et recette
ModalSheet natif partagé par les actions rapides, confirmations, corrections, lots de paie, renommage et fiches ouvrier/acheteur/statut ; contrôle de fermeture pendant les écritures et Escape natif. Revue du changement de statut dans l’application, avec détail des impacts avant validation. Confirmation d’export privé intégrée. Suppression des styles obsolètes du bouton flottant. Filtrage serveur du stock avec pagination et test synchronisé sur le chargement. Captures supplémentaires et tests de fermeture des dialogues. Aucun changement SQL ni production ; recette physique iPhone et revue visuelle finale restent nécessaires.

Recette visuelle lot 3 (six captures Chromium) : pointage compact validé visuellement, mais affectations et paiement individuel encore trop éloignés. Ajout de raccourcis de défilement, acheteur condensé et captures dédiées. Deux assertions historiques dépendaient de window.confirm : elles vérifient désormais l’étape explicite de confirmation et la recette navigateur vérifie l’absence d’écriture avant confirmation. La fixture contient une journée supplémentaire isolée pour tester un statut non verrouillé sans modifier les rapports sur les quatre jours.

Revue des captures WebKit/Chromium du commit f4b1f67 : 12 vues par moteur (dont pointage 320 px, fiches, paie collective, stock et bilans). Les cinq aperçus PDF passent sur les deux moteurs ; export A4 généré sous Chromium. Dernière assertion historique de caisse adaptée au sélecteur accessible « Acheteur » et aux actions de création/modification.
