/**
 * JET FURY — player.js
 * Contains:
 *   - Image preloader  (ImageCache, loadImage, preloadAllImages)
 *   - Shared drawPlane() helper  (supports per-image rotation correction)
 *   - Fallback canvas shapes for every plane
 *   - PLANE_MODELS  (player jet definitions)
 *   - ENEMY_MODELS  (enemy jet definitions)
 *   - Player class
 *   - Bullet class
 *   - Missile class  (heat-seeking, launched with B key)
 *   - Particle class
 */

'use strict';

// ================================================================
// ============  IMAGE CACHE  =====================================
// ================================================================

const ImageCache = {};

/**
 * Load one image into ImageCache.
 * Tries crossOrigin first (required so canvas stays untainted),
 * retries without it as a fallback for servers that reject CORS preflight.
 */
function loadImage(key, src) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload  = () => { ImageCache[key] = img; resolve(img); };
    img.onerror = () => {
      const img2 = new Image();
      img2.onload  = () => { ImageCache[key] = img2; resolve(img2); };
      img2.onerror = () => { ImageCache[key] = null;  resolve(null); };
      img2.src = src;
    };
    img.src = src;
  });
}

// ================================================================
// ============  IMAGE URLs  ======================================
// ================================================================
// Set a value to '' to use the built-in canvas fallback shape instead.
//
// imageRotOffset (set per model below):
//   Some source images point UPWARD instead of rightward.
//   Pass Math.PI/2 for those models so drawPlane() corrects the orientation.

const IMAGE_URLS = {
  // Player jets
  f22:  'https://freesvg.org/img/F22-Jet.png',          // points UP  — offset +90°
  su27: 'https://images-wixmp-ed30a86b8c4ca887773594c2.wixmp.com/f/2cb8b591-ea8d-4230-a5cc-867d05d3dcdf/d5ghi7k-c70ddf8a-6794-491a-aeef-c21e5edecea7.png?token=eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1cm46YXBwOjdlMGQxODg5ODIyNjQzNzNhNWYwZDQxNWVhMGQyNmUwIiwiaXNzIjoidXJuOmFwcDo3ZTBkMTg4OTgyMjY0MzczYTVmMGQ0MTVlYTBkMjZlMCIsIm9iaiI6W1t7InBhdGgiOiIvZi8yY2I4YjU5MS1lYThkLTQyMzAtYTVjYy04NjdkMDVkM2RjZGYvZDVnaGk3ay1jNzBkZGY4YS02Nzk0LTQ5MWEtYWVlZi1jMjFlNWVkZWNlYTcucG5nIn1dXSwiYXVkIjpbInVybjpzZXJ2aWNlOmZpbGUuZG93bmxvYWQiXX0.zqJ6imc84xPUpxMfJgZxcR_2C89GwkIO_dTmVSYns4I',                                               // use fallback shape
  f16:  'https://static.vecteezy.com/system/resources/previews/058/266/807/non_2x/topdown-view-of-a-dark-gray-f16-fighting-falcon-fighter-jet-with-missiles-free-png.png', // points UP — offset +90°

  // Enemy jets — all use fallback shapes (reliable, no CORS issues)
  mig29: 'https://images-wixmp-ed30a86b8c4ca887773594c2.wixmp.com/f/861b6b87-a47d-42bd-9252-9301bfb3af6f/de3obuy-59a27ec3-c14e-4a48-80b0-bcf5e37abbac.png?token=eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1cm46YXBwOjdlMGQxODg5ODIyNjQzNzNhNWYwZDQxNWVhMGQyNmUwIiwiaXNzIjoidXJuOmFwcDo3ZTBkMTg4OTgyMjY0MzczYTVmMGQ0MTVlYTBkMjZlMCIsIm9iaiI6W1t7InBhdGgiOiIvZi84NjFiNmI4Ny1hNDdkLTQyYmQtOTI1Mi05MzAxYmZiM2FmNmYvZGUzb2J1eS01OWEyN2VjMy1jMTRlLTRhNDgtODBiMC1iY2Y1ZTM3YWJiYWMucG5nIn1dXSwiYXVkIjpbInVybjpzZXJ2aWNlOmZpbGUuZG93bmxvYWQiXX0.1qlr4H6mkPWFlXb55_qRXRhzkiFcbQ205k70N2KovQY',
  mig21: 'https://images.fineartamerica.com/images/artworkimages/medium/3/artworkimage-medium-39862182-26271155.png',
  fa18:  'https://pngimg.com/d/jet_fighter_PNG23.png',
};

