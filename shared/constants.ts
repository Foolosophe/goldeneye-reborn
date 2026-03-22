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

// ─── Bot AI ─────────────────────────────────────────────────────────────────

/** Max turn speed in radians per second */
export const BOT_TURN_SPEED = 5.0;

/** Aim error at the start of an engagement (radians, ~10°) */
export const BOT_AIM_ERROR_INITIAL = 0.18;

/** Minimum aim error after convergence (radians, ~2°) */
export const BOT_AIM_ERROR_MIN = 0.03;

/** Time in seconds for aim error to converge from initial to min */
export const BOT_AIM_CONVERGE_TIME = 1.8;

/** Max angle offset (radians) to target for the bot to decide to fire (~8°) */
export const BOT_FIRE_ANGLE = 0.14;

/** Duration in seconds between strafe direction changes in combat */
export const BOT_STRAFE_INTERVAL = 1.5;

/** Grace period in seconds: bot keeps targeting after losing LOS */
export const BOT_LOS_GRACE = 2.0;

/** Seconds without movement before bot considers itself stuck */
export const BOT_STUCK_TIMEOUT = 0.8;

// ─── Bot Burst Fire ─────────────────────────────────────────────────────────

/** Number of shots in a burst before pausing */
export const BOT_BURST_COUNT = 3;

/** Pause duration between bursts in seconds */
export const BOT_BURST_PAUSE = 0.5;

// ─── Bot Reaction & Difficulty ──────────────────────────────────────────────

/** Minimum reaction delay before first shot (seconds) */
export const BOT_REACTION_DELAY_MIN = 0.3;

/** Maximum reaction delay before first shot (seconds) */
export const BOT_REACTION_DELAY_MAX = 0.7;

/** Alert duration: time spent turning toward target before engaging (seconds) */
export const BOT_ALERT_DURATION = 0.4;

/** Distance (meters) at which bot detects enemy without LOS */
export const BOT_PROXIMITY_DETECT_RANGE = 15;

/** Distance (meters) at which bot tries to maintain in combat (won't rush you) */
export const BOT_PREFERRED_COMBAT_RANGE = 12;

/** Probability (0-1) per second that bot will crouch during combat */
export const BOT_CROUCH_CHANCE = 0.15;

/** Duration bot stays crouched (seconds) */
export const BOT_CROUCH_DURATION = 1.5;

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
