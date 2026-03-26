/**
 * JET FURY — enemy.js
 * Enemy class with a 5-state Finite State Machine AI.
 *
 * FSM States:
 *   WANDER  → patrol random points around the map
 *   CHASE   → fly toward the player at full speed
 *   ATTACK  → orbit the player and open fire
 *   FLEE    → retreat and slowly regenerate health
 *   DEAD    → play death timer then remove entity
 *
 * Transition table:
 * ┌──────────┬──────────────────────────────────┬─────────┐
 * │ From     │ Condition                        │ To      │
 * ├──────────┼──────────────────────────────────┼─────────┤
 * │ WANDER   │ playerDist < 180                 │ CHASE   │
 * │ CHASE    │ playerDist < 80                  │ ATTACK  │
 * │ CHASE    │ playerDist > 280                 │ WANDER  │
 * │ CHASE    │ health < 20 %                    │ FLEE    │
 * │ ATTACK   │ playerDist > 160                 │ CHASE   │
 * │ ATTACK   │ health < 20 %                    │ FLEE    │
 * │ FLEE     │ health > 50 % OR timer expired   │ WANDER  │
 * │ ANY      │ health <= 0                      │ DEAD    │
 * └──────────┴──────────────────────────────────┴─────────┘
 *
 * Depends on:  FSM (fsm.js), ENEMY_MODELS, Game, Bullet (player.js)
 */

'use strict';

class Enemy {
  /**
   * @param {number} x
   * @param {number} y
   * @param {Object} model - one entry from ENEMY_MODELS
   */
  constructor(x, y, model) {
    this.x          = x;
    this.y          = y;
    this.model      = model;
    this.speed      = model.speed;
    this.maxHealth  = model.health;
    this.health     = model.health;
    this.fireRate   = model.fireRate;
    this.bulletDmg  = model.bulletDamage;
    this.color      = model.color;
    this.hitRadius  = model.hitRadius;
    this.angle      = Math.random() * Math.PI * 2;
    this.dead       = false;
    this.deathTimer = 0;
    this.lastShot   = 0;
    this.fleeTimer  = 0;

    // Wander target and timer
    this.wanderTarget = this._randomPoint();
    this.wanderTimer  = 0;

    // Build and start the FSM
    this._buildFSM();
  }

  // ----------------------------------------------------------------
  // FSM construction
  // ----------------------------------------------------------------

  _buildFSM() {
    const self = this;

    const states = {

      // ---- STATE: WANDER — patrol random screen positions ----
      WANDER: {
        enter() {
          self.wanderTarget = self._randomPoint();
          self.wanderTimer  = 3 + Math.random() * 4;
        },
        update(dt) {
          self.wanderTimer -= dt;

          // Pick a new target when the timer expires or we arrived
          if (self.wanderTimer <= 0 || self._arrivedAt(self.wanderTarget)) {
            self.wanderTarget = self._randomPoint();
            self.wanderTimer  = 3 + Math.random() * 4;
          }

          self._moveToward(self.wanderTarget, self.speed * 0.6, dt);

          // Transition → CHASE when player comes close
          if (!Game.player.dead && self._distToPlayer() < 180) {
            self.fsm.setState('CHASE');
          }
        },
        exit() {}
      },

      // ---- STATE: CHASE — fly straight at the player ----
      CHASE: {
        enter() {},
        update(dt) {
          const d = self._distToPlayer();
          self._moveToward(Game.player, self.speed, dt);

          if (d < 80)  self.fsm.setState('ATTACK'); // close enough → attack
          if (d > 280) self.fsm.setState('WANDER'); // lost the player → wander
          if (self.health / self.maxHealth < 0.2) self.fsm.setState('FLEE');
        },
        exit() {}
      },

      // ---- STATE: ATTACK — orbit player and shoot ----
      ATTACK: {
        enter() {},
        update(dt) {
          const d = self._distToPlayer();
          self._orbitPlayer(90, dt);

          // Fire when cooldown is ready
          const now = performance.now();
          if (now - self.lastShot > self.fireRate) {
            self._shoot();
            self.lastShot = now;
          }

          if (d > 160) self.fsm.setState('CHASE'); // player ran away
          if (self.health / self.maxHealth < 0.2) self.fsm.setState('FLEE');
        },
        exit() {}
      },

      // ---- STATE: FLEE — retreat and regenerate health ----
      FLEE: {
        enter() {
          self.fleeTimer = 5;
        },
        update(dt) {
          self.fleeTimer -= dt;
          self._fleeFrom(Game.player, dt);

          // Slowly regenerate health while fleeing
          self.health = Math.min(self.maxHealth, self.health + 3 * dt);

          // Transition → WANDER once sufficiently healed or timer runs out
          if (self.health / self.maxHealth > 0.5 || self.fleeTimer <= 0) {
            self.fsm.setState('WANDER');
          }
        },
        exit() {}
      },

      // ---- STATE: DEAD — show death animation then remove ----
      DEAD: {
        enter() {
          self.dead       = true;
          self.deathTimer = 1.5; // seconds the explosion lingers
        },
        update(dt) {
          if (self.deathTimer > 0) self.deathTimer -= dt;
        },
        exit() {}
      }
    };

    this.fsm       = new FSM(states, 'WANDER');
    this.fsm.owner = this;
  }

