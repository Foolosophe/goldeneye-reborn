# GoldenEye Reborn — Document d'Architecture

> FPS multijoueur web inspiré de GoldenEye 64, jouable au clavier/souris et à la manette.

---

## 1. Vision du projet

Recréer l'expérience multijoueur de GoldenEye 64 dans un navigateur web moderne. Le jeu est jouable sans installation, avec des graphismes contemporains (PBR, éclairage dynamique), un netcode solide, et un support complet clavier/souris + manette.

### Objectifs

- FPS multijoueur 2-8 joueurs dans le navigateur
- Modes classiques : Deathmatch, Team Deathmatch, License to Kill
- Arsenal varié fidèle à l'esprit GoldenEye
- Maps indoor fermées (bunker, complexe, archives)
- Jouable au clavier/souris ET à la manette (Xbox, PlayStation, générique)
- Zéro installation côté joueur

---

## 2. Stack technique

| Composant | Technologie | Justification |
|-----------|-------------|---------------|
| Serveur | Node.js | Event-driven, idéal pour le temps réel |
| Transport réseau | WebSocket (ws ou socket.io) | Bidirectionnel, faible latence |
| Rendu 3D | Three.js | Meilleure lib WebGL, PBR natif |
| Physique serveur | Cannon-es ou Rapier (WASM) | Collision et raycasting côté serveur |
| Audio | Howler.js | Audio spatial, cross-browser |
| Input manette | Gamepad API (native) | Supportée par tous les navigateurs modernes |
| Format 3D | glTF / GLB | Standard web, léger, PBR intégré |
| Déploiement | Docker + VPS Hetzner | Infrastructure existante, coût quasi nul |

---

## 3. Architecture système

### Vue d'ensemble

```
┌─────────────────────────────────────────────────────┐
│                NAVIGATEUR (Client)                  │
│                                                     │
│  ┌─────────────────────────────────────────────┐    │
│  │               Three.js Scene                │    │
│  │  ┌──────────┐ ┌────────┐ ┌──────────────┐  │    │
│  │  │ Renderer │ │ Camera │ │ Post-Process │  │    │
│  │  │ (WebGL2) │ │ (FPS)  │ │ (Bloom, AO)  │  │    │
│  │  └──────────┘ └────────┘ └──────────────┘  │    │
│  └─────────────────────────────────────────────┘    │
│                                                     │
│  ┌──────────────────────┐  ┌────────────────────┐   │
│  │    Input Manager     │  │   Network Client   │   │
│  │  ┌────────────────┐  │  │  ┌──────────────┐  │   │
│  │  │ Keyboard+Mouse │  │  │  │  WebSocket   │  │   │
│  │  │ Gamepad API    │  │  │  │  Prediction  │  │   │
│  │  │ Unified Output │  │  │  │  Interpolat. │  │   │
│  │  └────────────────┘  │  │  └──────────────┘  │   │
│  └──────────┬───────────┘  └─────────┬──────────┘   │
│             └──────────┬─────────────┘               │
│  ┌─────────┐  ┌───────┴────────┐  ┌─────────────┐   │
│  │  HUD    │  │ Weapon View    │  │   Audio      │   │
│  │ (HTML)  │  │ (FPS arms/gun) │  │  (Howler)    │   │
│  └─────────┘  └────────────────┘  └─────────────┘   │
└────────────────────────┬────────────────────────────┘
                         │ WebSocket (Binary/JSON)
┌────────────────────────┼────────────────────────────┐
│               NODE.JS SERVER (Autoritaire)          │
│  ┌─────────────────────┴──────────────────────┐     │
│  │          Game Loop (60 Hz)                 │     │
│  ├────────────────────────────────────────────┤     │
│  │  ┌─────────────┐  ┌────────────────────┐   │     │
│  │  │ Room/Lobby  │  │ Physics Engine     │   │     │
│  │  │ Manager     │  │ (Cannon/Rapier)    │   │     │
│  │  └─────────────┘  └────────────────────┘   │     │
│  │  ┌─────────────┐  ┌────────────────────┐   │     │
│  │  │ Weapon      │  │ Hit Detection      │   │     │
│  │  │ System      │  │ (Server Raycast)   │   │     │
│  │  └─────────────┘  └────────────────────┘   │     │
│  │  ┌─────────────┐  ┌────────────────────┐   │     │
│  │  │ Match       │  │ Player State       │   │     │
│  │  │ Manager     │  │ Synchronization    │   │     │
│  │  └─────────────┘  └────────────────────┘   │     │
│  └────────────────────────────────────────────┘     │
└─────────────────────────────────────────────────────┘
```

### Principe : serveur autoritaire

Le serveur est la seule source de vérité. Il valide tous les tirs, calcule tous les dégâts, et gère l'état du jeu. Les clients envoient uniquement leurs inputs (touches pressées, mouvements de souris/stick). Cela empêche la triche et garantit la cohérence entre joueurs.

---

## 4. Support manette (Gamepad API)

### Architecture de l'Input Manager

L'InputManager unifie les entrées clavier/souris et manette dans un format commun. Le reste du jeu ne connaît que des "actions" abstraites, jamais des touches ou boutons spécifiques.

```
┌─────────────────────────────────────────┐
│            Input Manager                │
│                                         │
│  ┌───────────────┐  ┌───────────────┐   │
│  │ Keyboard +    │  │ Gamepad API   │   │
│  │ Mouse Handler │  │ Handler       │   │
│  │               │  │               │   │
│  │ WASD → move   │  │ Left Stick →  │   │
│  │ Mouse → look  │  │   move        │   │
│  │ Click → shoot │  │ Right Stick → │   │
│  │ R → reload    │  │   look        │   │
│  │ F → interact  │  │ RT → shoot    │   │
│  │ Ctrl → crouch │  │ X → reload    │   │
│  │ Shift→ sprint │  │ B → crouch    │   │
│  │ Q/E → lean    │  │ LB/RB → lean  │   │
│  │ Tab → scores  │  │ L3 → sprint   │   │
│  └───────┬───────┘  └───────┬───────┘   │
│          └──────┬───────────┘           │
│          ┌──────┴──────┐                │
│          │  Unified    │                │
│          │  Actions    │                │
│          │             │                │
│          │ moveX: -1~1 │                │
│          │ moveZ: -1~1 │                │
│          │ lookX: Δ    │                │
│          │ lookY: Δ    │                │
│          │ shoot: bool │                │
│          │ reload: bool│                │
│          │ jump: bool  │                │
│          │ crouch: bool│                │
│          │ lean: str   │                │
│          │ sprint: bool│                │
│          └─────────────┘                │
└─────────────────────────────────────────┘
```

