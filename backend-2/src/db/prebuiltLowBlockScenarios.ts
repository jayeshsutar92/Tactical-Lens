import crypto from 'crypto';
import type { NewScenarioRecord } from './schema.js';
import type { StarterScenarioTemplate } from './starterScenarios.js';

/**
 * Classic Low-Block ("Haramball") pre-built tactical scenarios assigned exclusively
 * to Admin Parker via `npm run assign:prebuilt` (never seeded into new regular-user accounts).
 */
export const PREBUILT_LOW_BLOCK_SCENARIOS: readonly StarterScenarioTemplate[] = [
  {
    title: 'Inter vs Barcelona 2010 — Camp Nou 5-4-1 Compact Low Block',
    description:
      "José Mourinho's Inter Milan defends in an ultra-compact 5-4-1 bunker inside 20 meters of goal. Cambiasso locks down the central Zone 14 pivot as 1st_BLOCKER while the back five and midfield bank compress under 12m vertically, severing direct lanes to Messi and Ibrahimović and forcing sterile horseshoe circulation.",
    match_phase: 'low_block',
    tactical_situation: 'Ultra-compact 5-4-1 central space denial outside penalty box',
    attacking_team: {
      name: 'FC Barcelona (Possession)',
      formation: '4-3-3',
      players: [
        { id: 'bar_1', number: 1, name: 'Valdés', role: 'GK', position: { x: 14, y: 34 } },
        { id: 'bar_2', number: 2, name: 'Dani Alves', role: 'RB', position: { x: 66, y: 59 } },
        { id: 'bar_3', number: 3, name: 'Piqué', role: 'CB', position: { x: 48, y: 44 } },
        { id: 'bar_4', number: 5, name: 'Puyol', role: 'CB', position: { x: 48, y: 24 } },
        { id: 'bar_5', number: 19, name: 'Maxwell', role: 'LB', position: { x: 65, y: 9 } },
        { id: 'bar_6', number: 16, name: 'Busquets', role: 'DM', position: { x: 63, y: 34 } },
        { id: 'bar_7', number: 6, name: 'Xavi', role: 'CM', position: { x: 74, y: 42 } },
        { id: 'bar_8', number: 8, name: 'Iniesta', role: 'CM', position: { x: 74, y: 26 } },
        { id: 'bar_9', number: 10, name: 'Messi', role: 'RW', position: { x: 81, y: 37 } },
        { id: 'bar_10', number: 9, name: 'Ibrahimović', role: 'ST', position: { x: 86, y: 34 } },
        { id: 'bar_11', number: 17, name: 'Pedro', role: 'LW', position: { x: 82, y: 16 } },
      ],
    },
    defending_team: {
      name: 'Inter Milan (Mourinho Low Block)',
      formation: '5-4-1',
      players: [
        { id: 'int_1', number: 12, name: 'Júlio César', role: 'GK', position: { x: 100, y: 34 } },
        { id: 'int_2', number: 13, name: 'Maicon', role: 'RWB', position: { x: 87, y: 52 } },
        { id: 'int_3', number: 6, name: 'Lúcio', role: 'RCB', position: { x: 89, y: 41 } },
        { id: 'int_4', number: 25, name: 'Samuel', role: 'CB', position: { x: 89, y: 34 } },
        { id: 'int_5', number: 23, name: 'Materazzi', role: 'LCB', position: { x: 89, y: 27 } },
        { id: 'int_6', number: 26, name: 'Chivu', role: 'LWB', position: { x: 87, y: 16 } },
        { id: 'int_7', number: 9, name: "Eto'o", role: 'RM', position: { x: 76, y: 52 } },
        { id: 'int_8', number: 19, name: 'Cambiasso', role: 'CM', position: { x: 69.5, y: 34 } },
        { id: 'int_9', number: 4, name: 'Zanetti', role: 'CM', position: { x: 75, y: 38 } },
        { id: 'int_10', number: 27, name: 'Pandev', role: 'LM', position: { x: 75, y: 18 } },
        { id: 'int_11', number: 22, name: 'Milito', role: 'ST', position: { x: 67, y: 28 } },
      ],
    },
    ball_position: {
      x: 63.5,
      y: 34,
      z: 0,
      zone: 'Zone 11 (Central Build-up Pocket)',
    },
    match_context: {
      score: '0-0',
      minute: 68,
      competition: 'UEFA Champions League Semi-Final',
      pitch_dimensions: {
        width: 68,
        length: 105,
      },
    },
  },
  {
    title: 'Atlético Madrid 4-4-2 Central Lockdown & Weak-Side Switch Window',
    description:
      "Diego Simeone's 4-4-2 shifts tightly toward the ball-near right half-space to screen Foden and Haaland through overlapping cover shadows. Because the horizontal shell compresses inside y=22..58m, over 20m of unscreened weak-side space opens on the far left touchline toward Grealish.",
    match_phase: 'low_block',
    tactical_situation: 'Compact 4-4-2 half-space compression with weak-side switch window',
    attacking_team: {
      name: 'Manchester City (3-2-4-1 Build-up)',
      formation: '3-2-4-1',
      players: [
        { id: 'mci_1', number: 31, name: 'Ederson', role: 'GK', position: { x: 16, y: 34 } },
        { id: 'mci_2', number: 3, name: 'Rúben Dias', role: 'CB', position: { x: 46, y: 34 } },
        { id: 'mci_3', number: 25, name: 'Akanji', role: 'CB', position: { x: 48, y: 50 } },
        { id: 'mci_4', number: 24, name: 'Gvardiol', role: 'CB', position: { x: 48, y: 18 } },
        { id: 'mci_5', number: 16, name: 'Rodri', role: 'DM', position: { x: 58, y: 30 } },
        { id: 'mci_6', number: 8, name: 'Kovačić', role: 'DM', position: { x: 64, y: 46 } },
        { id: 'mci_7', number: 47, name: 'Foden', role: 'AM', position: { x: 75, y: 42 } },
        { id: 'mci_8', number: 17, name: 'De Bruyne', role: 'AM', position: { x: 75, y: 30 } },
        { id: 'mci_9', number: 10, name: 'Grealish', role: 'LW', position: { x: 70, y: 7 } },
        { id: 'mci_10', number: 20, name: 'Bernardo Silva', role: 'RW', position: { x: 74, y: 56 } },
        { id: 'mci_11', number: 9, name: 'Haaland', role: 'ST', position: { x: 86, y: 34 } },
      ],
    },
    defending_team: {
      name: 'Atlético Madrid (4-4-2 Low Block)',
      formation: '4-4-2',
      players: [
        { id: 'atm_1', number: 13, name: 'Oblak', role: 'GK', position: { x: 100, y: 34 } },
        { id: 'atm_2', number: 23, name: 'Trippier', role: 'RB', position: { x: 84, y: 22 } },
        { id: 'atm_3', number: 15, name: 'Savić', role: 'CB', position: { x: 86, y: 33 } },
        { id: 'atm_4', number: 2, name: 'Giménez', role: 'CB', position: { x: 86, y: 43 } },
        { id: 'atm_5', number: 12, name: 'Lodi', role: 'LB', position: { x: 84, y: 56 } },
        { id: 'atm_6', number: 8, name: 'Saúl', role: 'RM', position: { x: 73, y: 24 } },
        { id: 'atm_7', number: 6, name: 'Koke', role: 'CM', position: { x: 73, y: 36 } },
        { id: 'atm_8', number: 5, name: 'Thomas Partey', role: 'CM', position: { x: 70, y: 46 } },
        { id: 'atm_9', number: 21, name: 'Carrasco', role: 'LM', position: { x: 72, y: 58 } },
        { id: 'atm_10', number: 7, name: 'João Félix', role: 'ST', position: { x: 62, y: 34 } },
        { id: 'atm_11', number: 9, name: 'Morata', role: 'ST', position: { x: 62, y: 42 } },
      ],
    },
    ball_position: {
      x: 64.5,
      y: 46,
      z: 0,
      zone: 'Zone 12 (Attacking Midfield Right Channel)',
    },
    match_context: {
      score: '1-0',
      minute: 74,
      competition: 'UEFA Champions League Quarter-Final',
      pitch_dimensions: {
        width: 68,
        length: 105,
      },
    },
  },
  {
    title: 'Deep 5-3-2 Box Bunker & Sterile Horseshoe Containment',
    description:
      'A disciplined 5-3-2 deep block drops to 16m from the goal line with a three-man midfield shuttle screening Zone 14. The ball-side midfielder steps into 1st_BLOCKER distance on the fullback while interior forward pockets are locked, leaving only backward recycle lanes.',
    match_phase: 'low_block',
    tactical_situation: 'Deep 5-3-2 Zone 14 blockade forcing sterile U-shaped circulation',
    attacking_team: {
      name: 'Arsenal (Horseshoe Possession)',
      formation: '4-3-3',
      players: [
        { id: 'afc_1', number: 22, name: 'Raya', role: 'GK', position: { x: 14, y: 34 } },
        { id: 'afc_2', number: 4, name: 'White', role: 'RB', position: { x: 62, y: 58 } },
        { id: 'afc_3', number: 2, name: 'Saliba', role: 'CB', position: { x: 50, y: 44 } },
        { id: 'afc_4', number: 6, name: 'Gabriel', role: 'CB', position: { x: 50, y: 24 } },
        { id: 'afc_5', number: 35, name: 'Zinchenko', role: 'LB', position: { x: 60, y: 12 } },
        { id: 'afc_6', number: 41, name: 'Rice', role: 'DM', position: { x: 60, y: 34 } },
        { id: 'afc_7', number: 8, name: 'Ødegaard', role: 'CM', position: { x: 74, y: 42 } },
        { id: 'afc_8', number: 29, name: 'Havertz', role: 'CM', position: { x: 76, y: 26 } },
        { id: 'afc_9', number: 7, name: 'Saka', role: 'RW', position: { x: 76, y: 56 } },
        { id: 'afc_10', number: 9, name: 'Gabriel Jesus', role: 'ST', position: { x: 86, y: 34 } },
        { id: 'afc_11', number: 11, name: 'Martinelli', role: 'LW', position: { x: 76, y: 12 } },
      ],
    },
    defending_team: {
      name: 'Getafe (Deep 5-3-2 Bunker)',
      formation: '5-3-2',
      players: [
        { id: 'gtf_1', number: 13, name: 'Soria', role: 'GK', position: { x: 101, y: 34 } },
        { id: 'gtf_2', number: 22, name: 'Damián Suárez', role: 'RWB', position: { x: 88, y: 54 } },
        { id: 'gtf_3', number: 2, name: 'Djené', role: 'RCB', position: { x: 90, y: 42 } },
        { id: 'gtf_4', number: 23, name: 'Mitrović', role: 'CB', position: { x: 90, y: 34 } },
        { id: 'gtf_5', number: 6, name: 'Duarte', role: 'LCB', position: { x: 90, y: 26 } },
        { id: 'gtf_6', number: 17, name: 'Olivera', role: 'LWB', position: { x: 88, y: 14 } },
        { id: 'gtf_7', number: 20, name: 'Maksimović', role: 'CM', position: { x: 77, y: 48 } },
        { id: 'gtf_8', number: 18, name: 'Arambarri', role: 'DM', position: { x: 78, y: 34 } },
        { id: 'gtf_9', number: 5, name: 'Milla', role: 'CM', position: { x: 77, y: 20 } },
        { id: 'gtf_10', number: 10, name: 'Ünal', role: 'ST', position: { x: 68, y: 42 } },
        { id: 'gtf_11', number: 19, name: 'Mayoral', role: 'ST', position: { x: 68, y: 26 } },
      ],
    },
    ball_position: {
      x: 62.5,
      y: 57.5,
      z: 0,
      zone: 'Zone 12 (Right Flank Progression)',
    },
    match_context: {
      score: '0-0',
      minute: 81,
      competition: 'La Liga Matchday 29',
      pitch_dimensions: {
        width: 68,
        length: 105,
      },
    },
  },
];

/**
 * Generates Admin-only pre-built low-block scenario records for idempotent library seeding.
 */
export function buildPrebuiltLowBlockScenariosForAdmin(
  adminUserId: string,
  timestamp = new Date().toISOString()
): NewScenarioRecord[] {
  return PREBUILT_LOW_BLOCK_SCENARIOS.map((template) => ({
    id: crypto.randomUUID(),
    user_id: adminUserId,
    title: template.title,
    description: template.description,
    match_phase: template.match_phase,
    tactical_situation: template.tactical_situation,
    attacking_team: template.attacking_team,
    defending_team: template.defending_team,
    ball_position: template.ball_position,
    match_context: template.match_context,
    is_prepared: true,
    status: 'active',
    created_at: timestamp,
    updated_at: timestamp,
  }));
}
