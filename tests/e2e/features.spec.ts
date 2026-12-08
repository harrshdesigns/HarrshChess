import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { VARIANT_IDS, VARIANTS } from '../../shared/variants';
import { click, expectMoves, GUEST, openPage, type } from './helpers';

// Everything here runs on the "second PC" address: plain HTTP, no secure context, all other hosts blocked.
let problems: string[] = [];
const open = (browser: Parameters<typeof openPage>[0], route: string, settings: object = {}) => openPage(browser, `${GUEST}/#/${route}`, problems, settings);
test.beforeEach(() => (problems = []));
test.afterEach(() => expect(problems).toEqual([]));

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` });

test('play against Stockfish with hint and takeback', async ({ browser }) => {
  const page = await open(browser, 'computer', { name: 'Human' });
  await page.getByRole('button', { name: 'Pip, rated 250' }).click();
  await page.getByRole('button', { name: 'White', exact: true }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await type(page, 'e4');
  await expectMoves(page, 2);
  await expect(page.locator('.opening')).toContainText(/[A-E]\d\d/);
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(page.locator('.cg-shapes line')).not.toHaveCount(0, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Takeback' }).click();
  await expectMoves(page, 0);
  await type(page, 'd4');
  await expectMoves(page, 2);
  await shot(page, 'computer');
  await page.getByRole('button', { name: /Resign/ }).click();
  await page.getByRole('button', { name: 'Sure?' }).click();
  await expect(page.getByTestId('result')).toContainText('Black wins');
});

test('Elo-limited engine plays Chess960 as White', async ({ browser }) => {
  const page = await open(browser, 'computer');
  await page.getByRole('button', { name: 'Kofi, rated 1600' }).click();
  await page.getByRole('button', { name: 'Black', exact: true }).click();
  await page.getByText('Name, clock, variant and position').click();
  await page.getByLabel('Variant').selectOption('chess960');
  await page.getByLabel('Position number').fill('0');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expectMoves(page, 1);
});

test('live analysis, variations, full review and retry', async ({ browser }) => {
  const page = await open(browser, 'analysis', { engineDepth: 10 });
  await page.getByText('Load a game or position').click();
  await page.getByLabel('PGN (paste, or drop a file here)').fill('[White "W"]\n[Black "B"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0');
  await page.getByRole('button', { name: 'Load PGN' }).click();
  await expectMoves(page, 7);
  await page.keyboard.press('Escape');
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('button.move.current')).toHaveText('e4');

  await page.getByRole('button', { name: 'Engine off' }).click();
  await expect(page.locator('.lines li')).toHaveCount(3, { timeout: 30_000 });
  await expect(page.getByTestId('engine-stats')).toContainText(/Depth \d+/);
  await expect(page.getByTestId('eval-bar')).toBeVisible();
  await page.getByRole('button', { name: 'Show threat' }).click();
  await expect(page.locator('.cg-shapes line')).toHaveCount(2, { timeout: 30_000 });
  await page.getByLabel('Lines').selectOption('5');
  await expect(page.locator('.lines li')).toHaveCount(5, { timeout: 30_000 });

  // A variation: another reply to 1. e4.
  await type(page, 'c5');
  await expect(page.locator('.variation button.move')).toHaveText('c5');
  await page.getByLabel('Move comment').fill('Sicilian');
  await expect(page.locator('.comment')).toHaveText('Sicilian');
  await shot(page, 'analysis');

  await page.getByRole('button', { name: 'Engine on' }).click();
  await page.getByRole('button', { name: /Full game review/ }).click();
  await expect(page.getByTestId('review')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('review')).toContainText('Accuracy');
  await expect(page.locator('.key-moments')).toContainText('Nf6');
  await page.locator('.eval-graph .plot').click({ position: { x: 3, y: 60 } });
  await shot(page, 'review');
  await page.getByRole('button', { name: /Retry B's mistakes/ }).click();
  await expect(page.getByText('Retry your mistakes')).toBeVisible();
  await type(page, 'g6');
  await expect(page.getByText('Correct, that holds')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Finish' }).click();

  await page.getByRole('button', { name: 'Save to history' }).click();
  await expect(page.getByText('Saved to history')).toBeVisible();
});

test('review can be cancelled', async ({ browser }) => {
  const page = await open(browser, 'analysis', { engineDepth: 18 });
  for (const move of ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6']) await type(page, move);
  await page.getByRole('button', { name: /Full game review/ }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: /Full game review/ })).toBeVisible();
});

test('every variant starts and accepts a move in pass and play', async ({ browser }) => {
  const page = await open(browser, 'local', { autoFlip: false });
  const first: Record<string, string> = { horde: 'b5b6', racingkings: 'Ng3', chess960: 'e4' };
  for (const variant of VARIANT_IDS) {
    await page.getByLabel('Variant').selectOption(variant);
    await page.getByRole('button', { name: 'Start game' }).click();
    await expect(page.getByText(`${VARIANTS[variant].name} · Pass and play`)).toBeVisible();
    await type(page, first[variant] ?? 'e3');
    await expectMoves(page, 1);
    await page.getByRole('button', { name: 'New game' }).click();
    await page.getByRole('button', { name: 'Sure?' }).click();
  }
});

test('crazyhouse pocket drop, promotion picker and board toggles', async ({ browser }) => {
  const page = await open(browser, 'local', { autoFlip: false });
  await page.getByLabel('Variant').selectOption('crazyhouse');
  await page.getByRole('button', { name: 'Start game' }).click();
  for (const [i, [from, to]] of [['e2', 'e4'], ['d7', 'd5'], ['e4', 'd5'], ['d8', 'd5']].entries()) {
    await click(page, from!, to);
    await expectMoves(page, i + 1);
  }
  await page.locator('.pocket-piece[title="Drop a pawn"]:enabled').click();
  await click(page, 'e3');
  await expect(page.locator('.move-flow')).toContainText('@e3');
  await shot(page, 'crazyhouse');

  await page.getByRole('button', { name: 'Blindfold' }).click();
  await expect(page.locator('.board-box.blindfold')).toBeVisible();
  await page.getByRole('button', { name: 'Blindfold' }).click();
  await page.getByRole('button', { name: 'Zen' }).click();
  await expect(page.locator('.game-layout.zen')).toBeVisible();
  await page.getByRole('button', { name: 'Zen' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Board image' }).click();
  expect((await download).suggestedFilename()).toBe('position.png');
  // The clipboard API does not exist on a LAN address; the fallback must still work.
  await page.getByRole('button', { name: 'Copy FEN' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();

  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Sure?' }).click();
  await page.getByLabel('Variant').selectOption('standard');
  await page.getByLabel('Custom start').fill('7k/P7/8/8/8/8/8/K7 w - - 0 1');
  await page.getByRole('button', { name: 'Start game' }).click();
  await click(page, 'a7', 'a8');
  await page.getByRole('button', { name: 'Promote to rook' }).click();
  await expect(page.locator('.move-flow')).toContainText('a8=R+');
});

test('move confirmation', async ({ browser }) => {
  const page = await open(browser, 'local', { confirmMove: true, keyboardInput: false, autoFlip: false });
  await page.getByRole('button', { name: 'Start game' }).click();
  await click(page, 'e2', 'e4');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expectMoves(page, 0);
  await click(page, 'd2', 'd4');
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expectMoves(page, 1);
});

test('puzzles are solved offline', async ({ browser }) => {
  const puzzles = JSON.parse(readFileSync('client/public/data/puzzles.json', 'utf8')) as [string, string, string, number, string][];
  expect(puzzles.length).toBeGreaterThan(3000);
  const page = await open(browser, 'puzzles');
  for (let round = 0; round < 3; round++) {
    const title = (await page.getByTestId('puzzle').locator('strong').first().textContent())!;
    const puzzle = puzzles.find(p => title === `Puzzle ${p[0]}`)!;
    const line = puzzle[2].split(' ');
    for (let i = 1; i < line.length; i += 2) {
      await expect(page.getByLabel('Move input')).toBeVisible();
      await type(page, line[i]!);
    }
    await expect(page.getByText('Solved!')).toBeVisible();
    if (round === 0) await shot(page, 'puzzle');
    await page.getByRole('button', { name: 'Next puzzle' }).click();
    await expect(page.getByText('Solved!')).toHaveCount(0);
  }
  await page.getByLabel('Theme').selectOption('endgame');
  await expect(page.getByText(/puzzles match/)).toBeVisible();
});

test('editor, history import/search/delete, players and settings', async ({ browser }) => {
  const page = await open(browser, 'editor');
  await expect(page.getByTestId('legality')).toContainText('Legal');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByTestId('legality')).not.toContainText('Legal');
  await page.locator('.pocket-piece[title="white king"]').click();
  await click(page, 'e1');
  await page.locator('.pocket-piece[title="black king"]').click();
  await click(page, 'e8');
  await page.locator('.pocket-piece[title="white rook"]').click();
  await click(page, 'h1');
  await page.getByLabel('White O-O', { exact: true }).check();
  await expect(page.getByTestId('editor-fen')).toHaveValue('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
  await shot(page, 'editor');
  await page.getByRole('button', { name: 'Analyse' }).click();
  await type(page, 'O-O');
  await expectMoves(page, 1);

  await page.goto(`${GUEST}/#/history`);
  await page.getByLabel('PGN to import').fill('[White "Zed"]\n[Black "Yan"]\n[Date "2020.01.02"]\n\n1. d4 d5 1/2-1/2\n\n[White "Quinn"]\n[Black "Zed"]\n\n1. c4 0-1');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported 2 games')).toBeVisible();
  await page.getByLabel('Search').fill('Quinn');
  await expect(page.getByRole('button', { name: 'Replay' })).toHaveCount(1);
  await shot(page, 'history');
  await page.getByRole('button', { name: 'Replay' }).click();
  await expectMoves(page, 1);
  await page.goto(`${GUEST}/#/history`);
  await page.getByLabel('Search').fill('Quinn');
  await expect(page.getByRole('button', { name: 'Replay' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Sure?' }).click();
  await expect(page.getByText('No games found.')).toBeVisible();

  await page.goto(`${GUEST}/#/profiles`);
  await page.getByLabel('New player name').fill('Newbie');
  await page.getByRole('button', { name: 'Add player' }).click();
  await expect(page.getByRole('cell', { name: 'Newbie' })).toBeVisible();

  await page.goto(`${GUEST}/#/settings`);
  await page.getByLabel('Appearance').selectOption('light');
  await page.getByRole('button', { name: 'green board' }).click();
  await page.getByTitle('fantasy').click();
  await shot(page, 'settings');
  await page.goto(`${GUEST}/#/local`);
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await shot(page, 'light-fantasy');
});
