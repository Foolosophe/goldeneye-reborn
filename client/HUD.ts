import { MAX_HEALTH } from '@shared/constants.js';

/**
 * Manages the in-game HUD: health bar, kill feed, damage indicator, weapon info.
 */
export class HUD {
  private healthBar: HTMLElement;
  private healthText: HTMLElement;
  private killFeed: HTMLElement;
  private damageOverlay: HTMLElement;
  private deathScreen: HTMLElement;
  private killCount: HTMLElement;
  private enemyHealthContainer: HTMLElement;
  private enemyHealthBar: HTMLElement;
  private enemyHealthText: HTMLElement;
  private hitMarker: HTMLElement;
  private weaponName: HTMLElement;
  private ammoText: HTMLElement;
  private reloadIndicator: HTMLElement;
  private scopeOverlay: HTMLElement;
  private damageOpacity = 0;
  private enemyBarTimer = 0;
  private hitMarkerTimer = 0;

  constructor() {
    // Create HUD container
    const hud = document.getElementById('hud')!;

    // Health bar (bottom left)
    const healthContainer = document.createElement('div');
    healthContainer.id = 'health-container';
    healthContainer.innerHTML = `
      <div id="health-bar-bg">
        <div id="health-bar-fill"></div>
      </div>
      <span id="health-text">100</span>
    `;
    hud.appendChild(healthContainer);

    // Weapon info (bottom right)
    const weaponContainer = document.createElement('div');
    weaponContainer.id = 'weapon-container';
    weaponContainer.innerHTML = `
      <div id="weapon-name">PP7</div>
      <div id="ammo-text">8 / 8</div>
      <div id="reload-indicator" style="display:none">RELOADING...</div>
    `;
    hud.appendChild(weaponContainer);

    this.weaponName = document.getElementById('weapon-name') ?? weaponContainer.querySelector('#weapon-name')!;
    this.ammoText = document.getElementById('ammo-text') ?? weaponContainer.querySelector('#ammo-text')!;
    this.reloadIndicator = document.getElementById('reload-indicator') ?? weaponContainer.querySelector('#reload-indicator')!;

    // Kill count (top right)
    this.killCount = document.createElement('div');
    this.killCount.id = 'kill-count';
    this.killCount.textContent = 'Kills: 0';
    hud.appendChild(this.killCount);

    // Kill feed (top center)
    this.killFeed = document.createElement('div');
    this.killFeed.id = 'kill-feed';
    hud.appendChild(this.killFeed);

    // Damage overlay (red vignette)
    this.damageOverlay = document.createElement('div');
    this.damageOverlay.id = 'damage-overlay';
    hud.appendChild(this.damageOverlay);

    // Death screen
    this.deathScreen = document.createElement('div');
    this.deathScreen.id = 'death-screen';
    this.deathScreen.innerHTML = '<div class="death-text">YOU DIED</div><div class="death-sub">Respawning...</div>';
    this.deathScreen.style.display = 'none';
    hud.appendChild(this.deathScreen);

    // Enemy health bar (top center, appears on hit)
    this.enemyHealthContainer = document.createElement('div');
    this.enemyHealthContainer.id = 'enemy-health-container';
    this.enemyHealthContainer.innerHTML = `
      <div id="enemy-health-bar-bg">
        <div id="enemy-health-bar-fill"></div>
      </div>
      <span id="enemy-health-text">100</span>
    `;
    this.enemyHealthContainer.style.display = 'none';
    hud.appendChild(this.enemyHealthContainer);

    // Hit marker (crosshair flash)
    this.hitMarker = document.createElement('div');
    this.hitMarker.id = 'hit-marker';
    this.hitMarker.innerHTML = `
      <div class="hm hm-tl"></div>
      <div class="hm hm-tr"></div>
      <div class="hm hm-bl"></div>
      <div class="hm hm-br"></div>
    `;
    this.hitMarker.style.display = 'none';
    hud.appendChild(this.hitMarker);

    // Scope overlay (sniper zoom)
    this.scopeOverlay = document.createElement('div');
    this.scopeOverlay.id = 'scope-overlay';
    this.scopeOverlay.innerHTML = `
      <div class="scope-crosshair scope-h"></div>
      <div class="scope-crosshair scope-v"></div>
      <div class="scope-vignette"></div>
    `;
    this.scopeOverlay.style.display = 'none';
    hud.appendChild(this.scopeOverlay);

    this.enemyHealthBar = document.getElementById('enemy-health-bar-fill')!;
    this.enemyHealthText = document.getElementById('enemy-health-text')!;
    this.healthBar = document.getElementById('health-bar-fill')!;
    this.healthText = document.getElementById('health-text')!;

    this.injectStyles();
  }

  /** Update health display. */
  setHealth(health: number): void {
    const pct = Math.max(0, Math.min(100, (health / MAX_HEALTH) * 100));
    this.healthBar.style.width = `${pct}%`;
    this.healthText.textContent = String(Math.max(0, health));

    // Color: green → yellow → red
    if (pct > 60) {
      this.healthBar.style.backgroundColor = '#2ecc71';
    } else if (pct > 30) {
      this.healthBar.style.backgroundColor = '#f39c12';
    } else {
      this.healthBar.style.backgroundColor = '#e74c3c';
    }
  }

