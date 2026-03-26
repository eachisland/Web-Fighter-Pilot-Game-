

'use strict';

const Game = {
  canvas:  null,
  ctx:     null,
  width:   0,
  height:  0,
  running: false,
  paused:  false,
  animId:  null,
  lastTime: 0,
  score:   0,
  wave:    1,
  muted:   false,
  zoom:    1,

  // Currently selected models (set from plane-select screen)
  playerModel: null, // assigned after PLANE_MODELS is available
  enemyModel:  null,

  player:    null,
  enemies:   [],
  bullets:   [],
  missiles:  [],
  particles: [],
  keys:      {},
  mouse:     { x: 0, y: 0, down: false },

  /** One-time setup: grab canvas, set initial model defaults, size canvas. */
  init() {
    this.canvas      = document.getElementById('gameCanvas');
    this.ctx         = this.canvas.getContext('2d');
    this.playerModel = PLANE_MODELS[0];
    this.enemyModel  = ENEMY_MODELS[0];
    this.resize();
  },

  /** Resize canvas to fill the window below the HUD. */
  resize() {
    const hud  = document.getElementById('hud');
    const hudH = hud ? hud.offsetHeight : 60;
    this.width          = window.innerWidth;
    this.height         = window.innerHeight - hudH;
    this.canvas.width   = this.width;
    this.canvas.height  = this.height;
  },

  /** Reset game state and kick off a new session. */
  start() {
    this.score     = 0;
    this.wave      = 1;
    this.bullets   = [];
    this.missiles  = [];
    this.particles = [];
    this.zoom      = 1;

    this.player = new Player(this.width / 2, this.height / 2, this.playerModel);

    this.spawnWave();
    this.running  = true;
    this.paused   = false;
    this.lastTime = performance.now();
    this.loop(this.lastTime);
    updateHUD();
  },

  /** Spawn a fresh wave of enemies around the screen edges. */
  spawnWave() {
    this.enemies = [];
    const count  = 3 + this.wave; 

    for (let i = 0; i < count; i++) {
      let x, y;
      const edge = Math.floor(Math.random() * 4);
      if      (edge === 0) { x = Math.random() * this.width;  y = -60; }
      else if (edge === 1) { x = this.width + 60;              y = Math.random() * this.height; }
      else if (edge === 2) { x = Math.random() * this.width;  y = this.height + 60; }
      else                 { x = -60;                          y = Math.random() * this.height; }

      this.enemies.push(new Enemy(x, y, this.enemyModel));
    }
    updateHUD();
  },

  loop(ts) {
    if (!this.running) return;
    if (this.paused) {
      this.animId = requestAnimationFrame(t => this.loop(t)); // EVENT: requestAnimationFrame
      return;
    }

    const dt    = Math.min((ts - this.lastTime) / 1000, 0.05); // cap at 50 ms
    this.lastTime = ts;

    this.update(dt);
    this.draw();

    this.animId = requestAnimationFrame(t => this.loop(t));
  },


  update(dt) {
    this.player.update(dt);
    this.enemies.forEach(e   => e.update(dt));
    this.bullets.forEach(b   => b.update(dt));
    this.missiles.forEach(m  => m.update(dt));
    this.particles.forEach(p => p.update(dt));

    for (let m = this.missiles.length - 1; m >= 0; m--) {
      const missile = this.missiles[m];
      if (missile.dead) { this.missiles.splice(m, 1); continue; }
      let hit = false;
      for (let e = this.enemies.length - 1; e >= 0; e--) {
        const enemy = this.enemies[e];
        if (enemy.dead) continue;
        if (Math.hypot(missile.x - enemy.x, missile.y - enemy.y) < enemy.hitRadius + 6) {
          enemy.takeDamage(missile.damage);
          this.spawnExplosion(missile.x, missile.y, '#ff9800', 14);
          missile.dead = true;
          hit = true;
          if (enemy.dead) {
            this.score += 150 * this.wave; // missiles score more
            this.spawnExplosion(enemy.x, enemy.y, '#ff3d00', 22);
            dispatchEvent(new CustomEvent('enemyDestroyed', { detail: { score: this.score } }));
            updateHUD();
          }
          break;
        }
      }
    }

    // ---- Bullet collision ----
    for (let b = this.bullets.length - 1; b >= 0; b--) {
      const bullet = this.bullets[b];
      if (bullet.dead) { this.bullets.splice(b, 1); continue; }

      if (bullet.fromPlayer) {
        // Player bullet vs every living enemy
        for (let e = this.enemies.length - 1; e >= 0; e--) {
          const enemy = this.enemies[e];
          if (enemy.dead) continue;
          if (Math.hypot(bullet.x - enemy.x, bullet.y - enemy.y) < enemy.hitRadius) {
            enemy.takeDamage(bullet.damage);
            this.spawnExplosion(bullet.x, bullet.y, '#ff6d00');
            bullet.dead = true;
            if (enemy.dead) {
              this.score += 100 * this.wave;
              this.spawnExplosion(enemy.x, enemy.y, '#ff3d00', 18);
              dispatchEvent(new CustomEvent('enemyDestroyed', { detail: { score: this.score } }));
              updateHUD();
            }
            break;
          }
        }
      } else {
        // Enemy bullet vs player
        if (Math.hypot(bullet.x - this.player.x, bullet.y - this.player.y) < this.player.hitRadius) {
          this.player.takeDamage(bullet.damage);
          this.spawnExplosion(bullet.x, bullet.y, '#00e5ff');
          bullet.dead = true;
          updateHUD();
        }
      }
    }

    // ---- Cleanup dead objects ----
    this.bullets   = this.bullets.filter(b => !b.dead);
    this.missiles  = this.missiles.filter(m => !m.dead);
    this.particles = this.particles.filter(p => !p.dead);
    this.enemies   = this.enemies.filter(e => {
      if (e.dead && e.deathTimer <= 0) return false;
      return true;
    });

    // ---- Wave clear check ----
    const alive = this.enemies.filter(e => !e.dead);
    if (alive.length === 0 && this.enemies.length > 0) {
      this.wave++;
      this.score += 500 * this.wave;
      dispatchEvent(new CustomEvent('levelUp', { detail: { wave: this.wave } }));
      setTimeout(() => this.spawnWave(), 2000); // EVENT: setTimeout
      this.enemies = [];
      updateHUD();
    }

    // ---- Player death ----
    if (this.player.dead) {
      this.running = false;
      dispatchEvent(new CustomEvent('gameOver', { detail: { score: this.score, wave: this.wave } }));
    }
  },

  draw() {
    const ctx = this.ctx;

    // Sky gradient background
    const grad = ctx.createLinearGradient(0, 0, 0, this.height);
    grad.addColorStop(0, '#02080f');
    grad.addColorStop(1, '#051020');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Scrolling tactical grid
    ctx.strokeStyle = 'rgba(0,100,180,0.07)';
    ctx.lineWidth   = 1;
    const gs = 80 * this.zoom;
    const ox = (this.player ? this.player.x : 0) % gs;
    const oy = (this.player ? this.player.y : 0) % gs;
    for (let x = -ox; x < this.width  + gs; x += gs) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.height); ctx.stroke();
    }
    for (let y = -oy; y < this.height + gs; y += gs) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.width, y); ctx.stroke();
    }

    ctx.save();
    ctx.scale(this.zoom, this.zoom);

    // Draw order: particles → missiles → bullets → enemies → player
    this.particles.forEach(p => p.draw(ctx));
    this.missiles.forEach(m  => m.draw(ctx));
    this.bullets.forEach(b   => b.draw(ctx));
    this.enemies.forEach(e   => e.draw(ctx));
    if (!this.player.dead) this.player.draw(ctx);

    ctx.restore();
  },

  /** Spawn `count` explosion particles at (x, y). */
  spawnExplosion(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      this.particles.push(new Particle(x, y, color));
    }
  }
};