### Mapping manette par défaut (style FPS classique)

| Action | Xbox Controller | PlayStation | Clavier/Souris |
|--------|----------------|-------------|----------------|
| Se déplacer | Stick gauche | Stick gauche | WASD |
| Regarder/viser | Stick droit | Stick droit | Souris |
| Tirer | RT | R2 | Clic gauche |
| Viser (zoom) | LT | L2 | Clic droit |
| Recharger | X | Carré | R |
| Changer d'arme | Y | Triangle | Molette souris |
| S'accroupir (toggle) | B | Cercle | Ctrl gauche |
| Se pencher gauche | LB (en visant) | L1 (en visant) | Q (en visant) |
| Se pencher droite | RB (en visant) | R1 (en visant) | E (en visant) |
| Sprint (maintenu) | L3 (clic stick gauche) | L3 (clic stick gauche) | Shift gauche |
| Interagir | D-pad droite | D-pad droite | F |
| Sauter | A | Croix | Espace |
| Scoreboard | Back/View | Touchpad | Tab |
| Menu pause | Start/Menu | Options | Échap |

### Aim Assist (manette)

La manette nécessite un aim assist pour compenser le manque de précision par rapport à la souris. Fonctionnalités à implémenter :

- **Sticky aim** : ralentissement de la sensibilité quand le crosshair passe sur un ennemi
- **Rotation assist** : légère attraction vers la cible la plus proche du crosshair
- **Zone morte configurable** : deadzone des sticks réglable par le joueur
- **Courbe de sensibilité** : réponse non-linéaire des sticks (lent pour les micro-ajustements, rapide pour les rotations)

### Paramètres configurables

```json
{
  "gamepad": {
    "deadzone": 0.15,
    "sensitivityX": 2.5,
    "sensitivityY": 2.0,
    "invertY": false,
    "aimAssist": true,
    "aimAssistStrength": 0.3,
    "vibration": true,
    "curveType": "exponential"
  }
}
```

### Détection automatique

Le jeu détecte automatiquement les entrées utilisées et adapte l'interface :

- Si le joueur touche le clavier/souris → affiche les raccourcis clavier dans le HUD
- Si le joueur touche la manette → affiche les icônes de boutons correspondantes
- Bascule dynamique en temps réel (le joueur peut alterner)

### Vibration (Haptic Feedback)

Utilisation de l'API Gamepad pour le retour haptique :

- Vibration courte au tir
- Vibration lors de la réception de dégâts (intensité proportionnelle)
- Vibration forte à la mort
- Légère vibration lors d'un headshot confirmé

---

## 5. Structure du projet

```
goldeneye-reborn/
├── server/
│   ├── index.ts                 # Entry point (Express + WebSocket)
│   ├── GameLoop.ts              # Boucle serveur 60 Hz
│   ├── RoomManager.ts           # Lobbies, matchmaking
│   ├── MatchManager.ts          # Règles, rounds, scores, conditions de victoire
│   ├── PlayerManager.ts         # État des joueurs (position, vie, arme)
│   ├── WeaponSystem.ts          # Définition des armes, tir, rechargement
│   ├── HitDetection.ts          # Raycasting serveur, dégâts par zone
│   ├── SpawnSystem.ts           # Points de spawn, anti-spawn-kill
│   ├── MapLoader.ts             # Chargement des données de map
│   └── physics/
│       └── PhysicsWorld.ts      # Wrapper Cannon.js ou Rapier
│
├── client/
│   ├── index.html               # Page unique
│   ├── main.ts                  # Bootstrap Three.js + game loop client
│   ├── input/
│   │   ├── InputManager.ts      # Couche d'abstraction unifiée
│   │   ├── KeyboardMouse.ts     # Handler clavier + souris
│   │   ├── GamepadHandler.ts    # Handler Gamepad API + aim assist
│   │   └── InputConfig.ts       # Configuration et remapping
│   ├── network/
│   │   ├── NetworkClient.ts     # WebSocket, envoi d'inputs
│   │   ├── Prediction.ts        # Client-side prediction
│   │   └── Interpolation.ts     # Interpolation des autres joueurs
│   ├── rendering/
│   │   ├── SceneManager.ts      # Setup Three.js, lumières, post-process
│   │   ├── FPSCamera.ts         # Caméra première personne + Pointer Lock
│   │   ├── WeaponView.ts        # Modèle d'arme vu en FPS (mains + arme)
│   │   └── Effects.ts           # Muzzle flash, impacts, particules
│   ├── ui/
│   │   ├── HUD.ts               # Vie, armure, munitions, crosshair
│   │   ├── Scoreboard.ts        # Tableau des scores
│   │   ├── Killfeed.ts          # Flux des kills en haut à droite
│   │   ├── LobbyUI.ts           # Écran de lobby, sélection map/mode
│   │   └── SettingsUI.ts        # Paramètres (sensibilité, manette, audio)
│   └── audio/
│       └── AudioManager.ts      # Howler.js, audio spatial
│
├── shared/
│   ├── constants.ts             # Tick rate, vitesses, gravité
│   ├── weapons.json             # Définitions des armes (dégâts, cadence, portée)
│   ├── gamemodes.json           # Règles des modes de jeu
│   └── maps/
│       ├── bunker.json          # Données de map : spawns, pickups, collisions
│       └── complex.json
│
├── assets/
│   ├── models/                  # Modèles 3D (.glb)
│   ├── textures/                # Textures PBR
│   ├── sounds/                  # Effets sonores + musique
│   └── ui/                      # Icônes, polices
│
├── package.json
├── Dockerfile
└── README.md
```

---

## 6. Protocole réseau

### Client → Serveur (inputs uniquement)

```json
{
  "type": "input",
  "seq": 142,
  "moveX": 0.7,
  "moveZ": 1.0,
  "lookDeltaX": 3.2,
  "lookDeltaY": -1.1,
  "shoot": true,
  "reload": false,
  "jump": false,
  "crouch": true,
  "lean": "none",
  "sprint": false,
  "switchWeapon": null
}
```

Le serveur ne sait pas si le joueur utilise un clavier ou une manette. Il reçoit les mêmes données normalisées (moveX/moveZ entre -1 et 1, deltas de rotation).

