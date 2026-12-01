// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. All art is procedural canvas shapes. Night is a darkness layer on a reused
// offscreen canvas with light cut out around fires, the torch and the player, so the dark
// never eats the world underneath. The HUD is always on: health and hunger, the day clock,
// the inventory, and the crafting hotbar.
import { FIELD, FONT, PALETTE, RECIPES, WALL } from './config.js';
import { KIND_BUSH, KIND_FIRE, KIND_ROCK, KIND_SHELTER, KIND_TREE, KIND_TUFT, KIND_WALL, KIND_WOLF, clockText, lightLevel } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 120, line: 32, bottom: 72 };
const HOTBAR = { slot: 66, gap: 8 };

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const dark = document.createElement('canvas');
  dark.width = FIELD.width;
  dark.height = FIELD.height;
  const darkCtx = dark.getContext('2d');
  const dayLabel = cachedLabel('Day ');
  const scoreLabel = cachedLabel('Score ');
  const bestLabel = cachedLabel('Best ');

  const fonts = new Map();
  function font(size) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    return fonts.get(size);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, baseline) {
    context.font = font(size);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = baseline || 'alphabetic';
    context.fillText(value, x, y);
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function drawGround(state) {
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const d of state.deco) {
      context.fillStyle = d.tone < 0.5 ? PALETTE.grassDark : PALETTE.grassLight;
      context.globalAlpha = 0.5;
      context.beginPath();
      context.ellipse(d.x, d.y, d.r * 2.2, d.r, 0, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    // A dirt clearing where the survivor starts, so the camp reads at a glance.
    context.fillStyle = PALETTE.dirt;
    context.globalAlpha = 0.55;
    context.beginPath();
    context.ellipse(FIELD.width / 2, FIELD.height / 2 + 40, 120, 70, 0, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  function drawNode(node, time) {
    if (node.kind === KIND_TREE) {
      context.fillStyle = PALETTE.treeTrunk;
      context.fillRect(node.x - 5, node.y - 8, 10, 26);
      circle(node.x, node.y - 22, 22, PALETTE.treeTop);
      circle(node.x - 14, node.y - 12, 15, PALETTE.treeTopLight);
      circle(node.x + 14, node.y - 12, 15, PALETTE.treeTop);
      if (node.hp < node.maxHp) {
        context.fillStyle = 'rgba(0,0,0,0.35)';
        context.fillRect(node.x - 16, node.y - 46, 32, 5);
        context.fillStyle = '#ffd23e';
        context.fillRect(node.x - 16, node.y - 46, 32 * (node.hp / node.maxHp), 5);
      }
    } else if (node.kind === KIND_ROCK) {
      context.fillStyle = PALETTE.rockDark;
      context.beginPath();
      context.moveTo(node.x - 20, node.y + 10);
      context.lineTo(node.x - 12, node.y - 14);
      context.lineTo(node.x + 8, node.y - 18);
      context.lineTo(node.x + 20, node.y + 8);
      context.closePath();
      context.fill();
      context.fillStyle = PALETTE.rock;
      context.beginPath();
      context.moveTo(node.x - 14, node.y + 8);
      context.lineTo(node.x - 8, node.y - 10);
      context.lineTo(node.x + 8, node.y - 12);
      context.lineTo(node.x + 14, node.y + 6);
      context.closePath();
      context.fill();
    } else if (node.kind === KIND_BUSH) {
      circle(node.x - 10, node.y, 13, '#2e6b2f');
      circle(node.x + 10, node.y, 13, '#3f8a3c');
      circle(node.x, node.y - 8, 14, '#357a33');
      circle(node.x - 8, node.y - 6, 4, PALETTE.berry);
      circle(node.x + 7, node.y - 2, 4, PALETTE.berry);
      circle(node.x, node.y + 4, 4, PALETTE.berry);
    } else if (node.kind === KIND_TUFT) {
      context.strokeStyle = PALETTE.fiber;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(node.x - 10, node.y + 8); context.lineTo(node.x - 12, node.y - 10);
      context.moveTo(node.x, node.y + 8); context.lineTo(node.x, node.y - 14);
      context.moveTo(node.x + 10, node.y + 8); context.lineTo(node.x + 12, node.y - 10);
      context.stroke();
      context.lineWidth = 1;
    }
  }

  function drawStructure(s, time) {
    if (s.kind === KIND_FIRE) {
      const flick = Math.sin(time * 9 + s.x) * 3;
      circle(s.x, s.y, 20, PALETTE.rockDark);
      circle(s.x, s.y, 15, '#5c3a22');
      context.strokeStyle = '#7a5c38';
      context.lineWidth = 4;
      context.beginPath();
      context.moveTo(s.x - 10, s.y - 6); context.lineTo(s.x + 10, s.y + 6);
      context.moveTo(s.x + 10, s.y - 6); context.lineTo(s.x - 10, s.y + 6);
      context.stroke();
      context.lineWidth = 1;
      context.fillStyle = PALETTE.fire;
      context.beginPath();
      context.moveTo(s.x, s.y - 20 - flick);
      context.quadraticCurveTo(s.x + 10, s.y - 4, s.x, s.y + 4);
      context.quadraticCurveTo(s.x - 10, s.y - 4, s.x, s.y - 20 - flick);
      context.fill();
      context.fillStyle = PALETTE.fireCore;
      context.beginPath();
      context.moveTo(s.x, s.y - 12 - flick);
      context.quadraticCurveTo(s.x + 5, s.y - 2, s.x, s.y + 3);
      context.quadraticCurveTo(s.x - 5, s.y - 2, s.x, s.y - 12 - flick);
      context.fill();
    } else if (s.kind === KIND_WALL) {
      context.save();
      context.translate(s.x, s.y);
      if (s.angle === 1) context.rotate(Math.PI / 2);
      context.fillStyle = PALETTE.wall;
      context.fillRect(-WALL.width / 2, -WALL.height / 2, WALL.width, WALL.height);
      context.fillStyle = '#6e5233';
      context.fillRect(-WALL.width / 2, -2, WALL.width, 3);
      context.fillRect(-WALL.width / 2, 5, WALL.width, 2);
      if (s.hp < WALL.hp) {
        context.fillStyle = 'rgba(0,0,0,0.4)';
        context.fillRect(-WALL.width / 2, -WALL.height / 2 - 8, WALL.width, 4);
        context.fillStyle = '#ff8a5c';
        context.fillRect(-WALL.width / 2, -WALL.height / 2 - 8, WALL.width * (s.hp / WALL.hp), 4);
      }
      context.restore();
    } else if (s.kind === KIND_SHELTER) {
      context.fillStyle = PALETTE.shelter;
      context.beginPath();
      context.moveTo(s.x - 34, s.y + 16);
      context.lineTo(s.x, s.y - 26);
      context.lineTo(s.x + 34, s.y + 16);
      context.closePath();
      context.fill();
      context.fillStyle = '#2b1d12';
      context.beginPath();
      context.moveTo(s.x - 12, s.y + 16);
      context.lineTo(s.x, s.y - 6);
      context.lineTo(s.x + 12, s.y + 16);
      context.closePath();
      context.fill();
      context.strokeStyle = '#7a5c38';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(s.x - 34, s.y + 16); context.lineTo(s.x, s.y - 26); context.lineTo(s.x + 34, s.y + 16);
      context.stroke();
      context.lineWidth = 1;
    }
  }

  function drawWolf(wolf, time) {
    const bob = Math.sin(wolf.anim * 10) * 2;
    context.fillStyle = PALETTE.wolf;
    context.beginPath();
    context.ellipse(wolf.x, wolf.y + bob, 20, 12, 0, 0, Math.PI * 2);
    context.fill();
    circle(wolf.x + 16, wolf.y - 6 + bob, 9, PALETTE.wolf);
    context.beginPath();
    context.moveTo(wolf.x + 10, wolf.y - 12 + bob); context.lineTo(wolf.x + 13, wolf.y - 20 + bob); context.lineTo(wolf.x + 16, wolf.y - 12 + bob);
    context.moveTo(wolf.x + 18, wolf.y - 12 + bob); context.lineTo(wolf.x + 21, wolf.y - 20 + bob); context.lineTo(wolf.x + 24, wolf.y - 12 + bob);
    context.fill();
    context.strokeStyle = PALETTE.wolf;
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(wolf.x - 18, wolf.y + bob); context.lineTo(wolf.x - 30, wolf.y - 6 + bob);
    context.stroke();
    context.lineWidth = 1;
    circle(wolf.x + 19, wolf.y - 8 + bob, 2.4, PALETTE.wolfEye);
    circle(wolf.x + 14, wolf.y - 9 + bob, 2.4, PALETTE.wolfEye);
    if (wolf.hp < 6) {
      context.fillStyle = 'rgba(0,0,0,0.4)';
      context.fillRect(wolf.x - 16, wolf.y - 28, 32, 4);
      context.fillStyle = '#ff5c5c';
      context.fillRect(wolf.x - 16, wolf.y - 28, 32 * (wolf.hp / 6), 4);
    }
  }

  function drawPlayer(p, time) {
    const blink = p.invulnerable > 0 && Math.floor(p.invulnerable * 10) % 2 === 0;
    if (blink) context.globalAlpha = 0.35;
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(p.x, p.y + 13, 14, 6, 0, 0, Math.PI * 2);
    context.fill();
    // Cloak body and hood.
    context.fillStyle = PALETTE.player;
    context.beginPath();
    context.arc(p.x, p.y, 15, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.playerDark;
    context.beginPath();
    context.arc(p.x + Math.cos(p.facing) * 4, p.y + Math.sin(p.facing) * 4 - 4, 9, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#f2ede2';
    circle(p.x + Math.cos(p.facing) * 7, p.y + Math.sin(p.facing) * 7 - 4, 2.2, '#f2ede2');
    // Axe in hand, swinging.
    const handX = p.x + Math.cos(p.facing) * 16;
    const handY = p.y + Math.sin(p.facing) * 16;
    const swingA = p.swing > 0 ? p.swingAngle + (1 - p.swing) * 1.6 - 0.8 : p.facing;
    if (p.swing > 0) {
      context.strokeStyle = 'rgba(255, 210, 62, 0.75)';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(p.x, p.y, 34, swingA - 0.9, swingA + 0.9);
      context.stroke();
      context.lineWidth = 1;
    }
    context.strokeStyle = '#8a6a42';
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(handX, handY);
    context.lineTo(handX + Math.cos(swingA) * 18, handY + Math.sin(swingA) * 18);
    context.stroke();
    context.lineWidth = 1;
    if (p.hasAxe) {
      context.fillStyle = '#c8ccd4';
      context.beginPath();
      context.arc(handX + Math.cos(swingA) * 20, handY + Math.sin(swingA) * 20, 6, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawNight(state) {
    const light = lightLevel(state.elapsed);
    if (light > 0.98) return;
    const strength = (1 - light) * 0.74;
    darkCtx.setTransform(1, 0, 0, 1, 0, 0);
    darkCtx.globalCompositeOperation = 'source-over';
    darkCtx.clearRect(0, 0, FIELD.width, FIELD.height);
    darkCtx.fillStyle = `rgba(7, 11, 28, ${strength})`;
    darkCtx.fillRect(0, 0, FIELD.width, FIELD.height);
    darkCtx.globalCompositeOperation = 'destination-out';
    const holes = [];
    for (const s of state.structures) if (s.kind === KIND_FIRE) holes.push([s.x, s.y, 175]);
    if (state.player.hasTorch) holes.push([state.player.x, state.player.y, 115]);
    holes.push([state.player.x, state.player.y, 55]);
    for (const [x, y, r] of holes) {
      const g = darkCtx.createRadialGradient(x, y, r * 0.15, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.7, 'rgba(0,0,0,0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      darkCtx.fillStyle = g;
      darkCtx.beginPath();
      darkCtx.arc(x, y, r, 0, Math.PI * 2);
      darkCtx.fill();
    }
    context.drawImage(dark, 0, 0);
    // Warm glow pools inside the cut-outs, drawn additively.
    context.save();
    context.globalCompositeOperation = 'lighter';
    for (const s of state.structures) {
      if (s.kind !== KIND_FIRE) continue;
      const g = context.createRadialGradient(s.x, s.y, 8, s.x, s.y, 90);
      g.addColorStop(0, 'rgba(255, 150, 40, 0.20)');
      g.addColorStop(1, 'rgba(255, 150, 40, 0)');
      context.fillStyle = g;
      context.beginPath();
      context.arc(s.x, s.y, 90, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function drawRain(state) {
    if (state.rain <= 0) return;
    context.strokeStyle = `rgba(180, 200, 230, ${0.35 * state.rain})`;
    context.lineWidth = 1.5;
    context.beginPath();
    for (let i = 0; i < 40; i += 1) {
      const seed = i * 137.5;
      const x = (seed * 7 + state.elapsed * 320) % (FIELD.width + 40) - 20;
      const y = (seed * 13 + state.elapsed * 520) % (FIELD.height + 40) - 20;
      context.moveTo(x, y);
      context.lineTo(x - 4, y + 14);
    }
    context.stroke();
    context.lineWidth = 1;
  }

  function drawEmbers(state) {
    for (const p of state.particles) {
      const a = Math.min(1, p.life / 2) * 0.9;
      context.fillStyle = `rgba(255, ${140 + Math.floor(60 * Math.sin(p.x))}, 40, ${a})`;
      circle(p.x, p.y, p.size, `rgba(255, 160, 50, ${a})`);
    }
  }

  function drawFloats(state) {
    for (const f of state.floats) {
      context.font = font(17);
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      context.fillStyle = f.color;
      context.globalAlpha = Math.min(1, f.life);
      context.fillText(f.text, f.x, f.y);
    }
    context.globalAlpha = 1;
  }

  function bar(x, y, w, h, frac, color, label, valueText) {
    context.fillStyle = 'rgba(0,0,0,0.45)';
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x + 2, y + 2, (w - 4) * Math.max(0, Math.min(1, frac)), h - 4);
    text(label, x, y - 6, 13, PALETTE.text, 'left', 'alphabetic');
    text(valueText, x + w, y - 6, 13, PALETTE.text, 'right', 'alphabetic');
  }

  function drawHud(state) {
    const p = state.player;
    context.fillStyle = PALETTE.hudPanel;
    context.fillRect(12, 10, 296, 78);
    context.strokeStyle = PALETTE.hudBorder;
    context.strokeRect(12.5, 10.5, 296, 78);
    bar(24, 40, 200, 13, p.hp / 100, PALETTE.hp, 'HEALTH', `${Math.ceil(p.hp)}`);
    bar(24, 68, 200, 13, p.hunger / 100, PALETTE.hunger, 'HUNGER', `${Math.ceil(p.hunger)}`);
    text(p.hasAxe ? '🪓 Axe' : '✋ Hands', 232, 52, 15, PALETTE.text, 'left', 'alphabetic');
    text(p.hasTorch ? '🔥 Torch' : '', 232, 74, 15, PALETTE.text, 'left', 'alphabetic');

    // Day clock, top centre.
    const night = state.elapsed >= 0 && lightLevel(state.elapsed) < 0.6;
    context.fillStyle = PALETTE.hudPanel;
    context.fillRect(FIELD.width / 2 - 130, 10, 260, 44);
    context.strokeStyle = PALETTE.hudBorder;
    context.strokeRect(FIELD.width / 2 - 129.5, 10.5, 260, 44);
    text(night ? '🌙' : '☀️', FIELD.width / 2 - 112, 40, 22, '#fff', 'left', 'alphabetic');
    text(`${dayLabel(state.day)}· ${clockText(state.elapsed)}`, FIELD.width / 2 - 78, 40, 21, PALETTE.text, 'left', 'alphabetic');
    text(night ? 'NIGHT' : 'DAY', FIELD.width / 2 + 108, 40, 15, night ? PALETTE.night : PALETTE.day, 'right', 'alphabetic');

    // Inventory, top right.
    const items = [
      ['🪵', p.wood], ['🪨', p.stone], ['🫐', p.berry], ['🌾', p.fiber], ['🍖', p.meat],
    ];
    let ix = FIELD.width - 12;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const [icon, count] = items[i];
      ix -= 58;
      context.fillStyle = PALETTE.hudPanel;
      context.fillRect(ix, 10, 52, 44);
      context.strokeStyle = PALETTE.hudBorder;
      context.strokeRect(ix + 0.5, 10.5, 52, 44);
      text(icon, ix + 26, 30, 18, '#fff', 'center', 'alphabetic');
      text(String(count), ix + 26, 48, 15, PALETTE.text, 'center', 'alphabetic');
    }

    // Hotbar, bottom centre.
    const totalW = RECIPES.length * HOTBAR.slot + (RECIPES.length - 1) * HOTBAR.gap;
    let hx = (FIELD.width - totalW) / 2;
    const hy = FIELD.height - HOTBAR.slot - 14;
    for (let i = 0; i < RECIPES.length; i += 1) {
      const r = RECIPES[i];
      const owned = (r.id === 'axe' && p.hasAxe) || (r.id === 'torch' && p.hasTorch);
      const afford = owned || Object.keys(r.cost).every((k) => p[k] >= r.cost[k]);
      context.fillStyle = owned ? 'rgba(60, 110, 60, 0.8)' : afford ? 'rgba(30, 60, 90, 0.8)' : PALETTE.hudPanel;
      context.fillRect(hx, hy, HOTBAR.slot, HOTBAR.slot);
      context.strokeStyle = afford ? 'rgba(255, 210, 62, 0.7)' : PALETTE.hudBorder;
      context.strokeRect(hx + 0.5, hy + 0.5, HOTBAR.slot, HOTBAR.slot);
      text(r.key, hx + 6, hy + 16, 12, PALETTE.muted, 'left', 'alphabetic');
      const icons = { axe: '🪓', torch: '🔥', campfire: '🔥', wall: '🧱', shelter: '⛺' };
      text(icons[r.id] || '•', hx + HOTBAR.slot / 2, hy + 34, 22, '#fff', 'center', 'alphabetic');
      text(owned ? 'OWNED' : r.name, hx + HOTBAR.slot / 2, hy + 52, 11, PALETTE.text, 'center', 'alphabetic');
      const cost = Object.entries(r.cost).map(([k, v]) => `${v} ${k.slice(0, 2)}`).join(' ');
      text(owned ? '' : cost, hx + HOTBAR.slot / 2, hy + 63, 10, afford ? '#ffd23e' : PALETTE.muted, 'center', 'alphabetic');
      hx += HOTBAR.slot + HOTBAR.gap;
    }

    // Toasts above the hotbar.
    let ty = hy - 14;
    for (let i = state.toasts.length - 1; i >= 0; i -= 1) {
      const t = state.toasts[i];
      context.globalAlpha = Math.min(1, t.life);
      context.font = font(16);
      const w = context.measureText(t.text).width + 24;
      context.fillStyle = PALETTE.hudPanel;
      context.fillRect((FIELD.width - w) / 2, ty - 24, w, 26);
      text(t.text, FIELD.width / 2, ty - 6, 16, PALETTE.text, 'center', 'alphabetic');
      ty -= 32;
    }
    context.globalAlpha = 1;
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.hudPanel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.hudBorder;
    context.strokeRect(x + 0.5, y + 0.5, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 22, '#ffd23e', 'center');
  }

  const TITLE_LINES = [
    'Gather wood and stone. Craft an axe, a torch, a campfire.',
    'Build walls and a shelter before night falls.',
    'Ember wolves hunt after dark — the fire keeps them away.',
    'WASD move · mouse aim · click attack · E gather · Q eat · 1-5 craft',
    '',
  ];
  const PAUSED_LINES = ['The island waits for you.'];
  const OVER_LINES = ['', '', ''];

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    const time = state.elapsed;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawGround(state);
    for (const s of state.structures) drawStructure(s, time);
    const drawables = [];
    for (const n of state.nodes) if (n.active) drawables.push({ y: n.y, f: () => drawNode(n, time) });
    for (const w of state.wolves) if (w.active) drawables.push({ y: w.y, f: () => drawWolf(w, time) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.f();
    drawPlayer(state.player, time);
    drawEmbers(state);
    drawRain(state);
    drawFloats(state);
    drawNight(state);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = bestLabel(best);
      drawPanel('Emberfall Isle', TITLE_LINES, 'Press Space or click to start');
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    else if (screen === SCREEN_OVER) {
      OVER_LINES[0] = scoreLabel(state.score);
      OVER_LINES[1] = `Days survived ${state.day} · Wolves slain ${state.kills} · Gathered ${state.gathered}`;
      OVER_LINES[2] = bestLabel(best);
      drawPanel('The island claims you', OVER_LINES, 'Press Space or click to try again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, view };
}