function updateHUD() {
  const p = Game.player;
  if (!p) return;

  const pct = p.health / p.maxHealth;

  const bar = document.getElementById('health-bar');
  if (bar) {
    bar.style.width      = (pct * 100) + '%';
    bar.style.background = pct > 0.5 ? '#39ff14' : pct > 0.25 ? '#ffe600' : '#ff3d00';
  }

  const hv = document.getElementById('hud-health-val');
  if (hv) hv.textContent = `${Math.ceil(p.health)} / ${p.maxHealth}`;

  const sc = document.getElementById('hud-score');
  if (sc) sc.textContent = `SCORE: ${Game.score}`;

  const wv = document.getElementById('hud-wave');
  if (wv) wv.textContent = `WAVE ${Game.wave}`;

  const alive = Game.enemies.filter(e => !e.dead).length;
  const he    = document.getElementById('hud-enemies');
  if (he) he.textContent = alive;
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

function buildPlaneCards() {
  buildCards('plane-cards', PLANE_MODELS, false);
  buildCards('enemy-cards', ENEMY_MODELS, true);
}

/**
 * Generate selection cards for a list of plane models.
 * @param {string}  containerId
 * @param {Array}   models
 * @param {boolean} isEnemy
 */
function buildCards(containerId, models, isEnemy) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  models.forEach((model, idx) => {
    const card = document.createElement('div');
    card.className = 'plane-card' + (isEnemy ? ' enemy-type' : '');

    // Pre-select the first card
    if (idx === 0) {
      card.classList.add('selected');
      if (isEnemy) Game.enemyModel = model;
      else         Game.playerModel = model;
    }

    // ---- Plane preview canvas ----
    const previewCanvas  = document.createElement('canvas');
    previewCanvas.className = 'plane-preview';
    previewCanvas.width  = 160;
    previewCanvas.height = 120;
    const pctx = previewCanvas.getContext('2d');
    pctx.fillStyle = '#050a0f';
    pctx.fillRect(0, 0, 160, 120);
    model.draw(pctx, 80, 60, 0, model.color);
    card.appendChild(previewCanvas);

    // ---- Name label ----
    const name = document.createElement('div');
    name.className   = 'card-name';
    name.textContent = model.name;
    card.appendChild(name);

    // ---- Stat bars ----
    const stats    = document.createElement('div');
    stats.className = 'card-stats';
    [
      { label: 'SPD', val: model.speed,        max: 6   },
      { label: 'HP',  val: model.health,        max: 150 },
      { label: 'DMG', val: model.bulletDamage,  max: 35  }
    ].forEach(s => {
      const row = document.createElement('div');
      row.className   = 'stat-row';
      row.innerHTML   = `<span>${s.label}</span><span>${s.val}</span>`;
      stats.appendChild(row);

      const wrap  = document.createElement('div');
      wrap.className  = 'stat-bar-wrap';
      const bar2  = document.createElement('div');
      bar2.className  = 'stat-bar';
      bar2.style.width = ((s.val / s.max) * 100) + '%';
      wrap.appendChild(bar2);
      stats.appendChild(wrap);
    });
    card.appendChild(stats);

    // ---- Selection click handler ----
    card.addEventListener('click', () => {              // EVENT: click (card selection)
      container.querySelectorAll('.plane-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
      if (isEnemy) Game.enemyModel = model;
      else         Game.playerModel = model;
    });

    container.appendChild(card);
  });
}


function refreshCardPreviews() {
  document.querySelectorAll('.plane-card').forEach(card => {
    const preview = card.querySelector('.plane-preview');
    if (!preview) return;
    const modelName  = card.querySelector('.card-name')?.textContent;
    const allModels  = [...PLANE_MODELS, ...ENEMY_MODELS];
    const model      = allModels.find(m => m.name === modelName);
    if (!model) return;
    const pctx = preview.getContext('2d');
    pctx.clearRect(0, 0, 160, 120);
    pctx.fillStyle = '#050a0f';
    pctx.fillRect(0, 0, 160, 120);
    model.draw(pctx, 80, 60, 0, model.color);
  });
}


window.addEventListener('load', async () => {
  Game.init();
  buildPlaneCards();
  showScreen('screen-menu');

  await preloadAllImages();
  refreshCardPreviews();
});

// EVENT 2: resize — keep canvas filling the window
window.addEventListener('resize', () => {
  Game.resize();
});

// EVENT 3: focus — resume if the window regains focus
window.addEventListener('focus', () => {
  if (Game.running) Game.paused = false;
});

// EVENT 4: blur — auto-pause when window loses focus
window.addEventListener('blur', () => {
  if (Game.running && !Game.paused) {
    Game.paused = true;
    showScreen('screen-pause');
  }
});

// EVENT 5: visibilitychange — pause when tab is hidden
document.addEventListener('visibilitychange', () => {
  if (document.hidden && Game.running) {
    Game.paused = true;
    showScreen('screen-pause');
  }
});

// EVENT 6: keydown — movement, ESC pause, M mute, B missile
document.addEventListener('keydown', e => {
  Game.keys[e.code] = true;

  if (e.code === 'Escape' && Game.running) {
    Game.paused = !Game.paused;
    showScreen(Game.paused ? 'screen-pause' : 'screen-game');
  }

  if (e.code === 'KeyM') {
    Game.muted = !Game.muted;
    document.getElementById('btn-mute').textContent = Game.muted ? '🔇' : '🔊';
  }

  // B key — fire heat-seeking missile
  if (e.code === 'KeyB' && Game.running && !Game.paused) {
    if (Game.player && !Game.player.dead) {
      Game.player.fireMissile();
    }
  }
});

// EVENT 7: keyup — release movement key
document.addEventListener('keyup', e => {
  Game.keys[e.code] = false;
});

// EVENT 8: mousemove — update aiming cursor
document.addEventListener('mousemove', e => {
  const rect   = Game.canvas ? Game.canvas.getBoundingClientRect() : { left: 0, top: 60 };
  Game.mouse.x = e.clientX - rect.left;
  Game.mouse.y = e.clientY - rect.top;
});

// EVENT 9: mousedown — start auto-fire
document.addEventListener('mousedown', e => {
  if (e.button === 0) Game.mouse.down = true;
});

// EVENT 10: mouseup — stop auto-fire
document.addEventListener('mouseup', e => {
  if (e.button === 0) Game.mouse.down = false;
});

// EVENT 11: contextmenu — right-click fires a spread burst
document.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (Game.running && !Game.paused && Game.player && !Game.player.dead) {
    for (let a = -0.2; a <= 0.2; a += 0.1) {
      const angle = Game.player.angle + a;
      const bx    = Game.player.x + Math.cos(angle) * 35;
      const by    = Game.player.y + Math.sin(angle) * 35;
      Game.bullets.push(new Bullet(bx, by, angle, 9, Game.player.bulletDmg * 0.8, true, '#ff9800'));
    }
  }
});