  /** Show hit marker and enemy health bar when we hit someone. */
  showHitMarker(victimHealth: number, headshot: boolean): void {
    // Hit marker flash
    this.hitMarker.style.display = 'block';
    this.hitMarkerTimer = 0.2;
    if (headshot) {
      this.hitMarker.style.color = '#ff4444';
    } else {
      this.hitMarker.style.color = '#ffffff';
    }

    // Enemy health bar
    const pct = Math.max(0, (victimHealth / MAX_HEALTH) * 100);
    this.enemyHealthBar.style.width = `${pct}%`;
    this.enemyHealthText.textContent = String(Math.max(0, victimHealth));
    this.enemyHealthContainer.style.display = 'flex';
    this.enemyBarTimer = 3.0; // Show for 3 seconds

    if (pct > 60) {
      this.enemyHealthBar.style.backgroundColor = '#e74c3c';
    } else if (pct > 30) {
      this.enemyHealthBar.style.backgroundColor = '#f39c12';
    } else {
      this.enemyHealthBar.style.backgroundColor = '#2ecc71';
    }
  }

  /** Flash red damage overlay. */
  showDamage(): void {
    this.damageOpacity = 0.6;
  }

  /** Update weapon display with optional switch animation. */
  setWeapon(name: string, ammo: number, magazineSize: number, reloading: boolean): void {
    const changed = this.weaponName.textContent !== name;
    this.weaponName.textContent = name;
    this.ammoText.textContent = `${ammo} / ${magazineSize}`;
    this.reloadIndicator.style.display = reloading ? 'block' : 'none';

    // Brief flash on weapon switch
    if (changed) {
      this.weaponName.style.opacity = '0.4';
      this.ammoText.style.opacity = '0.4';
      requestAnimationFrame(() => {
        this.weaponName.style.opacity = '1';
        this.ammoText.style.opacity = '1';
      });
    }
  }

  /** Show or hide the scope overlay. */
  setScope(visible: boolean): void {
    this.scopeOverlay.style.display = visible ? 'block' : 'none';
    // Hide the normal crosshair when scoped
    const crosshair = document.getElementById('crosshair');
    if (crosshair) crosshair.style.display = visible ? 'none' : 'block';
  }

  /** Update ammo count only. */
  setAmmo(ammo: number, magazineSize: number, reloading: boolean): void {
    this.ammoText.textContent = `${ammo} / ${magazineSize}`;
    this.reloadIndicator.style.display = reloading ? 'block' : 'none';
  }

  /** Show kill in kill feed. */
  showKill(killerId: string, victimId: string): void {
    const entry = document.createElement('div');
    entry.className = 'kill-entry';
    entry.textContent = `${killerId} → ${victimId}`;
    this.killFeed.appendChild(entry);

    // Remove after 4 seconds
    setTimeout(() => {
      entry.remove();
    }, 4000);
  }

  /** Update kill count display. */
  setKills(kills: number): void {
    this.killCount.textContent = `Kills: ${kills}`;
  }

  /** Show death screen. */
  showDeathScreen(killerId: string): void {
    this.deathScreen.style.display = 'flex';
    const sub = this.deathScreen.querySelector('.death-sub') as HTMLElement;
    sub.textContent = `Killed by ${killerId} — Respawning...`;
  }

  /** Hide death screen. */
  hideDeathScreen(): void {
    this.deathScreen.style.display = 'none';
  }

