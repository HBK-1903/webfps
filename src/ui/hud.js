// HUD binding. Reads a plain state object and writes only what changed, so the
// DOM is untouched on frames where nothing moved.

import { MATCH } from '../core/config.js';
import { getMap } from '../core/maps/index.js';
import { isLowAmmo } from './ammo.js';
import {
  toUnit,
  bearing,
  cardinal,
  locationLabel,
  buildMarkers,
} from '../core/tacticalmap.js';

const $ = (id) => document.getElementById(id);

export function createHud() {
  const el = {
    hud: $('hud'),
    // Scoreboard lives outside #hud on purpose: it covers the Screen and must
    // stay readable while the HUD fades during a killcam.
    scoreboard: $('scoreboard'),
    sbTeamA: $('sb-team-a'),
    sbTeamB: $('sb-team-b'),
    sbScore: $('sb-score'),
    sbTableA: $('sb-table-a'),
    sbTableB: $('sb-table-b'),
    scoreA: $('score-a'),
    scoreB: $('score-b'),
    roundLabel: $('round-label'),
    pipsA: $('pips-a'),
    pipsB: $('pips-b'),
    roundTimer: $('round-timer'),
    roundStatus: $('round-status'),
    teamAList: $('team-a-list'),
    teamBList: $('team-b-list'),
    banner: $('banner'),
    killfeed: $('killfeed'),
    healthValue: $('health-value'),
    armorValue: $('armor-value'),
    healthBar: $('health-bar'),
    armorBar: $('armor-bar'),
    healthVital: document.querySelector('.vital.health'),
    crosshair: $('crosshair'),
    hitmarker: $('hitmarker'),
    reloadRing: $('reload-ring'),
    reloadFg: $('rr-fg'),
    weaponName: $('weapon-name'),
    ammoMag: $('ammo-mag'),
    ammoReserve: $('ammo-reserve'),
    slots: Array.from(document.querySelectorAll('.slot')),
    damageVignette: $('damage-vignette'),
    damageDir: $('damage-dir'),
    deathOverlay: $('death-overlay'),
    deathSub: $('death-sub'),
    deathKiller: $('death-killer'),
    deathDetail: $('death-detail'),
    deathHeadshot: $('death-headshot'),
    killcamBar: $('killcam-bar'),
    killcamName: $('killcam-name'),
    killcamFill: $('killcam-fill'),
    spectateBar: $('spectate-bar'),
    spectateName: $('spectate-name'),
    spectateMode: $('spectate-mode'),
    fps: $('fps'),
    diffTag: $('difficulty-tag'),
    minimap: $('minimap'),
    minimapLane: $('minimap-lane'),
    compassStrip: $('compass-strip'),
    compassText: $('compass-text'),
  };

  const pips = { A: [], B: [] };
  for (let i = 0; i < MATCH.roundsToWin; i++) {
    const a = document.createElement('i');
    const b = document.createElement('i');
    el.pipsA.appendChild(a);
    el.pipsB.appendChild(b);
    pips.A.push(a);
    pips.B.push(b);
  }

  const cache = new Map();
  const setText = (node, value) => {
    if (!node) return;
    if (cache.get(node) === value) return;
    cache.set(node, value);
    node.textContent = value;
  };
  const setStyle = (node, prop, value) => {
    if (!node) return;
    const key = node.id + prop;
    if (cache.get(key) === value) return;
    cache.set(key, value);
    node.style[prop] = value;
  };
  const toggleClass = (node, cls, on) => {
    if (!node) return;
    const key = node.id + cls;
    if (cache.get(key) === on) return;
    cache.set(key, on);
    node.classList.toggle(cls, on);
  };

  // ── tactical map ──────────────────────────────────────────────────────
  // The box list never changes, so it is projected to unit space once instead
  // of per frame. Only the markers move.
  const mapCtx = el.minimap ? el.minimap.getContext('2d') : null;
  const CANVAS_W = el.minimap ? el.minimap.width : 0;
  const CANVAS_H = el.minimap ? el.minimap.height : 0;
  // Projected per map and cached, because the projection only depends on which
  // map is being played. Rebuilt by `setMap` when that changes -- normalising
  // arena geometry against facility extents would put every wall in the wrong
  // place while still looking like a plausible map.
  let currentMap = getMap('facility');
  let mapBoxes = [];
  let mapPadA = null;
  let mapPadB = null;

  function projectMap(map) {
    currentMap = map;
    const bounds = map.bounds;
    mapBoxes = map.boxes.map((b) => {
      // Footprint only: a top-down map of a single-storey arena does not need
      // height, and drawing every tall box at its full height would turn the
      // map into a solid block.
      const a = toUnit(b.x - b.w / 2, b.z - b.d / 2, bounds);
      const c = toUnit(b.x + b.w / 2, b.z + b.d / 2, bounds);
      return { x: a.u * CANVAS_W, y: a.v * CANVAS_H, w: (c.u - a.u) * CANVAS_W, h: (c.v - a.v) * CANVAS_H, kind: b.kind };
    });
    // Spawn pads are derived from the spawn row rather than hard-coded, so a
    // second map gets correct pads without anyone remembering to add them.
    const padA = map.spawns.A[0];
    const padB = map.spawns.B[0];
    mapPadA = { u: toUnit(padA.x - 2.5, 0, bounds).u, kind: 'A' };
    mapPadB = { u: toUnit(padB.x + 2.5, 0, bounds).u, kind: 'B' };
  }
  projectMap(currentMap);
  let lastCompassDeg = -1;
  let lastCompassText = '';

  function drawMinimap(p) {
    if (!mapCtx || !CANVAS_W) return;
    const ctx = mapCtx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // Deck
    ctx.fillStyle = 'rgba(22, 34, 41, 0.92)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Lane bands, matching the floor strips in the world: warm north, brass
    // mid, cool south. Same colours as render/scene.js LANE_STRIPS so the map
    // and the floor agree; a map that disagrees with the world is worse than
    // no map.
    // Lane bands come from the routes, not from hard-coded z values: the arena's
    // lanes are not at the same heights as the facility's, and a map that
    // disagrees with the world is worse than no map.
    const bounds = currentMap.bounds;
    const laneRoutes = currentMap.routes.A;
    const lanes = [
      { route: laneRoutes.north, color: 'rgba(138, 106, 66, 0.30)' },
      { route: laneRoutes.mid, color: 'rgba(111, 122, 82, 0.26)' },
      { route: laneRoutes.south, color: 'rgba(63, 106, 125, 0.30)' },
    ];
    for (const lane of lanes) {
      if (!lane.route || !lane.route.length) continue;
      // A band spanning the route's z range, not one point: the mid route weaves.
      const zs = lane.route.map((pt) => pt.z);
      const half = 2.1;
      const top = toUnit(0, Math.min(...zs) - half, bounds).v * CANVAS_H;
      const bot = toUnit(0, Math.max(...zs) + half, bounds).v * CANVAS_H;
      ctx.fillStyle = lane.color;
      ctx.fillRect(0, top, CANVAS_W, bot - top);
    }

    // Geometry. Walls read as solid, cover and crates as lighter, so the shape
    // of a corridor is legible at 168 px wide.
    for (const b of mapBoxes) {
      if (b.kind === 'boundary') continue; // the map edge is the map edge
      ctx.fillStyle = b.kind === 'crate' ? 'rgba(150, 128, 96, 0.75)' : 'rgba(150, 178, 190, 0.42)';
      ctx.fillRect(b.x, b.y, Math.max(1, b.w), Math.max(1, b.h));
    }

    // Spawn pads, so which end is whose is obvious.
    ctx.fillStyle = 'rgba(74, 163, 224, 0.16)';
    ctx.fillRect(mapPadA.u * CANVAS_W, 0, (mapPadB.u - mapPadA.u) * CANVAS_W, CANVAS_H);

    // Markers. Contacts are drawn with an age-based fade: a fresh report is
    // bright, a five-second-old one is a ghost. That difference is the whole
    // point — it tells you how much to trust the dot.
    const markers = buildMarkers({
      player: p.playerPos ? { id: 'me', x: p.playerPos.x, z: p.playerPos.z } : null,
      teamMates: p.teamMates,
      contacts: p.contacts,
      now: p.now,
    });
    for (const m of markers) {
      const { u, v } = toUnit(m.x, m.z, bounds);
      const px = u * CANVAS_W;
      const py = v * CANVAS_H;
      if (m.kind === 'mate') {
        ctx.fillStyle = 'rgba(74, 163, 224, 0.95)';
        ctx.beginPath();
        ctx.arc(px, py, 2.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (m.kind === 'contact') {
        const alpha = Math.max(0.15, 1 - m.age / 6);
        ctx.strokeStyle = `rgba(224, 90, 74, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, 3.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // The player, as an arrow so the heading is readable at a glance.
    if (p.playerPos) {
      const { u, v } = toUnit(p.playerPos.x, p.playerPos.z, bounds);
      const px = u * CANVAS_W;
      const py = v * CANVAS_H;
      ctx.save();
      ctx.translate(px, py);
      // Screen +y is map +z; the camera looks along (sin yaw, -cos yaw), so the
      // arrow rotates by yaw with no sign flip. Getting this wrong points the
      // arrow backwards, which is the single most disorienting map bug there is.
      ctx.rotate(p.yaw);
      ctx.fillStyle = '#eafcfb';
      ctx.beginPath();
      ctx.moveTo(0, -5.2);
      ctx.lineTo(3.4, 3.6);
      ctx.lineTo(0, 1.6);
      ctx.lineTo(-3.4, 3.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Frame
    ctx.strokeStyle = 'rgba(120, 200, 220, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, CANVAS_W - 1, CANVAS_H - 1);
  }

  /**
   * Compass: shift the strip so the letter matching the heading sits under the
   * needle. One tick is 45 degrees and 74 px wide in CSS, so the strip moves
   * 74/45 px per degree.
   */
  function drawCompass(p) {
    const deg = bearing(p.yaw);
    if (el.compassStrip && Math.abs(deg - lastCompassDeg) > 0.3) {
      lastCompassDeg = deg;
      // Geometry: one tick per 45 degrees, so a tick is TICK_W px wide and the
      // strip moves TICK_W/45 px per degree. The strip holds two copies of the
      // 8 points (16 ticks) so there is always material on both sides of the
      // needle; the copy index is chosen to land in the middle of the strip.
      const ticks = el.compassStrip.children.length;
      const TICK_W = el.compassStrip.children[0] ? el.compassStrip.children[0].offsetWidth || 74 : 74;
      const perTurn = 8;
      const cycle = Math.floor(deg / 45);
      const index = cycle + perTurn; // always the second copy: 8..15
      const centreX = index * TICK_W + TICK_W / 2;
      const wrapperW = el.compassStrip.parentElement?.clientWidth || 220;
      // Put the chosen tick's centre under the wrapper's centre, then shift by
      // the fraction of the current 45-degree sector we have turned through.
      const sub = (deg % 45) * (TICK_W / 45);
      const offset = wrapperW / 2 - centreX - sub;
      el.compassStrip.style.transform = `translateX(${offset.toFixed(1)}px)`;
      // Highlight whichever point the needle is actually on. `delta` is the
      // absolute angular distance on the circle, so *small* means "under the
      // needle" — the first version compared it to 170 and therefore lit up
      // every tick except the one being looked at, which is why the centre
      // letter stayed dim.
      for (let i = 0; i < ticks; i++) {
        const tick = el.compassStrip.children[i];
        const tickDeg = Number(tick.dataset.bearing);
        const delta = Math.min(
          Math.abs(deg - tickDeg) % 360,
          360 - (Math.abs(deg - tickDeg) % 360),
        );
        tick.classList.toggle('major', delta <= 22);
      }
    }
    const c = cardinal(p.yaw);
    const label = `${c.long} ${Math.round(deg)}°`;
    if (el.compassText && label !== lastCompassText) {
      lastCompassText = label;
      el.compassText.textContent = label;
    }
  }

  let lastKillfeedKey = '';
  const teamKeys = { A: '', B: '' };
  let bannerText = '';

  function renderTeamList(listEl, actors, team) {
    const key = actors.map((a) => `${a.id}:${a.alive ? 1 : 0}:${a.health}`).join('|');
    if (key === teamKeys[team]) return;
    teamKeys[team] = key;
    const frag = document.createDocumentFragment();
    for (const a of actors) {
      const li = document.createElement('li');
      li.className = `${a.alive ? '' : 'dead'} ${a.isPlayer ? 'me' : ''}`.trim();
      const nameSpan = document.createElement('span');
      nameSpan.textContent = a.name;
      const hpSpan = document.createElement('span');
      hpSpan.className = 'hp-mini';
      hpSpan.textContent = a.alive ? String(a.health) : '—';
      li.append(nameSpan, hpSpan);
      frag.appendChild(li);
    }
    listEl.replaceChildren(frag);
  }

  // Rendering the scoreboard rebuilds two small tables, so it only runs when the
  // numbers changed — Tab is held, meaning this would otherwise run every frame.
  let sbKey = '';
  function renderScoreboard(state) {
    if (!el.scoreboard) return;
    const roster = state.roster || { A: [], B: [] };
    const key = [
      state.scores.A, state.scores.B,
      ...roster.A.map((a) => `${a.id}:${a.kills}:${a.deaths}:${a.alive ? 1 : 0}`),
      ...roster.B.map((a) => `${a.id}:${a.kills}:${a.deaths}:${a.alive ? 1 : 0}`),
    ].join('|');
    if (key === sbKey) return;
    sbKey = key;

    setText(el.sbScore, `${state.scores.A} — ${state.scores.B}`);
    setText(el.sbTeamA, state.teamNames.A);
    setText(el.sbTeamB, state.teamNames.B);

    for (const [tableEl, rows] of [[el.sbTableA, roster.A], [el.sbTableB, roster.B]]) {
      if (!tableEl) continue;
      const body = tableEl.querySelector('tbody');
      const frag = document.createDocumentFragment();
      for (const a of rows) {
        const tr = document.createElement('tr');
        tr.className = `${a.isPlayer ? 'me' : ''} ${a.alive ? '' : 'dead'}`.trim();
        const name = document.createElement('td');
        name.textContent = a.name;
        const k = document.createElement('td');
        k.textContent = String(a.kills);
        const d = document.createElement('td');
        d.textContent = String(a.deaths);
        tr.append(name, k, d);
        frag.appendChild(tr);
      }
      body.replaceChildren(frag);
    }
  }

  return {
    el,
    show(visible) {
      el.hud.classList.toggle('hidden', !visible);
      el.hud.setAttribute('aria-hidden', String(!visible));
    },
    /**
     * Show or hide the Tab scoreboard. Kept separate from `update` because it is
     * a held-key overlay, not part of the per-frame HUD layout.
     */
    showScoreboard(visible, state) {
      if (!el.scoreboard) return;
      if (visible && state) renderScoreboard(state);
      el.scoreboard.classList.toggle('hidden', !visible);
      el.scoreboard.setAttribute('aria-hidden', String(!visible));
    },
    setTeams(names) {
      setText(el.sbTeamA, names.A);
      setText(el.sbTeamB, names.B);
    },
    update(state) {
      const p = state;

      // scores / pips
      setText(el.scoreA, String(p.scores.A));
      setText(el.scoreB, String(p.scores.B));
      setText(el.roundLabel, `RAUND ${p.round} / ${p.maxRounds}`);
      for (let i = 0; i < pips.A.length; i++) {
        pips.A[i].classList.toggle('on', i < p.scores.A);
        pips.B[i].classList.toggle('on', i < p.scores.B);
      }
      const remaining = Math.max(0, Math.ceil(p.roundTimeLimit - (p.roundElapsed || 0)));
      setText(el.roundTimer, p.phase === 'live' ? formatTime(remaining) : '--:--');

      let statusText = 'HAZIR';
      if (p.phase === 'freeze') statusText = `GERİ SAYIM ${Math.ceil(p.phaseTime)}`;
      else if (p.phase === 'live') statusText = p.playerAlive ? 'ÇATIŞMA' : 'ELENDİN';
      else if (p.phase === 'round_end') {
        statusText = p.roundWinner ? `${MATCH.teamNames[p.roundWinner]} RAUNDU ALDI` : 'RAUND BERABERE';
      } else if (p.phase === 'match_end') {
        statusText = p.matchWinner === 'draw' ? 'MAÇ BERABERE' : `${MATCH.teamNames[p.matchWinner]} MAÇI KAZANDI`;
      }
      setText(el.roundStatus, statusText);

      // team rosters: own team fully, enemies as an anonymous alive count
      if (p.playerTeam === 'A') {
        renderTeamList(el.teamAList, p.teamMates, 'A');
        renderTeamList(el.teamBList, placeholderEnemies(p), 'B');
      } else {
        renderTeamList(el.teamAList, placeholderEnemies(p), 'A');
        renderTeamList(el.teamBList, p.teamMates, 'B');
      }

      // vitals
      setText(el.healthValue, String(p.health));
      setText(el.armorValue, String(p.armor));
      setStyle(el.healthBar, 'width', `${(p.health / p.maxHealth) * 100}%`);
      setStyle(el.armorBar, 'width', `${(p.armor / p.maxArmor) * 100}%`);
      toggleClass(el.healthVital, 'low', p.health <= 30);

      // weapon / ammo
      setText(el.weaponName, p.weaponName);
      setText(el.ammoMag, String(p.ammo.mag));
      setText(el.ammoReserve, String(p.ammo.reserve));
      toggleClass(el.ammoMag, 'empty', p.ammo.mag === 0);
      // Low ammo is a warning, not an alarm: a third of the magazine left is the
      // point where reloading stops being optional, and it reads as a colour
      // change rather than a blinking banner that would fight the crosshair.
      // Never while reloading -- the ring already says what is happening.
      toggleClass(el.ammoMag, 'low', isLowAmmo(p.ammo, p.reloading));
      for (const slot of el.slots) {
        slot.classList.toggle('active', slot.dataset.slot === p.weaponId);
      }

      // reload ring
      const reloading = p.reloading;
      toggleClass(el.reloadRing, 'hidden', !reloading);
      if (reloading) {
        const len = 2 * Math.PI * 17;
        el.reloadFg.style.strokeDasharray = String(len);
        el.reloadFg.style.strokeDashoffset = String(len * (1 - p.reloadProgress));
      }

      // crosshair spread (px)
      const gap = 4 + p.spreadDeg * 2.6 + (p.ads ? -1.5 : 0);
      el.crosshair.style.setProperty('--gap', `${Math.max(2, gap)}px`);
      el.crosshair.style.opacity = p.ads ? '0.55' : '1';

      // hitmarker
      toggleClass(el.hitmarker, 'on', p.hitmarker > 0);
      toggleClass(el.hitmarker, 'kill', Boolean(p.hitmarkerKill));

      // damage feedback
      el.damageVignette.style.opacity = String(Math.min(0.9, p.damageFlash * 0.85));
      if (p.damageFlash > 0.02) {
        el.damageDir.style.opacity = String(Math.min(1, p.damageFlash * 1.4));
        el.damageDir.style.transform = `rotate(${(p.damageDir * 180) / Math.PI}deg)`;
      } else {
        el.damageDir.style.opacity = '0';
      }

      // death overlay
      const dead = !p.playerAlive && (p.phase === 'live' || p.phase === 'round_end');
      // The report and the killcam are mutually exclusive: the replay plays
      // first, then the report explains it. Showing both at once put a large
      // "ELENDİN" across the middle of the killcam, hiding the exact frame the
      // player wants to see.
      const inKillcam = Boolean(p.killcam && p.killcam.playing);
      toggleClass(el.deathOverlay, 'hidden', !dead || inKillcam);
      if (dead && !inKillcam) {
        // The report. Filled from `deathInfo`, which the game builds on the
        // frame the player dies; the fallback text keeps the screen coherent
        // when a round ends before the report arrives.
        const info = p.deathInfo;
        if (info && info.killer) {
          setText(el.deathKiller, info.killer.name);
          toggleClass(el.deathHeadshot, 'hidden', !info.killer.headshot);
          const bits = [];
          if (info.killer.weapon) bits.push(info.killer.weapon);
          if (info.killer.distance) bits.push(`${Math.round(info.killer.distance)} m`);
          if (info.killer.killerHealth > 0) bits.push(`katilin canı ${info.killer.killerHealth}`);
          setText(el.deathDetail, bits.join(' · '));
          // The death screen answers "what did this life cost us". Round damage
          // says whether the death was the problem or whether the round was
          // already lost; a running match total would not.
          const damage = info.roundDamage > 0 ? `${info.roundDamage} hasar` : '';
          const team = info.teammatesAlive > 0
            ? `Takımından ${info.teammatesAlive} kişi ayakta`
            : 'Takımda kimse kalmadı';
          setText(el.deathSub, damage ? `${damage} · ${team}` : team);
        } else {
          setText(el.deathKiller, '—');
          toggleClass(el.deathHeadshot, 'hidden', true);
          setText(el.deathDetail, '');
          setText(el.deathSub, p.phase === 'round_end' ? 'Raund bitti' : 'Takımın için izliyorsun');
        }
      }

      // Killcam letterbox + caption. The bars tell the player they are watching
      // a replay rather than playing, which is the difference between "I died"
      // and "the game froze".
      const kc = p.killcam;
      toggleClass(el.killcamBar, 'hidden', !inKillcam);
      if (kc && inKillcam) {
        setText(el.killcamName, kc.killerName || '—');
        el.killcamFill.style.transform = `scaleX(${Math.max(0, Math.min(1, kc.progress)).toFixed(3)})`;
      }

      // Spectator bar: only while dead and only once the death report has had
      // its moment. Showing both at once crowds the screen at the exact time
      // the player is trying to work out what happened.
      const spectating = dead && p.spectate && p.spectate.mode !== 'none';
      const showBar = spectating && !inKillcam && (!p.deathInfo || p.deathInfo.age > 1.4);
      toggleClass(el.spectateBar, 'hidden', !showBar);
      if (showBar) {
        if (p.spectate.mode === 'free') {
          setText(el.spectateName, 'SERBEST KAMERA');
          setText(el.spectateMode, '');
        } else {
          setText(el.spectateName, p.spectate.targetName || '—');
          setText(el.spectateMode, '');
        }
      }

      // killfeed
      const key = p.killfeed.map((k) => k.text + k.team).join('|');
      if (key !== lastKillfeedKey) {
        lastKillfeedKey = key;
        el.killfeed.innerHTML = '';
        for (const k of p.killfeed) {
          const d = document.createElement('li');
          d.className = k.team === 'A' ? 'a' : 'b';
          d.textContent = k.text;
          el.killfeed.appendChild(d);
        }
      }

      // banner (round / match transitions)
      let banner = p.roundBanner;
      if (!banner && p.phase === 'freeze') banner = 'HAZIR OL';
      if (!banner && p.phase === 'match_end') {
        banner = p.matchWinner === 'draw' ? 'BERABERE' : `${MATCH.teamNames[p.matchWinner]} KAZANDI`;
      }
      if (banner !== bannerText) {
        bannerText = banner;
        el.banner.textContent = banner || '';
        el.banner.classList.toggle('hidden', !banner);
      }

      setText(el.diffTag, p.difficulty.toUpperCase());

      // tactical map + compass
      drawMinimap(p);
      drawCompass(p);
      if (p.playerPos) {
        setText(el.minimapLane, locationLabel(p.playerPos.x, p.playerPos.z, currentMap));
      }
      return this;
    },
    setFps(fps) {
      setText(el.fps, `${Math.round(fps)} FPS`);
    },
    /**
     * Point the minimap at another map. The projection is cached per map, so a
     * match on the same map costs nothing; a change reprojects once.
     */
    setMap(map) {
      if (map && map !== currentMap) projectMap(map);
      return this;
    },
    resetTeamLists() {
      teamKeys.A = '';
      teamKeys.B = '';
    },
  };
}

function placeholderEnemies(p) {
  // Enemies are shown only as an alive count; no live positions are leaked.
  const list = [];
  for (let i = 0; i < p.enemiesAlive; i++) {
    list.push({ id: `e${i}`, name: 'HEDEF', alive: true, health: '?', isPlayer: false });
  }
  return list;
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