async function preloadAllImages() {
  await Promise.all(
    Object.entries(IMAGE_URLS).map(([key, url]) => {
      if (!url) { ImageCache[key] = null; return Promise.resolve(); }
      return loadImage(key, url);
    })
  );
  const loaded  = Object.entries(ImageCache).filter(([, v]) => v).map(([k]) => k);
  const missing = Object.keys(IMAGE_URLS).filter(k => !ImageCache[k]);
  if (loaded.length)  console.log('Images loaded:', loaded.join(', '));
  if (missing.length) console.warn('Using fallback shapes for:', missing.join(', '));
}

/**
 * 
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {string}   imageKey         
 * @param {number}   x, y              
 * @param {number}   angle     
 * @param {string}   color        
 * @param {number}   drawSize        
 * @param {Function} fallback     
 * @param {number}  [imageRotOffset=0] 
 *                                       
 *                                       
 */
function drawPlane(ctx, imageKey, x, y, angle, color, drawSize, fallback, imageRotOffset = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const img = ImageCache[imageKey];
  if (img) {
    if (imageRotOffset !== 0) ctx.rotate(imageRotOffset);
    const half = drawSize / 2;
    ctx.drawImage(img, -half, -half, drawSize, drawSize);
  } else {
    fallback(ctx, color);
  }

  ctx.restore();
}

