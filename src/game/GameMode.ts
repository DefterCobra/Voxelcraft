export type GameMode = 'creative' | 'survival' | 'spectator';

export interface GameModeRules {
  readonly mode: GameMode;
  readonly label: string;
  readonly canCollide: boolean;
  readonly canBreak: boolean;
  readonly canPlace: boolean;
  readonly hasGravity: boolean;
  readonly hasVitals: boolean;
  readonly canSneakGuard: boolean;
  readonly instantBreak: boolean;
}

export const GAME_MODE_RULES: Readonly<Record<GameMode, GameModeRules>> = {
  creative: {
    mode: 'creative',
    label: 'Creative',
    canCollide: true,
    canBreak: true,
    canPlace: true,
    hasGravity: true,
    hasVitals: false,
    canSneakGuard: true,
    instantBreak: true,
  },
  survival: {
    mode: 'survival',
    label: 'Survival',
    canCollide: true,
    canBreak: true,
    canPlace: true,
    hasGravity: true,
    hasVitals: true,
    canSneakGuard: true,
    instantBreak: false,
  },
  spectator: {
    mode: 'spectator',
    label: 'Spectator',
    canCollide: false,
    canBreak: false,
    canPlace: false,
    hasGravity: false,
    hasVitals: false,
    canSneakGuard: false,
    instantBreak: false,
  },
};

/**
 * Resolves game mode names and numeric/short aliases used by /gamemode and /gm.
 */
export function resolveGameModeAlias(input: string): GameMode | null {
  switch (input.trim().toLowerCase()) {
    case 'survival':
    case 's':
    case '0':
    case '2':
      return 'survival';
    case 'creative':
    case 'c':
    case '1':
      return 'creative';
    case 'spectator':
    case 'sp':
    case '3':
      return 'spectator';
    default:
      return null;
  }
}
