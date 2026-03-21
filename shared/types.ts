// ─── Math Helpers ────────────────────────────────────────────────────────────

/** Simple 3D vector tuple [x, y, z] */
export type Vec3Tuple = [number, number, number];

/** Simple 2D rotation tuple [yaw, pitch] in radians */
export type RotationTuple = [number, number];

/** Mutable 3D vector for simulation */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Mutable rotation for simulation */
export interface Rotation {
  yaw: number;
  pitch: number;
}

// ─── Input ───────────────────────────────────────────────────────────────────

/**
 * Unified input actions produced by InputManager.
 * Device-agnostic: the rest of the game only sees these values.
 */
export interface InputActions {
  /** Lateral movement: -1 (left) to 1 (right) */
  moveX: number;
  /** Forward/backward movement: -1 (back) to 1 (forward) */
  moveZ: number;
  /** Yaw delta in radians (positive = turn right) */
  lookDeltaX: number;
  /** Pitch delta in radians (positive = look up) */
  lookDeltaY: number;
  /** Jump requested this frame */
  jump: boolean;
  /** Sprint held */
  sprint: boolean;
  /** Crouch toggled this frame */
  crouch: boolean;
  /** Shoot requested this frame */
  shoot: boolean;
  /** Reload requested this frame */
  reload: boolean;
  /** Weapon slot switch (-1 = no switch, 0-3 = slot index) */
  weaponSlot: number;
}

/** Ammo state sent to client after weapon events. */
export interface AmmoUpdatePacket {
  type: 'ammo_update';
  weaponId: string;
  ammo: number;
  reloading: boolean;
}

// ─── Network Protocol ────────────────────────────────────────────────────────

/**
 * Input packet sent from client to server each frame.
 * Contains the current frame's actions plus a sequence number for prediction.
 */
export interface InputPacket {
  type: 'input';
  seq: number;
  moveX: number;
  moveZ: number;
  lookDeltaX: number;
  lookDeltaY: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
  shoot: boolean;
  reload: boolean;
  weaponSlot: number;
  /** Whether the player is using a gamepad (for aim assist). */
  useGamepad?: boolean;
  /** Client-reported aim origin when shooting (camera position). */
  aimOrigin?: Vec3Tuple;
  /** Client-reported aim direction when shooting (normalized). */
  aimDir?: Vec3Tuple;
  /** Client-reported position for pickup collection. */
  clientPos?: Vec3Tuple;
}

/** Life state of a player */
export type PlayerLifeState = 'alive' | 'dead' | 'respawning';

/** Single player state within a world state broadcast */
export interface PlayerState {
  id: string;
  position: Vec3Tuple;
  rotation: RotationTuple;
  state: PlayerLifeState;
  health: number;
  armor: number;
  crouching: boolean;
  weaponId: string;
}

/** Per-player weapon runtime state. */
export interface WeaponState {
  weaponId: string;
  ammo: number;
  reloading: boolean;
  reloadTimer: number;
  fireCooldown: number;
}

/** Server → all clients: world state broadcast at TICK_RATE */
export interface WorldStatePacket {
  type: 'state';
  tick: number;
  players: PlayerState[];
}

/** Server → single client: sent on connection */
export interface WelcomePacket {
  type: 'welcome';
  playerId: string;
  tick: number;
}

/** Server → single client: player joined the room */
export interface PlayerJoinedPacket {
  type: 'player_joined';
  playerId: string;
}

/** Server → single client: player left the room */
export interface PlayerLeftPacket {
  type: 'player_left';
  playerId: string;
}

/** Server → client: you were hit */
export interface HitConfirmPacket {
  type: 'hit_confirm';
  attackerId: string;
  damage: number;
  health: number;
}

/** Server → client: you hit someone */
export interface HitMarkerPacket {
  type: 'hit_marker';
  victimId: string;
  damage: number;
  victimHealth: number;
  headshot: boolean;
}

/** Server → client: you killed someone */
export interface KillPacket {
  type: 'kill';
  killerId: string;
  victimId: string;
}

/** Server → client: you died */
export interface DeathPacket {
  type: 'death';
  killerId: string;
}

/** Server → client: you respawned */
export interface RespawnPacket {
  type: 'respawn';
  position: Vec3Tuple;
}

/** Server → all clients: a shot was fired (for tracer rendering) */
export interface ShotFiredPacket {
  type: 'shot_fired';
  shooterId: string;
  origin: Vec3Tuple;
  end: Vec3Tuple;
  hit: boolean;
}

/** A pickup item on the map. */
export interface PickupState {
  id: number;
  type: 'armor';
  position: Vec3Tuple;
  active: boolean;
}

/** Server → all clients: pickup state sync */
export interface PickupSyncPacket {
  type: 'pickup_sync';
  pickups: PickupState[];
}

/** Server → all clients: a pickup was collected */
export interface PickupCollectedPacket {
  type: 'pickup_collected';
  pickupId: number;
  playerId: string;
}

/** Match lifecycle state */
export type MatchLifecycleState = 'waiting' | 'countdown' | 'playing' | 'ended';

/** Score entry for a player */
export interface ScoreEntry {
  playerId: string;
  kills: number;
  deaths: number;
}

/** Server → all clients: match state update */
export interface MatchStatePacket {
  type: 'match_state';
  state: MatchLifecycleState;
  timeRemaining: number;
  killLimit: number;
  scores: ScoreEntry[];
}

/** Server → all clients: match ended with final scores */
export interface MatchEndPacket {
  type: 'match_end';
  winner: string | null;
  scores: ScoreEntry[];
}

/** Union of all server-to-client message types */
export type ServerMessage =
  | WorldStatePacket
  | WelcomePacket
  | PlayerJoinedPacket
  | PlayerLeftPacket
  | HitConfirmPacket
  | HitMarkerPacket
  | KillPacket
  | DeathPacket
  | RespawnPacket
  | ShotFiredPacket
  | AmmoUpdatePacket
  | MatchStatePacket
  | MatchEndPacket
  | PickupSyncPacket
  | PickupCollectedPacket;

/** Union of all client-to-server message types */
export type ClientMessage = InputPacket;

// ─── Simulation ──────────────────────────────────────────────────────────────

/** Result of a single movement simulation step */
export interface MovementResult {
  position: Vec3;
  velocity: Vec3;
  rotation: Rotation;
  isGrounded: boolean;
}
