import { GameMode, resolveGameModeAlias } from './GameMode';

export type ParsedCommand =
  | { kind: 'gamemode'; mode: GameMode }
  | { kind: 'tp'; x: number; y: number; z: number }
  | { kind: 'kill' }
  | { kind: 'help' }
  | { kind: 'chat'; message: string }
  | { kind: 'error'; message: string };

function parseCoord(token: string, current: number): number | null {
  if (token === '~') return current;
  if (token.startsWith('~')) {
    const offset = Number(token.slice(1));
    return Number.isFinite(offset) ? current + offset : null;
  }
  const value = Number(token);
  return Number.isFinite(value) ? value : null;
}

/**
 * Parses raw chat input into structured commands or plain chat messages.
 */
export function parseCommand(
  raw: string,
  playerPos: { x: number; y: number; z: number },
): ParsedCommand {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: 'chat', message: '' };
  }

  if (!trimmed.startsWith('/')) {
    return { kind: 'chat', message: trimmed };
  }

  const parts = trimmed.slice(1).split(/\s+/);
  const cmd = (parts[0] ?? '').toLowerCase();

  switch (cmd) {
    case 'gamemode':
    case 'gm': {
      const arg = parts[1];
      if (!arg) {
        return {
          kind: 'error',
          message: 'Usage: /gamemode <survival|creative|spectator> (aliases: s, c, sp, 0-3)',
        };
      }
      const mode = resolveGameModeAlias(arg);
      if (!mode) {
        return {
          kind: 'error',
          message: `Unknown game mode "${arg}". Try survival, creative, spectator (or s, c, sp, 0-3).`,
        };
      }
      return { kind: 'gamemode', mode };
    }

    case 'tp': {
      const tx = parts[1];
      const ty = parts[2];
      const tz = parts[3];
      if (!tx || !ty || !tz) {
        return { kind: 'error', message: 'Usage: /tp <x> <y> <z> (supports ~ offsets)' };
      }
      const x = parseCoord(tx, playerPos.x);
      const y = parseCoord(ty, playerPos.y);
      const z = parseCoord(tz, playerPos.z);
      if (x === null || y === null || z === null) {
        return { kind: 'error', message: 'Invalid coordinates for /tp.' };
      }
      return { kind: 'tp', x, y, z };
    }

    case 'kill':
      return { kind: 'kill' };

    case 'help':
      return { kind: 'help' };

    default:
      return { kind: 'error', message: `Unknown command "/${cmd}". Type /help for available commands.` };
  }
}
