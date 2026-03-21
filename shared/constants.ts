// ─── Network ─────────────────────────────────────────────────────────────────

/** Port on which the Express + WebSocket server listens */
export const SERVER_PORT = 3001;

/** Server authoritative tick rate in Hz */
export const TICK_RATE = 60;

/** Milliseconds between each server tick */
export const TICK_INTERVAL_MS = 1000 / TICK_RATE;

/** Maximum number of players per room */
export const MAX_PLAYERS_PER_ROOM = 8;

// ─── Movement ────────────────────────────────────────────────────────────────

/** Walk speed in meters per second */
export const WALK_SPEED = 5.0;

/** Sprint speed in meters per second */
export const SPRINT_SPEED = 7.5;

/** Crouch speed in meters per second */
export const CROUCH_SPEED = 2.0;

/** Strafe speed multiplier relative to forward speed (1.0 = no penalty) */
export const STRAFE_MULTIPLIER = 1.0;

/** Backpedal speed multiplier (slightly slower than forward) */
export const BACKPEDAL_MULTIPLIER = 0.8;

/** Movement acceleration in m/s² (near-instant) */
export const ACCELERATION = 50.0;

/** Movement deceleration in m/s² (near-instant stop) */
export const DECELERATION = 50.0;

/** Gravity in m/s² */
export const GRAVITY = 20.0;

/** Maximum jump height in meters */
export const JUMP_HEIGHT = 1.2;

/** Air control factor (0 = no air control, 1 = full) */
export const AIR_CONTROL = 0.3;

// ─── Player Dimensions ──────────────────────────────────────────────────────

/** Standing hitbox height in meters */
export const PLAYER_HEIGHT = 1.8;

/** Player hitbox width (and depth) in meters */
export const PLAYER_WIDTH = 0.5;

/** Standing camera height in meters */
export const CAMERA_HEIGHT = 1.7;

/** Crouching hitbox height in meters */
export const CROUCH_HEIGHT = 1.0;

/** Crouching camera height in meters */
export const CROUCH_CAMERA_HEIGHT = 0.9;

/** Maximum pitch angle in radians (~89 degrees) */
export const MAX_PITCH = (89 * Math.PI) / 180;

// ─── Gamepad ─────────────────────────────────────────────────────────────────

/** Stick deadzone threshold (values below this are treated as zero) */
export const GAMEPAD_DEADZONE = 0.15;

/** Horizontal look sensitivity for gamepad */
export const GAMEPAD_SENSITIVITY_X = 2.5;

/** Vertical look sensitivity for gamepad */
export const GAMEPAD_SENSITIVITY_Y = 2.0;

// ─── Mouse ───────────────────────────────────────────────────────────────────

/** Mouse look sensitivity multiplier */
export const MOUSE_SENSITIVITY = 0.002;

// ─── Map Blockout ────────────────────────────────────────────────────────────

/** Blockout map width in meters (X axis) */
export const MAP_WIDTH = 48;

/** Blockout map length in meters (Z axis) */
export const MAP_LENGTH = 96;

/** Wall height in meters */
export const WALL_HEIGHT = 3;

// ─── Combat ─────────────────────────────────────────────────────────────────

/** Maximum player health */
export const MAX_HEALTH = 100;

/** Maximum player armor */
export const MAX_ARMOR = 100;

/** Fraction of damage absorbed by armor (0-1) */
export const ARMOR_ABSORPTION = 0.6;

/** Amount of armor granted by a pickup */
export const ARMOR_PICKUP_VALUE = 100;

/** Number of armor pickups active on the map at once */
export const ARMOR_PICKUP_COUNT = 2;

/** Time in seconds before an armor pickup respawns after being collected */
export const ARMOR_RESPAWN_TIME = 30;

/** Pickup collection radius in meters */
export const PICKUP_COLLECT_RADIUS = 2.5;

/** Damage dealt per hit (default weapon — PP7) */
export const WEAPON_DAMAGE = 25;

/** Fire rate cooldown in seconds */
export const WEAPON_COOLDOWN = 0.15;

/** Maximum weapon range in meters */
export const WEAPON_RANGE = 100;

/** Headshot damage multiplier */
export const HEADSHOT_MULTIPLIER = 3.0;

/** Body shot damage multiplier */
export const BODYSHOT_MULTIPLIER = 1.0;

/** Respawn delay in seconds after death */
export const RESPAWN_DELAY = 3.0;

/** Invulnerability duration after respawn in seconds */
export const RESPAWN_INVULNERABILITY = 2.0;

