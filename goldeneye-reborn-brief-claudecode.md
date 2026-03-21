# GoldenEye Reborn — Brief de Réorientation pour Claude Code

> Document de cadrage à lire **avant toute session de développement**.
> Il complète et recadre le document d'architecture principal (`goldeneye-reborn-architecture.md`).

---

## 1. Contexte et objectif réel du projet

Ce projet est développé **pour le plaisir et pour le portfolio**.  
Il n'y a **pas d'objectif de monétisation** à court ou moyen terme.

Conséquences directes sur les priorités :

- La **jouabilité rapide** prime sur la complétude des features
- Un joueur qui clique sur un lien et joue en **10 secondes sans installation** = objectif atteint
- Le code doit être **lisible et démontrable** (c'est du portfolio)
- **Il vaut mieux 1 feature qui marche très bien que 8 features à moitié faites**

---

## 2. Scope réduit — ce qu'on construit vraiment

### Ce qui EST dans le scope

| Élément | Détail |
|--------|--------|
| **1 map** | Le bunker — bien conçue, pas de complexe ni d'archives pour l'instant |
| **3 armes max** | PP7 (pistolet), KF7 (fusil d'assaut), Shotgun — les plus emblématiques |
| **2 modes de jeu** | Deathmatch uniquement au départ, Team Deathmatch en bonus |
| **2-4 joueurs** | Pas besoin de 8 joueurs pour la démo portfolio |
| **Lobby simple** | Un lien à partager, pas de matchmaking |
| **Clavier/souris** | Support manette en Phase 3 uniquement, pas une priorité |

### Ce qui EST hors scope (pour l'instant)

- ❌ Le lean system (Phase 3+, optionnel)
- ❌ L'aim assist manette (uniquement si la manette est prioritaire)
- ❌ Le Sniper, le Lance-roquettes, les 5 autres armes
- ❌ Les maps "complexe" et "archives"
- ❌ L'anti-cheat et le matchmaking
- ❌ Les statistiques persistantes et les comptes joueurs
- ❌ Le mode "License to Kill"

---

## 3. Milestones dans l'ordre — NE PAS SAUTER D'ÉTAPE

### 🟡 Milestone 0 — Joueur local (1-2 semaines)
**Objectif : se déplacer et tirer dans une salle. Zéro réseau.**

- [ ] Un cube qui représente le joueur
- [ ] Déplacement WASD + souris (Pointer Lock API)
- [ ] Une salle construite avec BoxGeometry (pas de modèle 3D)
- [ ] Tir basique : rayon depuis la caméra, impact sur les murs
- [ ] Gravité + saut
- [ ] Le jeu tourne à `localhost:3000`

**Critère de succès** : C'est fun de se balader et de tirer sur les murs.  
**Règle** : Ne pas passer au M1 tant que le M0 n'est pas fun.

---

### 🟠 Milestone 1 — Multijoueur minimal (2-3 semaines)
**Objectif : deux joueurs se voient bouger. C'est la vraie difficulté.**

- [ ] Serveur Node.js avec WebSocket
- [ ] Chaque client envoie ses inputs (pas sa position)
- [ ] Le serveur calcule les positions et les renvoie à tous
- [ ] Deux cubes visibles dans la scène
- [ ] Testable avec deux onglets sur `localhost:3000`

**⚠️ Point de vigilance critique** : Le réseau TCP via WebSocket introduit de la latence.  
À cette étape, ne pas sur-optimiser. Faire fonctionner d'abord, optimiser ensuite.

**Critère de succès** : Deux onglets ouverts, les deux cubes bougent en temps réel.

---

### 🔴 Milestone 2 — Tir et dégâts serveur (2-3 semaines)
**C'est le boss du projet. Prendre le temps nécessaire.**

- [ ] Hit detection côté serveur (raycasting serveur avec Cannon.js/Rapier)
- [ ] Confirmation du tir envoyée au client (`hit_confirm`)
- [ ] Points de vie et mort
- [ ] Respawn simple (3 secondes, position fixe)
- [ ] HUD minimal : vie + munitions

**⚠️ La prédiction côté client et le lag compensation sont complexes.**  
Commencer par une version simple sans prédiction (le joueur accepte 50-100ms de délai).  
N'implémenter `Prediction.ts` et `Interpolation.ts` qu'après que le tir de base fonctionne.

**Critère de succès** : Deux joueurs peuvent s'éliminer et respawn.

---

### 🟢 Milestone 3 — Polish et fun (durée libre)
**Objectif : que ce soit agréable à montrer.**

- [ ] Modèles Mixamo pour les personnages (remplacer les cubes)
- [ ] Sons (tir, impact, mort) via Howler.js
- [ ] HUD complet (crosshair, scoreboard Tab, killfeed)
- [ ] Map bunker avec vraie géométrie (pas juste une salle vide)
- [ ] Pickups (armure, munitions)
- [ ] Support manette si souhaité (Gamepad API)
- [ ] Déploiement sur Hetzner

---

## 4. La règle d'or du netcode FPS

> **Le serveur est la seule source de vérité. Toujours.**

Le document d'architecture le précise, mais voici ce que ça veut dire concrètement pour chaque implémentation :

```
Client → envoie UNIQUEMENT ses inputs (WASD, souris, boutons)
Serveur → calcule TOUT (position, collision, dégâts, spawn)
Serveur → renvoie l'état complet à tous les clients
```

**Ne jamais :**
- Calculer la position finale côté client et l'envoyer au serveur
- Valider un tir côté client
- Faire confiance aux données de position reçues d'un client

**La prédiction client** (faire bouger le joueur avant la confirmation serveur) est une optimisation de confort — **pas une nécessité pour le prototype**. Milestone 2 d'abord, prédiction ensuite.

---

## 5. Stack validée — ne pas dériver

| Composant | Technologie | Statut |
|-----------|-------------|--------|
| Rendu 3D | Three.js | ✅ Validé |
| Serveur | Node.js + Express | ✅ Validé |
| Réseau | WebSocket (`ws` ou `socket.io`) | ✅ Validé |
| Physique serveur | Cannon-es (plus simple) ou Rapier (plus performant) | ✅ Au choix |
| Audio | Howler.js | ✅ Phase 3 |
| Manette | Gamepad API native | ✅ Phase 3 |
| Assets 3D | Mixamo (personnages) + Kenney.nl + Sketchfab CC0 | ✅ Phase 3 |
| Déploiement | Docker + VPS Hetzner existant | ✅ Validé |

**Ne pas introduire de nouvelles dépendances sans bonne raison.**  
Le projet est déjà techniquement ambitieux avec cette stack.

---

## 6. Assets — pipeline simplifié

### Phase 0-2 (prototype) : tout en code
```
Personnages   → BoxGeometry (un cube de la couleur du joueur)
Map           → BoxGeometry (murs, sol, obstacles simples)
Armes         → Formes géométriques simples
Effets        → Points/lignes Three.js
Sons          → Pas de son en prototype
```

### Phase 3 (polish) : assets gratuits
```
Personnages   → Mixamo (mixamo.com, gratuit avec compte Adobe)
Map           → Blender ou Sketchfab CC0
Textures PBR  → ambientCG.com / polyhaven.com (CC0)
Sons          → freesound.org (CC0/CC-BY)
```

**Pas de Blender obligatoire avant la Phase 3.**

---

## 7. Structure de fichiers prioritaire

Ne créer que les fichiers nécessaires au milestone en cours.  
Ne pas créer toute la structure dès le départ.

**Milestone 0** — créer uniquement :
```
goldeneye-reborn/
├── client/
│   ├── index.html
│   ├── main.ts          ← Three.js + boucle de rendu
│   ├── FPSCamera.ts     ← Pointer Lock + mouvement caméra
│   └── InputManager.ts  ← Clavier + souris uniquement
├── package.json
└── README.md
```

**Milestone 1** — ajouter :
```
├── server/
│   ├── index.ts         ← Express + WebSocket
│   ├── GameLoop.ts      ← Boucle 60 Hz
│   └── PlayerManager.ts ← État des joueurs
├── shared/
│   └── constants.ts     ← Vitesses, tick rate
```

**Milestone 2** — ajouter :
```
├── server/
│   ├── HitDetection.ts
│   ├── WeaponSystem.ts
│   └── physics/PhysicsWorld.ts
├── client/
│   ├── network/NetworkClient.ts
│   └── ui/HUD.ts
```

---

## 8. Ce que ce projet démontre (valeur portfolio)

Quand quelqu'un visite le portfolio et clique sur le lien du jeu, il voit :

- **Architecture temps réel** : WebSocket, game loop serveur autoritaire
- **Rendu 3D WebGL** dans le navigateur sans plugin
- **Netcode** : le problème le plus difficile du dev jeu, résolu
- **Full-stack** : client Three.js + serveur Node.js + déploiement Docker/Hetzner
- **UX immédiate** : jouable en 2 secondes, zéro installation

C'est suffisant. Pas besoin de 8 armes et 3 maps pour impressionner.

---

## 9. Définition du "projet terminé"

Le projet est considéré **terminé pour le portfolio** quand :

- [ ] Deux personnes peuvent jouer ensemble via un lien partagé
- [ ] Le jeu fonctionne sans installation (navigateur uniquement)
- [ ] Il y a au moins 1 arme qui fonctionne avec hit detection serveur
- [ ] Il y a un HUD minimal (vie, munitions, score)
- [ ] Le jeu tourne sur le VPS Hetzner
- [ ] Il y a un README clair avec un lien vers la démo

Tout le reste (armes supplémentaires, maps, manette, sons, effets visuels) est du **bonus**.

---

*Brief rédigé en complément de `goldeneye-reborn-architecture.md`.*  
*En cas de conflit entre les deux documents, ce brief a la priorité sur le scope et les priorités.*