### Serveur → Tous les clients (60x/sec)

```json
{
  "type": "state",
  "tick": 8451,
  "players": [
    {
      "id": "p1",
      "pos": [12.3, 1.0, -5.7],
      "rot": [0.0, 1.42],
      "hp": 80,
      "armor": 50,
      "weapon": "ak47",
      "ammo": 22,
      "state": "alive",
      "crouch": false,
      "lean": "none"
    }
  ],
  "pickups": [
    { "id": "pk3", "type": "shotgun", "active": true, "pos": [5, 0, 10] }
  ]
}
```

### Serveur → Client spécifique (événements)

```json
{ "type": "hit_confirm", "target": "p2", "damage": 25, "headshot": false }
{ "type": "kill", "killer": "p1", "victim": "p2", "weapon": "ak47", "headshot": true }
{ "type": "respawn", "pos": [20, 1, -8], "hp": 100, "armor": 0 }
{ "type": "match_end", "winner": "p1", "scores": { "p1": 25, "p2": 18 } }
```

---

## 7. Système de santé et d'armure

### Santé

- **Points de vie** : 100 HP
- **Régénération** : aucune (fidèle à GoldenEye — pas de regen moderne)
- **Soin** : pickup de body armor uniquement
- **Mort** : à 0 HP → écran de mort + respawn après 3 secondes

### Armure (Body Armor)

Fidèle à GoldenEye, l'armure absorbe une partie des dégâts avant qu'ils ne touchent la santé.

- **Armure max** : 100 points
- **Absorption** : l'armure absorbe 60% des dégâts, la santé prend les 40% restants
- **Exemple** : un tir de 20 dégâts → l'armure perd 12, la santé perd 8
- **Headshot** : les tirs à la tête ignorent 50% de l'armure (récompense la précision)
- **Départ** : 0 armure (il faut la ramasser)

### Pickups

| Pickup | Effet | Respawn |
|--------|-------|---------|
| Body Armor (vest) | +100 armure (cap à 100) | 60 secondes |
| Munitions (boîte) | +50% du chargeur max de l'arme équipée | 30 secondes |
| Arme au sol | Donne l'arme + 1 chargeur plein | 45 secondes |

