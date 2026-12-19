import type { Player, TeamTacticalSetup } from '../schemas/scenario.js';

export const PITCH_MIN_X = 1.0;
export const PITCH_MAX_X = 104.0;
export const PITCH_MIN_Y = 1.0;
export const PITCH_MAX_Y = 67.0;

export const SUPPORTED_FORMATIONS = [
  '4-3-3',
  '4-2-3-1',
  '4-4-2',
  '3-2-4-1',
  '3-5-2',
  '5-3-2',
  '5-4-1',
  '4-1-4-1',
  '3-4-3',
  'Custom',
] as const;

export type SupportedFormation = (typeof SUPPORTED_FORMATIONS)[number];

interface PresetSlot {
  number: number;
  role: string;
  name: string;
  x: number;
  y: number;
}

const FORMATION_SLOTS: Record<Exclude<SupportedFormation, 'Custom'>, readonly PresetSlot[]> = {
  '4-3-3': [
    { number: 1, role: 'GK', name: 'Goalkeeper', x: 6, y: 34 },
    { number: 2, role: 'RB', name: 'Right Back', x: 24, y: 58 },
    { number: 4, role: 'CB', name: 'Right CB', x: 20, y: 42 },
    { number: 5, role: 'CB', name: 'Left CB', x: 20, y: 26 },
    { number: 3, role: 'LB', name: 'Left Back', x: 24, y: 10 },
    { number: 6, role: 'DM', name: 'Holding Midfielder', x: 36, y: 34 },
    { number: 8, role: 'CM', name: 'Right Central Mid', x: 46, y: 46 },
    { number: 10, role: 'CM', name: 'Left Central Mid', x: 46, y: 22 },
    { number: 7, role: 'RW', name: 'Right Winger', x: 66, y: 56 },
    { number: 9, role: 'CF', name: 'Center Forward', x: 72, y: 34 },
    { number: 11, role: 'LW', name: 'Left Winger', x: 66, y: 12 },
  ],
  '4-2-3-1': [
    { number: 1, role: 'GK', name: 'Goalkeeper', x: 6, y: 34 },
    { number: 2, role: 'RB', name: 'Right Back', x: 24, y: 58 },
    { number: 4, role: 'CB', name: 'Right CB', x: 19, y: 42 },
    { number: 5, role: 'CB', name: 'Left CB', x: 19, y: 26 },
    { number: 3, role: 'LB', name: 'Left Back', x: 24, y: 10 },
    { number: 6, role: 'DM', name: 'Right Pivot', x: 35, y: 42 },
    { number: 8, role: 'DM', name: 'Left Pivot', x: 35, y: 26 },
    { number: 7, role: 'RW', name: 'Right Inside Forward', x: 56, y: 55 },
    { number: 10, role: 'AM', name: 'Attacking Midfielder', x: 54, y: 34 },
    { number: 11, role: 'LW', name: 'Left Inside Forward', x: 56, y: 13 },
    { number: 9, role: 'ST', name: 'Striker', x: 73, y: 34 },
  ],
  '4-4-2': [
    { number: 1, role: 'GK', name: 'Goalkeeper', x: 6, y: 34 },
    { number: 2, role: 'RB', name: 'Right Back', x: 23, y: 58 },
    { number: 4, role: 'CB', name: 'Right CB', x: 20, y: 41 },
    { number: 5, role: 'CB', name: 'Left CB', x: 20, y: 27 },
    { number: 3, role: 'LB', name: 'Left Back', x: 23, y: 10 },
    { number: 7, role: 'RM', name: 'Right Midfielder', x: 44, y: 58 },
    { number: 6, role: 'CM', name: 'Right CM', x: 42, y: 41 },
    { number: 8, role: 'CM', name: 'Left CM', x: 42, y: 27 },
    { number: 11, role: 'LM', name: 'Left Midfielder', x: 44, y: 10 },
    { number: 9, role: 'ST', name: 'Right Striker', x: 68, y: 42 },
    { number: 10, role: 'CF', name: 'Left Striker', x: 68, y: 26 },
  ],
  '3-2-4-1': [
    { number: 1, role: 'GK', name: 'Goalkeeper', x: 8, y: 34 },
    { number: 2, role: 'RCB', name: 'Right CB', x: 24, y: 50 },
    { number: 5, role: 'CB', name: 'Central CB', x: 22, y: 34 },
    { number: 6, role: 'LCB', name: 'Left CB', x: 24, y: 18 },
    { number: 4, role: 'DM', name: 'Right Pivot', x: 38, y: 42 },
    { number: 16, role: 'DM', name: 'Left Pivot', x: 38, y: 26 },
    { number: 7, role: 'RW', name: 'Right Wing', x: 60, y: 59 },
    { number: 8, role: 'AM', name: 'Right Half-Space AM', x: 56, y: 43 },
    { number: 10, role: 'AM', name: 'Left Half-Space AM', x: 56, y: 25 },
    { number: 11, role: 'LW', name: 'Left Wing', x: 60, y: 9 },
    { number: 9, role: 'CF', name: 'Center Forward', x: 75, y: 34 },
  ],
  '3-5-2': [
    { number: 1, role: 'GK', name: 'Goalkeeper', x: 7, y: 34 },
    { number: 2, role: 'RCB', name: 'Right CB', x: 22, y: 50 },
    { number: 5, role: 'CB', name: 'Central CB', x: 20, y: 34 },
    { number: 3, role: 'LCB', name: 'Left CB', x: 22, y: 18 },
    { number: 12, role: 'RWB', name: 'Right Wingback', x: 46, y: 60 },
    { number: 6, role: 'DM', name: 'Holding Mid', x: 38, y: 34 },
    { number: 8, role: 'CM', name: 'Right Interior', x: 49, y: 45 },
    { number: 10, role: 'CM', name: 'Left Interior', x: 49, y: 23 },
    { number: 11, role: 'LWB', name: 'Left Wingback', x: 46, y: 8 },
    { number: 9, role: 'ST', name: 'Right Striker', x: 70, y: 41 },
    { number: 20, role: 'CF', name: 'Left Striker', x: 70, y: 27 },
  ],
  '5-3-2': [
    { number: 1, role: 'GK', name: 'Goalkeeper', x: 6, y: 34 },
    { number: 2, role: 'RWB', name: 'Right Wingback', x: 24, y: 59 },
    { number: 4, role: 'RCB', name: 'Right CB', x: 18, y: 46 },
    { number: 5, role: 'CB', name: 'Central CB', x: 17, y: 34 },
    { number: 6, role: 'LCB', name: 'Left CB', x: 18, y: 22 },
    { number: 3, role: 'LWB', name: 'Left Wingback', x: 24, y: 9 },
    { number: 8, role: 'CM', name: 'Right Midfielder', x: 36, y: 45 },
    { number: 16, role: 'DM', name: 'Central Pivot', x: 33, y: 34 },
    { number: 10, role: 'CM', name: 'Left Midfielder', x: 36, y: 23 },
    { number: 9, role: 'ST', name: 'Right Striker', x: 58, y: 41 },
    { number: 11, role: 'CF', name: 'Left Striker', x: 58, y: 27 },
  ],
  '5-4-1': [
    { number: 1, role: 'GK', name: 'Goalkeeper', x: 6, y: 34 },
    { number: 2, role: 'RWB', name: 'Right Wingback', x: 21, y: 59 },
    { number: 4, role: 'RCB', name: 'Right CB', x: 17, y: 46 },
    { number: 5, role: 'CB', name: 'Central CB', x: 16, y: 34 },
    { number: 6, role: 'LCB', name: 'Left CB', x: 17, y: 22 },
    { number: 3, role: 'LWB', name: 'Left Wingback', x: 21, y: 9 },
    { number: 7, role: 'RM', name: 'Right Midfielder', x: 34, y: 55 },
    { number: 8, role: 'CM', name: 'Right CM', x: 31, y: 41 },
    { number: 16, role: 'CM', name: 'Left CM', x: 31, y: 27 },
    { number: 11, role: 'LM', name: 'Left Midfielder', x: 34, y: 13 },
    { number: 9, role: 'ST', name: 'Lone Striker', x: 50, y: 34 },
  ],
  '4-1-4-1': [
    { number: 1, role: 'GK', name: 'Goalkeeper', x: 6, y: 34 },
    { number: 2, role: 'RB', name: 'Right Back', x: 23, y: 58 },
    { number: 4, role: 'CB', name: 'Right CB', x: 19, y: 42 },
    { number: 5, role: 'CB', name: 'Left CB', x: 19, y: 26 },
    { number: 3, role: 'LB', name: 'Left Back', x: 23, y: 10 },
    { number: 6, role: 'DM', name: 'Single Pivot', x: 33, y: 34 },
    { number: 7, role: 'RW', name: 'Right Midfielder', x: 51, y: 57 },
    { number: 8, role: 'CM', name: 'Right Interior', x: 48, y: 42 },
    { number: 10, role: 'CM', name: 'Left Interior', x: 48, y: 26 },
    { number: 11, role: 'LW', name: 'Left Midfielder', x: 51, y: 11 },
    { number: 9, role: 'ST', name: 'Center Forward', x: 71, y: 34 },
  ],
  '3-4-3': [
    { number: 1, role: 'GK', name: 'Goalkeeper', x: 7, y: 34 },
    { number: 2, role: 'RCB', name: 'Right CB', x: 23, y: 50 },
    { number: 5, role: 'CB', name: 'Central CB', x: 21, y: 34 },
    { number: 6, role: 'LCB', name: 'Left CB', x: 23, y: 18 },
    { number: 12, role: 'RWB', name: 'Right Wingback', x: 45, y: 60 },
    { number: 8, role: 'CM', name: 'Right CM', x: 43, y: 42 },
    { number: 16, role: 'CM', name: 'Left CM', x: 43, y: 26 },
    { number: 3, role: 'LWB', name: 'Left Wingback', x: 45, y: 8 },
    { number: 7, role: 'RW', name: 'Right Forward', x: 67, y: 53 },
    { number: 9, role: 'CF', name: 'Striker', x: 72, y: 34 },
    { number: 11, role: 'LW', name: 'Left Forward', x: 67, y: 15 },
  ],
};

