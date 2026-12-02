# Phase 8.3 — Dépenses consolidées et journal financier

## Source unique par opération
- campaign_ledger : vente, encaissement, autres dépenses et leurs contrepassations.
- worker_payments : avance, paie du mercredi, versement partiel, solde de départ et contrepassation.
- Aucune duplication de paiement vers campaign_ledger ; pas de migration SQL supplémentaire.

## Calcul centralisé (src/finance.ts)
Les mouvements sont normalisés en lecture avec date métier, date d'enregistrement, source, identifiant, type, montant signé, contrepartie et référence d'annulation.
- Dépenses totales payées = autres dépenses nettes + paiements ouvriers nets.
- Flux financier net = encaissements nets − dépenses totales payées.
- Solde acheteurs = ventes nettes − encaissements nets.
- Solde ouvriers = gains acquis − paiements nets (peut être négatif en cas d'avance).
- Résultat estimé sur ventes = ventes nettes − gains acquis − autres dépenses payées. Ne valorise pas le stock invendu ni les charges non saisies ; ne pas présenter comme bénéfice comptable définitif.
Les contrepassations sont des montants signés à leur date propre. Ne pas retirer les écritures d'origine du calcul en plus de compter l'annulation.

## Interface Caisse
- Total des dépenses payées, ouvriers inclus, dans les indicateurs principaux.
- Dépenses : détail des paies nettes, autres dépenses, total ; formulaire limité aux frais hors paie.
- Journal unifié, ordre chronologique décroissant, filtres Tout / Ventes / Encaissements / Dépenses (inclut paies) / Paies, recherche par nom et texte.
- 50 lignes affichées initialement puis extension par lots de 50. Les données sont lues par les API paginées existantes ; pas de pagination serveur du journal unifié à ce stade.
- Les paiements restent corrigeables dans Ouvriers uniquement. Les autres transactions restent corrigeables dans Caisse.
- En cas d'échec d'une source de lecture, aucun total partiel n'est présenté comme fiable ; saisie bloquée jusqu'à actualisation réussie.
- Les calculs de Caisse couvrent toutes les écritures enregistrées, y compris d'éventuelles dates futures. Les filtres de période seront appliqués aux rapports en 8.4.

## Recette
Scénario : 100000 DH vendus, 80000 encaissés, 30000 de gains, 22000 versés aux ouvriers, 5000 autres frais.
Attendus : dépenses payées 27000, flux net 53000, solde ouvrier net 8000, créance acheteurs 20000, résultat estimé 65000.
Annulation de 500 DH d'avance : dépenses payées diminuent de 500 et le flux net augmente de 500, sans modifier les gains acquis.
Vérifier les écritures d'origine et annulations dans le journal, les filtres et la recherche, puis le rapprochement avec Ouvriers.

Les tests exécutent réellement les fonctions de calcul TypeScript sur des données synthétiques. Les validations du navigateur iPhone et de l'API réelle restent différées. Le tableau de bord Accueil, le résultat estimé visible et les PDF sont prévus en phase 8.4. Supabase reste suspendu.
