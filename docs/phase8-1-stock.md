# Phase 8.1 — Stock physique des sacs (préparation, base réelle suspendue)

## Périmètre et décisions
- Stock des **sacs d'olives récoltées**, pas inventaire de sacs vides.
- Réutilisation des quantités collectives (`group_harvests.sacks`) et individuelles au sac (`worker_day_compensations.quantity` lorsque `mode=individual_sacks`).
- Une quantité de production supplémentaire par journée pour les sacs qui ne figurent dans aucune de ces deux sources, notamment production des journaliers. Le mode journalier reste une rémunération d'une journée, indépendamment des sacs produits.
- Aucun nouveau groupe ou salaire créé automatiquement ; l'appartenance aux groupes conserve le sens comptable existant.
- Ajustements signés et motivés, enregistrés en ajout uniquement. Une correction d'ajustement se fait par une écriture opposée, avec motif.
- La livraison réutilise `campaign_ledger.sacks`. Après activation, le nombre de sacs est obligatoire pour toute nouvelle vente non annulée.

## Modèle
`stock_movements` : vue de lecture (security_invoker) agrégeant récoltes collectives, individuelles, supplémentaires, livraisons, contrepassations et ajustements.
`stock_daily_balances` : solde cumulé de clôture par date.
`stock_summary` : quantités récoltées, livrées, ajustements et solde jusqu'à la date courante au Maroc ; statut d'activation et nombre de livraisons historiques actives sans quantité.
`daily_extra_production` : une ligne modifiable par journée, même si le nombre de sacs est zéro.
`stock_adjustments` : journal immuable, idempotence par UUID de requête.
`stock_control` : singleton de sérialisation/activation.

Les vues s'appuient sur RLS et privilèges de lecture minimaux. Toutes les écritures supplémentaires passent par RPC propriétaire avec `auth.uid()`, `search_path=''` et privilèges EXECUTE explicites. Les helpers de validation sont dans un schéma non exposé.

## Invariants
- Stock = sacs collectifs + individuels + supplémentaires + ajustements signés − livraisons nettes.
- Validation de toutes les clôtures journalières, pas uniquement du solde actuel. Les mouvements du même jour sont agrégés, faute d'heure de récolte précise.
- Une contrepassation de livraison annule sa quantité à la date de contrepassation. Il s'agit d'une correction d'enregistrement, pas d'un retour physique automatique.
- Verrouillage commun des mutations des tables sources ; validation différée à la fin de la transaction. Ainsi, les RPC existantes de rémunération qui suppriment puis recréent une ligne restent compatibles.
- Deux RPC combinées permettent un changement de mode individuel ou une correction de quantité collective avec reclassement simultané de production supplémentaire, et refusent un écrasement si la quantité supplémentaire a changé depuis sa lecture.
- Les transactions concurrentes peuvent être refusées (stock insuffisant, conflit/serialization, deadlock) ; rafraîchir avant de réessayer. Aucun retry aveugle.

## À respecter dans l'UX 8.2
- Une seule saisie supplémentaire par jour, facultative : uniquement des sacs **non déjà inclus** dans les rémunérations au sac. Les journaliers en tâches annexes n'ont aucune quantité à saisir.
- Prévisualiser récolte totale et nouveau stock ; ne pas inventer de production à partir du salaire.
- Pour une modification de mode/quantité, demander si la production physique change ou si les sacs doivent être reclassés. Utiliser la RPC combinée si besoin ; ne pas modifier silencieusement les sacs supplémentaires.
- Pour les modifications des membres d'un groupe déjà valorisé, conserver les protections existantes ; prévoir une correction guidée avec transfert de sacs si la récolte doit être remise à zéro après livraison.
- Le contrôle SQL détecte un stock négatif et les ventes sans sacs, mais ne peut pas déterminer si deux quantités saisies manuellement désignent physiquement les mêmes sacs.
- Les vues et l'API sont des lectures en ligne. La saisie hors ligne n'est pas incluse.

## Déploiement différé
Le SQL est conservé dans `supabase/pending/phase8_1_stock.sql` et **n'est pas appliqué** à Supabase. Ce fichier n'est pas une migration enregistrée dans l'historique de production.
Ne pas fusionner/déployer le frontend qui en dépend avant la migration réelle. Ne pas activer automatiquement au démarrage.
Après réactivation autorisée : vérifier les schémas et sauvegarder la base ; nettoyer les données d'essai uniquement après accord explicite ; appliquer la migration ; vérifier les grants/RLS/advisors et les RPC ; activer le contrôle seulement après rapprochement des anciennes ventes et des quantités. Un ancien bon sans sacs doit être corrigé ou annulé avant activation. Une fois activé, le contrôle ne peut pas être désactivé via le navigateur.

Mettre à jour les sauvegardes JSON avec les trois nouvelles tables (stock_control, daily_extra_production, stock_adjustments) lors de l'intégration 8.2. Les vues ne doivent pas être exportées comme tables de données.

## Tests
Le workflow Stock SQL integration utilise un PostgreSQL 17 jetable avec un shim auth.uid() ; aucune clé ou connexion Supabase. Il rejoue les anciens fichiers SQL dans leur ordre de dépendance (les noms historiques partagent un même préfixe de date), applique le SQL en attente et exécute les tests métier puis les ventes concurrentes. Les tests sur la vraie instance, la disponibilité PostgREST et les contrôles visuels iPhone sont différés jusqu'à sa réactivation. 
