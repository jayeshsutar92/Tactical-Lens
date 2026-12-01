import crypto from 'crypto';
import type { NewScenarioRecord } from './schema.js';
import type {
  BallPosition,
  MatchContext,
  TeamTacticalSetup,
} from '../schemas/scenario.js';

export interface StarterScenarioTemplate {
  title: string;
  description: string;
  match_phase: string;
  tactical_situation: string;
  attacking_team: TeamTacticalSetup;
  defending_team: TeamTacticalSetup;
  ball_position: BallPosition;
  match_context: MatchContext;
}

/**
 * The 3 core starter example scenarios automatically provisioned for every newly registered user.
 * Kept strictly separated from the full pre-built scenario library assigned to Admin Parker.
 */
export const STARTER_SCENARIOS: readonly StarterScenarioTemplate[] = [
  {
    title: '4-3-3 High Press Trap vs Goal Kick Build-Up',
    description:
      "Opponent builds out from the back in a 4-2-3-1 shape. The pressing team in a 4-3-3 shape funnels possession towards the opponent's right center-back, using the center forward's curved run to cut off the switch to the left, while the left winger steps up to trigger the trap on the sideline.",
    match_phase: 'high_press',
    tactical_situation: 'Goal kick short build-up pressing trap along the touchline',
    attacking_team: {
      name: 'Brighton & Hove Albion (Build-up)',
      formation: '4-2-3-1',
      players: [
        { id: 'att_1', number: 1, name: 'Verbruggen', role: 'GK', position: { x: 6, y: 34 } },
        { id: 'att_2', number: 29, name: 'Van Hecke', role: 'CB', position: { x: 16.5, y: 48 } },
        { id: 'att_3', number: 5, name: 'Dunk', role: 'CB', position: { x: 16.5, y: 20 } },
        { id: 'att_4', number: 34, name: 'Veltman', role: 'RB', position: { x: 28, y: 62 } },
        { id: 'att_5', number: 30, name: 'Estupiñán', role: 'LB', position: { x: 28, y: 6 } },
        { id: 'att_6', number: 13, name: 'Groß', role: 'DM', position: { x: 26, y: 38 } },
        { id: 'att_7', number: 20, name: 'Baleba', role: 'DM', position: { x: 25, y: 26 } },
        { id: 'att_8', number: 11, name: 'Adingra', role: 'RW', position: { x: 55, y: 60 } },
        { id: 'att_9', number: 22, name: 'Mitoma', role: 'LW', position: { x: 55, y: 8 } },
        { id: 'att_10', number: 10, name: 'Enciso', role: 'AM', position: { x: 46, y: 34 } },
        { id: 'att_11', number: 18, name: 'Welbeck', role: 'CF', position: { x: 68, y: 34 } },
      ],
    },
    defending_team: {
      name: 'Liverpool (High Press)',
      formation: '4-3-3',
      players: [
        { id: 'def_1', number: 1, name: 'Alisson', role: 'GK', position: { x: 92, y: 34 } },
        { id: 'def_2', number: 4, name: 'Van Dijk', role: 'CB', position: { x: 65, y: 38 } },
        { id: 'def_3', number: 5, name: 'Konaté', role: 'CB', position: { x: 65, y: 26 } },
        { id: 'def_4', number: 66, name: 'Alexander-Arnold', role: 'RB', position: { x: 60, y: 8 } },
        { id: 'def_5', number: 26, name: 'Robertson', role: 'LB', position: { x: 58, y: 60 } },
        { id: 'def_6', number: 10, name: 'Mac Allister', role: 'DM', position: { x: 42, y: 34 } },
        { id: 'def_7', number: 8, name: 'Szoboszlai', role: 'CM', position: { x: 30, y: 42 } },
        { id: 'def_8', number: 17, name: 'Jones', role: 'CM', position: { x: 32, y: 24 } },
        { id: 'def_9', number: 11, name: 'Salah', role: 'RW', position: { x: 22, y: 18 } },
        { id: 'def_10', number: 7, name: 'Díaz', role: 'LW', position: { x: 24, y: 55 } },
        { id: 'def_11', number: 9, name: 'Núñez', role: 'CF', position: { x: 19, y: 32 } },
      ],
    },
    ball_position: {
      x: 17.5,
      y: 47,
      z: 0,
      zone: 'Defensive Third - Right Half-space',
    },
    match_context: {
      score: '0-0',
      minute: 28,
      competition: 'Premier League',
      pitch_dimensions: {
        width: 68,
        length: 105,
      },
    },
  },
  {
    title: '3-2 Rest Defense & Immediate Counter-Press (5-Second Rule)',
    description:
      'After an interrupted passing combination in Zone 14, Manchester City executes an immediate Gegenpress. The ball-near attacking midfielder and inverted fullback compress the space, locking the opponent inside a central pressing net before they can launch a transition.',
    match_phase: 'counter_press',
    tactical_situation: 'Turnover in central Zone 14 leading to immediate transition counter-press',
    attacking_team: {
      name: 'Manchester City (Rest Defense)',
      formation: '3-2-4-1',
      players: [
        { id: 'mc_1', number: 31, name: 'Ederson', role: 'GK', position: { x: 80, y: 34 } },
        { id: 'mc_2', number: 3, name: 'Rúben Dias', role: 'CB', position: { x: 58, y: 34 } },
        { id: 'mc_3', number: 25, name: 'Akanji', role: 'CB', position: { x: 59, y: 50 } },
        { id: 'mc_4', number: 24, name: 'Gvardiol', role: 'CB', position: { x: 59, y: 18 } },
        { id: 'mc_5', number: 16, name: 'Rodri', role: 'DM', position: { x: 48, y: 32 } },
        { id: 'mc_6', number: 5, name: 'Stones', role: 'DM', position: { x: 46, y: 42 } },
        { id: 'mc_7', number: 17, name: 'De Bruyne', role: 'AM', position: { x: 32, y: 44 } },
        { id: 'mc_8', number: 20, name: 'Bernardo Silva', role: 'AM', position: { x: 30, y: 30 } },
        { id: 'mc_9', number: 47, name: 'Foden', role: 'LW', position: { x: 26, y: 58 } },
        { id: 'mc_10', number: 10, name: 'Grealish', role: 'RW', position: { x: 26, y: 10 } },
        { id: 'mc_11', number: 9, name: 'Haaland', role: 'CF', position: { x: 18, y: 34 } },
      ],
    },
    defending_team: {
      name: 'Real Madrid (Transition)',
      formation: '4-3-3',
      players: [
        { id: 'rm_1', number: 1, name: 'Courtois', role: 'GK', position: { x: 8, y: 34 } },
        { id: 'rm_2', number: 2, name: 'Carvajal', role: 'RB', position: { x: 22, y: 58 } },
        { id: 'rm_3', number: 22, name: 'Rüdiger', role: 'CB', position: { x: 18, y: 40 } },
        { id: 'rm_4', number: 4, name: 'Alaba', role: 'CB', position: { x: 18, y: 28 } },
        { id: 'rm_5', number: 23, name: 'Mendy', role: 'LB', position: { x: 22, y: 10 } },
        { id: 'rm_6', number: 18, name: 'Tchouaméni', role: 'DM', position: { x: 29, y: 34 } },
        { id: 'rm_7', number: 15, name: 'Valverde', role: 'CM', position: { x: 34, y: 48 } },
        { id: 'rm_8', number: 8, name: 'Kroos', role: 'CM', position: { x: 31, y: 24 } },
        { id: 'rm_9', number: 11, name: 'Rodrygo', role: 'RW', position: { x: 48, y: 60 } },
        { id: 'rm_10', number: 7, name: 'Vinícius Jr', role: 'LW', position: { x: 52, y: 8 } },
        { id: 'rm_11', number: 5, name: 'Bellingham', role: 'AM', position: { x: 38, y: 34 } },
      ],
    },
    ball_position: {
      x: 31.5,
      y: 33,
      z: 0,
      zone: 'Zone 14 (Central Edge of Box)',
    },
    match_context: {
      score: '1-1',
      minute: 54,
      competition: 'UEFA Champions League Semi-Final',
      pitch_dimensions: {
        width: 68,
        length: 105,
      },
    },
  },
  {
    title: '4-4-2 Compact Mid-Block with Touchline Pressing Net',
    description:
      "Arsenal sets up in an ultra-compact 4-4-2 mid-block against Bayern Munich. The distance between the forward pressing line and back defensive line is restricted to under 28 meters. When the ball is circulated to Bayern's right full-back, Arsenal locks the sideline trap.",
    match_phase: 'mid_block',
    tactical_situation: 'Lateral touchline trap on wide progression in midfield third',
    attacking_team: {
      name: 'Bayern Munich (Flank Progression)',
      formation: '4-2-3-1',
      players: [
        { id: 'bm_1', number: 1, name: 'Neuer', role: 'GK', position: { x: 12, y: 34 } },
        { id: 'bm_2', number: 6, name: 'Kimmich', role: 'RB', position: { x: 50, y: 64 } },
        { id: 'bm_3', number: 4, name: 'De Ligt', role: 'CB', position: { x: 32, y: 46 } },
        { id: 'bm_4', number: 15, name: 'Dier', role: 'CB', position: { x: 30, y: 22 } },
        { id: 'bm_5', number: 19, name: 'Davies', role: 'LB', position: { x: 48, y: 4 } },
        { id: 'bm_6', number: 27, name: 'Laimer', role: 'DM', position: { x: 44, y: 38 } },
        { id: 'bm_7', number: 8, name: 'Goretzka', role: 'DM', position: { x: 42, y: 26 } },
        { id: 'bm_8', number: 10, name: 'Sané', role: 'RW', position: { x: 64, y: 60 } },
        { id: 'bm_9', number: 42, name: 'Musiala', role: 'AM', position: { x: 58, y: 36 } },
        { id: 'bm_10', number: 7, name: 'Gnabry', role: 'LW', position: { x: 62, y: 10 } },
        { id: 'bm_11', number: 9, name: 'Kane', role: 'CF', position: { x: 70, y: 34 } },
      ],
    },
    defending_team: {
      name: 'Arsenal (Compact Mid-Block)',
      formation: '4-4-2',
      players: [
        { id: 'ars_1', number: 22, name: 'Raya', role: 'GK', position: { x: 95, y: 34 } },
        { id: 'ars_2', number: 4, name: 'White', role: 'RB', position: { x: 72, y: 12 } },
        { id: 'ars_3', number: 2, name: 'Saliba', role: 'CB', position: { x: 74, y: 28 } },
        { id: 'ars_4', number: 6, name: 'Gabriel', role: 'CB', position: { x: 74, y: 42 } },
        { id: 'ars_5', number: 15, name: 'Kiwior', role: 'LB', position: { x: 68, y: 58 } },
        { id: 'ars_6', number: 7, name: 'Saka', role: 'RM', position: { x: 52, y: 14 } },
        { id: 'ars_7', number: 41, name: 'Rice', role: 'CM', position: { x: 56, y: 30 } },
        { id: 'ars_8', number: 20, name: 'Jorginho', role: 'CM', position: { x: 55, y: 42 } },
        { id: 'ars_9', number: 11, name: 'Martinelli', role: 'LM', position: { x: 50, y: 62 } },
        { id: 'ars_10', number: 8, name: 'Ødegaard', role: 'CF', position: { x: 44, y: 38 } },
        { id: 'ars_11', number: 29, name: 'Havertz', role: 'CF', position: { x: 42, y: 48 } },
      ],
    },
    ball_position: {
      x: 50.5,
      y: 63.5,
      z: 0,
      zone: 'Middle Third - Right Touchline',
    },
    match_context: {
      score: '0-0',
      minute: 18,
      competition: 'UEFA Champions League Quarter-Final',
      pitch_dimensions: {
        width: 68,
        length: 105,
      },
    },
  },
];

/**
 * Generates user-scoped starter scenario records ready for atomic DB insertion.
 */
export function buildStarterScenariosForUser(
  userId: string,
  timestamp = new Date().toISOString()
): NewScenarioRecord[] {
  return STARTER_SCENARIOS.map((template) => ({
    id: crypto.randomUUID(),
    user_id: userId,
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