  /** Update per frame (fade damage overlay, timers). */
  update(dt: number): void {
    if (this.damageOpacity > 0) {
      this.damageOpacity = Math.max(0, this.damageOpacity - dt * 2);
      this.damageOverlay.style.opacity = String(this.damageOpacity);
    }

    // Hit marker fade
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) {
        this.hitMarker.style.display = 'none';
      }
    }

    // Enemy health bar fade
    if (this.enemyBarTimer > 0) {
      this.enemyBarTimer -= dt;
      if (this.enemyBarTimer <= 0) {
        this.enemyHealthContainer.style.display = 'none';
      }
    }
  }

  private injectStyles(): void {
    const style = document.createElement('style');
    style.textContent = `
      #health-container {
        position: absolute; bottom: 20px; left: 20px;
        display: flex; align-items: center; gap: 10px;
        pointer-events: none;
      }
      #health-bar-bg {
        width: 200px; height: 20px;
        background: rgba(0,0,0,0.6);
        border: 1px solid rgba(255,255,255,0.3);
        border-radius: 3px;
        overflow: hidden;
      }
      #health-bar-fill {
        width: 100%; height: 100%;
        background: #2ecc71;
        transition: width 0.15s ease;
      }
      #health-text {
        color: #fff; font-size: 18px; font-weight: bold;
        font-family: 'Courier New', monospace;
        text-shadow: 0 0 6px rgba(0,0,0,0.8);
      }
      #kill-count {
        position: absolute; top: 10px; right: 20px;
        color: #fff; font-size: 18px; font-weight: bold;
        font-family: 'Courier New', monospace;
        text-shadow: 0 0 6px rgba(0,0,0,0.8);
      }
      #kill-feed {
        position: absolute; top: 50px; right: 20px;
        display: flex; flex-direction: column; gap: 4px;
        pointer-events: none;
      }
      .kill-entry {
        color: #fff; font-size: 14px;
        font-family: 'Courier New', monospace;
        text-shadow: 0 0 4px rgba(0,0,0,0.8);
        background: rgba(0,0,0,0.4);
        padding: 4px 8px; border-radius: 3px;
        animation: killFade 4s forwards;
      }
      @keyframes killFade {
        0%, 70% { opacity: 1; }
        100% { opacity: 0; }
      }
      #damage-overlay {
        position: absolute; top: 0; left: 0; width: 100%; height: 100%;
        background: radial-gradient(ellipse at center, transparent 40%, rgba(255,0,0,0.5) 100%);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.1s;
      }
      #death-screen {
        position: absolute; top: 0; left: 0; width: 100%; height: 100%;
        background: rgba(100,0,0,0.7);
        display: flex; flex-direction: column;
        justify-content: center; align-items: center;
        pointer-events: none;
      }
      .death-text {
        color: #fff; font-size: 48px; font-weight: bold;
        font-family: 'Courier New', monospace;
        text-shadow: 0 0 20px rgba(255,0,0,0.8);
      }
      .death-sub {
        color: #ccc; font-size: 18px; margin-top: 10px;
        font-family: 'Courier New', monospace;
      }
      #enemy-health-container {
        position: absolute; top: 60px; left: 50%;
        transform: translateX(-50%);
        display: flex; align-items: center; gap: 8px;
        pointer-events: none;
      }
      #enemy-health-bar-bg {
        width: 160px; height: 14px;
        background: rgba(0,0,0,0.6);
        border: 1px solid rgba(255,255,255,0.3);
        border-radius: 2px;
        overflow: hidden;
      }
      #enemy-health-bar-fill {
        width: 100%; height: 100%;
        background: #e74c3c;
        transition: width 0.15s ease;
      }
      #enemy-health-text {
        color: #ff6666; font-size: 14px; font-weight: bold;
        font-family: 'Courier New', monospace;
        text-shadow: 0 0 4px rgba(0,0,0,0.8);
      }
      #hit-marker {
        position: absolute; top: 50%; left: 50%;
        transform: translate(-50%, -50%);
        width: 30px; height: 30px;
        pointer-events: none;
      }
      .hm {
        position: absolute;
        width: 10px; height: 2px;
        background: #fff;
      }
      .hm-tl { top: 4px; left: 4px; transform: rotate(-45deg); }
      .hm-tr { top: 4px; right: 4px; transform: rotate(45deg); }
      .hm-bl { bottom: 4px; left: 4px; transform: rotate(45deg); }
      .hm-br { bottom: 4px; right: 4px; transform: rotate(-45deg); }
      #weapon-container {
        position: absolute; bottom: 20px; right: 20px;
        text-align: right;
        pointer-events: none;
      }
      #weapon-name {
        color: #fff; font-size: 16px; font-weight: bold;
        font-family: 'Courier New', monospace;
        text-shadow: 0 0 6px rgba(0,0,0,0.8);
        margin-bottom: 4px;
        transition: opacity 0.1s ease;
      }
      #ammo-text {
        color: #ffdd44; font-size: 22px; font-weight: bold;
        font-family: 'Courier New', monospace;
        text-shadow: 0 0 6px rgba(0,0,0,0.8);
        transition: opacity 0.1s ease;
      }
      #reload-indicator {
        color: #ff8844; font-size: 14px; font-weight: bold;
        font-family: 'Courier New', monospace;
        text-shadow: 0 0 6px rgba(0,0,0,0.8);
        animation: reloadBlink 0.5s infinite;
        margin-top: 4px;
      }
      @keyframes reloadBlink {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.3; }
      }
      #scope-overlay {
        position: absolute; top: 0; left: 0; width: 100%; height: 100%;
        pointer-events: none; z-index: 50;
      }
      .scope-crosshair {
        position: absolute; background: rgba(0,0,0,0.8);
      }
      .scope-h {
        top: 50%; left: 0; width: 100%; height: 1px;
        transform: translateY(-0.5px);
      }
      .scope-v {
        top: 0; left: 50%; width: 1px; height: 100%;
        transform: translateX(-0.5px);
      }
      .scope-vignette {
        position: absolute; top: 0; left: 0; width: 100%; height: 100%;
        background: radial-gradient(circle at center,
          transparent 30%,
          rgba(0,0,0,0.4) 50%,
          rgba(0,0,0,0.95) 70%,
          #000 75%
        );
      }
    `;
    document.head.appendChild(style);
  }
}
