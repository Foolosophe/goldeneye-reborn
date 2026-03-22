import * as THREE from 'three';
import { SceneManager } from './rendering/SceneManager.js';
import { FPSCamera } from './rendering/FPSCamera.js';
import { InputManager } from './input/InputManager.js';
import { LocalPlayer } from './LocalPlayer.js';
import { ShootingSystem } from './ShootingSystem.js';
import { NetworkClient } from './network/NetworkClient.js';
import { Interpolation } from './network/Interpolation.js';
import { HUD } from './HUD.js';
import { TracerSystem } from './rendering/TracerSystem.js';
import { getWeapon, DEFAULT_WEAPON, WEAPON_LIST } from '@shared/weapons.js';
import { CAMERA_HEIGHT } from '@shared/constants.js';
import type { ServerMessage, PlayerState, Vec3Tuple } from '@shared/types.js';

// ── Initialize systems ────────────────────────────────────────────────────
const sceneManager = new SceneManager();
const fpsCamera = new FPSCamera(sceneManager.getCanvas());
const inputManager = new InputManager(fpsCamera);
const localPlayer = new LocalPlayer();
const shootingSystem = new ShootingSystem(sceneManager.scene);
const interpolation = new Interpolation();
const hud = new HUD();
const tracerSystem = new TracerSystem(sceneManager.scene);

// Initialize HUD with default weapon
const defaultWeaponDef = getWeapon(DEFAULT_WEAPON);
hud.setWeapon(defaultWeaponDef.name, defaultWeaponDef.magazineSize, defaultWeaponDef.magazineSize, false);

// ── Network connection ────────────────────────────────────────────────────
const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl = `${wsProtocol}//${window.location.host}/ws`;
const network = new NetworkClient(wsUrl);

let connected = false;
let spawnSynced = false;
let isDead = false;
let myKills = 0;
const remoteCrouching = new Map<string, boolean>();

const statusEl = document.getElementById('connection-status');

async function connectToServer(): Promise<void> {
  try {
    if (statusEl) statusEl.textContent = 'Connecting...';
    await network.connect();
    connected = true;
    if (statusEl) statusEl.textContent = 'Connected';
  } catch {
    connected = false;
    if (statusEl) statusEl.textContent = 'Offline — Local Mode';
  }
}

void connectToServer();

// ── Server message handler ────────────────────────────────────────────────
function handleServerMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case 'welcome':
      console.log('[NET] Welcome! I am', msg.playerId);
      if (statusEl) statusEl.textContent = `Connected — Player ${msg.playerId}`;
      break;

    case 'state': {
      const myState = msg.players.find((p) => p.id === network.playerId);
      const others = msg.players.filter((p) => p.id !== network.playerId);

      // Sync spawn position once
      if (myState && !spawnSynced) {
        localPlayer.setPosition({
          x: myState.position[0],
          y: myState.position[1],
          z: myState.position[2],
        });
        spawnSynced = true;
      }

      // Update own health from server state
      if (myState) {
        hud.setHealth(myState.health);
      }

      // Remote players
      for (const playerState of others) {
        interpolation.pushState(playerState, msg.tick);
        remoteCrouching.set(playerState.id, playerState.crouching);
        if (!sceneManager.hasPlayerMesh(playerState.id)) {
          sceneManager.addPlayerMesh(playerState.id);
        }
        // Hide dead players, show alive ones
        sceneManager.setPlayerMeshVisible(playerState.id, playerState.state === 'alive');
      }
      removeStalePlayerMeshes(msg.players);
      break;
    }

    case 'player_joined':
      if (!sceneManager.hasPlayerMesh(msg.playerId)) {
        sceneManager.addPlayerMesh(msg.playerId);
      }
      break;

    case 'player_left':
      sceneManager.removePlayerMesh(msg.playerId);
      interpolation.removePlayer(msg.playerId);
      break;

    case 'hit_confirm':
      hud.setHealth(msg.health);
      hud.showDamage();
      fpsCamera.addShake();
      break;

    case 'hit_marker':
      hud.showHitMarker(msg.victimHealth, msg.headshot);
      break;

    case 'kill':
      hud.showKill(msg.killerId, msg.victimId);
      if (msg.killerId === network.playerId) {
        myKills++;
        hud.setKills(myKills);
      }
      break;

    case 'death':
      isDead = true;
      hud.showDeathScreen(msg.killerId);
      fpsCamera.setZoom(false, 75);
      hud.setScope(false);
      break;

    case 'respawn':
      isDead = false;
      hud.hideDeathScreen();
      hud.setHealth(100);
      inputManager.resetCrouch();
      fpsCamera.setCrouching(false);
      localPlayer.setPosition({
        x: msg.position[0],
        y: msg.position[1],
        z: msg.position[2],
      });
      break;

    case 'shot_fired':
      // Don't show our own tracers from server (we render them locally)
      if (msg.shooterId !== network.playerId) {
        // Use interpolated position so the tracer starts from where the model visually is
        const shooterState = interpolation.getInterpolated(msg.shooterId);
        if (shooterState) {
          const dx = msg.end[0] - msg.origin[0];
          const dy = msg.end[1] - msg.origin[1];
          const dz = msg.end[2] - msg.origin[2];
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          // Normalize direction
          const invDist = dist > 0.01 ? 1 / dist : 0;
          const dirX = dx * invDist;
          const dirY = dy * invDist;
          const dirZ = dz * invDist;
          // Recompute origin/end from interpolated position + server direction
          const visualOrigin: Vec3Tuple = [
            shooterState.x,
            shooterState.y + CAMERA_HEIGHT,
            shooterState.z,
          ];
          const visualEnd: Vec3Tuple = [
            visualOrigin[0] + dirX * dist,
            visualOrigin[1] + dirY * dist,
            visualOrigin[2] + dirZ * dist,
          ];
          tracerSystem.addTracer(visualOrigin, visualEnd, false);
        } else {
          // Fallback: use server-provided origin/end directly
          tracerSystem.addTracer(msg.origin, msg.end, false);
        }
      }
      break;

    case 'ammo_update': {
      const weaponDef = getWeapon(msg.weaponId);
      shootingSystem.setWeapon(msg.weaponId);
      hud.setWeapon(weaponDef.name, msg.ammo, weaponDef.magazineSize, msg.reloading);
      // Unzoom when switching to a weapon that can't zoom
      if (!weaponDef.canZoom) {
        fpsCamera.setZoom(false, 75);
        hud.setScope(false);
      }
      break;
    }
  }
}

