import { describe, it, expect, beforeEach } from 'vitest';
import { CombatSystem } from '../../../server/CombatSystem.js';
import {
  MAX_HEALTH,
  MAX_ARMOR,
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

    it('should initialize with 0 armor', () => {
      combat.addPlayer('p1');
      expect(combat.getArmor('p1')).toBe(0);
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
      expect(combat.getArmor('p1')).toBe(0);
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

    it('should deal full damage to health when armor is 0', () => {
      // Body shot at feet level (not headshot)
      const feetY = 0;
      const hitY = PLAYER_HEIGHT * 0.5; // mid-body
      const result = combat.processHit('attacker', 'victim', hitY, feetY, pp7);

      expect(result.hit).toBe(true);
      expect(result.damage).toBe(pp7.damage);
      expect(result.headshot).toBe(false);
      expect(combat.getHealth('victim')).toBe(MAX_HEALTH - pp7.damage);
    });

    it('should absorb damage with armor first, overflow to health', () => {
      combat.addArmor('victim', 50);
      // damage = 80 via a custom weapon def override
      const customWeapon = { ...pp7, damage: 80, headshotMultiplier: 1.0 };
      const feetY = 0;
      const hitY = PLAYER_HEIGHT * 0.5;
      const result = combat.processHit('attacker', 'victim', hitY, feetY, customWeapon);

      expect(result.hit).toBe(true);
      expect(result.damage).toBe(80);
      // armor=50, damage=80 => armor absorbs 50, overflow 30 goes to health
      expect(combat.getArmor('victim')).toBe(0);
      expect(combat.getHealth('victim')).toBe(MAX_HEALTH - 30);
    });

    it('should absorb all damage if armor >= damage', () => {
      combat.addArmor('victim', MAX_ARMOR);
      const feetY = 0;
      const hitY = PLAYER_HEIGHT * 0.5;
      const result = combat.processHit('attacker', 'victim', hitY, feetY, pp7);

      expect(result.hit).toBe(true);
      expect(result.damage).toBe(pp7.damage);
      // armor should absorb entirely
      expect(combat.getArmor('victim')).toBe(MAX_ARMOR - pp7.damage);
      expect(combat.getHealth('victim')).toBe(MAX_HEALTH);
    });

    it('should handle damage exactly equal to armor', () => {
      combat.addArmor('victim', pp7.damage);
      const feetY = 0;
      const hitY = PLAYER_HEIGHT * 0.5;
      combat.processHit('attacker', 'victim', hitY, feetY, pp7);

      expect(combat.getArmor('victim')).toBe(0);
      expect(combat.getHealth('victim')).toBe(MAX_HEALTH);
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
      // Kill the victim first
      const oneHitKill = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, oneHitKill);
      expect(combat.isAlive('victim')).toBe(false);

      // Try hitting again
      const result = combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, pp7);
      expect(result.hit).toBe(false);
      expect(result.victimId).toBeNull();
    });

    it('should not hit an invulnerable player', () => {
      // Respawn to make invulnerable
      // Kill first then respawn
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
      expect(combat.getHealth('victim')).toBe(0); // clamped to 0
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

      // Verify respawn timer is set by checking that update returns the player
      // after RESPAWN_DELAY has elapsed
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
      // Kill the player
      combat.addPlayer('killer');
      const lethalWeapon = { ...pp7, damage: MAX_HEALTH, headshotMultiplier: 1.0 };
      combat.processHit('killer', 'p1', PLAYER_HEIGHT * 0.5, 0, lethalWeapon);
    });

    it('should reset health to MAX_HEALTH', () => {
      combat.respawn('p1');
      expect(combat.getHealth('p1')).toBe(MAX_HEALTH);
    });

    it('should reset armor to 0', () => {
      combat.respawn('p1');
      expect(combat.getArmor('p1')).toBe(0);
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

  // ── getArmor / addArmor ──────────────────────────────────────────────────

  describe('getArmor / addArmor', () => {
    beforeEach(() => {
      combat.addPlayer('p1');
    });

    it('should return 0 armor for a new player', () => {
      expect(combat.getArmor('p1')).toBe(0);
    });

    it('should add armor correctly', () => {
      const added = combat.addArmor('p1', 50);
      expect(added).toBe(50);
      expect(combat.getArmor('p1')).toBe(50);
    });

    it('should cap armor at MAX_ARMOR', () => {
      combat.addArmor('p1', MAX_ARMOR + 50);
      expect(combat.getArmor('p1')).toBe(MAX_ARMOR);
    });

    it('should return actual amount added when capped', () => {
      combat.addArmor('p1', 80);
      const added = combat.addArmor('p1', 50);
      expect(added).toBe(MAX_ARMOR - 80);
      expect(combat.getArmor('p1')).toBe(MAX_ARMOR);
    });

    it('should return 0 when already at MAX_ARMOR', () => {
      combat.addArmor('p1', MAX_ARMOR);
      const added = combat.addArmor('p1', 10);
      expect(added).toBe(0);
      expect(combat.getArmor('p1')).toBe(MAX_ARMOR);
    });

    it('should return 0 for a non-existent player', () => {
      expect(combat.addArmor('ghost', 50)).toBe(0);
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

      // Advance time past invulnerability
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
        // Fire all ammo to trigger auto-reload
        for (let i = 0; i < pp7.magazineSize; i++) {
          combat.onFire('p1', 0); // 0 cooldown to fire rapidly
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
        combat.onFire('p1', 0); // consume one round
        combat.update(0.01); // clear cooldown partially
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
        // Switch to slot 1 (KF7)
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
        const switched = combat.switchWeapon('p1', 0); // already on slot 0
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

      // Partial tick
      combat.update(pp7.reloadTime / 2);
      expect(combat.getWeaponState('p1')!.reloading).toBe(true);

      // Complete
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

      // Not yet
      const notReady = combat.update(RESPAWN_DELAY - 0.1);
      expect(notReady).not.toContain('p1');

      // Now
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
      expect(combat.getArmor('ghost')).toBe(0);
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

    it('should handle headshot with armor — armor absorbs first then health', () => {
      combat.addPlayer('attacker');
      combat.addPlayer('victim');
      combat.addArmor('victim', 30);

      const pp7 = getWeapon('pp7');
      // PP7 headshot = 25 * 3.0 = 75 damage
      const feetY = 0;
      const hitY = PLAYER_HEIGHT * 0.9; // headshot
      const result = combat.processHit('attacker', 'victim', hitY, feetY, pp7);

      const expectedDamage = Math.round(pp7.damage * pp7.headshotMultiplier); // 75
      expect(result.damage).toBe(expectedDamage);
      expect(result.headshot).toBe(true);
      // armor=30 absorbs 30, overflow=45 goes to health
      expect(combat.getArmor('victim')).toBe(0);
      expect(combat.getHealth('victim')).toBe(MAX_HEALTH - 45);
    });

    it('should handle sniper bodyshot kill through armor', () => {
      combat.addPlayer('attacker');
      combat.addPlayer('victim');
      combat.addArmor('victim', MAX_ARMOR);

      const sniper = getWeapon('sniper');
      // Sniper body shot = 100 damage, armor=100
      // armor absorbs 100, overflow 0 -> health stays at MAX
      const result = combat.processHit('attacker', 'victim', PLAYER_HEIGHT * 0.5, 0, sniper);
      expect(result.damage).toBe(100);
      expect(combat.getArmor('victim')).toBe(0);
      expect(combat.getHealth('victim')).toBe(MAX_HEALTH);
      expect(result.killed).toBe(false);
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
