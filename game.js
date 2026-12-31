'use strict';

// ===== 設定 =====
const THEME = {
  hero: '猫（茶トラ）',
  stage: '庭',
  item: '魚',
  start: 'なぞって10に！\n長いほど高得点ニャ',
  collected: (n, points) => `魚を${n}匹！\n${points}点だニャ！`,
  short: n => `あと${n}だったニャ\nもう一回！`,
  over: n => `${n}こえたニャ\nもう一回！`,
  clearTitle: '庭の池は大漁！',
  clearText: '茶トラの猫は、おなかいっぱい。',
};
const MOODS = ['happy', 'puzzled', 'sad', 'wave']; // 猫の動き（style.css）
const GOAL = 30;
const ANSWERS = 6; // 盤面に残す答えの数の目安（多いほど見つけやすい）
const GLOW_MS = 380;
const FLY_MS = 650;
const FLY_GAP_MS = 80;
const FISH_COLORS = [
  ['#ff7a5c', '#cf4630'], ['#ffc93c', '#dd8d17'],
  ['#f58bb5', '#cc4f85'], ['#b08be8', '#7a54bd'],
];

// ===== 画面の部品 =====
const $ = id => document.getElementById(id);
const app = $('app'), cat = $('cat'), boardEl = $('board'), fx = $('fx');
const trail = $('trail').firstElementChild;
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

boardEl.style.setProperty('--size', SIZE);
boardEl.setAttribute('aria-label', `${SIZE}×${SIZE}の数字の盤面`);
$('trail').setAttribute('viewBox', `0 0 ${SIZE * 100} ${SIZE * 100}`);

const cells = Array.from({ length: SIZE * SIZE }, (_, i) => {
  const cell = document.createElement('div');
  cell.className = 'cell';
  cell.innerHTML = `<div class="pad tone${(i * 7) % 3}"><svg aria-hidden="true" style="rotate:${(i * 67) % 360}deg"><use href="#pad"/></svg><span></span></div>`;
  boardEl.append(cell);
  return cell;
});

// ===== 状態 =====
let board, path, count, shown, score, moves, locked;
let pointer = null; // なぞっている指・マウス { id, x, y, rects }
let timers = [];

const later = (fn, ms) => timers.push(setTimeout(fn, ms));

function reset(firstRow) {
  timers.forEach(clearTimeout);
  timers = [];
  fx.replaceChildren();
  board = createBoard(ANSWERS, firstRow);
  path = [];
  count = shown = score = moves = 0;
  locked = false;
  pointer = null;
  cells.forEach(c => c.classList.remove('glow', 'fresh'));
  cat.classList.remove(...MOODS);
  $('result').hidden = true;
  $('bubble').textContent = THEME.start;
  drawBoard();
  drawPath();
  drawCount();
}

// ===== 描画 =====
function drawBoard() {
  cells.forEach((c, i) => { c.querySelector('span').textContent = board[i]; });
}

function drawCount() {
  $('count').textContent = shown;
  $('score').textContent = score;
  cat.querySelectorAll('.catch').forEach((el, i) => el.classList.toggle('in', shown > i * 4));
}

function drawPath() {
  const sum = sumOf(path, board);
  const rest = TARGET - sum;
  const state = rest > 0 ? 'short' : rest < 0 ? 'over' : 'ten';

  cells.forEach((c, i) => c.classList.toggle('on', path.includes(i)));
  trail.setAttribute('points', path.map(i => `${(i % SIZE) * 100 + 50},${Math.floor(i / SIZE) * 100 + 50}`).join(' '));
  boardEl.dataset.state = $('readout').dataset.state = state;

  const digits = path.map(i => board[i]).join('＋');
  $('expr').textContent = path.length > 1 ? `${digits}＝${sum}` : String(sum);
  $('rest').textContent = { short: `あと${rest}`, ten: 'ぴったり！', over: `${-rest}こえた` }[state];
  $('expr').classList.toggle('long', path.length > 4);
}

function setMood(mood) {
  cat.classList.remove(...MOODS);
  void cat.getBoundingClientRect(); // 同じ動きを続けて再生できるようにする
  cat.classList.add(mood);
}

// ===== なぞる操作 =====
function cellAt(x, y, rects, wholeCell) {
  return rects.findIndex(r => {
    const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
    // なぞり中は円で判定し、ななめ移動で隣のマスを拾わないようにする
    return wholeCell
      ? Math.abs(dx) <= r.width / 2 && Math.abs(dy) <= r.height / 2
      : Math.hypot(dx, dy) <= r.width * 0.42;
  });
}

function traceTo(x, y) {
  // 速く動かしてもマスを飛ばさないよう、前の位置から細かくたどる
  const fromX = pointer.x, fromY = pointer.y;
  const steps = Math.max(1, Math.ceil(Math.hypot(x - fromX, y - fromY) / 5));
  let next = path;
  for (let i = 1; i <= steps; i++) {
    const cell = cellAt(fromX + (x - fromX) * i / steps, fromY + (y - fromY) * i / steps, pointer.rects, false);
    if (cell >= 0) next = stepPath(next, cell, board);
  }
  pointer.x = x;
  pointer.y = y;
  if (next !== path) {
    path = next;
    drawPath();
  }
}

function clearPath() {
  pointer = null;
  path = [];
  drawPath();
}

