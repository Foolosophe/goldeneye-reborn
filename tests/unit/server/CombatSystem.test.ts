import { describe, it, expect, beforeEach } from 'vitest';
import { CombatSystem } from '../../../server/CombatSystem.js';
import {
  MAX_HEALTH,
  RESPAWN_DELAY,
  RESPAWN_INVULNERABILITY,
  PLAYER_HEIGHT,
  CROUCH_HEIGHT,
} from '@shared/constants.js';
import { getWeapon, DEFAULT_WEAPON, WEAPON_LIST } from '@shared/weapons.js';

describe('CombatSystem', () => {
  let combat: CombatSystem;

  beforeEach(() => {
    combat = new CombatSystem();
  });

  // ── addPlayer ────────────────────────────────────────────────────────────

  describe('addPlayer', () => {
    it('should initialize with MAX_HEALTH', () => {
      combat.addPlayer('p1');
      expect(combat.getHealth('p1')).toBe(MAX_HEALTH);
    });

    it('should initialize as alive', () => {
      combat.addPlayer('p1');
      expect(combat.isAlive('p1')).toBe(true);
    });

    it('should initialize with 0 kills and 0 deaths', () => {
      combat.addPlayer('p1');
      expect(combat.getKills('p1')).toBe(0);
      expect(combat.getDeaths('p1')).toBe(0);
    });

    it('should initialize with default weapon', () => {
      combat.addPlayer('p1');
      expect(combat.getWeaponId('p1')).toBe(DEFAULT_WEAPON);
    });

    it('should initialize weapon with full magazine', () => {
      combat.addPlayer('p1');
      const weaponState = combat.getWeaponState('p1');
      const def = getWeapon(DEFAULT_WEAPON);
      expect(weaponState).not.toBeNull();
      expect(weaponState!.ammo).toBe(def.magazineSize);
      expect(weaponState!.reloading).toBe(false);
      expect(weaponState!.fireCooldown).toBe(0);
    });

    it('should not be invulnerable on initial add', () => {
      combat.addPlayer('p1');
      expect(combat.isInvulnerable('p1')).toBe(false);
    });
  });

  // ── removePlayer ─────────────────────────────────────────────────────────

  describe('removePlayer', () => {
    it('should remove a player so getters return defaults', () => {
      combat.addPlayer('p1');
      combat.removePlayer('p1');
      expect(combat.getHealth('p1')).toBe(0);
      expect(combat.isAlive('p1')).toBe(false);
      expect(combat.getWeaponState('p1')).toBeNull();
    });

    it('should not throw when removing a non-existent player', () => {
      expect(() => combat.removePlayer('ghost')).not.toThrow();
    });
  });

  // ── Damage calculation ───────────────────────────────────────────────────

  describe('processHit — damage calculation', () => {
    const pp7 = getWeapon('pp7');

    beforeEach(() => {
      combat.addPlayer('attacker');
      combat.addPlayer('victim');
    });

    it('should deal full damage to health', () => {
      const feetY = 0;
      const hitY = PLAYER_HEIGHT * 0.5; // mid-body
      const result = combat.processHit('attacker', 'victim', hitY, feetY, pp7);

      expect(result.hit).toBe(true);
      expect(result.damage).toBe(pp7.damage);
      expect(result.headshot).toBe(false);
      expect(combat.getHealth('victim')).toBe(MAX_HEALTH - pp7.damage);
    });

    it('should deal 0 damage without crashing', () => {
      const zeroDmgWeapon = { ...pp7, damage: 0, headshotMultiplier: 1.0 };
      const feetY = 0;
      const hitY = PLAYER_HEIGHT * 0.5;
      const result = combat.processHit('attacker', 'victim', hitY, feetY, zeroDmgWeapon);

      expect(result.hit).toBe(true);
      expect(result.damage).toBe(0);
      expect(combat.getHealth('victim')).toBe(MAX_HEALTH);
    });

    it('should apply headshot multiplier when hit is above threshold', () => {
      const feetY = 0;
      const hitY = PLAYER_HEIGHT * 0.9; // above 85% threshold
      const result = combat.processHit('attacker', 'victim', hitY, feetY, pp7);

      const expectedDamage = Math.round(pp7.damage * pp7.headshotMultiplier);
      expect(result.headshot).toBe(true);
      expect(result.damage).toBe(expectedDamage);
      expect(combat.getHealth('victim')).toBe(MAX_HEALTH - expectedDamage);
    });

    it('should not register headshot at 84% height', () => {
      const feetY = 0;
      const hitY = PLAYER_HEIGHT * 0.84;
      const result = combat.processHit('attacker', 'victim', hitY, feetY, pp7);

      expect(result.headshot).toBe(false);
      expect(result.damage).toBe(pp7.damage);
    });

    it('should not hit a dead player', () => {
      const oneHitKill = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, oneHitKill);
      expect(combat.isAlive('victim')).toBe(false);

      const result = combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, pp7);
      expect(result.hit).toBe(false);
      expect(result.victimId).toBeNull();
    });

    it('should not hit an invulnerable player', () => {
      const oneHitKill = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, oneHitKill);
      combat.respawn('victim');
      expect(combat.isInvulnerable('victim')).toBe(true);

      const result = combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, pp7);
      expect(result.hit).toBe(false);
      expect(result.victimId).toBeNull();
    });
  });

  // ── Kill detection ───────────────────────────────────────────────────────

  describe('processHit — kill detection', () => {
    const pp7 = getWeapon('pp7');

    beforeEach(() => {
      combat.addPlayer('attacker');
      combat.addPlayer('victim');
    });

    it('should kill when health reaches 0', () => {
      const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      const result = combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);

      expect(result.killed).toBe(true);
      expect(combat.isAlive('victim')).toBe(false);
      expect(combat.getHealth('victim')).toBe(0);
    });

    it('should kill when health goes below 0', () => {
      const overkillWeapon = { ...pp7, damage: MAX_HEALTH + 50, headshotMultiplier: 1.0 };
      const result = combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, overkillWeapon);

      expect(result.killed).toBe(true);
      expect(combat.getHealth('victim')).toBe(0);
    });

    it('should increment attacker kills and victim deaths on kill', () => {
      const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);

      expect(combat.getKills('attacker')).toBe(1);
      expect(combat.getDeaths('victim')).toBe(1);
    });

    it('should set respawnTimer on kill', () => {
      const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);

      const ready = combat.update(RESPAWN_DELAY + 0.01);
      expect(ready).toContain('victim');
    });

    it('should not return killed when damage is insufficient', () => {
      const result = combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, pp7);
      expect(result.killed).toBe(false);
      expect(combat.isAlive('victim')).toBe(true);
    });
  });

  // ── Respawn ──────────────────────────────────────────────────────────────

  describe('respawn', () => {
    const pp7 = getWeapon('pp7');

    beforeEach(() => {
      combat.addPlayer('p1');
      combat.addPlayer('killer');
      const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('killer', 'p1', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);
    });

    it('should reset health to MAX_HEALTH', () => {
      combat.respawn('p1');
      expect(combat.getHealth('p1')).toBe(MAX_HEALTH);
    });

    it('should set alive to true', () => {
      combat.respawn('p1');
      expect(combat.isAlive('p1')).toBe(true);
    });

    it('should grant invulnerability', () => {
      combat.respawn('p1');
      expect(combat.isInvulnerable('p1')).toBe(true);
    });

    it('should reset to default weapon with full magazine', () => {
      combat.respawn('p1');
      expect(combat.getWeaponId('p1')).toBe(DEFAULT_WEAPON);
      const def = getWeapon(DEFAULT_WEAPON);
      const ws = combat.getWeaponState('p1');
      expect(ws!.ammo).toBe(def.magazineSize);
      expect(ws!.reloading).toBe(false);
      expect(ws!.fireCooldown).toBe(0);
    });

    it('should not throw on non-existent player', () => {
      expect(() => combat.respawn('ghost')).not.toThrow();
    });

    it('should preserve kills and deaths after respawn', () => {
      expect(combat.getDeaths('p1')).toBe(1);
      combat.respawn('p1');
      expect(combat.getDeaths('p1')).toBe(1);
    });
  });

  // ── isAlive / isInvulnerable ─────────────────────────────────────────────

  describe('isAlive / isInvulnerable', () => {
    it('should return false for non-existent player', () => {
      expect(combat.isAlive('ghost')).toBe(false);
      expect(combat.isInvulnerable('ghost')).toBe(false);
    });

    it('should report invulnerability that expires over time', () => {
      combat.addPlayer('p1');
      combat.addPlayer('killer');
      const pp7 = getWeapon('pp7');
      const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('killer', 'p1', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);

      combat.respawn('p1');
      expect(combat.isInvulnerable('p1')).toBe(true);

      combat.update(RESPAWN_INVULNERABILITY + 0.01);
      expect(combat.isInvulnerable('p1')).toBe(false);
    });
  });

  // ── Weapon state ─────────────────────────────────────────────────────────

  describe('weapon state — switching, firing, reloading', () => {
    const pp7 = getWeapon('pp7');

    beforeEach(() => {
      combat.addPlayer('p1');
    });

    describe('canFire', () => {
      it('should be able to fire with default weapon and full ammo', () => {
        expect(combat.canFire('p1')).toBe(true);
      });

      it('should return false for non-existent player', () => {
        expect(combat.canFire('ghost')).toBe(false);
      });

      it('should return false while on fire cooldown', () => {
        combat.onFire('p1');
        expect(combat.canFire('p1')).toBe(false);
      });

      it('should return true after cooldown expires', () => {
        combat.onFire('p1');
        combat.update(pp7.fireRate + 0.01);
        expect(combat.canFire('p1')).toBe(true);
      });

      it('should return false while reloading', () => {
        for (let i = 0; i < pp7.magazineSize; i++) {
          combat.onFire('p1', 0);
        }
        expect(combat.getWeaponState('p1')!.reloading).toBe(true);
        expect(combat.canFire('p1')).toBe(false);
      });

      it('should return false when dead', () => {
        combat.addPlayer('killer');
        const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
        combat.processHit('killer', 'p1', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);
        expect(combat.canFire('p1')).toBe(false);
      });
    });

    describe('onFire', () => {
      it('should consume 1 ammo', () => {
        const ammoBefore = combat.getWeaponState('p1')!.ammo;
        combat.onFire('p1');
        expect(combat.getWeaponState('p1')!.ammo).toBe(ammoBefore - 1);
      });

      it('should set fire cooldown', () => {
        combat.onFire('p1');
        expect(combat.getWeaponState('p1')!.fireCooldown).toBe(pp7.fireRate);
      });

      it('should auto-reload when magazine is emptied', () => {
        for (let i = 0; i < pp7.magazineSize; i++) {
          combat.onFire('p1', 0);
        }
        const ws = combat.getWeaponState('p1')!;
        expect(ws.ammo).toBe(0);
        expect(ws.reloading).toBe(true);
        expect(ws.reloadTimer).toBe(pp7.reloadTime);
      });

      it('should accept cooldown override', () => {
        combat.onFire('p1', 0.5);
        expect(combat.getWeaponState('p1')!.fireCooldown).toBe(0.5);
      });

      it('should not crash on non-existent player', () => {
        expect(() => combat.onFire('ghost')).not.toThrow();
      });
    });

    describe('startReload', () => {
      it('should start reload when ammo is not full', () => {
        combat.onFire('p1', 0);
        combat.update(0.01);
        const started = combat.startReload('p1');
        expect(started).toBe(true);
        expect(combat.getWeaponState('p1')!.reloading).toBe(true);
      });

      it('should not reload when magazine is full', () => {
        const started = combat.startReload('p1');
        expect(started).toBe(false);
      });

      it('should not reload when already reloading', () => {
        combat.onFire('p1', 0);
        combat.startReload('p1');
        const startedAgain = combat.startReload('p1');
        expect(startedAgain).toBe(false);
      });

      it('should not reload when dead', () => {
        combat.addPlayer('killer');
        const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
        combat.processHit('killer', 'p1', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);
        expect(combat.startReload('p1')).toBe(false);
      });

      it('should return false for non-existent player', () => {
        expect(combat.startReload('ghost')).toBe(false);
      });

      it('should refill magazine when reload timer elapses', () => {
        combat.onFire('p1', 0);
        combat.startReload('p1');
        combat.update(pp7.reloadTime + 0.01);
        const ws = combat.getWeaponState('p1')!;
        expect(ws.reloading).toBe(false);
        expect(ws.ammo).toBe(pp7.magazineSize);
      });
    });

    describe('switchWeapon', () => {
      it('should switch to a valid weapon slot', () => {
        const switched = combat.switchWeapon('p1', 1);
        expect(switched).toBe(true);
        expect(combat.getWeaponId('p1')).toBe(WEAPON_LIST[1]!.id);
      });

      it('should give full magazine for new weapon', () => {
        combat.switchWeapon('p1', 1);
        const kf7 = WEAPON_LIST[1]!;
        expect(combat.getWeaponState('p1')!.ammo).toBe(kf7.magazineSize);
      });

      it('should set a brief switch delay (fireCooldown)', () => {
        combat.switchWeapon('p1', 1);
        expect(combat.getWeaponState('p1')!.fireCooldown).toBe(0.05);
      });

      it('should cancel reload when switching', () => {
        combat.onFire('p1', 0);
        combat.startReload('p1');
        combat.switchWeapon('p1', 1);
        expect(combat.getWeaponState('p1')!.reloading).toBe(false);
      });

      it('should not switch to the same weapon', () => {
        const switched = combat.switchWeapon('p1', 0);
        expect(switched).toBe(false);
      });

      it('should not switch to invalid slot (negative)', () => {
        expect(combat.switchWeapon('p1', -1)).toBe(false);
      });

      it('should not switch to invalid slot (too high)', () => {
        expect(combat.switchWeapon('p1', WEAPON_LIST.length)).toBe(false);
      });

      it('should not switch when dead', () => {
        combat.addPlayer('killer');
        const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
        combat.processHit('killer', 'p1', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);
        expect(combat.switchWeapon('p1', 1)).toBe(false);
      });

      it('should return false for non-existent player', () => {
        expect(combat.switchWeapon('ghost', 1)).toBe(false);
      });
    });
  });

  // ── update ───────────────────────────────────────────────────────────────

  describe('update', () => {
    const pp7 = getWeapon('pp7');

    beforeEach(() => {
      combat.addPlayer('p1');
    });

    it('should decrement fire cooldown', () => {
      combat.onFire('p1');
      combat.update(0.1);
      expect(combat.getWeaponState('p1')!.fireCooldown).toBeCloseTo(pp7.fireRate - 0.1, 5);
    });

    it('should decrement reload timer and complete reload', () => {
      combat.onFire('p1', 0);
      combat.startReload('p1');

      combat.update(pp7.reloadTime / 2);
      expect(combat.getWeaponState('p1')!.reloading).toBe(true);

      combat.update(pp7.reloadTime / 2 + 0.01);
      expect(combat.getWeaponState('p1')!.reloading).toBe(false);
      expect(combat.getWeaponState('p1')!.ammo).toBe(pp7.magazineSize);
    });

    it('should decrement invulnerability timer', () => {
      combat.addPlayer('killer');
      const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('killer', 'p1', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);
      combat.respawn('p1');

      combat.update(RESPAWN_INVULNERABILITY - 0.01);
      expect(combat.isInvulnerable('p1')).toBe(true);

      combat.update(0.02);
      expect(combat.isInvulnerable('p1')).toBe(false);
    });

    it('should return player ids ready to respawn', () => {
      combat.addPlayer('killer');
      const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('killer', 'p1', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);

      const notReady = combat.update(RESPAWN_DELAY - 0.1);
      expect(notReady).not.toContain('p1');

      const ready = combat.update(0.2);
      expect(ready).toContain('p1');
    });

    it('should return empty array when no one is dead', () => {
      const ready = combat.update(1.0);
      expect(ready).toEqual([]);
    });
  });

  // ── Edge cases ───────────────────────────────────────────────────────────

  describe('edge cases', () => {
    it('should return safe defaults for all getters on non-existent player', () => {
      expect(combat.getHealth('ghost')).toBe(0);
      expect(combat.isAlive('ghost')).toBe(false);
      expect(combat.isInvulnerable('ghost')).toBe(false);
      expect(combat.getKills('ghost')).toBe(0);
      expect(combat.getDeaths('ghost')).toBe(0);
      expect(combat.getWeaponState('ghost')).toBeNull();
      expect(combat.getWeaponId('ghost')).toBe(DEFAULT_WEAPON);
    });

    it('should handle processHit against non-existent victim', () => {
      combat.addPlayer('attacker');
      const pp7 = getWeapon('pp7');
      const result = combat.processHit('attacker', 'ghost', PLAYER_HEIGHT * 0.5, 0, pp7);
      expect(result.hit).toBe(false);
    });

    it('should handle multiple sequential kills correctly', () => {
      combat.addPlayer('attacker');
      combat.addPlayer('v1');
      combat.addPlayer('v2');
      const pp7 = getWeapon('pp7');
      const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };

      combat.processHit('attacker', 'v1', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);
      combat.processHit('attacker', 'v2', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);

      expect(combat.getKills('attacker')).toBe(2);
      expect(combat.getDeaths('v1')).toBe(1);
      expect(combat.getDeaths('v2')).toBe(1);
    });

    it('should re-add a player after removal', () => {
      combat.addPlayer('p1');
      combat.removePlayer('p1');
      combat.addPlayer('p1');
      expect(combat.isAlive('p1')).toBe(true);
      expect(combat.getHealth('p1')).toBe(MAX_HEALTH);
    });
  });
});
