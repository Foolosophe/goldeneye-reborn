# CLAUDE.md — GoldenEye Reborn

> Ce fichier est lu automatiquement par Claude Code à l'ouverture du projet.
> Il définit les règles, conventions et exigences qualité du projet.

---

## Identité du projet

**Nom** : GoldenEye Reborn
**Type** : FPS multijoueur web inspiré de GoldenEye 64
**Stack** : Node.js + TypeScript + Three.js + WebSocket + Gamepad API
**Architecture de référence** : voir `goldeneye-reborn-architecture.md`
**Développeur** : Yohann (dev solo)

---

## Principes fondamentaux

### 1. NE JAMAIS CHOISIR LA FACILITÉ

C'est la règle numéro un du projet. Chaque décision technique doit être prise pour la qualité long terme, pas pour la rapidité court terme.

Concrètement :
- **Pas de raccourcis** : ne jamais implémenter une solution "quick and dirty" même pour un prototype. Faire bien du premier coup ou ne pas faire.
- **Pas de code jetable** : chaque ligne de code doit être écrite comme si elle allait rester en production 5 ans.
- **Pas de "on verra plus tard"** : si un pattern est bancal, on le corrige maintenant. La dette technique ne s'accumule pas sur ce projet.
- **Pas de copier-coller** : si du code se répète, il doit être factorisé immédiatement.
- **Pas de magic numbers** : toute valeur configurable doit être dans `shared/constants.ts` ou dans un fichier de config, jamais en dur dans le code.
- **Pas de any/unknown en TypeScript** : typer correctement chaque variable, chaque paramètre, chaque retour de fonction.

### 2. Maintenabilité et évolutivité

Le projet doit pouvoir évoluer dans le temps (nouvelles armes, nouveaux modes, nouvelles maps) sans refactoring massif.

**Architecture modulaire obligatoire** :
- Chaque système (armes, réseau, physique, input, audio, UI) est un module indépendant.
- Les modules communiquent via des interfaces claires (événements, callbacks typés), jamais par accès direct à l'état interne.
- Un nouveau mode de jeu doit pouvoir être ajouté en créant un fichier, sans modifier le code existant (Open/Closed Principle).
- Une nouvelle arme doit pouvoir être ajoutée en créant une entrée dans `shared/weapons.json` + un modèle 3D, sans toucher au code du WeaponSystem.

**Patterns obligatoires** :
- **Entity-Component pattern** pour les entités du jeu (joueurs, pickups, projectiles).
- **Observer/Event pattern** pour la communication entre systèmes (EventEmitter ou custom event bus).
- **Factory pattern** pour la création d'armes, pickups, et entités.
- **State machine** pour les états du joueur (alive, dead, respawning) et les états du match (lobby, countdown, playing, ended).
- **Dependency injection** quand c'est pertinent pour la testabilité.

**Conventions de code** :
- TypeScript strict mode (`strict: true` dans tsconfig.json).
- ESLint + Prettier configurés dès le premier commit.
- Nommage explicite : `calculateDamageWithArmorReduction()` pas `calcDmg()`.
- Commentaires JSDoc sur chaque fonction publique.
- Fichiers < 300 lignes. Si un fichier dépasse, il doit être découpé.
- Un fichier = une responsabilité.

### 3. Tests obligatoires à chaque phase

**AUCUNE phase n'est considérée comme terminée tant que tous les tests ne passent pas.**

Pour chaque fonctionnalité implémentée, les tests suivants DOIVENT être créés AVANT de passer à la fonctionnalité suivante :

#### Tests Backend (serveur Node.js)
- **Tests unitaires** (Vitest) :
  - Chaque module serveur a son fichier `.test.ts` associé.
  - Couverture minimum : 80% par module.
  - Tester les cas nominaux ET les edge cases (valeurs limites, inputs invalides, états impossibles).
  - Le système de dégâts, l'armure, les multiplicateurs de zone doivent avoir des tests exhaustifs.
  - Le système d'armes (cadence, rechargement, munitions) doit être testé avec des valeurs précises.

- **Tests d'intégration** :
  - Tester la boucle de jeu complète : connexion → spawn → tir → dégâts → mort → respawn.
  - Tester le cycle de vie d'un match : création → countdown → jeu → fin → scores.
  - Tester la gestion des rooms/lobbies : création, join, leave, destruction.

#### Tests API / WebSocket
- **Tests de protocole** :
  - Chaque type de message (input, state, hit_confirm, kill, respawn) doit être testé.
  - Tester les messages malformés (le serveur ne doit jamais crasher).
  - Tester la déconnexion/reconnexion d'un joueur.
  - Tester les limites (nombre max de joueurs, messages trop fréquents).