function fallbackF22(ctx, color) {
  const c = color || '#00e5ff';
  ctx.fillStyle = c; ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(30,0); ctx.lineTo(-10,-10); ctx.lineTo(-20,0); ctx.lineTo(-10,10); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(5,-2); ctx.lineTo(-8,-28); ctx.lineTo(-18,-6); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(5,2);  ctx.lineTo(-8, 28); ctx.lineTo(-18, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.ellipse(12,0,8,4,0,0,Math.PI*2); ctx.fill();
}

function fallbackSU27(ctx, color) {
  const c = color || '#39ff14';
  ctx.fillStyle = c; ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(28,0); ctx.lineTo(-8,-12); ctx.lineTo(-22,0); ctx.lineTo(-8,12); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10,-4); ctx.lineTo(-12,-32); ctx.lineTo(-20,-8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10, 4); ctx.lineTo(-12, 32); ctx.lineTo(-20, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillRect(-22,-14,6,4); ctx.fillRect(-22,10,6,4);
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.ellipse(10,0,9,5,0,0,Math.PI*2); ctx.fill();
}

function fallbackF16(ctx, color) {
  const c = color || '#ffe600';
  ctx.fillStyle = c; ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(26,0); ctx.lineTo(-6,-9); ctx.lineTo(-18,0); ctx.lineTo(-6,9); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8,-2); ctx.lineTo(-4,-22); ctx.lineTo(-14,-5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, 2); ctx.lineTo(-4, 22); ctx.lineTo(-14, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.ellipse(8,0,7,3.5,0,0,Math.PI*2); ctx.fill();
}

function fallbackMIG29(ctx, color) {
  const c = color || '#ff3d00';
  ctx.fillStyle = c; ctx.strokeStyle = 'rgba(255,100,0,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(28,0); ctx.lineTo(-10,-11); ctx.lineTo(-20,0); ctx.lineTo(-10,11); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6,-3); ctx.lineTo(-10,-26); ctx.lineTo(-18,-7); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6, 3); ctx.lineTo(-10, 26); ctx.lineTo(-18, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillRect(-20,-13,5,4); ctx.fillRect(-20,9,5,4);
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.ellipse(10,0,8,4,0,0,Math.PI*2); ctx.fill();
}

function fallbackMIG21(ctx, color) {
  const c = color || '#ff6d00';
  ctx.fillStyle = c; ctx.strokeStyle = 'rgba(255,150,0,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(32,0); ctx.lineTo(-8,-13); ctx.lineTo(-24,0); ctx.lineTo(-8,13); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8,-3); ctx.lineTo(-14,-34); ctx.lineTo(-22,-8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, 3); ctx.lineTo(-14, 34); ctx.lineTo(-22, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillRect(-22,-15,7,5); ctx.fillRect(-22,10,7,5);
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.ellipse(12,0,9,5,0,0,Math.PI*2); ctx.fill();
}

function fallbackFA18(ctx, color) {
  const c = color || '#b71c1c';
  ctx.fillStyle = c; ctx.strokeStyle = 'rgba(200,50,50,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(30,0); ctx.lineTo(-6,-9); ctx.lineTo(-18,0); ctx.lineTo(-6,9); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10,-2); ctx.lineTo(-6,-24); ctx.lineTo(-16,-6); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(10, 2); ctx.lineTo(-6, 24); ctx.lineTo(-16, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.ellipse(12,0,8,4,0,0,Math.PI*2); ctx.fill();
}

const PLANE_MODELS = [
  {
    id: 'f22',
    name: 'F-22 RAPTOR',
    speed: 4.5,
    health: 100,
    fireRate: 400,
    bulletDamage: 20,
    color: '#00e5ff',
    hitRadius: 22,
    imageKey: 'f22',
    imageSize: 64,
    imageRotOffset: Math.PI / 2,   
    draw(ctx, x, y, angle) {
      drawPlane(ctx, this.imageKey, x, y, angle, this.color, this.imageSize, fallbackF22, this.imageRotOffset);
    }
  },
  {
    id: 'su27',
    name: 'SU-27 FLANKER',
    speed: 3.8,
    health: 140,
    fireRate: 600,
    bulletDamage: 30,
    color: '#39ff14',
    hitRadius: 26,
    imageKey: 'su27',
    imageSize: 72,
    imageRotOffset: 0,
    draw(ctx, x, y, angle) {
      drawPlane(ctx, this.imageKey, x, y, angle, this.color, this.imageSize, fallbackSU27, this.imageRotOffset);
    }
  },
  {
    id: 'f16',
    name: 'F-16 FALCON',
    speed: 5.5,
    health: 80,
    fireRate: 300,
    bulletDamage: 15,
    color: '#ffe600',
    hitRadius: 18,
    imageKey: 'f16',
    imageSize: 56,
    imageRotOffset: Math.PI / 2,   
    draw(ctx, x, y, angle) {
      drawPlane(ctx, this.imageKey, x, y, angle, this.color, this.imageSize, fallbackF16, this.imageRotOffset);
    }
  }
];

const ENEMY_MODELS = [
  {
    id: 'mig29',
    name: 'MIG-29',
    speed: 3.2,
    health: 90,
    fireRate: 700,
    bulletDamage: 18,
    color: '#ff3d00',
    hitRadius: 22,
    imageKey: 'mig29',
    imageSize: 64,
    imageRotOffset: Math.PI,
    draw(ctx, x, y, angle) {
      drawPlane(ctx, this.imageKey, x, y, angle, this.color, this.imageSize, fallbackMIG29, this.imageRotOffset);
    }
  },
  {
    id: 'mig21',
    name: 'MIG-21',
    speed: 4.0,
    health: 130,
    fireRate: 550,
    bulletDamage: 28,
    color: '#ff6d00',
    hitRadius: 26,
    imageKey: 'mig21',
    imageSize: 72,
    imageRotOffset: Math.PI / 2,
    draw(ctx, x, y, angle) {
      drawPlane(ctx, this.imageKey, x, y, angle, this.color, this.imageSize, fallbackMIG21, this.imageRotOffset);
    }
  },
  {
    id: 'fa18',
    name: 'F/A-18',
    speed: 5.0,
    health: 70,
    fireRate: 350,
    bulletDamage: 22,
    color: '#b71c1c',
    hitRadius: 19,
    imageKey: 'fa18',
    imageSize: 60,
    imageRotOffset: 0,
    draw(ctx, x, y, angle) {
      drawPlane(ctx, this.imageKey, x, y, angle, this.color, this.imageSize, fallbackFA18, this.imageRotOffset);
    }
  }
];

class Player {
  constructor(x, y, model) {
    this.x           = x;
    this.y           = y;
    this.model       = model;
    this.speed       = model.speed;
    this.maxHealth   = model.health;
    this.health      = model.health;
    this.fireRate    = model.fireRate;
    this.bulletDmg   = model.bulletDamage;
    this.color       = model.color;
    this.hitRadius   = model.hitRadius;
    this.angle       = 0;
    this.dead        = false;
    this.lastShot    = 0;
    this.lastMissile = 0;
    this.missileRate = 1200; 
    this.vx          = 0;
    this.vy          = 0;
  }

  update(dt) {
    if (this.dead) return;

    const keys = Game.keys;
    const spd  = this.speed * 60 * dt;

    let ax = 0, ay = 0;
    if (keys['KeyW'] || keys['ArrowUp'])    ay -= 1;
    if (keys['KeyS'] || keys['ArrowDown'])  ay += 1;
    if (keys['KeyA'] || keys['ArrowLeft'])  ax -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) ax += 1;
    if (ax !== 0 && ay !== 0) { ax *= 0.707; ay *= 0.707; }

    this.vx = ax * spd;
    this.vy = ay * spd;
    this.x += this.vx;
    this.y += this.vy;

    // Wrap around edges
    if (this.x < -40)              this.x = Game.width  + 40;
    if (this.x > Game.width  + 40) this.x = -40;
    if (this.y < -40)              this.y = Game.height + 40;
    if (this.y > Game.height + 40) this.y = -40;

    const mx = Game.mouse.x / Game.zoom;
    const my = Game.mouse.y / Game.zoom;
    this.angle = Math.atan2(my - this.y, mx - this.x);

    if (Game.mouse.down) {
      const now = performance.now();
      if (now - this.lastShot > this.fireRate) {
        this.shoot();
        this.lastShot = now;
      }
    }
  }

  /** Fire one cannon bullet in the aiming direction. */
  shoot() {
    const bx = this.x + Math.cos(this.angle) * 35;
    const by = this.y + Math.sin(this.angle) * 35;
    Game.bullets.push(new Bullet(bx, by, this.angle, 10, this.bulletDmg, true, this.color));
  }

  fireMissile() {
    const now = performance.now();
    if (now - this.lastMissile < this.missileRate) return; 

    let target = null;
    let best   = Infinity;
    for (const e of Game.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - this.x, e.y - this.y);
      if (d < best) { best = d; target = e; }
    }
    if (!target) return; // no valid targets

    const bx = this.x + Math.cos(this.angle) * 40;
    const by = this.y + Math.sin(this.angle) * 40;
    Game.missiles.push(new Missile(bx, by, this.angle, target));
    this.lastMissile = now;

    // Small launch flash
    Game.spawnExplosion(bx, by, '#ff9800', 4);
  }

  takeDamage(dmg) {
    this.health -= dmg;
    if (this.health <= 0) { this.health = 0; this.dead = true; }
    updateHUD();
  }

  draw(ctx) {
    this.model.draw(ctx, this.x, this.y, this.angle, this.color);

    // Engine exhaust glow
    ctx.save();
    ctx.globalAlpha = 0.4;
    const tx  = this.x - Math.cos(this.angle) * 32;
    const ty  = this.y - Math.sin(this.angle) * 32;
    const grd = ctx.createRadialGradient(tx, ty, 0, tx, ty, 10);
    grd.addColorStop(0, this.color);
    grd.addColorStop(1, 'transparent');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(tx, ty, 10, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Missile cooldown arc indicator above the jet
    const elapsed = performance.now() - this.lastMissile;
    const pct     = Math.min(elapsed / this.missileRate, 1);
    ctx.save();
    ctx.strokeStyle = pct >= 1 ? '#ff9800' : 'rgba(255,152,0,0.35)';
    ctx.lineWidth   = 2;
    ctx.beginPath();
    ctx.arc(this.x, this.y - this.hitRadius - 8, 6,
            -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

class Bullet {
  constructor(x, y, angle, speed, damage, fromPlayer, color) {
    this.x          = x;
    this.y          = y;
    this.vx         = Math.cos(angle) * speed * 60;
    this.vy         = Math.sin(angle) * speed * 60;
    this.damage     = damage;
    this.fromPlayer = fromPlayer;
    this.color      = color;
    this.dead       = false;
    this.life       = 2.5;
  }

  update(dt) {
    this.x    += this.vx * dt;
    this.y    += this.vy * dt;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
    if (this.x < -20 || this.x > Game.width  + 20 ||
        this.y < -20 || this.y > Game.height + 20) this.dead = true;
  }

  draw(ctx) {
    ctx.save();
    ctx.shadowColor = this.color;
    ctx.shadowBlur  = 8;
    ctx.fillStyle   = this.fromPlayer ? '#fff' : this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.fromPlayer ? 3 : 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = this.color;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth   = 1.5;
    ctx.beginPath();
    ctx.moveTo(this.x, this.y);
    ctx.lineTo(this.x - this.vx * 0.04, this.y - this.vy * 0.04);
    ctx.stroke();
    ctx.restore();
  }
}

class Missile {
  /**
   * @param {number} x, y   - spawn position
   * @param {number} angle  - initial heading in radians
   * @param {Enemy}  target - locked-on enemy instance
   */
  constructor(x, y, angle, target) {
    this.x        = x;
    this.y        = y;
    this.angle    = angle;
    this.target   = target;
    this.speed    = 14;
    this.damage   = 80;
    this.turnRate = 3.0;   
    this.dead     = false;
    this.life     = 6;    
    this.trail    = [];    
  }

  update(dt) {
    this.life -= dt;
    if (this.life <= 0) { this.dead = true; return; }

    if (!this.target || this.target.dead) {
      this.x += Math.cos(this.angle) * this.speed * 60 * dt;
      this.y += Math.sin(this.angle) * this.speed * 60 * dt;
    } else {

      const dx      = this.target.x - this.x;
      const dy      = this.target.y - this.y;
      const desired = Math.atan2(dy, dx);

      let diff = desired - this.angle;
      while (diff >  Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      const maxTurn  = this.turnRate * dt;
      this.angle    += Math.max(-maxTurn, Math.min(maxTurn, diff));

      this.x += Math.cos(this.angle) * this.speed * 60 * dt;
      this.y += Math.sin(this.angle) * this.speed * 60 * dt;
    }

    // Build smoke trail (cap at 14 points)
    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 14) this.trail.shift();

    // Remove when off-screen
    if (this.x < -80 || this.x > Game.width  + 80 ||
        this.y < -80 || this.y > Game.height + 80) this.dead = true;
  }

  draw(ctx) {
    for (let i = 0; i < this.trail.length; i++) {
      const p     = this.trail[i];
      const frac  = i / this.trail.length;
      ctx.save();
      ctx.globalAlpha = frac * 0.45;
      ctx.fillStyle   = '#ccc';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.5 + frac * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.angle);
    ctx.shadowColor = '#ff9800';
    ctx.shadowBlur  = 16;

    ctx.fillStyle = '#ff9800';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-5, -3.5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-5,  3.5);
    ctx.closePath();
    ctx.fill();

    // Small fins
    ctx.fillStyle = '#ffcc00';
    ctx.fillRect(-6, -5, 3, 2);
    ctx.fillRect(-6,  3, 3, 2);

    // Hot exhaust dot
    ctx.shadowColor = '#fff';
    ctx.shadowBlur  = 12;
    ctx.fillStyle   = '#fff';
    ctx.beginPath();
    ctx.arc(-4, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

class Particle {
  constructor(x, y, color) {
    this.x       = x;
    this.y       = y;
    const angle  = Math.random() * Math.PI * 2;
    const spd    = 60 + Math.random() * 120;
    this.vx      = Math.cos(angle) * spd;
    this.vy      = Math.sin(angle) * spd;
    this.color   = color;
    this.life    = 0.4 + Math.random() * 0.5;
    this.maxLife = this.life;
    this.r       = 2 + Math.random() * 3;
    this.dead    = false;
  }

  update(dt) {
    this.x    += this.vx * dt;
    this.y    += this.vy * dt;
    this.vx   *= 0.94;
    this.vy   *= 0.94;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }

  draw(ctx) {
    const alpha = this.life / this.maxLife;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = this.color;
    ctx.shadowBlur  = 6;
    ctx.fillStyle   = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r * alpha, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