/** Distance at which bot starts shooting at player */
export const BOT_SHOOT_RANGE = 30.0;

/** Bot accuracy: probability of hitting per shot (0-1) */
export const BOT_ACCURACY = 0.4;

/** Bot fire rate cooldown in seconds (slower than player) */
export const BOT_FIRE_COOLDOWN = 0.6;

/** Duration the bot remembers where it last saw the player (seconds) */
export const BOT_MEMORY_DURATION = 4.0;

/** HP threshold below which the bot retreats to cover (percentage) */
export const BOT_RETREAT_HP_THRESHOLD = 0.3;

/** Duration of combat strafe before switching direction (seconds) */
export const BOT_STRAFE_INTERVAL = 1.2;

/** Distance at which the bot tries to retreat (too close) */
export const BOT_RETREAT_DISTANCE = 5.0;

/** Ideal combat distance the bot tries to maintain */
export const BOT_IDEAL_DISTANCE = 12.0;

/** Time the bot searches around last known position before giving up (seconds) */
export const BOT_SEARCH_DURATION = 6.0;

/** Reaction time before bot starts shooting after spotting player (seconds) */
export const BOT_REACTION_TIME = 0.5;

// ─── Weapon Feedback ────────────────────────────────────────────────────────

/** Camera recoil kick in radians (upward pitch) */
export const RECOIL_KICK = 0.03;

/** Recoil recovery speed in radians per second */
export const RECOIL_RECOVERY_SPEED = 0.2;

/** Screen shake intensity (max offset in radians) on receiving damage */
export const SCREEN_SHAKE_INTENSITY = 0.04;

/** Screen shake duration in seconds */
export const SCREEN_SHAKE_DURATION = 0.15;

/** Default camera field of view in degrees */
export const DEFAULT_FOV = 75;

/** Zoomed-in camera field of view (sniper scope) */
export const ZOOM_FOV = 30;

/** Speed of FOV transition when zooming (degrees per second) */
export const ZOOM_SPEED = 300;

/** Mouse/stick sensitivity multiplier when zoomed */
export const ZOOM_SENSITIVITY_MULTIPLIER = 0.4;

// ─── Match / Deathmatch ──────────────────────────────────────────────────────

/** Kill limit for deathmatch mode */
export const DEATHMATCH_KILL_LIMIT = 20;

/** Match time limit in seconds (10 minutes) */
export const MATCH_TIME_LIMIT = 600;

/** Countdown duration before match starts (seconds) */
export const MATCH_COUNTDOWN = 3;

/** How long the end screen is displayed (seconds) */
export const MATCH_END_DISPLAY = 10;

// ─── Aim Assist ──────────────────────────────────────────────────────────────

/** Friction factor when crosshair is near an enemy (0 = full stop, 1 = no effect) */
export const AIM_ASSIST_FRICTION = 0.4;

/** Maximum angle (radians, ~2 degrees) for server-side bullet magnetism */
export const AIM_ASSIST_MAGNETISM_ANGLE = 0.035;

/** Range within which aim assist is active (meters) */
export const AIM_ASSIST_RANGE = 40;

/** Screen-space radius in pixels for friction detection */
export const AIM_ASSIST_FRICTION_RADIUS = 80;

/** Magnetism lerp strength (0-1, how much to bend toward target) */
export const AIM_ASSIST_MAGNETISM_STRENGTH = 0.15;

// ─── Gamepad Vibration ───────────────────────────────────────────────────────

/** Vibration intensity for firing a shot (0-1) */
export const VIBRATION_SHOOT = 0.3;

/** Vibration intensity for taking damage (0-1) */
export const VIBRATION_DAMAGE = 0.5;

/** Vibration intensity for getting a kill (0-1) */
export const VIBRATION_KILL = 0.7;

/** Vibration intensity for landing a headshot (0-1) */
export const VIBRATION_HEADSHOT = 0.9;

/** Vibration intensity on death (0-1) */
export const VIBRATION_DEATH = 0.8;

// ─── Prediction ──────────────────────────────────────────────────────────────

/** Position delta threshold for triggering reconciliation */
export const RECONCILIATION_THRESHOLD = 0.1;

/** Maximum number of unacknowledged inputs to buffer */
export const MAX_PREDICTION_BUFFER = 120;

// ─── Interpolation ──────────────────────────────────────────────────────────

/** Number of ticks to buffer for entity interpolation */
export const INTERPOLATION_DELAY_TICKS = 3;

/** Maximum number of snapshots kept per remote player */
export const INTERPOLATION_BUFFER_SIZE = 10;
