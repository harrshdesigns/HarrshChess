// The computer opponents. Stockfish itself cannot be limited below 1320, so the weaker bots look at
// several candidate moves and often settle for a worse one. All ratings are approximate.
import type { Position } from 'chessops/chess';
import { makeUci, squareRank } from 'chessops/util';
import type { Score } from './eval';
import { legalMove } from './game';
import { bookMove, PERSONALITIES, styleBonus } from './personality';

export interface Bot {
  id: string;
  name: string;
  elo: number;
  face: string;
  colour: string;
  hello: string;
  /** Only the weak bots: how far they look, and how freely they stray from the best move. */
  weak?: {
    depth: number;
    candidates: number;
    /** Centipawns: the larger it is, the more often a worse candidate is chosen. */
    spread: number;
    /** Chance of playing any legal move at all. */
    blunder: number;
  };
}

const weak = (depth: number, candidates: number, spread: number, blunder: number) => ({ depth, candidates, spread, blunder });

export const BOT_GROUPS: { title: string; bots: Bot[] }[] = [
  {
    title: 'Beginner',
    bots: [
      { id: 'pip', name: 'Pip', elo: 250, face: '🐣', colour: '#e8c85a', hello: 'I just learned how the horse moves!', weak: weak(1, 12, 400, 0.45) },
      { id: 'bramble', name: 'Bramble', elo: 400, face: '🐢', colour: '#6fae6a', hello: 'Slow and steady. Mostly slow.', weak: weak(1, 10, 300, 0.32) },
      { id: 'mochi', name: 'Mochi', elo: 550, face: '🐱', colour: '#d99a7a', hello: 'I like pushing things off the board.', weak: weak(2, 8, 220, 0.22) },
      { id: 'otto', name: 'Otto', elo: 700, face: '🐶', colour: '#b58a5c', hello: 'A game? A game! Yes please!', weak: weak(3, 8, 180, 0.18) },
    ],
  },
  {
    title: 'Intermediate',
    bots: [
      { id: 'juno', name: 'Juno', elo: 850, face: '🐰', colour: '#a99bd6', hello: 'Watch out, I hop in from odd angles.', weak: weak(3, 8, 140, 0.12) },
      { id: 'felix', name: 'Felix', elo: 1000, face: '🦊', colour: '#e2834a', hello: 'I set little traps. You will love them.', weak: weak(4, 7, 140, 0.13) },
      { id: 'nadia', name: 'Nadia', elo: 1150, face: '🐼', colour: '#8fa3ad', hello: 'Calm moves first, fireworks later.', weak: weak(4, 6, 115, 0.09) },
      { id: 'rufus', name: 'Rufus', elo: 1300, face: '🦝', colour: '#7f8796', hello: 'Any pawn you leave out is mine.', weak: weak(4, 5, 80, 0.1) },
    ],
  },
  {
    title: 'Advanced',
    bots: [
      { id: 'ingrid', name: 'Ingrid', elo: 1450, face: '🦉', colour: '#9c7b5b', hello: 'I have read a few books. Have you?' },
      { id: 'kofi', name: 'Kofi', elo: 1600, face: '🐺', colour: '#6d8bb0', hello: 'I hunt weak squares.' },
      { id: 'mira', name: 'Mira', elo: 1800, face: '🦅', colour: '#b0685e', hello: 'I can see your king from up here.' },
      { id: 'viktor', name: 'Viktor', elo: 2000, face: '🐻', colour: '#8a6a52', hello: 'Show me your preparation.' },
    ],
  },
  {
    title: 'Master',
    bots: [
      { id: 'selene', name: 'Selene', elo: 2200, face: '🐍', colour: '#4f9d8a', hello: 'Take your time. I certainly will.' },
      { id: 'atlas', name: 'Atlas', elo: 2500, face: '🦁', colour: '#d0a03c', hello: 'Every piece pulls its weight.' },
      { id: 'orion', name: 'Orion', elo: 2850, face: '🐉', colour: '#7c63b8', hello: 'You are welcome to try.' },
      { id: 'stockfish', name: 'Stockfish', elo: 3200, face: '🤖', colour: '#5f9137', hello: 'Full strength. No mercy.' },
    ],
  },
];

