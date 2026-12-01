// The game's rules and state, with no drawing and no browser in it: the survivor, the island's
// nodes, the ember wolves, crafting and building, day and night, hunger and health. step()
// advances one fixed step and returns what happened as bit flags, so the caller can react
// without the world knowing about screens or sound. Nothing here allocates after createWorld
// returns, except the short-lived floats and toasts it trims every frame.
import { createRandom } from './random.js';
import {
  DAY_FRACTION, DAY_LENGTH, FIELD, FIRE, FOOD, NODE, PLAYER, RECIPES, SCORE, SHELTER,
  SPAWN, TORCH, WALL, WEAPON, WOLF,
} from './config.js';

export const KIND_TREE = 0;
export const KIND_ROCK = 1;
export const KIND_BUSH = 2;
export const KIND_TUFT = 3;
export const KIND_WOLF = 4;
export const KIND_WALL = 5;
export const KIND_FIRE = 6;
export const KIND_SHELTER = 7;

export const EVENT_HIT = 1;
export const EVENT_GATHER = 2;
export const EVENT_CRAFT = 4;
export const EVENT_EAT = 8;
export const EVENT_KILL = 16;
export const EVENT_OVER = 32;

const TWO_PI = Math.PI * 2;

function dist(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export function dayPhase(elapsed) {
  return (elapsed % DAY_LENGTH) / DAY_LENGTH;
}

export function isNight(elapsed) {
  const phase = dayPhase(elapsed);
  return phase >= 0.62 && phase < 0.96;
}

export function lightLevel(elapsed) {
  const phase = dayPhase(elapsed);
  if (phase < 0.58) return 1;
  if (phase < 0.68) return 1 - ((phase - 0.58) / 0.1) * 0.78;
  if (phase < 0.94) return 0.22;
  return 0.22 + ((phase - 0.94) / 0.06) * 0.78;
}

export function clockText(elapsed) {
  const phase = dayPhase(elapsed);
  const hours = 6 + phase * 24;
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function createWorld(seed) {
  let random = createRandom(seed);
  const player = {
    x: 0, y: 0, hp: PLAYER.maxHp, hunger: PLAYER.maxHunger,
    wood: 0, stone: 0, berry: 0, fiber: 0, meat: 0,
    hasAxe: false, hasTorch: false,
    facing: 0, attackCd: 0, invulnerable: 0, swing: 0, swingAngle: 0,
  };
  const nodes = [];
  const wolves = [];
  const structures = [];
  const particles = [];
  const floats = [];
  const toasts = [];
  const deco = [];
  const state = {
    elapsed: 0, day: 1, over: false,
    player, nodes, wolves, structures, particles, floats, toasts, deco,
    score: 0, kills: 0, gathered: 0,
    rain: 0, rainTimer: 30, spawnTimer: 0, respawnTimer: 45, emberTimer: 0,
  };

  function scatter(count, margin, minCentre) {
    const out = [];
    let guard = 0;
    while (out.length < count && guard < 400) {
      guard += 1;
      const x = margin + random() * (FIELD.width - margin * 2);
      const y = margin + random() * (FIELD.height - margin * 2);
      if (dist(x, y, FIELD.width / 2, FIELD.height / 2) < minCentre) continue;
      let ok = true;
      for (const other of out) if (dist(x, y, other.x, other.y) < 46) { ok = false; break; }
      if (ok) out.push({ x, y });
    }
    return out;
  }

  function reset() {
    random = createRandom(seed);
    player.x = FIELD.width / 2;
    player.y = FIELD.height / 2 + 40;
    player.hp = PLAYER.maxHp;
    player.hunger = PLAYER.maxHunger;
    player.wood = 0; player.stone = 0; player.berry = 0; player.fiber = 0; player.meat = 0;
    player.hasAxe = false; player.hasTorch = false;
    player.facing = -Math.PI / 2; player.attackCd = 0; player.invulnerable = 0; player.swing = 0;
    nodes.length = 0;
    wolves.length = 0;
    structures.length = 0;
    particles.length = 0;
    floats.length = 0;
    toasts.length = 0;
    deco.length = 0;
    for (const p of scatter(SPAWN.trees, 70, 130)) nodes.push({ active: true, kind: KIND_TREE, x: p.x, y: p.y, hp: NODE.tree.hp, maxHp: NODE.tree.hp, regrow: 0 });
    for (const p of scatter(SPAWN.rocks, 70, 110)) nodes.push({ active: true, kind: KIND_ROCK, x: p.x, y: p.y, hp: NODE.rock.hp, maxHp: NODE.rock.hp, regrow: 0 });
    for (const p of scatter(SPAWN.bushes, 70, 110)) nodes.push({ active: true, kind: KIND_BUSH, x: p.x, y: p.y, hp: NODE.bush.hp, maxHp: NODE.bush.hp, regrow: 0 });
    for (const p of scatter(SPAWN.tufts, 60, 90)) nodes.push({ active: true, kind: KIND_TUFT, x: p.x, y: p.y, hp: NODE.tuft.hp, maxHp: NODE.tuft.hp, regrow: 0 });
    for (let i = 0; i < 70; i += 1) deco.push({ x: 20 + random() * (FIELD.width - 40), y: 20 + random() * (FIELD.height - 40), r: 3 + random() * 9, tone: random() });
    state.elapsed = 0;
    state.day = 1;
    state.over = false;
    state.score = 0; state.kills = 0; state.gathered = 0;
    state.rain = 0; state.rainTimer = 25 + random() * 30; state.spawnTimer = 0; state.respawnTimer = 45; state.emberTimer = 0;
  }

  function addFloat(x, y, text, color) {
    if (floats.length > 24) floats.shift();
    floats.push({ x, y, text, color, life: 1.4 });
  }

  function addToast(text) {
    if (toasts.length > 4) toasts.shift();
    toasts.push({ text, life: 3.2 });
  }

  function canCraft(id) {
    const recipe = RECIPES.find((r) => r.id === id);
    if (!recipe) return false;
    if (id === 'axe' && player.hasAxe) return false;
    if (id === 'torch' && player.hasTorch) return false;
    for (const key of Object.keys(recipe.cost)) if (player[key] < recipe.cost[key]) return false;
    return true;
  }

  function doCraft(id) {
    if (!canCraft(id)) return false;
    const recipe = RECIPES.find((r) => r.id === id);
    for (const key of Object.keys(recipe.cost)) player[key] -= recipe.cost[key];
    if (id === 'axe') player.hasAxe = true;
    else if (id === 'torch') player.hasTorch = true;
    else if (id === 'campfire') structures.push({ kind: KIND_FIRE, x: player.x, y: player.y + 26, hp: 999 });
    else if (id === 'wall') {
      const a = player.facing;
      structures.push({ kind: KIND_WALL, x: player.x + Math.cos(a) * 52, y: player.y + Math.sin(a) * 52, hp: WALL.hp, angle: Math.abs(Math.cos(a)) > 0.5 ? 0 : 1 });
    } else if (id === 'shelter') {
      structures.push({ kind: KIND_SHELTER, x: player.x + Math.cos(player.facing) * 76, y: player.y + Math.sin(player.facing) * 76, hp: 999 });
    }
    addToast(`${recipe.name} crafted!`);
    return true;
  }

  function doEat() {
    if (player.berry > 0) {
      player.berry -= 1;
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + FOOD.berry.hunger);
      addToast(`Ate a berry (+${FOOD.berry.hunger} hunger)`);
      return true;
    }
    if (player.meat > 0) {
      player.meat -= 1;
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + FOOD.meat.hunger);
      addToast(`Ate roast meat (+${FOOD.meat.hunger} hunger)`);
      return true;
    }
    return false;
  }

  function nearestNode(kind) {
    let best = null;
    let bestD = Infinity;
    for (const node of nodes) {
      if (!node.active || (kind !== undefined && node.kind !== kind)) continue;
      const d = dist(player.x, player.y, node.x, node.y);
      if (d < bestD) { bestD = d; best = node; }
    }
    return best === null ? null : { node: best, d: bestD };
  }

  function nearestWolf() {
    let best = null;
    let bestD = Infinity;
    for (const wolf of wolves) {
      if (!wolf.active) continue;
      const d = dist(player.x, player.y, wolf.x, wolf.y);
      if (d < bestD) { bestD = d; best = wolf; }
    }
    return best === null ? null : { wolf: best, d: bestD };
  }

  function nearestFire() {
    let bestD = Infinity;
    for (const s of structures) {
      if (s.kind !== KIND_FIRE) continue;
      bestD = Math.min(bestD, dist(player.x, player.y, s.x, s.y));
    }
    return bestD;
  }

  function nearShelter() {
    for (const s of structures) {
      if (s.kind === KIND_SHELTER && dist(player.x, player.y, s.x, s.y) < SHELTER.radius) return true;
    }
    return false;
  }

  function damageNode(node, damage) {
    const spec = node.kind === KIND_TREE ? NODE.tree : node.kind === KIND_ROCK ? NODE.rock : node.kind === KIND_BUSH ? NODE.bush : NODE.tuft;
    if (damage === 0) return 0;
    if (node.kind === KIND_ROCK && damage < 2 && !player.hasAxe) return 0;
    node.hp -= damage;
    if (node.hp > 0) return EVENT_GATHER;
    node.active = false;
    let got = '';
    if (spec.wood) { player.wood += spec.wood; got += `+${spec.wood} wood `; }
    if (spec.stone) { player.stone += spec.stone; got += `+${spec.stone} stone `; }
    if (spec.berry) { player.berry += spec.berry; got += `+${spec.berry} berry `; }
    if (spec.fiber) { player.fiber += spec.fiber; got += `+${spec.fiber} fiber `; }
    addFloat(node.x, node.y - 18, got.trim(), '#ffd23e');
    state.gathered += 1;
    state.score += SCORE.perGather;
    if (node.kind === KIND_BUSH) node.regrow = 60;
    return EVENT_GATHER;
  }

  function swingAt(aimX, aimY) {
    const dx = aimX - player.x;
    const dy = aimY - player.y;
    const aim = Math.atan2(dy, dx);
    player.facing = aim;
    player.swing = 1;
    player.swingAngle = aim;
    const damage = player.hasAxe ? WEAPON.axe.damage : WEAPON.hands.damage;
    const range = PLAYER.attackRange;
    let best = null;
    let bestD = Infinity;
    let bestIsWolf = false;
    for (const node of nodes) {
      if (!node.active) continue;
      const d = dist(player.x, player.y, node.x, node.y);
      if (d > range + 20 || d >= bestD) continue;
      const ang = Math.atan2(node.y - player.y, node.x - player.x);
      let diff = Math.abs(ang - aim);
      if (diff > Math.PI) diff = TWO_PI - diff;
      if (diff > 1.2) continue;
      best = node; bestD = d; bestIsWolf = false;
    }
    for (const wolf of wolves) {
      if (!wolf.active) continue;
      const d = dist(player.x, player.y, wolf.x, wolf.y);
      if (d > range + 16 || d >= bestD) continue;
      const ang = Math.atan2(wolf.y - player.y, wolf.x - player.x);
      let diff = Math.abs(ang - aim);
      if (diff > Math.PI) diff = TWO_PI - diff;
      if (diff > 1.2) continue;
      best = wolf; bestD = d; bestIsWolf = true;
    }
    if (best === null) return 0;
    if (bestIsWolf) {
      best.hp -= damage;
      addFloat(best.x, best.y - 20, `-${damage}`, '#ff8a5c');
      if (best.hp <= 0) {
        best.active = false;
        player.meat += WOLF.meat;
        player.fiber += WOLF.fiber;
        state.kills += 1;
        state.score += SCORE.perWolf;
        addFloat(best.x, best.y - 34, `Wolf slain! +${WOLF.meat} meat +${WOLF.fiber} fiber`, '#ffd23e');
        addToast(`Wolf slain! +${WOLF.meat} meat, +${WOLF.fiber} fiber`);
        return EVENT_KILL;
      }
      return EVENT_HIT;
    }
    if (best.kind === KIND_ROCK && !player.hasAxe) {
      addFloat(best.x, best.y - 18, 'Need an axe!', '#ff8a5c');
      return 0;
    }
    return damageNode(best, damage);
  }

  function spawnWolf() {
    let wolf = wolves.find((w) => !w.active);
    if (!wolf) {
      if (wolves.length >= 12) return;
      wolf = { active: false, x: 0, y: 0, hp: WOLF.hp, attackCd: 0, anim: 0 };
      wolves.push(wolf);
    }
    const edge = Math.floor(random() * 4);
    if (edge === 0) { wolf.x = random() * FIELD.width; wolf.y = 30; }
    else if (edge === 1) { wolf.x = random() * FIELD.width; wolf.y = FIELD.height - 30; }
    else if (edge === 2) { wolf.x = 30; wolf.y = random() * FIELD.height; }
    else { wolf.x = FIELD.width - 30; wolf.y = random() * FIELD.height; }
    wolf.hp = WOLF.hp;
    wolf.attackCd = 0;
    wolf.anim = 0;
    wolf.active = true;
  }

  function step(dt, input, harmless) {
    let events = 0;
    const prevDay = state.day;
    state.elapsed += dt;
    state.day = Math.floor(state.elapsed / DAY_LENGTH) + 1;
    if (!harmless && state.day > prevDay) {
      state.score += SCORE.perDay;
      addToast(`Day ${state.day} — you survived the night!`);
    }

    // Weather and embers, always alive so the title backdrop breathes.
    state.rainTimer -= dt;
    if (state.rainTimer <= 0) {
      state.rain = state.rain > 0 ? 0 : 0.5 + random() * 0.5;
      state.rainTimer = state.rain > 0 ? 10 + random() * 10 : 35 + random() * 35;
    }
    state.emberTimer -= dt;
    if (state.emberTimer <= 0) {
      state.emberTimer = 0.12;
      if (particles.length < 90) {
        particles.push({ x: random() * FIELD.width, y: FIELD.height + 6, vx: (random() - 0.5) * 12, vy: -14 - random() * 22, life: 5 + random() * 4, kind: 0, size: 1 + random() * 2 });
      }
    }

    if (player.attackCd > 0) player.attackCd = Math.max(0, player.attackCd - dt);
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);
    if (player.swing > 0) player.swing = Math.max(0, player.swing - dt / 0.18);

    if (!harmless) {
      // Movement.
      const mx = input.mx || 0;
      const my = input.my || 0;
      const len = Math.sqrt(mx * mx + my * my);
      if (len > 0) {
        player.x = Math.min(FIELD.width - 26, Math.max(26, player.x + (mx / len) * PLAYER.speed * dt));
        player.y = Math.min(FIELD.height - 26, Math.max(26, player.y + (my / len) * PLAYER.speed * dt));
        player.facing = Math.atan2(my, mx);
      }
      if (input.attack && player.attackCd === 0) {
        player.attackCd = PLAYER.attackCooldown;
        events |= swingAt(input.aimX, input.aimY);
      }
      if (input.interact) {
        const near = nearestNode();
        if (near && near.d < 60) events |= swingAt(near.node.x, near.node.y);
      }
      if (input.craft) {
        const id = RECIPES[input.craft - 1] ? RECIPES[input.craft - 1].id : null;
        if (id && doCraft(id)) events |= EVENT_CRAFT;
      }
      if (input.eat && doEat()) events |= EVENT_EAT;

      // Hunger, starvation, recovery.
      const shelter = nearShelter();
      const drain = (100 / PLAYER.hungerSeconds) * (shelter ? 0.5 : 1);
      player.hunger = Math.max(0, player.hunger - drain * dt);
      if (player.hunger <= 0) player.hp -= 4 * dt;
      else if (player.hunger > 50) player.hp = Math.min(PLAYER.maxHp, player.hp + PLAYER.hpRegen * dt);
      if (nearestFire() < FIRE.lightRadius) player.hp = Math.min(PLAYER.maxHp, player.hp + PLAYER.fireRegen * dt);
      if (shelter) player.hp = Math.min(PLAYER.maxHp, player.hp + PLAYER.shelterRegen * dt);

      // Night spawns.
      const alive = wolves.reduce((n, w) => n + (w.active ? 1 : 0), 0);
      if (isNight(state.elapsed)) {
        state.spawnTimer -= dt;
        const want = Math.min(WOLF.maxAlive, 2 + (state.day - 1));
        if (state.spawnTimer <= 0 && alive < want) {
          spawnWolf();
          state.spawnTimer = 6;
          if (alive === 0) addToast('Ember wolves approach…');
        }
      }

      // Wolf behaviour.
      for (const wolf of wolves) {
        if (!wolf.active) continue;
        wolf.anim += dt;
        if (wolf.attackCd > 0) wolf.attackCd -= dt;
        const dPlayer = dist(wolf.x, wolf.y, player.x, player.y);
        let tx = player.x;
        let ty = player.y;
        let blocked = false;
        for (const s of structures) {
          if (s.kind === KIND_FIRE && dist(wolf.x, wolf.y, s.x, s.y) < FIRE.keepOut) {
            // Pace around the fire instead of closing in.
            const ang = Math.atan2(wolf.y - s.y, wolf.x - s.x) + dt * 0.6;
            tx = s.x + Math.cos(ang) * FIRE.keepOut;
            ty = s.y + Math.sin(ang) * FIRE.keepOut;
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          // A wall in the way gets chewed instead of walked through.
          for (const s of structures) {
            if (s.kind !== KIND_WALL) continue;
            const wd = dist(wolf.x, wolf.y, s.x, s.y);
            if (wd < 44 && dPlayer > 60) {
              if (wolf.attackCd <= 0) {
                wolf.attackCd = WOLF.attackCooldown;
                s.hp -= 2;
                addFloat(s.x, s.y - 16, '-2', '#ff8a5c');
                if (s.hp <= 0) {
                  s.hp = -1;
                  addToast('A wall was torn down!');
                }
              }
              tx = wolf.x; ty = wolf.y;
              blocked = true;
              break;
            }
          }
        }
        const dx = tx - wolf.x;
        const dy = ty - wolf.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 1) {
          wolf.x += (dx / len) * WOLF.speed * dt;
          wolf.y += (dy / len) * WOLF.speed * dt;
        }
        if (!blocked && dPlayer < PLAYER.radius + WOLF.radius + 6 && wolf.attackCd <= 0 && player.invulnerable === 0) {
          wolf.attackCd = WOLF.attackCooldown;
          player.hp -= WOLF.damage;
          player.invulnerable = PLAYER.invulnerable;
          addFloat(player.x, player.y - 26, `-${WOLF.damage}`, '#ff5c5c');
          events |= EVENT_HIT;
        }
      }
      const kept = structures.filter((s) => s.hp > 0);
      structures.length = 0;
      for (const s of kept) structures.push(s);

      // Bushes regrow; nodes slowly return so a long run never runs dry.
      for (const node of nodes) {
        if (!node.active && node.kind === KIND_BUSH) {
          node.regrow -= dt;
          if (node.regrow <= 0) { node.active = true; node.hp = NODE.bush.hp; }
        }
      }
      state.respawnTimer -= dt;
      if (state.respawnTimer <= 0) {
        state.respawnTimer = 45;
        const trees = nodes.filter((n) => n.active && n.kind === KIND_TREE).length;
        const rocks = nodes.filter((n) => n.active && n.kind === KIND_ROCK).length;
        const kind = trees <= rocks ? KIND_TREE : KIND_ROCK;
        const spot = scatter(1, 70, 0)[0];
        if (spot) {
          const node = nodes.find((n) => !n.active && n.kind === kind);
          if (node) { node.active = true; node.x = spot.x; node.y = spot.y; node.hp = kind === KIND_TREE ? NODE.tree.hp : NODE.rock.hp; }
          else nodes.push({ active: true, kind, x: spot.x, y: spot.y, hp: kind === KIND_TREE ? NODE.tree.hp : NODE.rock.hp, maxHp: kind === KIND_TREE ? NODE.tree.hp : NODE.rock.hp, regrow: 0 });
        }
      }

      if (player.hp <= 0 && !state.over) {
        player.hp = 0;
        state.over = true;
        events |= EVENT_OVER;
      }
    }

    // Particles and floats always advance.
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0 || p.y < -10) particles.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i -= 1) {
      const f = floats[i];
      f.y -= 22 * dt;
      f.life -= dt;
      if (f.life <= 0) floats.splice(i, 1);
    }
    for (let i = toasts.length - 1; i >= 0; i -= 1) {
      toasts[i].life -= dt;
      if (toasts[i].life <= 0) toasts.splice(i, 1);
    }
    return events;
  }

  reset();
  return {
    state, reset, step, canCraft, doCraft, doEat,
    nearestNode, nearestWolf, nearestFire, nearShelter,
    phase: () => dayPhase(state.elapsed),
    night: () => isNight(state.elapsed),
    light: () => lightLevel(state.elapsed),
  };
}
