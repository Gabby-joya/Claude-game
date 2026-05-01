/* ==============================
   BLADE DUEL — script.js
   ============================== */

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

// ── Constants ────────────────────────
const GRAVITY = 0.5;
const JUMP_FORCE = -11;
const GROUND = 300;
const SPEED = 3.5;

const PLATFORMS = [
  { x: 100, y: 240, w: 120, h: 12 },
  { x: 270, y: 200, w: 100, h: 12 },
  { x: 430, y: 240, w: 120, h: 12 },
  { x: 180, y: 160, w: 80,  h: 12 },
  { x: 370, y: 155, w: 80,  h: 12 },
];

// ── State ────────────────────────────
let mode = 'vs';
let gameLoop = null;
let gameOver = false;
let p1, p2;
let keys = {};
let msgTimer = 0;

// ── Fighter factory ───────────────────
function makeFighter(x, color, flip) {
  return {
    x, y: GROUND, w: 28, h: 48,
    vx: 0, vy: 0,
    hp: 100, maxHp: 100,
    onGround: false,
    attacking: false,
    attackTimer: 0,
    attackCooldown: 0,
    lastHitTime: 0,
    healTimer: 0,
    color, flip,
    dead: false,
  };
}

// ── Game start / stop ─────────────────
function startGame(m) {
  mode = m;

  document.getElementById('menu').style.display = 'none';
  document.getElementById('gameArea').style.display = 'flex';

  document.getElementById('p1name').textContent = (mode === 'vs') ? 'YOU' : 'PLAYER 1';
  document.getElementById('p2name').textContent = (mode === 'vs') ? 'CPU' : 'PLAYER 2';
  document.getElementById('p2hp').style.background = (mode === 'vs') ? '#c84b4b' : '#4b8cc8';

  const hint = mode === 'vs'
    ? 'A/D move · W jump · Space attack'
    : 'P1: A/D move · W jump · S attack    |    P2: ←/→ move · ↑ jump · ↓ attack';
  document.getElementById('controls-hint').textContent = hint;

  p1 = makeFighter(120, '#c8a84b', false);
  p2 = makeFighter(480, '#4b8cc8', true);
  gameOver = false;
  keys = {};
  msgTimer = 0;
  document.getElementById('msg').textContent = '';

  if (gameLoop) cancelAnimationFrame(gameLoop);
  loop();
}

function backToMenu() {
  if (gameLoop) cancelAnimationFrame(gameLoop);
  gameLoop = null;
  document.getElementById('menu').style.display = 'flex';
  document.getElementById('gameArea').style.display = 'none';
  document.getElementById('msg').textContent = '';
}

// ── Keyboard ─────────────────────────
document.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
    e.preventDefault();
  }
});
document.addEventListener('keyup', e => {
  keys[e.code] = false;
});

// ── Physics helpers ───────────────────
function onPlatform(f, plat) {
  return (
    f.x + f.w > plat.x &&
    f.x < plat.x + plat.w &&
    f.y + f.h > plat.y &&
    f.y + f.h < plat.y + plat.h + 8 &&
    f.vy >= 0
  );
}

// ── Fighter update ────────────────────
function update(f, moveL, moveR, doJump, doAtk) {
  if (f.dead) return;

  // Horizontal movement
  if (moveL)       { f.vx = -SPEED; f.flip = true; }
  else if (moveR)  { f.vx = SPEED;  f.flip = false; }
  else             { f.vx *= 0.7; }

  // Jump
  if (doJump && f.onGround) { f.vy = JUMP_FORCE; f.onGround = false; }

  // Gravity + position
  f.vy += GRAVITY;
  f.x  += f.vx;
  f.y  += f.vy;

  // Ground collision
  f.onGround = false;
  if (f.y + f.h >= GROUND) {
    f.y = GROUND - f.h;
    f.vy = 0;
    f.onGround = true;
  }

  // Platform collision
  for (const p of PLATFORMS) {
    if (onPlatform(f, p)) {
      f.y = p.y - f.h;
      f.vy = 0;
      f.onGround = true;
      break;
    }
  }

  // Clamp to canvas
  f.x = Math.max(0, Math.min(canvas.width - f.w, f.x));

  // Attack timers
  if (f.attackCooldown > 0) f.attackCooldown--;
  if (f.attackTimer > 0) {
    f.attackTimer--;
    f.attacking = true;
  } else {
    f.attacking = false;
  }

  if (doAtk && f.attackCooldown === 0) {
    f.attacking    = true;
    f.attackTimer  = 18;
    f.attackCooldown = 35;
  }

  // Passive healing: 4 HP/sec after 3 seconds without damage
  const now = Date.now();
  if (now - f.lastHitTime > 3000 && f.hp < f.maxHp) {
    f.healTimer += 1 / 60;
    if (f.healTimer >= 1) {
      f.healTimer = 0;
      f.hp = Math.min(f.maxHp, f.hp + 4);
    }
  } else if (now - f.lastHitTime <= 3000) {
    f.healTimer = 0;
  }
}