  // ----------------------------------------------------------------
  // Movement helpers
  // ----------------------------------------------------------------

  /** Return a random point anywhere on the current canvas. */
  _randomPoint() {
    return {
      x: Math.random() * Game.width,
      y: Math.random() * Game.height
    };
  }

  /** Euclidean distance to the player jet. */
  _distToPlayer() {
    const p = Game.player;
    if (!p) return 99999;
    return Math.hypot(this.x - p.x, this.y - p.y);
  }

  /** True when within `threshold` pixels of `target`. */
  _arrivedAt(target, threshold = 30) {
    return Math.hypot(this.x - target.x, this.y - target.y) < threshold;
  }

  /** Steer and advance toward `target` at `speed` pixels/frame-second. */
  _moveToward(target, speed, dt) {
    const dx   = target.x - this.x;
    const dy   = target.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const step = speed * 60 * dt;
    this.angle = Math.atan2(dy, dx);
    this.x    += (dx / dist) * step;
    this.y    += (dy / dist) * step;
  }

  /** Orbit the player at `radius` pixels using a tangential velocity component. */
  _orbitPlayer(radius, dt) {
    const p    = Game.player;
    const dx   = this.x - p.x;
    const dy   = this.y - p.y;
    const dist = Math.hypot(dx, dy) || 1;

    // Tangential unit vector (perpendicular to radial direction)
    const tx = -dy / dist;
    const ty =  dx / dist;

    // Radial correction to maintain orbit distance
    const err = dist - radius;
    const rx  = -(dx / dist) * err * 0.05;
    const ry  = -(dy / dist) * err * 0.05;

    const step = this.speed * 50 * dt;
    this.x    += tx * step + rx;
    this.y    += ty * step + ry;
    this.angle = Math.atan2(p.y - this.y, p.x - this.x);
  }

  /** Move directly away from `target` at speed * 70. Wraps at screen edges. */
  _fleeFrom(target, dt) {
    const dx   = this.x - target.x;
    const dy   = this.y - target.y;
    const dist = Math.hypot(dx, dy) || 1;
    const step = this.speed * 70 * dt;
    this.angle = Math.atan2(dy, dx);
    this.x    += (dx / dist) * step;
    this.y    += (dy / dist) * step;

    // Wrap around edges so enemy doesn't escape off-screen permanently
    if (this.x < -80)               this.x = Game.width  + 80;
    if (this.x > Game.width  + 80)  this.x = -80;
    if (this.y < -80)               this.y = Game.height + 80;
    if (this.y > Game.height + 80)  this.y = -80;
  }

  /** Fire one bullet aimed in the direction this.angle is pointing. */
  _shoot() {
    const bx = this.x + Math.cos(this.angle) * 35;
    const by = this.y + Math.sin(this.angle) * 35;
    Game.bullets.push(new Bullet(bx, by, this.angle, 8, this.bulletDmg, false, this.color));
  }

  // ----------------------------------------------------------------
  // Public interface
  // ----------------------------------------------------------------

  /** Apply damage; transition to DEAD when health reaches 0. */
  takeDamage(dmg) {
    this.health -= dmg;
    if (this.health <= 0 && !this.dead) {
      this.health = 0;
      this.fsm.setState('DEAD');
    }
  }

  update(dt) {
    if (this.dead && this.deathTimer <= 0) return;
    this.fsm.update(dt);
  }

  draw(ctx) {
    if (this.dead) return;

    this.model.draw(ctx, this.x, this.y, this.angle, this.color);

    // ---- Health bar ----
    const bw = 40, bh = 4;
    const bx = this.x - bw / 2;
    const by = this.y - this.hitRadius - 12;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(bx, by, bw, bh);
    const pct = this.health / this.maxHealth;
    ctx.fillStyle = pct > 0.5 ? '#39ff14' : pct > 0.25 ? '#ffe600' : '#ff3d00';
    ctx.fillRect(bx, by, bw * pct, bh);

    // ---- FSM state debug label ----
    ctx.save();
    ctx.font      = '8px "Share Tech Mono"';
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.textAlign = 'center';
    ctx.fillText(this.fsm.currentState, this.x, by - 2);
    ctx.restore();

    // ---- Engine exhaust glow ----
    ctx.save();
    ctx.globalAlpha = 0.3;
    const tx  = this.x - Math.cos(this.angle) * 28;
    const ty  = this.y - Math.sin(this.angle) * 28;
    const grd = ctx.createRadialGradient(tx, ty, 0, tx, ty, 8);
    grd.addColorStop(0, this.color);
    grd.addColorStop(1, 'transparent');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(tx, ty, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
