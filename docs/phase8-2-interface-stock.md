# Phase 8.2 — Interface stock

Développement sur branche uniquement, dépend de la migration en attente 8.1. Ne pas publier avant réactivation, nettoyage autorisé, migration et activation explicite du contrôle.

- Récolte conserve Pointage / Groupes / Gains et ajoute Stock. L'en-tête journalier inclut la production supplémentaire.
- Gains : une saisie agrégée facultative, quantité entière, note et aperçu du total. Un journalier peut contribuer à la récolte ou travailler sur des tâches annexes ; aucune modification automatique du salaire.
- Stock : résumé global jusqu'à aujourd'hui, récolté/livré net/ajustements, historique paginé (50 lignes) des sources et formulaire d'ajustement signé et motivé.
- Caisse : nombre de sacs obligatoire, contrôle activé obligatoire, lecture du solde à la date choisie, aperçu du solde après livraison. Le contrôle SQL final de toutes les dates reste l'autorité. Une contrepassation réintègre les sacs à sa date.
- Correction de gains : une option de reclassement permet de conserver le total physique, avec transfert depuis/vers les sacs supplémentaires et appel atomique. Les membres d'un groupe valorisé restent protégés ; remettre les sacs à zéro en les reclassant avant de corriger les membres, puis réattribuer les sacs. Ne pas compter deux fois.
- Export JSON v2 : 13 tables, y compris stock_control, daily_extra_production et stock_adjustments. Toujours non chiffré, pas de restauration automatique.

## Recette après mise en service
1. Récolte : 20 sacs de groupe, 5 individuels, 8 supplémentaires ; total 33, salaire journalier inchangé.
2. Stock : 33 récoltés, livraison de 25, solde 8 ; tentative de 9 refusée.
3. Ajustement perte 2, solde 6, motif et historique visibles.
4. Reclassement de 5 sacs individuels vers production supplémentaire lors d'un changement vers la journée : stock inchangé.
5. Annuler le bon de 25 : solde 31, livré net zéro.
6. Vérifier date picker, quatre sous-onglets, alignement des cartes et formulaires sur Safari iPhone.
7. Export JSON v2 avec les 13 tables ; vérifier confidentialité.
8. Perte réseau : ne pas afficher de stock fiable ni permettre une livraison sans réponse de stock valide ; vérifier journal avant nouvelle tentative.

Les tests de structure et de compilation ne sont pas une validation visuelle iOS ni un test E2E des API Supabase. La consolidation financière (8.3), l'accueil/PDF (8.4) restent hors périmètre.
