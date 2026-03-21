import weaponsData from './weapons.json';

/** Static weapon definition loaded from weapons.json. */
export interface WeaponDef {
  id: string;
  name: string;
  slot: number;
  damage: number;
  headshotMultiplier: number;
  fireRate: number;
  range: number;
  magazineSize: number;
  reloadTime: number;
  automatic: boolean;
  spread: number;
  pellets: number;
  recoilKick: number;
  canZoom: boolean;
  zoomFov: number;
  description: string;
}

/** All weapon definitions indexed by id. */
export const WEAPONS: Map<string, WeaponDef> = new Map(
  (weaponsData as WeaponDef[]).map((w) => [w.id, w]),
);

/** All weapon definitions as array (ordered by slot). */
export const WEAPON_LIST: WeaponDef[] = [...(weaponsData as WeaponDef[])].sort(
  (a, b) => a.slot - b.slot,
);

/** Get a weapon definition by id. Throws if not found. */
export function getWeapon(id: string): WeaponDef {
  const w = WEAPONS.get(id);
  if (!w) throw new Error(`Unknown weapon: ${id}`);
  return w;
}

/** Default starting weapon id. */
export const DEFAULT_WEAPON = 'pp7';

/** Total number of weapon slots. */
export const WEAPON_SLOT_COUNT = WEAPON_LIST.length;
