# Phase 9 — V2 mobile
Objectif : actions directement accessibles, navigation par URL, pointage lisible, corrections explicites sans modifier les garanties SQL.

Première tranche : navigation et menu Ajouter, accueil orienté tâches, taille des commandes, reprise des présences uniquement (aucun salaire ni sac copié), restauration du renommage et de la suppression des groupes vides. Les transactions financières restent traçables.

Recette restante : paiement, correction financière atomique, annulation de stock, suppression sécurisée, tests navigateur et impression. Pas de migration ni déploiement en production avant validation.

Second lot: correction dialogs, payment search, cancellation from cash journal, undo new presence, date retained during session. Third lot: pending SQL for safe worker/day deletion, atomic group copy and linked stock reversals. No production schema change yet. Apply phase9_corrections.sql before publishing V2 only after SQL tests pass. Stock reversals use original effective date, preserve history, reject negative inventory. Worker/group histories are not deleted.
Fourth lot: correction financière atomique avec inverse à la date originale, nouvelle écriture à la date choisie, contrôles existants, clé d'idempotence; paiement modifiable pour le même ouvrier; suppression acheteur sans historique. Annulation simple (nouvel événement) conserve sa date actuelle. Aucun changement en production.
Fifth lot: payment batch uses explicit actual cash confirmation, only active workers with positive due, entire batch atomic and retry-safe; individual file opens payroll of selected worker. Browser CI uses 90 workers and 4 days; Chromium exports PDF, WebKit preview checked.