- **Tests de latence simulée** :
  - Tester le comportement avec 0ms, 50ms, 100ms, 200ms de latence simulée.
  - Vérifier que la lag compensation fonctionne correctement.
  - Vérifier que la client-side prediction est correcte.

#### Tests Frontend (client Three.js)
- **Tests unitaires** (Vitest + jsdom) :
  - InputManager : vérifier que le mapping clavier/souris ET manette produit les mêmes actions normalisées.
  - NetworkClient : tester la sérialisation/désérialisation des messages.
  - HUD : vérifier la mise à jour des valeurs (vie, armure, munitions, score).
  - WeaponSystem client : vérifier les animations, le cooldown de tir, le rechargement.

- **Tests d'intégration frontend** :
  - Tester la boucle complète : input → envoi WebSocket → réception state → mise à jour scène.
  - Tester le switch clavier ↔ manette en temps réel.
  - Tester le Pointer Lock (activation/désactivation).

#### Tests End-to-End (E2E)
- **Tests Playwright** :
  - Simuler deux joueurs (deux contextes de navigateur).
  - Joueur 1 tire sur Joueur 2 → vérifier que Joueur 2 perd de la vie.
  - Tester une partie complète : du lobby jusqu'à l'écran de fin.
  - Tester le multijoueur manette (via Gamepad API mock).

#### Tests de performance
- **Benchmark de la boucle serveur** : vérifier que le tick 60 Hz est respecté avec 8 joueurs.
- **Benchmark du rendu client** : vérifier 60 FPS stables sur la map la plus lourde.
- **Profiling mémoire** : vérifier qu'il n'y a pas de memory leaks après 10 minutes de jeu.

#### Structure des tests

```
tests/
├── unit/
│   ├── server/
│   │   ├── GameLoop.test.ts
│   │   ├── WeaponSystem.test.ts
│   │   ├── HitDetection.test.ts
│   │   ├── DamageCalculator.test.ts
│   │   ├── MatchManager.test.ts
│   │   ├── SpawnSystem.test.ts
│   │   └── RoomManager.test.ts
│   └── client/
│       ├── InputManager.test.ts
│       ├── GamepadHandler.test.ts
│       ├── NetworkClient.test.ts
│       ├── HUD.test.ts
│       └── WeaponView.test.ts
├── integration/
│   ├── match-lifecycle.test.ts
│   ├── player-connection.test.ts
│   ├── combat-system.test.ts
│   └── websocket-protocol.test.ts
├── e2e/
│   ├── multiplayer-game.test.ts
│   ├── lobby-flow.test.ts
│   └── gamepad-support.test.ts
└── performance/
    ├── server-tick-rate.bench.ts
    ├── client-fps.bench.ts
    └── memory-leak.bench.ts
```

#### Commandes de test

```bash
# Tous les tests
npm test

# Tests unitaires uniquement
npm run test:unit

# Tests d'intégration
npm run test:integration

# Tests E2E (lance un serveur + deux navigateurs)
npm run test:e2e

# Tests de performance
npm run test:perf

# Couverture de code
npm run test:coverage

# CI : tous les tests + lint + typecheck
npm run ci
```

---

## Règles pour Claude Code

### Avant de coder
1. Toujours lire `goldeneye-reborn-architecture.md` en premier pour comprendre le contexte.
2. Vérifier quelle phase de développement est en cours.
3. Ne jamais implémenter quelque chose qui n'est pas dans l'architecture sans en discuter d'abord.

### En codant
1. TypeScript strict, pas de `any`.
2. Chaque fonction publique a un commentaire JSDoc.
3. Chaque nouveau module a ses tests associés DANS LE MÊME COMMIT.
4. Respecter la structure de dossiers définie dans l'architecture.
5. Utiliser les constantes de `shared/constants.ts`, jamais de valeurs en dur.
6. Chaque arme est définie en data (`weapons.json`), pas en code.
7. Chaque mode de jeu est un module séparé qui implémente une interface commune.

### Après avoir codé
1. Lancer `npm run ci` (lint + typecheck + tests).
2. Vérifier que la couverture de test n'a pas baissé.
3. Vérifier qu'aucun `console.log` de debug ne traîne.
4. S'assurer que le serveur démarre sans erreur avec `npm run dev`.

### Git
- Commits atomiques : un commit = une fonctionnalité ou un fix.
- Messages de commit en anglais, format conventionnel : `feat:`, `fix:`, `test:`, `refactor:`, `docs:`.
- Ne jamais commit du code qui ne compile pas ou dont les tests ne passent pas.
- Branching : `main` (stable), `develop` (en cours), feature branches (`feat/weapon-system`, `feat/gamepad-support`).