// ── Hit detection ─────────────────────
function checkHit(attacker, target) {
  if (!attacker.attacking || target.dead) return;

  const ax = attacker.flip ? attacker.x - 36 : attacker.x + attacker.w;
  const aw = 36, ah = 24;
  const ay = attacker.y + 10;

  if (
    ax < target.x + target.w &&
    ax + aw > target.x &&
    ay < target.y + target.h &&
    ay + ah > target.y
  ) {
    const crit = Math.random() < 0.02;
    const dmg  = crit ? 50 : Math.floor(Math.random() * 11) + 10;

    target.hp = Math.max(0, target.hp - dmg);
    target.lastHitTime = Date.now();
    attacker.attackTimer = 0;
    attacker.attacking   = false;

    showMsg(crit ? '💥 CRITICAL HIT! -' + dmg : '-' + dmg + ' damage');

    if (target.hp <= 0) target.dead = true;
  }
}

// ── AI logic ──────────────────────────
function aiUpdate(ai, player) {
  const dx = player.x - ai.x;
  return {
    moveL: dx < -10,
    moveR: dx > 10,
    doJump: ai.onGround && (
      (Math.abs(dx) < 60 && player.y < ai.y - 30) ||
      Math.random() < 0.008
    ),
    doAtk: Math.abs(dx) < 90 && ai.attackCooldown === 0,
  };
}

// ── Message display ───────────────────
function showMsg(text) {
  document.getElementById('msg').textContent = text;
  msgTimer = 120;
}

// ── HUD update ────────────────────────
function updateHUD() {
  const p1pct = Math.max(0, (p1.hp / p1.maxHp) * 100);
  const p2pct = Math.max(0, (p2.hp / p2.maxHp) * 100);
  document.getElementById('p1hp').style.width    = p1pct + '%';
  document.getElementById('p2hp').style.width    = p2pct + '%';
  document.getElementById('p1hptext').textContent = p1.hp + ' / 100';
  document.getElementById('p2hptext').textContent = p2.hp + ' / 100';
}

// ── Drawing ───────────────────────────
function drawFighter(f, col) {
  if (f.dead) return;

  ctx.save();
  ctx.translate(f.x + f.w / 2, f.y + f.h / 2);
  if (f.flip) ctx.scale(-1, 1);

  // Body
  ctx.fillStyle = col;
  ctx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);

  // Head
  ctx.fillStyle = '#e8c89a';
  ctx.beginPath();
  ctx.arc(0, -f.h / 2 - 8, 10, 0, Math.PI * 2);
  ctx.fill();

  // Sword
  if (f.attacking) {
    ctx.strokeStyle = '#ffe04b';
    ctx.lineWidth   = 3;
    ctx.beginPath();
    ctx.moveTo(f.w / 2, -4);
    ctx.lineTo(f.w / 2 + 36, 8);
    ctx.stroke();
    ctx.fillStyle = '#ffe04b';
    ctx.beginPath();
    ctx.arc(f.w / 2 + 36, 8, 5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#aaa';
    ctx.lineWidth   = 3;
    ctx.beginPath();
    ctx.moveTo(f.w / 2 - 2, 0);
    ctx.lineTo(f.w / 2 + 18, -20);
    ctx.stroke();
  }

  ctx.restore();
}

function drawScene() {
  // Background
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0d0d1a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Stars
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  for (let i = 0; i < 8; i++) {
    ctx.fillRect(60 + i * 80, 20 + Math.sin(i) * 15, 1, 1);
  }

  // Ground
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, GROUND, canvas.width, canvas.height - GROUND);
  ctx.fillStyle = '#252540';
  ctx.fillRect(0, GROUND, canvas.width, 4);

  // Platforms
  for (const p of PLATFORMS) {
    ctx.fillStyle = '#252540';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = '#3a3a60';
    ctx.fillRect(p.x, p.y, p.w, 3);
  }

  // Fighters
  drawFighter(p1, '#c8a84b');
  drawFighter(p2, '#4b8cc8');
}

// ── Main loop ─────────────────────────
function loop() {
  if (gameOver) {
    gameLoop = requestAnimationFrame(loop);
    drawScene();
    return;
  }

  // Player 1 input
  const p1moveL = keys['KeyA'];
  const p1moveR = keys['KeyD'];
  const p1jump  = keys['KeyW'];
  const p1atk   = (mode === 'vs') ? keys['Space'] : keys['KeyS'];

  // Player 2 / AI input
  let p2moveL, p2moveR, p2jump, p2atk;
  if (mode === 'vs') {
    const ai = aiUpdate(p2, p1);
    p2moveL  = ai.moveL;
    p2moveR  = ai.moveR;
    p2jump   = ai.doJump;
    p2atk    = ai.doAtk;
  } else {
    p2moveL = keys['ArrowLeft'];
    p2moveR = keys['ArrowRight'];
    p2jump  = keys['ArrowUp'];
    p2atk   = keys['ArrowDown'];
  }

  update(p1, p1moveL, p1moveR, p1jump, p1atk);
  update(p2, p2moveL, p2moveR, p2jump, p2atk);
  checkHit(p1, p2);
  checkHit(p2, p1);

  // Message timeout
  if (msgTimer > 0) {
    msgTimer--;
    if (msgTimer === 0) document.getElementById('msg').textContent = '';
  }

  // Win condition
  if (p1.dead || p2.dead) {
    gameOver = true;
    const winner = p1.dead
      ? (mode === 'vs' ? 'CPU WINS' : 'PLAYER 2 WINS')
      : (mode === 'vs' ? 'YOU WIN!' : 'PLAYER 1 WINS');
    showMsg('🏆 ' + winner + ' — Click "Back to Menu" to play again');
  }

  updateHUD();
  drawScene();
  gameLoop = requestAnimationFrame(loop);
}