boardEl.addEventListener('pointerdown', e => {
  if (pointer || locked || e.button !== 0) return;
  const rects = cells.map(c => c.getBoundingClientRect());
  const cell = cellAt(e.clientX, e.clientY, rects, true);
  if (cell < 0) return;
  e.preventDefault();
  boardEl.setPointerCapture(e.pointerId);
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, rects };
  path = [cell];
  drawPath();
});

boardEl.addEventListener('pointermove', e => {
  if (pointer?.id !== e.pointerId) return;
  if (e.buttons === 0) return clearPath(); // 画面の外でボタンが離されていた
  traceTo(e.clientX, e.clientY);
});

boardEl.addEventListener('pointerup', e => {
  if (pointer?.id !== e.pointerId) return;
  traceTo(e.clientX, e.clientY);
  finish();
});

for (const type of ['pointercancel', 'lostpointercapture']) {
  boardEl.addEventListener(type, e => { if (pointer?.id === e.pointerId) clearPath(); });
}
addEventListener('resize', () => { if (pointer) clearPath(); });
boardEl.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
boardEl.addEventListener('contextmenu', e => e.preventDefault());

// ===== 指を離した時 =====
function finish() {
  const chosen = path;
  const sum = sumOf(chosen, board);
  clearPath();
  if (sum !== TARGET) {
    if (chosen.length > 1) {
      $('bubble').textContent = sum < TARGET ? THEME.short(TARGET - sum) : THEME.over(sum - TARGET);
      setMood(sum < TARGET ? 'puzzled' : 'sad');
    }
    return;
  }

  locked = true;
  moves += 1;
  count += chosen.length;
  const points = pointsFor(chosen.length);
  score += points;
  drawCount();
  showPoints(cells[chosen[chosen.length - 1]], points);
  const cleared = count >= GOAL;
  $('bubble').textContent = THEME.collected(chosen.length, points);
  chosen.forEach(i => cells[i].classList.add('glow'));

  later(() => {
    chosen.forEach((i, order) => flyFish(cells[i], order));
    board = refill(board, chosen, ANSWERS);
    drawBoard();
    chosen.forEach(i => {
      cells[i].classList.remove('glow', 'fresh');
      void cells[i].offsetWidth;
      cells[i].classList.add('fresh');
    });
    locked = cleared;
    if (cleared) later(showResult, chosen.length * FLY_GAP_MS + FLY_MS + 450);
  }, GLOW_MS);
}

function showPoints(cell, points) {
  const base = app.getBoundingClientRect(), at = cell.getBoundingClientRect();
  const label = document.createElement('div');
  label.className = 'points';
  label.textContent = `＋${points}点`;
  fx.append(label);
  const half = label.offsetWidth / 2 + 6;
  const x = at.left + at.width / 2 - base.left;
  label.style.left = `${Math.min(Math.max(x, half), base.width - half)}px`;
  label.style.top = `${at.top - base.top}px`;
  later(() => label.remove(), 1000);
}

function flyFish(cell, order) {
  const base = app.getBoundingClientRect();
  const from = cell.getBoundingClientRect(), to = $('bucket').getBoundingClientRect();
  const x0 = from.left + from.width / 2 - base.left, y0 = from.top + from.height / 2 - base.top;
  const x1 = to.left + to.width / 2 - base.left, y1 = to.bottom - to.width * 0.8 - base.top;
  const flip = x1 < x0 ? -1 : 1;
  const [main, dark] = FISH_COLORS[order % FISH_COLORS.length];

  const fish = document.createElement('div');
  fish.className = 'fish';
  fish.style.cssText = `--fish:${main};--fish-dark:${dark}`;
  fish.innerHTML = '<svg viewBox="0 0 60 36"><use href="#fish"/></svg>';
  fx.append(fish);

  const at = (x, y, turn, size) => `translate(${x}px,${y}px) scaleX(${flip}) rotate(${turn}deg) scale(${size})`;
  const frames = calmMotion.matches
    ? [{ transform: at(x1, y1 - 30, 0, 1), opacity: 0 }, { transform: at(x1, y1 - 30, 0, 1), opacity: 1 }]
    : [
        { transform: at(x0, y0, -50, 0.7), easing: 'ease-out' },
        { transform: at((x0 + x1) / 2, Math.max(24, Math.min(y0, y1) - 50), 0, 1.25), offset: 0.55, easing: 'ease-in' },
        { transform: at(x1, y1, 75, 0.75) },
      ];
  const delay = order * FLY_GAP_MS;
  fish.animate(frames, { duration: FLY_MS, delay, fill: 'both' });
  later(() => {
    fish.remove();
    shown += 1;
    drawCount();
    if (order === 0) setMood('happy');
  }, delay + FLY_MS);
}

function showResult() {
  setMood('wave');
  $('bubble').textContent = 'ごちそうさま\nだニャ！';
  $('result-score').textContent = score;
  $('result-moves').textContent = moves;
  $('result-count').textContent = count;
  $('result').hidden = false;
  $('again').focus({ preventScroll: true });
}

$('again').addEventListener('click', () => reset([])); // 全部の数字を新しくする
$('goal').textContent = GOAL;
$('result-title').textContent = THEME.clearTitle;
$('result-text').textContent = THEME.clearText;
cat.setAttribute('aria-label', `${THEME.stage}で${THEME.item}を集める${THEME.hero}`);
reset(FIRST_ROW);