/** Remove meshes for players no longer in server state. */
function removeStalePlayerMeshes(serverPlayers: PlayerState[]): void {
  const serverIds = new Set(
    serverPlayers
      .filter((p) => p.id !== network.playerId)
      .map((p) => p.id),
  );
  for (const trackedId of interpolation.getTrackedPlayerIds()) {
    if (!serverIds.has(trackedId)) {
      sceneManager.removePlayerMesh(trackedId);
      interpolation.removePlayer(trackedId);
    }
  }
}

// ── Game loop ─────────────────────────────────────────────────────────────
const clock = new THREE.Clock();

function gameLoop(): void {
  requestAnimationFrame(gameLoop);

  const dt = Math.min(clock.getDelta(), 0.05);

  // 1. Poll input
  const actions = inputManager.poll(dt);

  // 1b. Gamepad Cross (X) triggers pointer lock when not yet locked
  if (!fpsCamera.isLocked() && inputManager.isGamepadCrossPressed()) {
    sceneManager.getCanvas().click();
  }

  // 2. Apply local movement (only when pointer is locked and alive)
  if (fpsCamera.isLocked() && !isDead) {
    // Send inputs to server (if connected)
    if (connected) {
      // When shooting, include camera position and aim direction
      let aimOrigin: Vec3Tuple | undefined;
      let aimDir: Vec3Tuple | undefined;
      if (actions.shoot) {
        const cam = fpsCamera.camera;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
        aimOrigin = [cam.position.x, cam.position.y, cam.position.z];
        aimDir = [dir.x, dir.y, dir.z];
      }
      network.sendInput(actions, aimOrigin, aimDir);
    }

    // Optimistic weapon switch: update HUD + ShootingSystem immediately
    if (actions.weaponSlot >= 0 && actions.weaponSlot < WEAPON_LIST.length) {
      const newWeapon = WEAPON_LIST[actions.weaponSlot]!;
      if (newWeapon.id !== shootingSystem.getWeapon().id) {
        shootingSystem.setWeapon(newWeapon.id);
        hud.setWeapon(newWeapon.name, newWeapon.magazineSize, newWeapon.magazineSize, false);
        // Unzoom if new weapon can't zoom
        if (!newWeapon.canZoom) {
          fpsCamera.setZoom(false, 75);
          hud.setScope(false);
        }
      }
    }

    // Local movement with collision
    localPlayer.update(actions, dt);
    const pos = localPlayer.getPosition();
    const rot = localPlayer.getRotation();
    fpsCamera.setCrouching(actions.crouch);
    fpsCamera.setPosition(pos.x, pos.y, pos.z);
    fpsCamera.applyRotation(rot.yaw, rot.pitch);

    // Zoom / ADS (only for weapons that support it)
    const currentWeaponDef = shootingSystem.getWeapon();
    const wantsZoom = inputManager.isAiming() && currentWeaponDef.canZoom;
    fpsCamera.setZoom(wantsZoom, currentWeaponDef.zoomFov);
    hud.setScope(wantsZoom);

    // Shooting
    const canShoot = actions.shoot;
    shootingSystem.setTriggerDown(canShoot);
    const firedShot = shootingSystem.update(dt, fpsCamera.camera);
    if (firedShot) {
      fpsCamera.addRecoil();
      // Local player tracer
      const cam = fpsCamera.camera;
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      const weaponRange = shootingSystem.getWeapon().range;
      const tracerOrigin: Vec3Tuple = [cam.position.x, cam.position.y, cam.position.z];
      const tracerEnd: Vec3Tuple = [
        cam.position.x + dir.x * weaponRange,
        cam.position.y + dir.y * weaponRange,
        cam.position.z + dir.z * weaponRange,
      ];
      tracerSystem.addTracer(tracerOrigin, tracerEnd, true);
    }
  }

  // 3. Process server messages
  if (connected) {
    network.processMessages(handleServerMessage);
  }

  // 4. Update remote player meshes via interpolation
  for (const playerId of interpolation.getTrackedPlayerIds()) {
    const state = interpolation.getInterpolated(playerId);
    if (state) {
      const crouching = remoteCrouching.get(playerId) ?? false;
      sceneManager.updatePlayerMesh(playerId, state.x, state.y, state.z, state.yaw, crouching);
    }
  }

  // 5. Update camera effects (recoil recovery, screen shake)
  fpsCamera.updateEffects(dt);

  // 6. Update tracers
  tracerSystem.update(dt);

  // 7. Update HUD
  hud.update(dt);

  // 8. Render
  sceneManager.render(fpsCamera.camera);
}

gameLoop();
