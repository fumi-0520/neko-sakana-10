'use strict';
// 盤面のルールだけを扱う（画面には触れない）。マスは左上から右へ 0, 1, 2…。

const SIZE = 6; // 盤面の1辺のマス数
const TARGET = 10;
const FIRST_ROW = [5, 3, 2, 7];

function isAdjacent(a, b) {
  const dr = Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE));
  const dc = Math.abs((a % SIZE) - (b % SIZE));
  return a !== b && dr <= 1 && dc <= 1;
}

const NEIGHBORS = Array.from({ length: SIZE * SIZE }, (_, a) =>
  Array.from({ length: SIZE * SIZE }, (_, b) => b).filter(b => isAdjacent(a, b)));

function randomDigit(rng) {
  return 1 + Math.floor(rng() * 9);
}

// 合計10になるマスの組を数える（なぞる向きや順番の違いは1通り）。limit で打ち切る
function countTens(board, limit) {
  const found = new Set();
  const used = new Set();
  // key は通ったマスの組を表す数（マスごとに 2 の累乗を足す）
  const walk = (cell, sum, key) => {
    sum += board[cell];
    key += 2 ** cell;
    if (sum === TARGET) found.add(key);
    if (sum >= TARGET) return;
    used.add(cell);
    for (const n of NEIGHBORS[cell]) {
      if (found.size >= limit) break;
      if (!used.has(n)) walk(n, sum, key);
    }
    used.delete(cell);
  };
  for (let cell = 0; cell < board.length && found.size < limit; cell++) walk(cell, 0, 0);
  return found.size;
}

// make() を繰り返し、答えが answers 通り以上ある盤面を返す。出なければ一番多かったもの
function pickBoard(make, answers) {
  let best = null, most = 0;
  for (let attempt = 0; attempt < 200 && most < answers; attempt++) {
    const board = make();
    const tens = countTens(board, answers);
    if (tens > most) [best, most] = [board, tens];
  }
  return best;
}

// firstRow は上段の左から並べる決まった数字。残りは毎回ちがう数字になる
function createBoard(answers, firstRow, rng = Math.random) {
  return pickBoard(() =>
    Array.from({ length: SIZE * SIZE }, (_, i) => firstRow[i] ?? randomDigit(rng)), answers)
    // 運悪く10ができなければ、5・3・2 で必ず10ができる上段を使う
    ?? createBoard(answers, FIRST_ROW, rng);
}

// 10を作った道 cells を新しい数字で埋めた盤面を返す。必ず次の10も作れる
function refill(board, cells, answers, rng = Math.random) {
  const fill = value => {
    const next = board.slice();
    cells.forEach((cell, i) => { next[cell] = value(i); });
    return next;
  };
  return pickBoard(() => fill(() => randomDigit(rng)), answers)
    // 運悪く出なければ、同じ道に数字を逆順で置く（合計は10のまま）
    ?? fill(i => board[cells[cells.length - 1 - i]]);
}

// 選択中の道に cell を加えた結果を返す。動かせない時は同じ配列を返す
function stepPath(path, cell, board) {
  const last = path[path.length - 1];
  if (cell === last) return path;
  if (cell === path[path.length - 2]) return path.slice(0, -1);
  if (path.includes(cell) || !isAdjacent(last, cell)) return path;
  if (sumOf(path, board) > TARGET) return path; // 超えたら、戻るか離すだけ
  return [...path, cell];
}

// 一度に多くつなぐほど1匹あたりの点も上がる（2個40点、3個90点、4個160点…）
function pointsFor(cellCount) {
  return cellCount * cellCount * 10;
}

function sumOf(path, board) {
  return path.reduce((sum, cell) => sum + board[cell], 0);
}
