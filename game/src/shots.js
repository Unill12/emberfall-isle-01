// The screenshot scenes behind ?shot=day|night|gather|base. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot that
// gathers, crafts and builds the way a player would, so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { DAY_LENGTH, FIELD, STEP } from './config.js';
import { KIND_BUSH, KIND_FIRE, KIND_ROCK, KIND_SHELTER, KIND_TREE, KIND_TUFT, KIND_WALL } from './world.js';
import { SCREEN_PLAY } from './render.js';

const IDLE = { mx: 0, my: 0, aimX: 0, aimY: 0, attack: false, interact: false, craft: 0, eat: false };

function toward(px, py, tx, ty) {
  const dx = tx - px;
  const dy = ty - py;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1) return { mx: 0, my: 0 };
  return { mx: dx / len, my: dy / len };
}

/** One autopilot decision: what the hands do this step. */
function pilot(world) {
  const s = world.state;
  const p = s.player;
  const out = { ...IDLE };
  if (p.hp <= 0) return out;

  // Eat before starving.
  if (p.hunger < 35 && (p.berry > 0 || p.meat > 0)) {
    out.eat = true;
    return out;
  }

  // Night: fight the nearest wolf when it closes in; otherwise hold by the fire
  // (the wolves come to the player, so there is no need to chase them across the island).
  const near = world.nearestWolf();
  if (world.night() && near && near.d < 170) {
    const w = near.wolf;
    if (near.d > 60) {
      const m = toward(p.x, p.y, w.x, w.y);
      out.mx = m.mx; out.my = m.my;
    }
    out.aimX = w.x; out.aimY = w.y;
    out.attack = near.d < 66;
    return out;
  }
  const fires0 = s.structures.filter((x) => x.kind === KIND_FIRE);
  if (world.night() && fires0.length > 0) {
    const fire = fires0[0];
    const d = Math.hypot(p.x - fire.x, p.y - fire.y);
    if (d > 110) {
      const m = toward(p.x, p.y, fire.x, fire.y);
      out.mx = m.mx; out.my = m.my;
    }
    out.aimX = fire.x; out.aimY = fire.y;
    return out;
  }

  const fires = s.structures.filter((x) => x.kind === KIND_FIRE).length;
  const walls = s.structures.filter((x) => x.kind === KIND_WALL).length;
  const shelters = s.structures.filter((x) => x.kind === KIND_SHELTER).length;

  // Build order: axe -> campfire -> walls -> shelter, gathering what each step needs.
  let target = null;
  let wantCraft = 0;
  if (!p.hasAxe) {
    if (p.fiber < 2) target = world.nearestNode(KIND_TUFT);
    else if (p.wood < 3) target = world.nearestNode(KIND_TREE);
    else wantCraft = 1;
  } else if (fires === 0) {
    // A pocketful of berries first: food is the other half of survival, and the
    // inventory should show something gathered, not just spent.
    if (p.berry < 6) target = world.nearestNode(KIND_BUSH);
    else if (p.wood < 5) target = world.nearestNode(KIND_TREE);
    else if (p.stone < 3) target = world.nearestNode(KIND_ROCK);
    else wantCraft = 3;
  } else if (walls < 2) {
    if (p.wood < 4) target = world.nearestNode(KIND_TREE);
    else wantCraft = 4;
  } else if (shelters === 0) {
    if (p.wood < 8) target = world.nearestNode(KIND_TREE);
    else if (p.stone < 2) target = world.nearestNode(KIND_ROCK);
    else wantCraft = 5;
  } else {
    // Everything is built: top the wood pile up once, then rest by the fire instead
    // of stripping the island bare, so the trees stay standing for the frame.
    if (p.wood < 6) {
      target = world.nearestNode(KIND_TREE);
    } else {
      const fire = s.structures.find((x) => x.kind === KIND_FIRE);
      if (fire) {
        const d = Math.hypot(p.x - fire.x, p.y - fire.y);
        if (d > 70) {
          const m = toward(p.x, p.y, fire.x, fire.y);
          out.mx = m.mx; out.my = m.my;
        }
        out.aimX = fire.x;
        out.aimY = fire.y;
      }
      return out;
    }
  }

  if (wantCraft) {
    if (wantCraft === 3) {
      // Plant the campfire by the central clearing, not wherever the gathering
      // happened to end, so the base — and the player beside it — sits in frame.
      const cx = FIELD.width / 2;
      const cy = FIELD.height / 2 + 40;
      if (Math.hypot(p.x - cx, p.y - cy) > 160) {
        const m = toward(p.x, p.y, cx, cy);
        out.mx = m.mx; out.my = m.my;
        return out;
      }
    }
    out.craft = wantCraft;
    return out;
  }
  if (!target) return out;
  const node = target.node;
  if (target.d > 56) {
    const m = toward(p.x, p.y, node.x, node.y);
    out.mx = m.mx; out.my = m.my;
  }
  out.aimX = node.x;
  out.aimY = node.y;
  out.attack = target.d < 66;
  return out;
}

function runFor(world, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    world.step(STEP, pilot(world), false);
    if (world.state.over) break;
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the best score
 * to show. Any unknown name is the day scene.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'night') {
    world.state.elapsed = 0.58 * DAY_LENGTH;
    runFor(world, 55);
  } else if (name === 'gather') {
    runFor(world, 14);
    // End mid-swing on the nearest tree, so the chop reads in the frame.
    const near = world.nearestNode(KIND_TREE);
    if (near) {
      world.state.player.attackCd = 0;
      world.step(STEP, { ...IDLE, aimX: near.node.x, aimY: near.node.y, attack: true }, false);
    }
  } else if (name === 'base') {
    world.state.elapsed = 0.3 * DAY_LENGTH;
    runFor(world, 75);
  } else {
    runFor(world, 45);
  }
  return { screen: SCREEN_PLAY, best: 0 };
}