Les pickups apparaissent à des points fixes sur la map. Quand un joueur en ramasse un, il disparaît et réapparaît après le délai de respawn. Le contrôle des points de pickup (savoir quand l'armure ou le lance-roquettes va respawn) est un élément stratégique important, comme dans GoldenEye.

### Système de mouvement (Movement System)

Le mouvement est la base du game feel. Il doit être fluide, réactif, et permettre les techniques avancées qui faisaient le charme de GoldenEye.

#### Déplacement de base

- **Vitesse de marche** : 5.0 m/s
- **Vitesse de course (sprint)** : 7.5 m/s (maintenir Shift / L3)
- **Vitesse accroupi** : 2.0 m/s
- **Accélération** : instantanée (pas d'inertie au démarrage, le joueur atteint la vitesse max immédiatement)
- **Décélération** : quasi-instantanée (arrêt net quand on lâche la touche, pas de glisse)
- **Gravité** : 20 m/s² (chute rapide, pas de sensation de flottement)
- **Saut** : hauteur 1.2m, pas de double saut

#### Strafe (déplacement latéral) — Fidèle à GoldenEye

Le strafe est un élément central du gameplay. Il permet de se déplacer latéralement à pleine vitesse tout en gardant le viseur sur l'ennemi.

- **Vitesse de strafe** : 100% de la vitesse de marche (pas de pénalité latérale)
- **Strafe + avancer** : vitesse diagonale normalisée (pas de speed boost en diagonale, sinon exploit)
- **Strafe-aiming** : le joueur peut strafer à pleine vitesse tout en visant/tirant, sans pénalité de précision
- **Circle-strafing** : combinaison strafe + rotation caméra pour tourner autour d'un ennemi tout en lui tirant dessus. C'est un skill fondamental du jeu, le mouvement doit être assez fluide pour le permettre naturellement.
- **Sprint + strafe** : le sprint fonctionne aussi en latéral (pas limité à l'avant)

#### Strafe à la manette

Sur manette, le strafe est naturel grâce aux deux sticks : stick gauche = déplacement (dont le strafe), stick droit = orientation de la vue. Le circle-strafe se fait en poussant le stick gauche à gauche/droite tout en tournant avec le stick droit. L'aim assist ne doit PAS interférer avec le circle-strafe (ne pas coller au joueur ennemi quand on essaie de tourner autour de lui).

#### Movement feel — Paramètres critiques

```json
{
  "movement": {
    "walkSpeed": 5.0,
    "sprintSpeed": 7.5,
    "crouchSpeed": 2.0,
    "strafeSpeedMultiplier": 1.0,
    "backpedalSpeedMultiplier": 0.8,
    "acceleration": 50.0,
    "deceleration": 50.0,
    "gravity": 20.0,
    "jumpHeight": 1.2,
    "airControl": 0.3
  }
}
```

Le `backpedalSpeedMultiplier` à 0.8 signifie que reculer est légèrement plus lent qu'avancer — ça pousse les joueurs à strafer plutôt qu'à reculer en ligne droite.

### Système de couverture (Cover System)

Le jeu intègre un système de couverture organique basé sur l'accroupissement et le lean. Pas de système "collé au mur" automatique (style Gears of War) — le cover se fait naturellement grâce au level design et aux mouvements du joueur.

#### Accroupissement (Crouch)

- **Activation** : toggle (un appui = s'accroupir, un second appui = se relever)
- **Hitbox debout** : 1.80m de haut × 0.5m de large
- **Hitbox accroupi** : 1.00m de haut × 0.5m de large
- **Hauteur caméra debout** : 1.70m
- **Hauteur caméra accroupi** : 0.90m
- **Transition** : animation fluide de 200ms (pas de snap instantané)
- **Vitesse de déplacement accroupi** : 40% de la vitesse de marche
- **Bruit de pas accroupi** : réduit de 70% (avantage furtif)
- **Précision accroupi** : +15% de précision sur les tirs (spread réduit)

#### Lean / Se pencher (optionnel, Phase 3+)

- **Activation** : maintenir LB/RB (manette) ou Q/E (clavier) en visant (LT/clic droit)
- **Angle d'inclinaison** : 15° latéralement
- **Hitbox en lean** : seule la tête et l'épaule sont exposées (~30% du corps)
- **Ne fonctionne que debout** (pas en crouch)
- **Vitesse de lean** : instantanée (feedback réactif)
- **Le joueur ne peut pas se déplacer en lean** (planté sur place)

#### Interactions avec le level design

Le cover fonctionne grâce à des éléments de map à mi-hauteur :

| Élément | Hauteur | Effet |
|---------|---------|-------|
| Muret bas | 0.8m | Cache un joueur accroupi, tête comprise |
| Muret moyen | 1.1m | Cache un joueur accroupi, tête exposée debout |
| Caisse | 0.7-1.0m | Cover mobile potentiel, protège en crouch |
| Baril | 1.0m | Cover cylindrique, moins fiable |
| Retour de mur | Variable | Cover vertical, idéal pour le lean |
| Fenêtre / ouverture | 1.2m | Tirer debout, se cacher en crouch |

#### Gameplay loop du cover

```
Joueur debout → repère un ennemi → se met derrière un muret
→ s'accroupit (Ctrl / L3) → caché, l'ennemi ne peut pas toucher
→ se relève rapidement → tire → se re-accroupit
→ ou : lean depuis un coin de mur → tire → arrête le lean

Le timing entre se relever, viser, tirer et se rebaisser
est un skill gap qui récompense les bons joueurs.
```

---

## 8. Système d'armes

### Arsenal complet (8 armes)

#### 1. PP7 (Pistol) — Arme de départ

- **Type** : Semi-automatique
- **Dégâts** : 20 (corps) / 60 (tête)
- **Cadence** : 300 coups/min (aussi vite que tu cliques)
- **Chargeur** : 7 balles
- **Rechargement** : 1.2 secondes
- **Portée** : Moyenne
- **Précision** : Très bonne (faible spread)
- **Recul** : Faible
- **Rôle** : Arme polyvalente de départ, fiable à moyenne distance, récompense la précision

#### 2. KF7 Soviet (Fusil d'assaut)

- **Type** : Automatique
- **Dégâts** : 18 (corps) / 54 (tête)
- **Cadence** : 600 coups/min
- **Chargeur** : 30 balles
- **Rechargement** : 2.0 secondes
- **Portée** : Longue
- **Précision** : Bonne au premier tir, se dégrade en tir continu (spread progressif)
- **Recul** : Moyen (monte vers le haut)
- **Rôle** : Arme principale polyvalente, efficace à toutes distances avec le contrôle du recul

#### 3. Shotgun (Fusil à pompe)

- **Type** : Pump-action
- **Dégâts** : 12 par pellet × 8 pellets = 96 max (corps) / 120 (tête, si pellets touchent)
- **Cadence** : 60 coups/min (pompage entre chaque tir)
- **Chargeur** : 5 cartouches
- **Rechargement** : 0.6 sec par cartouche (rechargement progressif, interruptible)
- **Portée** : Courte (spread important, dégâts chutent vite avec la distance)
- **Précision** : Spread conique, dévastateur de près
- **Recul** : Fort (knockback visuel)
- **Rôle** : Roi du close combat, one-shot potentiel de très près, vulnérable à distance

#### 4. Sniper Rifle (Fusil de précision)

- **Type** : Bolt-action (verrou entre chaque tir)
- **Dégâts** : 70 (corps) / 200 (tête = kill instantané)
- **Cadence** : 40 coups/min
- **Chargeur** : 5 balles
- **Rechargement** : 2.5 secondes
- **Portée** : Très longue (pas de damage drop-off)
- **Précision** : Parfaite en visée (scope zoom x4), mauvaise sans scope
- **Recul** : Fort (sort du scope après chaque tir)
- **Rôle** : One-shot headshot, punitif si le tir est raté (bolt-action lent), récompense le positionnement

#### 5. RCP-90 (SMG)

- **Type** : Automatique
- **Dégâts** : 12 (corps) / 36 (tête)
- **Cadence** : 900 coups/min (très rapide)
- **Chargeur** : 80 balles
- **Rechargement** : 3.0 secondes (gros chargeur = long reload)
- **Portée** : Moyenne-courte
- **Précision** : Moyenne (spread important mais compensé par le volume de feu)
- **Recul** : Faible par balle mais constant
- **Rôle** : Arrosage, DPS élevé de près, consomme les munitions vite, punition sévère si pris en rechargement

#### 6. Rocket Launcher (Lance-roquettes)

- **Type** : Projectile (pas hitscan, la roquette voyage)
- **Dégâts** : 150 (impact direct) / 80-40 (splash, décroît avec la distance)
- **Cadence** : 30 coups/min
- **Chargeur** : 1 roquette (rechargement après chaque tir)
- **Rechargement** : 2.5 secondes
- **Portée** : Longue (mais le projectile est esquivable)
- **Vitesse du projectile** : ~30 m/s
- **Rayon de splash** : 5 mètres
- **Rôle** : Dégâts de zone, contrôle d'espace, dangereux en espace confiné (auto-dégâts possible)

#### 7. Throwing Knives (Couteaux de lancer)

- **Type** : Projectile silencieux
- **Dégâts** : 40 (corps) / 120 (tête)
- **Cadence** : 120 lancers/min
- **Stock** : 10 couteaux (pas de rechargement, stock fixe)
- **Portée** : Courte-moyenne (chute balistique après 15m)
- **Vitesse du projectile** : ~20 m/s
- **Rôle** : Arme silencieuse (pas de bruit de tir), gratifiante en headshot, trajectoire à arc = skill weapon

#### 8. Golden Gun

- **Type** : One-shot (semi-auto)
- **Dégâts** : 200 (corps ET tête — tue toujours en un tir)
- **Cadence** : 60 coups/min
- **Chargeur** : 1 balle
- **Rechargement** : 1.5 secondes
- **Portée** : Infinie (hitscan, pas de drop-off)
- **Précision** : Parfaite
- **Rôle** : Arme ultime, disponible uniquement en pickup ou dans le mode Golden Gun. Un tir = un kill, mais un seul tir avant reload = la pression est maximale

### Multiplicateurs de dégâts par zone

- Tête : x3
- Torse : x1
- Bras : x0.7
- Jambes : x0.5

### Balance des armes — Philosophie

Chaque arme a un créneau clair et des faiblesses exploitables. Le Shotgun domine de près mais est inutile de loin. Le Sniper domine de loin mais est vulnérable en CQC. Le RCP-90 a un DPS monstrueux mais le rechargement de 3 secondes est une sentence de mort. Le Rocket Launcher contrôle l'espace mais le joueur peut se blesser lui-même. Cette asymétrie crée des choix stratégiques intéressants et encourage le contrôle des pickups sur la map.

---

## 9. Modes de jeu

### Deathmatch (Free For All)

- 2-8 joueurs, chacun pour soi
- Premier à atteindre le score limite ou meilleur score au temps imparti
- Armes de départ : PP7 + munitions
- Armes supplémentaires en pickup sur la map

### Team Deathmatch

- 2 équipes (2v2, 3v3 ou 4v4)
- Kills d'équipe cumulés
- Spawns par zone d'équipe

### License to Kill

- Un seul tir tue (multiplicateur x10 sur tous les dégâts)
- Tous les joueurs démarrent avec le PP7
- Pas de pickups d'armure
- Réflexes et positionnement > tout

### Golden Gun

- Un Golden Gun spawn sur la map
- Le joueur qui le ramasse one-shot tout le monde
- Les autres joueurs doivent le tuer pour récupérer l'arme

### Modificateurs de partie (Game Modifiers)

Les modificateurs sont des options activables dans le lobby avant de lancer une partie. Ils se combinent entre eux et avec n'importe quel mode de jeu. Fidèles aux "cheats" de GoldenEye qui rendaient les parties entre amis mémorables.

#### Turbo Mode (disponible dès le lancement)

- **Effet** : vitesse de déplacement ×2 pour tous les joueurs (marche, sprint, strafe, crouch)
- **Cadence de tir** : ×1.5 (les armes tirent plus vite)
- **Vitesse de rechargement** : ×1.5 (rechargement accéléré)
- **Vitesse des projectiles** : ×2 (roquettes et couteaux plus rapides)
- **Gameplay** : parties frénétiques, réflexes purs, chaos total
- **Combinaison favorite** : Turbo + License to Kill = mort instantanée à la vitesse de la lumière

#### DK Mode (Big Head Mode)

- **Effet** : les têtes des personnages sont 3× plus grosses
- **Impact gameplay** : les headshots sont beaucoup plus faciles → favorise la précision
- **Impact visuel** : hilarant, fidèle au cheat GoldenEye

#### Paintball Mode

- **Effet** : les impacts de balles sont remplacés par des éclaboussures de peinture colorées
- **Chaque joueur a une couleur** : les murs se couvrent de peinture au fil de la partie
- **Impact gameplay** : aucun (purement visuel), mais très satisfaisant et permet de voir d'où viennent les tirs

#### Slow Motion (Slo-Mo)

- **Effet** : tout le jeu tourne à 50% de la vitesse normale
- **Physique** : les projectiles (roquettes, couteaux) sont visibles et esquivables
- **Gameplay** : ambiance cinématique, permet de mieux viser, récompense l'anticipation

#### Melee Only

- **Effet** : aucune arme, uniquement le combat au corps à corps (karate chop GoldenEye)
- **Dégâts** : 35 (corps), 70 (tête/dos)
- **Portée** : 1.5m
- **Gameplay** : poursuite, positionnement, timing des coups

#### Rockets Only / Snipers Only / Shotguns Only

- **Effet** : tous les joueurs démarrent avec l'arme choisie, pas de pickups d'autres armes
- **Munitions** : infinies (pas de pickup de munitions non plus)
- **Gameplay** : chaque arme unique crée un style de partie complètement différent

#### Configuration dans le lobby

```json
{
  "matchSettings": {
    "mode": "deathmatch",
    "map": "bunker",
    "scoreLimit": 25,
    "timeLimit": 600,
    "modifiers": {
      "turbo": true,
      "dkMode": false,
      "paintball": true,
      "slowMotion": false,
      "meleeOnly": false,
      "weaponRestriction": null
    }
  }
}
```

Le host de la partie active/désactive les modificateurs dans le lobby. Les autres joueurs voient les options avant de lancer.

---

## 10. Game feel et satisfaction joueur

### Feedback au tir (essentiel pour le plaisir)

Chaque tir doit procurer une sensation de puissance et de précision. Voici les éléments de feedback empilés :

- **Recul visuel** : la caméra kick vers le haut à chaque tir (intensité variable par arme)
- **Muzzle flash** : éclair lumineux au bout du canon (point light éphémère + sprite)
- **Son de tir** : son percutant avec écho dans les environnements indoor
- **Éjection de douille** : particule dorée éjectée du côté de l'arme
- **Impact visuel** : décal sur le mur touché + particules de débris (béton, métal, bois selon la surface)
- **Traînée de balle** : ligne fine éphémère entre le tireur et l'impact (tracer)
- **Screen shake** : micro-secousse de la caméra proportionnelle au calibre de l'arme
- **Vibration manette** : impulsion courte synchronisée avec le tir
- **Crosshair bloom** : le crosshair s'écarte à chaque tir puis revient (feedback visuel du spread)

### Feedback à la réception de dégâts

- **Vignette rouge** : flash rouge sur les bords de l'écran, direction du tir
- **Indicateur de direction** : flèche rouge indiquant d'où vient le tir
- **Screen shake** : secousse proportionnelle aux dégâts reçus
- **Son d'impact** : bruit sourd de balle touchant le corps
- **Vibration manette** : impulsion forte, durée proportionnelle aux dégâts
- **Chromatic aberration** : léger effet d'aberration chromatique quand la vie est basse (<30 HP)
- **Heartbeat** : son de battement de cœur quand la vie est critique (<15 HP)

### Feedback au kill

- **Hit marker spécial** : le crosshair flash en rouge avec un X
- **Son de kill** : son distinctif de confirmation (le "ding" satisfaisant)
- **Vibration manette** : double impulsion rapide
- **Killfeed** : apparition dans le flux en haut à droite avec l'arme utilisée
- **Headshot bonus** : son de headshot différent (plus aigu), texte "HEADSHOT" à l'écran
- **Multi-kill** : annonces vocales pour les séries ("Double Kill", "Triple Kill", "Killing Spree")

### Killcam (Phase 3+)

- À la mort, le joueur voit un replay de 3 secondes du point de vue de son tueur
- Montre la position, l'arme, et le mouvement du tueur
- Skipable en appuyant sur n'importe quelle touche (respawn immédiat)
- Aide les nouveaux joueurs à comprendre comment ils sont morts

### Éléments de progression en match

- **Streak counter** : affichage discret du nombre de kills sans mourir
- **Best play** : à la fin du match, replay du meilleur multi-kill de la partie
- **Tableau de stats** : écran de fin avec K/D, précision, headshots, dégâts infligés, arme préférée
- **Awards** : récompenses de fin de match ("Most Deadly" = plus de kills, "Headhunter" = plus de headshots, "Survivor" = moins de morts, "Most Hated" = le joueur le plus tué)

---

## 11. Design des maps

### Principes (fidèles à GoldenEye)

- Environnements fermés/indoor : couloirs, salles, escaliers
- Lignes de vue courtes à moyennes (pas de grandes plaines)
- Multiples chemins entre chaque zone (flanking possible)
- Points de contrôle autour des pickups d'armes puissantes
- Spawns distribués avec distance minimale entre ennemis (anti-spawn-kill)

### Maps prévues

| Map | Inspiration | Taille | Joueurs |
|-----|-------------|--------|---------|
| Bunker | Bunker (GE64) | Petite | 2-4 |
| Complex | Complex (GE64) | Moyenne | 4-6 |
| Archives | Archives (GE64) | Grande | 4-8 |

---

## 12. Netcode

### Client-side prediction

Le client simule localement le mouvement du joueur dès qu'il appuie sur une touche (ou bouge le stick), sans attendre la réponse serveur. Chaque input est numéroté (sequence number). Quand le serveur renvoie l'état confirmé, le client compare et corrige si nécessaire.

### Entity interpolation

Les autres joueurs sont affichés avec un léger délai (2-3 ticks en arrière) pour lisser leur mouvement. Cela évite le "teleporting" causé par les paquets réseau irréguliers.

### Lag compensation (server-side)

Quand le serveur reçoit un tir, il "rembobine" les positions des joueurs au moment où le tireur a appuyé sur la gâchette (basé sur la latence estimée du joueur). Cela garantit que si le joueur a vu un ennemi dans son crosshair, le tir est validé.

### Flux de données

```
1. Client capture l'input (clavier/souris OU manette)
2. InputManager normalise → actions unifiées
3. Client envoie les actions + seq number au serveur
4. Client applique immédiatement le mouvement (prediction)
5. Serveur reçoit, valide, simule
6. Serveur broadcast le nouvel état à tous
7. Client reçoit l'état, corrige si sa prediction était fausse
8. Client interpole les positions des autres joueurs
```

---

## 13. Phases de développement

### Phase 1 — Prototype connecté (2-3 semaines)

- [ ] Setup projet Node.js + TypeScript + Three.js + Vite
- [ ] Scène 3D basique avec un sol et des murs (blockout gris)
- [ ] Caméra FPS avec Pointer Lock (souris)
- [ ] Mouvement complet : marche, sprint, strafe à pleine vitesse, saut
- [ ] Support manette basique (déplacement + vue avec sticks)
- [ ] Serveur WebSocket, synchronisation de 2 joueurs (cubes)
- [ ] Déplacement répliqué entre 2 navigateurs
- [ ] Circle-strafe fonctionnel et fluide

**Objectif** : deux joueurs (cubes) qui se voient bouger dans la même scène, avec un mouvement qui "feel" bien (strafe, sprint, réactivité).

### Phase 2 — Core gameplay (4-5 semaines)

- [ ] Système de tir (raycasting serveur)
- [ ] Modèle d'arme en vue FPS (PP7)
- [ ] Dégâts par zone (tête/corps/jambes)
- [ ] Système de vie + armure + respawn
- [ ] Accroupissement (crouch) : hitbox réduite, caméra basse, vitesse réduite
- [ ] Murets et covers dans la map prototype (éléments à mi-hauteur)
- [ ] Pickups : armes, munitions, body armor
- [ ] 2-3 armes supplémentaires (KF7, Shotgun, RCP-90)
- [ ] HUD : vie, armure, munitions, crosshair avec bloom
- [ ] Feedback au tir basique : recul caméra, screen shake, hit marker
- [ ] Feedback aux dégâts : vignette rouge, indicateur de direction
- [ ] Aim assist manette (sticky aim + slow-down, compatible circle-strafe)
- [ ] Vibration manette (tir, dégâts, kill, headshot)
- [ ] Mode Deathmatch complet (score, timer, conditions de victoire)
- [ ] Mode License to Kill (multiplicateur dégâts x10, pas d'armure)
- [ ] Modificateur Turbo Mode (×2 vitesse, ×1.5 cadence, activable dans le lobby)
- [ ] Lobby basique : sélection mode + map + modificateurs

**Objectif** : Deathmatch + License to Kill + Turbo Mode jouables avec un game feel déjà satisfaisant.

### Phase 3 — Maps, polish et game feel (4-6 semaines)

- [ ] Première vraie map 3D (Bunker) avec covers stratégiques
- [ ] Lean/se pencher (Q/E, LB/RB en visant)
- [ ] Éclairage PBR, ombres dynamiques, post-processing
- [ ] Effets visuels complets : muzzle flash, éjection de douilles, impacts par surface, tracers
- [ ] Audio complet : tir, pas, rechargement, ambiance, audio spatial
- [ ] Feedback avancé : chromatic aberration (low HP), heartbeat, son de headshot
- [ ] Annonces multi-kill ("Double Kill", "Triple Kill", "Killing Spree")
- [ ] Killcam (replay 3s du point de vue du tueur, skipable)
- [ ] Scoreboard complet, killfeed, écran de fin avec stats et awards
- [ ] Lobby complet : création/rejoint de partie, sélection map/mode/modificateurs
- [ ] Écran de paramètres (sensibilité, contrôles manette, audio, crosshair)
- [ ] Client-side prediction + interpolation
- [ ] Personnages Mixamo chargés et animés
- [ ] Modificateurs : DK Mode, Paintball Mode

**Objectif** : une expérience multijoueur complète, juicy, et mémorable.

### Phase 4 — Extension

- [ ] Maps supplémentaires (Complex, Archives)
- [ ] Modes supplémentaires : Golden Gun, Team Deathmatch
- [ ] Modificateurs supplémentaires : Slow Motion, Melee Only, Weapons Only
- [ ] Best play (replay du meilleur moment de la partie)
- [ ] Leaderboard persistant (base de données)
- [ ] Matchmaking automatique
- [ ] Déploiement en ligne (Docker + VPS Hetzner)
- [ ] Remapping des contrôles par le joueur

---

## 14. Stratégie de tests

**Règle absolue** : aucune phase n'est terminée tant que tous les tests ne passent pas. Les tests sont écrits en même temps que le code, pas après.

### Outils de test

| Type | Outil | Usage |
|------|-------|-------|
| Tests unitaires | Vitest | Modules serveur et client |
| Tests E2E | Playwright | Simulation multi-joueurs dans le navigateur |
| Tests de performance | Vitest bench | Tick rate serveur, FPS client, memory leaks |
| Lint | ESLint 9 (flat config) | Qualité de code |
| Typecheck | TypeScript strict | Typage statique |
| Formatter | Prettier | Formatage automatique |

### Couverture requise

- Couverture minimum par module : 80%
- Le système de dégâts, d'armure et d'armes doit être à 95%+
- Le protocole WebSocket doit être testé à 100% (chaque type de message)

### Commandes

```bash
npm test              # Tous les tests
npm run test:unit     # Unitaires seulement
npm run test:e2e      # End-to-end (lance serveur + navigateurs)
npm run test:perf     # Performance benchmarks
npm run test:coverage # Rapport de couverture
npm run ci            # Lint + typecheck + tous les tests
```

Voir `CLAUDE.md` pour le détail complet de la stratégie de tests (structure des fichiers, types de tests par couche, checklist par phase).

---

## 15. Trade-offs et décisions

| Décision | Avantage | Inconvénient |
|----------|----------|--------------|
| Web (navigateur) vs natif | Zéro installation, accessible partout | Perf limitée par WebGL, pas de 120+ FPS |
| Serveur autoritaire | Anti-triche, état cohérent | Plus complexe, latence perceptible |
| WebSocket vs WebRTC | Simple à implémenter | TCP = pas idéal pour le temps réel (head-of-line blocking) |
| Three.js vs Babylon.js | Plus populaire, plus de ressources | Babylon a un meilleur support jeu natif |
| JSON vs binaire (protocol) | Lisible, facile à debug | Plus lourd que du binaire (migrer plus tard) |
| Aim assist manette | Équité manette vs souris | Doit être finement calibré pour ne pas être OP |

### Points à revisiter en scalant

- Migrer vers WebRTC (geckos.io) pour UDP si la latence TCP pose problème
- Passer au format binaire (MessagePack ou protobuf) pour les messages réseau
- Séparer le serveur de jeu du serveur web (microservices)
- Ajouter un système de matchmaking basé sur le skill (ELO/MMR)

---

## 16. Budget et hébergement

### Coûts de développement : 0€

Tout le stack est open source et gratuit : Node.js, Three.js, Cannon.js, Howler.js, Blender (pour la 3D).

### Hébergement : existant (Hetzner)

Le projet sera hébergé sur l'infrastructure Hetzner existante, avec un domaine déjà en place.

| Élément | Coût | Détail |
|---------|------|--------|
| VPS Hetzner | Déjà payé | VPS existant, ou CX22 (~4€/mois) si besoin d'un serveur dédié au jeu |
| Domaine | Déjà payé | Sous-domaine type `play.tondomaine.com` |
| SSL | Gratuit | Let's Encrypt (certbot) |
| CDN (assets statiques) | Gratuit | Cloudflare free tier pour servir les assets 3D |

### Ressources serveur nécessaires

Un serveur Node.js FPS pour 4-8 joueurs simultanés consomme très peu :

- **RAM** : ~256-512 Mo par instance de jeu
- **CPU** : minimal hors parties actives, pic à ~10-15% d'un vCPU pendant une partie 8 joueurs
- **Bande passante** : ~50-100 Ko/s par joueur (state updates 60 Hz)
- **Stockage** : <100 Mo pour le code + assets compressés

Un VPS CX22 Hetzner (2 vCPU, 4 Go RAM) pourrait gérer 5-10 parties simultanées sans problème.

### Déploiement recommandé

```
tondomaine.com (site existant)
│
├── play.tondomaine.com          ← Serveur de jeu (Node.js + WebSocket)
│   ├── Docker container
│   ├── Nginx reverse proxy (SSL termination)
│   └── PM2 ou systemd (process manager)
│
└── Cloudflare (optionnel)       ← CDN pour les assets statiques (.glb, textures, sons)
```

### Assets 3D et audio : gratuit

| Type | Source gratuite | Licence |
|------|---------------|---------|
| Modèles 3D | Kenney.nl, Sketchfab (CC) | CC0 / CC-BY |
| Textures PBR | ambientCG, Poly Haven | CC0 |
| Sons / SFX | Freesound.org | CC0 / CC-BY |
| Musique | Kevin MacLeod, Freesound | CC-BY |
| Modélisation custom | Blender (gratuit) | — |

### Coût total estimé

| Phase | Coût mensuel |
|-------|-------------|
| Développement (local) | 0€ |
| Mise en ligne (VPS existant) | 0€ |
| Mise en ligne (VPS dédié) | ~4€/mois |
| Scaling futur (VPS + CDN) | ~10-20€/mois |

---

## 17. Workflow de développement — VS Code + Claude Code en local

### Principe

Tout le développement se fait en local sur ta machine. Le jeu est jouable dans ton navigateur à `localhost:3000` pendant tout le développement. Le déploiement sur Hetzner n'intervient que quand tu es satisfait du résultat.

### Outils nécessaires

| Outil | Rôle | Installation |
|-------|------|-------------|
| VS Code | Éditeur de code principal | [code.visualstudio.com](https://code.visualstudio.com) |
| Claude Code (extension VS Code) | Assistant IA qui code avec toi | Marketplace VS Code |
| Node.js (v20+) | Runtime serveur | [nodejs.org](https://nodejs.org) |
| npm | Gestionnaire de paquets | Inclus avec Node.js |
| Git | Versioning | [git-scm.com](https://git-scm.com) |
| Navigateur (Chrome/Firefox) | Client du jeu + DevTools | Déjà installé |
| Manette Xbox/PS (optionnel) | Test des contrôles gamepad | Branchement USB ou Bluetooth |

### Comment ça marche au quotidien

```
1. Tu ouvres VS Code dans le dossier goldeneye-reborn/
2. Tu actives Claude Code dans le panneau latéral
3. Tu décris ce que tu veux : "ajoute le système de rechargement des armes"
4. Claude Code écrit le code directement dans tes fichiers
5. Tu lances le serveur : npm start
6. Tu ouvres http://localhost:3000 dans ton navigateur
7. Tu testes, tu itères avec Claude Code
```

### Tester le multijoueur en local

Pas besoin d'internet ni de serveur distant pour tester le multi. Voici 3 méthodes :

**Méthode 1 — Deux onglets navigateur (la plus simple)**
Ouvre `localhost:3000` dans deux onglets. Chaque onglet est un joueur. Le serveur Node.js tourne en local et gère les deux connexions WebSocket. Tu alternes entre les onglets pour contrôler chaque joueur.

**Méthode 2 — Deux navigateurs (clavier + manette)**
Ouvre un onglet dans Chrome (joueur clavier/souris) et un dans Firefox (joueur manette). Branche ta manette, le joueur dans Firefox la détecte automatiquement. Tu joues contre toi-même avec deux inputs différents.

**Méthode 3 — Deux appareils sur le même réseau**
Lance le serveur avec `node server/index.js --host 0.0.0.0`. Depuis un autre appareil (téléphone, tablette, autre PC) sur le même WiFi, ouvre `http://[ton-ip-locale]:3000`. Tu as deux vrais joueurs sur deux écrans séparés.

### Commandes de développement

```bash
# Installer les dépendances
npm install

# Lancer le serveur de développement (auto-reload)
npm run dev

# Lancer le serveur en mode production
npm start

# Lancer les tests
npm test

# Build pour la production
npm run build
```

### Workflow type avec Claude Code

Tu communiques en langage naturel avec Claude Code dans VS Code. Exemples concrets :

- "Crée le fichier GameLoop.js avec une boucle serveur à 60 Hz"
- "Le tir ne fonctionne pas quand j'utilise la manette, debug ça"
- "Ajoute le Shotgun avec un spread conique de 8 pellets"
- "Optimise le rendu, j'ai des drops de FPS dans le bunker"
- "Écris les tests pour le système de dégâts par zone"

Claude Code a accès à tout ton projet, voit les erreurs dans le terminal, et peut modifier plusieurs fichiers à la fois. C'est comme coder en pair programming.

### Ce que Claude Code fait vs ce qu'il ne fait pas

**Claude Code gère :**
- Tout le code (serveur Node.js, client Three.js, WebSocket, Gamepad API)
- La structure du projet, les configs (package.json, Dockerfile)
- Le debug, les tests, l'optimisation
- Le chargement de modèles 3D existants (GLTFLoader)
- Les shaders, les effets visuels, le post-processing
- La géométrie procédurale (murs, sols, formes simples en code)

**Claude Code ne gère pas :**
- La création de modèles 3D artistiques (personnages, armes détaillées) → utilise Mixamo, Sketchfab, ou Blender
- La composition musicale → utilise des banques audio gratuites
- Le dessin de textures personnalisées → utilise ambientCG, Poly Haven

---

## 18. Personnages et assets 3D

### Pipeline d'assets (sans Blender obligatoire)

Tu n'as pas besoin de Blender pour avancer. Voici le pipeline recommandé :

```
Phase 1-2 (prototype) :
  Personnages = formes géométriques (cubes, sphères) générées en code
  Maps = géométrie Three.js (BoxGeometry, PlaneGeometry)
  Armes = formes simples en code (comme dans la preview)

Phase 3 (polish) :
  Personnages = modèles Mixamo (gratuit, prêt à l'emploi)
  Maps = modèles Sketchfab CC0 ou construites dans Blender
  Armes = modèles Sketchfab/Kenney ou Blender
  Textures = ambientCG / Poly Haven (PBR gratuit)
  Sons = Freesound.org
```

### Personnages — Mixamo (recommandé)

Mixamo (mixamo.com, gratuit avec un compte Adobe) fournit des personnages 3D riggés et animés. Le workflow est le suivant : tu choisis un modèle de personnage sur le site, tu sélectionnes les animations dont tu as besoin (idle, marche, course, tir, mort, rechargement), tu télécharges en format FBX ou glTF, et Claude Code écrit le code pour charger et animer le modèle dans Three.js avec GLTFLoader.

Animations nécessaires pour le jeu :

| Animation | Usage | Source |
|-----------|-------|--------|
| Idle | Joueur immobile | Mixamo |
| Walk | Déplacement lent | Mixamo |
| Run | Déplacement rapide | Mixamo |
| Shoot (rifle) | Tir debout | Mixamo |
| Reload | Rechargement | Mixamo |
| Death (plusieurs) | Mort (varier les animations) | Mixamo |
| Jump | Saut | Mixamo |
| Strafe left/right | Déplacement latéral | Mixamo |

### Vue FPS (tes propres mains + arme)

En vue première personne, tu ne vois que tes bras et l'arme. C'est un modèle 3D séparé, plus simple que le personnage complet. Options : modèles de bras FPS sur Sketchfab (chercher "FPS arms"), ou modélisation rapide dans Blender (juste deux bras + mains).

### Chargement dans Three.js (code géré par Claude Code)

```javascript
// Exemple de chargement d'un personnage Mixamo
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
loader.load('assets/models/soldier.glb', (gltf) => {
  const model = gltf.scene;
  const mixer = new THREE.AnimationMixer(model);

  // Charger les animations
  const idleClip = gltf.animations.find(a => a.name === 'Idle');
  const walkClip = gltf.animations.find(a => a.name === 'Walk');
  const shootClip = gltf.animations.find(a => a.name === 'Shoot');

  // Jouer l'animation idle par défaut
  mixer.clipAction(idleClip).play();

  scene.add(model);
});
```

Ce code sera entièrement géré par Claude Code. Tu n'auras qu'à placer les fichiers .glb dans le dossier `assets/models/` et Claude Code s'occupe du reste.

---

## 19. Ressources utiles

- [Three.js Documentation](https://threejs.org/docs/)
- [Gamepad API (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API)
- [Gabriel Gambetta — Fast-Paced Multiplayer](https://www.gabrielgambetta.com/client-server-game-architecture.html)
- [Valve Networking Model](https://developer.valvesoftware.com/wiki/Source_Multiplayer_Networking)
- [geckos.io — WebRTC for games](https://geckos.io)
- [Cannon.js](https://schteppe.github.io/cannon.js/)
- [Howler.js](https://howlerjs.com/)