/**
 * Strictly clamps any (x, y) pitch coordinate within physical 105x68m boundaries
 * keeping players and the ball inside [1..104] x [1..67].
 */
export function clampPitchCoordinate(x: number, y: number): { x: number; y: number } {
  const safeX = Number.isFinite(x) ? x : 52.5;
  const safeY = Number.isFinite(y) ? y : 34.0;
  return {
    x: Math.round(Math.min(PITCH_MAX_X, Math.max(PITCH_MIN_X, safeX)) * 10) / 10,
    y: Math.round(Math.min(PITCH_MAX_Y, Math.max(PITCH_MIN_Y, safeY)) * 10) / 10,
  };
}

export interface CustomPlayerInput {
  id?: string;
  number: number;
  name: string;
  role: string;
  x: number;
  y: number;
}

/**
 * Builds an 11-player TeamTacticalSetup on the 105x68m pitch from a formation preset
 * or explicit custom player coordinates, clamping all coordinates within [1..104] x [1..67].
 */
export function buildTeamFromFormation(
  side: 'attacking' | 'defending',
  formation: string,
  teamName?: string,
  customPlayers?: CustomPlayerInput[]
): TeamTacticalSetup {
  const idPrefix = side === 'attacking' ? 'att' : 'def';
  const defaultName = side === 'attacking' ? 'Attacking XI' : 'Defending XI';
  const resolvedName = teamName?.trim() || defaultName;

  if (customPlayers && customPlayers.length > 0) {
    const players: Player[] = customPlayers.slice(0, 11).map((p, idx) => ({
      id: p.id?.trim() || `${idPrefix}_${idx + 1}`,
      number: Math.min(99, Math.max(1, Math.round(p.number))),
      name: p.name.trim() || `Player ${idx + 1}`,
      role: p.role.trim() || 'CM',
      position: clampPitchCoordinate(p.x, p.y),
    }));

    return {
      name: resolvedName,
      formation: formation.trim() || 'Custom',
      players,
    };
  }

  const presetKey = (
    formation in FORMATION_SLOTS ? formation : '4-3-3'
  ) as Exclude<SupportedFormation, 'Custom'>;
  const templateSlots = FORMATION_SLOTS[presetKey];

  const players: Player[] = templateSlots.map((slot, idx) => {
    const rawX = side === 'attacking' ? slot.x : 105 - slot.x;
    const rawY = side === 'attacking' ? slot.y : 68 - slot.y;
    return {
      id: `${idPrefix}_${idx + 1}`,
      number: slot.number,
      name: slot.name,
      role: slot.role,
      position: clampPitchCoordinate(rawX, rawY),
    };
  });

  return {
    name: resolvedName,
    formation: formation.trim() || presetKey,
    players,
  };
}
