# Backlog Verlys

Verlys fonctionne en flux continu, sans Scrum. Les priorités ci-dessous guident les prochaines étapes.

## Première version — Superadministration et ERP

- [x] Monorepo Node.js + SQLite avec deux applications cloisonnées.
- [x] Connexion superadmin locale et sessions sécurisées.
- [x] Gestion des entreprises clientes, logos, couleurs, SIRET et coordonnées.
- [x] Création des administrateurs entreprises et de leurs utilisateurs.
- [x] Isolation stricte des données par entreprise.
- [x] Accès de superadmin à l’ERP d’une entreprise avec traçabilité.
- [x] Clients, produits, stocks initiaux et tarifs.
- [x] Devis, commandes, préparation, bons de livraison et factures.
- [x] Décrément du stock à la validation de la livraison.
- [x] TVA, numérotation automatique et export PDF des factures.
- [x] Données fictives de démonstration à la création d’une entreprise.

## Durcissement avant production

- [ ] Ajouter une protection CSRF complète et des tests automatisés de sécurité.
- [ ] Prévoir les invitations par email et la réinitialisation des mots de passe.
- [ ] Ajouter les sauvegardes automatiques de la base SQLite.
- [ ] Construire l’application mobile dans `apps/mobile`.
- [ ] Préparer les sous-domaines `app.verlys.fr` et `admin.verlys.fr`.

## URGENT — Choix de la forge souveraine

Décision non prise. Comparer les options et choisir une forge compatible avec l’ambition de souveraineté française :

- **Recommandation à évaluer : GitLab Stackhero**, environ **49 €/mois** ;
- **Alternative : Forgejo auto-hébergé** sur un VPS Scaleway ou OVHcloud.

Critères à valider : souveraineté, coût total, sauvegarde, sécurité, facilité d’administration et capacité à accompagner la croissance de Verlys.

## URGENT — Marque et domaines

- [ ] Déposer la marque **Verlys** à l’INPI, classes **9 et 42**.
- [ ] Réserver le domaine **verlys.fr**.
- [ ] Réserver le domaine **verlys.com**.

Ces actions sont à faire avant tout engagement de la marque.

## Ensuite — Contenu et pages

- [ ] Créer les pages produits.
- [ ] Créer la page pricing.
- [ ] Rédiger et publier les mentions légales.
- [ ] Compléter la landing page avec les contenus validés.

## Principes de produit

- Flux continu, pas de Scrum.
- Suite souveraine française pour les TPE/PME.
- Simplicité d’adoption et évolution avec l’équipe.
- Design System V3 « vert fun » validé, à conserver.