export const BOTS = BOT_GROUPS.flatMap(g => g.bots);
export const DEFAULT_BOT = 'felix';
export const botById = (id: string | undefined): Bot => BOTS.find(b => b.id === id) ?? BOTS.find(b => b.id === DEFAULT_BOT)!;

/** The name a bot's games are saved under. */
export const botPgnName = (bot: Bot) => `${bot.name} (Bot ${bot.elo})`;
export const isBotName = (name: string) => /\(Bot \d+\)$/.test(name) || name.startsWith('Stockfish (');

/** What to ask the engine for, on top of the position. */
export function botSearch(bot: Bot): { depth?: number; movetime?: number; multipv?: number; options: Record<string, number | boolean> } {
  if (bot.weak) return { depth: bot.weak.depth, multipv: bot.weak.candidates, options: { 'Skill Level': 20, UCI_LimitStrength: false } };
  const limited = bot.id !== 'stockfish';
  return {
    movetime: bot.elo >= 2500 ? 1500 : 700,
    multipv: limited ? 4 : 1,
    options: { 'Skill Level': 20, UCI_LimitStrength: limited, ...(limited ? { UCI_Elo: bot.elo } : {}) },
  };
}

function everyMove(pos: Position): string[] {
  const moves: string[] = [];
  for (const [from, targets] of pos.allDests()) {
    for (const to of targets) {
      const promotes = pos.board.pawn.has(from) && (squareRank(to) === 0 || squareRank(to) === 7);
      moves.push(makeUci(promotes ? { from, to, promotion: 'queen' } : { from, to }));
    }
  }
  return moves;
}

/** A score as centipawns for the side to move, with mates beyond any material count. */
function value(score: Score, black: boolean): number {
  const raw = score.mate !== undefined ? Math.sign(score.mate) * (100_000 - Math.abs(score.mate)) : score.cp ?? 0;
  return black ? -raw : raw;
}

/** How far below the engine's own pick a stronger bot will go for a move it likes better, in centipawns. */
const TASTE_MARGIN = 20;

type Candidate = { score: Score; pv: string[] };

/**
 * The move a bot actually plays: from its opening book while the game follows one of its lines,
 * otherwise from the engine's candidates (scores from White's side), coloured by its style.
 */
export function chooseMove(
  bot: Bot,
  pos: Position,
  lines: Candidate[],
  best: string,
  /** SAN of the game so far, or null when it did not start from the normal position. */
  played: string[] | null,
  random: () => number = Math.random,
): string {
  const opening = played && bookMove(bot.id, pos, played, random);
  if (opening) return opening;
  if (bot.weak && random() < bot.weak.blunder) {
    const all = everyMove(pos);
    return all[Math.floor(random() * all.length)] ?? best;
  }
  const personality = PERSONALITIES[bot.id];
  const black = pos.turn === 'black';
  const scored = lines.flatMap(l => {
    const move = l.pv[0] ? legalMove(pos, l.pv[0]) : undefined;
    if (!move) return [];
    const worth = value(l.score, black);
    return [{ uci: l.pv[0]!, worth, liked: worth + (personality ? styleBonus(personality.style, pos, move) : 0) }];
  });
  if (!scored.length) return best;
  if (!bot.weak) {
    const floor = scored.find(c => c.uci === best)?.worth;
    if (floor === undefined) return best;
    return scored.filter(c => c.worth >= floor - TASTE_MARGIN).reduce((a, b) => (b.liked > a.liked ? b : a)).uci;
  }
  const top = Math.max(...scored.map(c => c.liked));
  const weights = scored.map(c => Math.exp((c.liked - top) / bot.weak!.spread));
  let ticket = random() * weights.reduce((a, b) => a + b, 0);
  for (const [i, c] of scored.entries()) {
    ticket -= weights[i]!;
    if (ticket <= 0) return c.uci;
  }
  return best;
}