// EVENT 12: wheel — zoom in / out
document.addEventListener('wheel', e => {
  e.preventDefault();
  Game.zoom = Math.max(0.5, Math.min(2, Game.zoom - e.deltaY * 0.001));
}, { passive: false });

// EVENT 13: click — single shot on canvas click
window.addEventListener('load', () => {
  const canvas = document.getElementById('gameCanvas');
  canvas.addEventListener('click', () => {
    if (!Game.running || Game.paused) return;
    const now = performance.now();
    if (Game.player && !Game.player.dead && now - Game.player.lastShot > Game.player.fireRate) {
      Game.player.shoot();
      Game.player.lastShot = now;
    }
  });
});

// EVENTS 14–16: touch — mobile controls
document.addEventListener('touchstart', e => {
  e.preventDefault();
  const t      = e.touches[0];
  Game.mouse.x = t.clientX;
  Game.mouse.y = t.clientY - 60;
  Game.mouse.down = true;
}, { passive: false });

document.addEventListener('touchmove', e => {
  e.preventDefault();
  const t      = e.touches[0];
  Game.mouse.x = t.clientX;
  Game.mouse.y = t.clientY - 60;
}, { passive: false });

document.addEventListener('touchend', () => {
  Game.mouse.down = false;
});

// EVENTS 17–19: custom game events
window.addEventListener('gameOver', e => {
  const d = e.detail;
  document.getElementById('gameover-label').textContent = d.score > 1000 ? 'MISSION COMPLETE' : 'MISSION FAILED';
  document.getElementById('gameover-score').textContent = `SCORE: ${d.score}`;
  document.getElementById('gameover-wave').textContent  = `REACHED WAVE ${d.wave}`;
  showScreen('screen-gameover');
});

