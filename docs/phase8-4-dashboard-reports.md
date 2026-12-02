# Phase 8.4 — Accueil et rapports A4

## Accueil
Stock physique du jour (récoltés, livrés nets, ajustements, disponible), accès direct au sous-onglet Stock, actualisation et absence de chiffre fiable si le chargement échoue ou si le contrôle n'est pas activé. Le stock est arrêté à aujourd'hui au Maroc ; les indicateurs financiers couvrent toutes les écritures enregistrées, comme Caisse.
Le moteur finance.ts est partagé entre Accueil, Caisse et le bilan financier. Les dépenses payées incluent les paies nettes une seule fois ; le résultat estimé déduit les gains acquis et non les versements. Les avances peuvent produire des soldes nets négatifs. Le résultat estimé ne valorise pas le stock restant et ne constitue pas un bénéfice comptable définitif.

## Rapports
Cinq rapports : paie, récolte, acheteurs, finances et état du stock. Le stock inclut la production supplémentaire ; état de stock par jour avec ouverture, récolte, livraisons nettes, ajustements et clôture. Une annulation est comptée à sa propre date. Les soldes ne sont pas imprimés si le contrôle n'est pas activé ou si des livraisons actives sans quantité subsistent. Le bilan financier reprend les mêmes calculs signés sur la période et précise la ventilation des dépenses et le résultat estimé.
Format A4 existant conservé, 14 lignes maximum par page pour les rapports ordinaires, 9 pour les finances (libellés et note plus longs). Les signatures du rapport de paie sont conservées. Impression native iPhone, pas de nouveau service externe.

## Validation
Tests exécutables du calcul de stock sur période et tests de câblage du moteur commun. Les tests historiques ont été adaptés aux nouveaux composants et sources, sans supprimer les contrôles métier.
Le rendu visuel réel des nouveaux documents et la recette Safari doivent être vérifiés en 8.5/8.6 ; la géométrie existante ne garantit pas à elle seule l'absence de débordements pour tous les textes possibles.
Les lectures sont paginées mais les différentes requêtes ne constituent pas un instantané transactionnel unique : générer les rapports hors saisie simultanée.
Aucune migration ni réactivation ni publication de la version publique pendant cette étape.