---

## Stack technique détaillée

| Composant | Technologie | Version minimum |
|-----------|-------------|-----------------|
| Runtime | Node.js | 20+ |
| Langage | TypeScript | 5+ |
| Serveur HTTP | Express | 4.x |
| WebSocket | ws | 8.x |
| Rendu 3D | Three.js | r160+ |
| Physique | Cannon-es ou Rapier | Dernière stable |
| Audio | Howler.js | 2.x |
| Tests unitaires | Vitest | Dernière stable |
| Tests E2E | Playwright | Dernière stable |
| Lint | ESLint | 9+ (flat config) |
| Formatter | Prettier | 3+ |
| Bundler client | Vite | 5+ |
| Process manager (prod) | PM2 | Dernière stable |

---

## Checklist de validation par phase

### Phase 1 — Prototype connecté
- [ ] `npm run dev` lance le serveur sans erreur
- [ ] Deux onglets sur `localhost:3000` affichent la scène 3D
- [ ] Les deux joueurs se voient bouger en temps réel
- [ ] La caméra FPS fonctionne (Pointer Lock + souris)
- [ ] Mouvement complet : marche, sprint, strafe, saut
- [ ] Circle-strafe fluide et fonctionnel
- [ ] La manette fonctionne (déplacement + vue avec sticks)
- [ ] Tous les tests unitaires passent
- [ ] Tous les tests d'intégration passent
- [ ] Couverture > 80%
- [ ] `npm run ci` passe sans erreur

### Phase 2 — Core gameplay
- [ ] Le tir fonctionne (raycasting serveur)
- [ ] Les dégâts par zone sont corrects (tête x3, etc.)
- [ ] L'armure absorbe correctement les dégâts (60/40)
- [ ] L'accroupissement fonctionne (hitbox réduite à 1.0m, caméra basse, vitesse -60%)
- [ ] Les murets/covers bloquent correctement les tirs quand le joueur est accroupi
- [ ] Les pickups spawn et respawn correctement
- [ ] Au moins 4 armes fonctionnent avec des comportements distincts
- [ ] Feedback au tir basique (recul caméra, screen shake, hit marker)
- [ ] Feedback aux dégâts (vignette rouge, indicateur directionnel)
- [ ] Le mode Deathmatch est jouable de bout en bout
- [ ] Le mode License to Kill fonctionne
- [ ] Le modificateur Turbo Mode fonctionne
- [ ] Lobby basique : sélection mode + map + modificateurs
- [ ] L'aim assist manette est fonctionnel (compatible circle-strafe)
- [ ] La vibration manette répond aux événements (tir, dégâts, kill, headshot)
- [ ] Tous les tests (unit + intégration + E2E) passent
- [ ] Couverture > 80%

### Phase 3 — Maps et polish
- [ ] Lean/se pencher fonctionne (Q/E ou LB/RB en visant)
- [ ] Au moins une map avec assets 3D (modèles, textures PBR)
- [ ] Personnages Mixamo chargés et animés
- [ ] Éclairage, post-processing, effets visuels
- [ ] Effets complets : muzzle flash, douilles, impacts par surface, tracers
- [ ] Audio spatial fonctionnel (tir, pas, rechargement, ambiance)
- [ ] Feedback avancé : chromatic aberration (low HP), heartbeat, son headshot
- [ ] Annonces multi-kill ("Double Kill", "Triple Kill", "Killing Spree")
- [ ] Killcam (replay 3s, skipable)
- [ ] HUD complet et responsive
- [ ] Lobby complet avec tous les modificateurs (DK Mode, Paintball)
- [ ] Écran de fin avec stats et awards
- [ ] Paramètres joueur (sensibilité, contrôles, crosshair)
- [ ] Client-side prediction + interpolation fluides
- [ ] 60 FPS stables sur la map la plus lourde
- [ ] Tests de performance passent
- [ ] Aucun memory leak détecté

### Phase 4 — Extension et déploiement
- [ ] Maps supplémentaires (Complex, Archives)
- [ ] Modes supplémentaires : Golden Gun, Team Deathmatch
- [ ] Modificateurs supplémentaires : Slow Motion, Melee Only, Weapons Only
- [ ] Best play (replay du meilleur moment de la partie)
- [ ] Tous les modes de jeu fonctionnent
- [ ] Dockerfile optimisé
- [ ] Déployé sur Hetzner avec SSL
- [ ] Remapping des contrôles par le joueur
- [ ] Tests E2E passent en environnement de production
- [ ] Monitoring en place