window.addEventListener('levelUp', e => {
  console.log(`Wave ${e.detail.wave} started!`);
});

window.addEventListener('enemyDestroyed', e => {
  console.log(`Enemy destroyed! Score: ${e.detail.score}`);
});

// ================================================================
// ============  BUTTON WIRING  ===================================
// ================================================================

document.getElementById('btn-play').addEventListener('click', () => {
  showScreen('screen-select');
  buildPlaneCards();
});

document.getElementById('btn-how').addEventListener('click', () => {
  showScreen('screen-howto');
});

document.getElementById('btn-back').addEventListener('click', () => {
  showScreen('screen-menu');
});

document.getElementById('btn-start-game').addEventListener('click', () => {
  showScreen('screen-game');
  Game.start();
  dispatchEvent(new CustomEvent('gameStart', { detail: { playerModel: Game.playerModel.name } }));
});

document.getElementById('btn-resume').addEventListener('click', () => {
  Game.paused = false;
  showScreen('screen-game');
});

document.getElementById('btn-quit').addEventListener('click', () => {
  Game.running = false;
  cancelAnimationFrame(Game.animId);
  showScreen('screen-menu');
});

document.getElementById('btn-restart').addEventListener('click', () => {
  showScreen('screen-game');
  Game.start();
});

document.getElementById('btn-menu').addEventListener('click', () => {
  Game.running = false;
  cancelAnimationFrame(Game.animId);
  showScreen('screen-menu');
});

document.getElementById('btn-mute').addEventListener('click', () => {
  Game.muted = !Game.muted;
  document.getElementById('btn-mute').textContent = Game.muted ? '🔇' : '🔊';
});
