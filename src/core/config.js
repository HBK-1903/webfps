// Central tuning data. Nothing gameplay-related should hardcode these values
// elsewhere — everything reads from here (or from a profile derived from here).

export const GAME_TITLE = 'SIFIR NOKTA';
export const GAME_VERSION = '0.9.0';

export const PLAYER = {
  maxHealth: 100,
  maxArmor: 50,
  radius: 0.42,
  height: 1.8,
  eyeHeight: 1.62,
  crouchEyeHeight: 1.05,
  // Aim reference points on the body, in metres above the floor, measured while
  // standing. They live here because the AI's aim point and the hit volumes are
  // both derived from them: when these were separate literals, changing the
  // hitbox silently moved where bots aimed.
  chestHeight: 1.12,
  crouchChestHeight: 0.78,
  // How fast the sight settles onto the camera axis. The viewmodel uses the same
  // rate, so the accuracy bonus and the visible sight arrive together (~200 ms
  // to 95%). Raising one without the other re-introduces the mismatch where the
  // cone was fully aimed while the sight was still off-axis.
  adsLerpSpeed: 14,
  walkSpeed: 4.9,
  sprintSpeed: 6.6,
  crouchSpeed: 2.5,
  adsSpeedFactor: 0.6,
  // ── movement, in Quake's units ─────────────────────────────────────────────
  //
  // These are the two constants from `PM_Accelerate` / `PM_Friction` (Quake,
  // QuakeWorld, Q3 and Source all keep this shape). Both are dimensionless and
  // both are *rates*, which is why they transfer to metres without rescaling:
  //
  //   accel 10    — `PM_Accelerate` adds `accel * wishspeed * dt`, so from rest
  //                 the wish speed is reached in 1/accel = 0.1 s.
  //   friction 6  — Q3's value (QuakeWorld used 4). Applied as
  //                 `control * friction * dt`, it is a time constant of 1/6 s.
  //
  // The first draft of this file used 0.18, which is the same thing divided by
  // 100 for no reason, and the measured top speed came out at 0.87 m/s instead
  // of 4.90. `tools/feel-audit.mjs` caught it on the first run; that is the sort
  // of mistake prose comments cannot catch.
  //
  // The old pair was a lerp toward a target velocity with an exponential stop.
  // Measured with `tools/feel-audit.mjs`: 90% of walk speed in 0.18 s (that part
  // was fine) but a full stop from a sprint in 0.27 s, which reads as a character
  // that is switched off rather than one that slows down. Quake's friction is
  // what gives a shooter its weight: it takes ~0.55 s from a run, and the player
  // can feel the last metre of it.
  //
  // `stopSpeed` is the counterpart to `sv_stopspeed`: below it friction uses the
  // constant instead of the current speed, so the tail does not crawl. That is
  // the whole reason Quake's stop feels crisp instead of slimy.
  accel: 5.5,
  friction: 6,
  stopSpeed: 1.6,
  crouchLerpSpeed: 9,
  pitchLimit: 88,
  // How much of the slide direction a wall keeps. 1.0 is pure projection (a 45
  // degree approach keeps cos 45 = 71% of the speed); a little loss keeps walls
  // from being a free highway. Source's `flRedirectCoeff` is the same knob.
  wallSlideRetain: 0.98,
};

export const COMBAT = {
  headMultiplier: 2.5,
  // Fraction of incoming damage the armour eats while it lasts. Never 1.0:
  // armour is mitigation, not immunity.
  armorAbsorb: 0.5,
  friendlyFire: false,
  // How long a downed actor's hitbox stays inert.
  corpseLinger: 0,
};

export const MATCH = {
  teamSize: 5,
  roundsToWin: 3,
  maxRounds: 5,
  freezeTime: 3,
  roundEndTime: 3.0,
  // Stall breaker: an unresolved round is decided by survivors, then by
  // remaining health, so a camping matchup can never hang a match.
  roundTimeLimit: 80,
  matchEndDelay: 1.4,
  teamNames: { A: 'ALFA', B: 'BRAVO' },
  // PANTONE 15-4825 Blue Curacao / 17-1564 Fiesta. Seçim ölçümle: parlaklık
  // farkı 1.92:1 ve renk körlüğü benzetiminde ayrışma 0.61/0.73. Eski çift
  // 1.04:1 ile neredeyse aynı parlaklıktaydı; sarı+kahve denemesi 1.07:1'de
  // kaldı. Ayrıntı: src/ui/palette.js, doğrulama: tools/palette-check.mjs.
  teamColors: { A: 0x32becc, B: 0xdd4132 },
};

// Weapon data is original (no real-world model stats copied).
// Angles are degrees, times in seconds, distances in metres.
export const WEAPONS = {
  pistol: {
    id: 'pistol',
    name: 'K-7 TABANCA',
    shortName: 'K-7',
    slot: 1,
    damage: 24,
    headMultiplier: COMBAT.headMultiplier,
    rpm: 330,
    auto: false,
    magSize: 12,
    reserveAmmo: 48,
    reloadTime: 1.45,
    switchTime: 0.3,
    // Recoil: degrees kicked on camera, recovered at `recovery` deg/s.
    recoil: { pitch: 1.05, yaw: 0.45, recovery: 9 },
    // Spread: half-angle of the shot cone, degrees.
    spread: { base: 0.4, perShot: 0.5, max: 3.0, recovery: 6.5, adsFactor: 0.55, moveFactor: 1.6 },
    range: 70,
    falloffStart: 0.55,
    falloffFactor: 0.6,
    adsFov: 62,
    fireSound: 'pistol',
  },
  rifle: {
    id: 'rifle',
    name: 'AR-14 TÜFEK',
    shortName: 'AR-14',
    slot: 2,
    damage: 26,
    headMultiplier: COMBAT.headMultiplier,
    rpm: 600,
    auto: true,
    magSize: 30,
    reserveAmmo: 90,
    reloadTime: 2.1,
    switchTime: 0.45,
    recoil: { pitch: 0.62, yaw: 0.3, recovery: 6.2 },
    spread: { base: 0.55, perShot: 0.42, max: 4.2, recovery: 5.0, adsFactor: 0.5, moveFactor: 2.0 },
    range: 110,
    falloffStart: 0.5,
    falloffFactor: 0.6,
    adsFov: 48,
    fireSound: 'rifle',
  },
  // The gap between the other two is wide: 330 rpm semi-auto with 24 damage
  // against 600 rpm automatic with 26. Between them there was nothing that wins
  // a fight at 8-15 m — the range most of this game's corridor fights happen at
  // — so the SMG is built for exactly that band and loses outside it:
  //   * 750 rpm against the rifle's 600, with 25 damage — four body shots — so
  //     its time to kill inside 15 m is 0.24 s against the rifle's 0.30 s,
  //   * a 45 m reach with falloff starting at 18 m, which drops it to three
  //     times the rifle's time to kill by 40 m: it cannot out-trade across the
  //     map the way its fire rate otherwise would,
  //   * the fastest reload (1.6 s) and the lightest switch (0.32 s), paid for
  //     with a 25-round magazine against the rifle's 30.
  //
  // The first draft used 17 damage at 820 rpm and actually *lost* to the rifle
  // at 10 m (0.366 s against 0.300 s), which the weapon test caught: a fast gun
  // that needs six hits is slower than a slow gun that needs four.
  smg: {
    id: 'smg',
    name: 'VX-9 MAKİNELİ TABANCA',
    shortName: 'VX-9',
    slot: 3,
    damage: 25,
    headMultiplier: COMBAT.headMultiplier,
    rpm: 750,
    auto: true,
    magSize: 25,
    reserveAmmo: 100,
    reloadTime: 1.6,
    switchTime: 0.32,
    recoil: { pitch: 0.48, yaw: 0.42, recovery: 7.4 },
    spread: { base: 0.7, perShot: 0.5, max: 4.6, recovery: 6.2, adsFactor: 0.55, moveFactor: 1.4 },
    range: 45,
    falloffStart: 0.4,
    falloffFactor: 0.5,
    adsFov: 58,
    fireSound: 'smg',
  },
};



// Difficulty only ever changes reaction, aim quality, decision speed and
// coordination. Vision is always LOS-limited and aim error is never zero.
export const DIFFICULTY = {
  easy: {
    id: 'easy',
    label: 'KOLAY',
    // Weak in aim and reaction, but they still hunt: a passive bot that never
    // finds anyone just stalls the round until the time limit.
    reactionTime: 0.55,
    reacquireTime: 1.4,
    aimSpeed: 2.8, // rad/s turn rate toward target
    aimError: 3.4, // degrees of persistent aim offset
    aimRamp: 1.9, // seconds to reach full accuracy after acquiring
    fireAngleTolerance: 4.5, // degrees
    burstShots: 3,
    burstPause: 0.5,
    recoilAimKick: 0.3, // degrees of climb added per shot inside a burst
    headBias: 0.22, // 0 = chest, 1 = head centre
    fov: 112,
    viewDistance: 38,
    hearingRadius: 16,
    coordination: 0.15,
    strafeChance: 0.25,
    coverUse: 0.15,
    retreatHealth: 0,
    investigateTime: 2.4,
    decisionInterval: 0.34,
    // How long a bot camps its lane before pushing deeper / hunting.
    pushAfter: 3.0,
  },
  normal: {
    id: 'normal',
    label: 'NORMAL',
    reactionTime: 0.36,
    reacquireTime: 0.85,
    aimSpeed: 4.6,
    aimError: 1.9,
    aimRamp: 1.0,
    fireAngleTolerance: 2.6,
    burstShots: 4,
    burstPause: 0.38,
    recoilAimKick: 0.2,
    headBias: 0.7,
    fov: 118,
    viewDistance: 44,
    hearingRadius: 18,
    coordination: 0.5,
    strafeChance: 0.5,
    coverUse: 0.5,
    retreatHealth: 0.25,
    investigateTime: 5,
    decisionInterval: 0.3,
    pushAfter: 3.5,
  },
  hard: {
    id: 'hard',
    label: 'ZOR',
    reactionTime: 0.2,
    reacquireTime: 0.5,
    aimSpeed: 7.0,
    aimError: 0.95,
    aimRamp: 0.55,
    fireAngleTolerance: 1.6,
    burstShots: 7,
    burstPause: 0.24,
    recoilAimKick: 0.05,
    headBias: 0.8,
    fov: 135,
    viewDistance: 60,
    hearingRadius: 24,
    coordination: 0.8,
    strafeChance: 0.7,
    coverUse: 0.8,
    retreatHealth: 0.35,
    investigateTime: 6.5,
    decisionInterval: 0.18,
    pushAfter: 3.0,
  },
};

export const DEFAULT_SETTINGS = {
  sensitivity: 1.0,
  volume: 0.55,
  quality: 'medium',
  shake: true,
  difficulty: 'normal',
  fov: 78,
  // Every shooter on the web ships these two. `invertY` is muscle memory for a
  // large minority of players.
  //
  // `adsSensitivity` is an *extra* multiplier on top of the per-weapon focal
  // length correction in `adsScaleFor()`, not the correction itself. 1.0 means
  // "aiming feels exactly like hip fire", which is what the slider promises;
  // 0.7 was the old value and now reads as "30% slower while aiming" for every
  // weapon, instead of being the only thing standing between the rifle and
  // 2.6x over-sensitivity.
  invertY: false,
  adsSensitivity: 0.7,
  // Crosshair. Every browser shooter lets players tune this, and it is not
  // cosmetic: a crosshair that disappears against a pale wall costs kills. A
  // bright green dot is the common competitive choice, so that is the default.
  crosshairColor: '#54ff9f',
  crosshairSize: 7,
  crosshairGap: 6,
  crosshairDot: true,
  // Which map to play. Kept in settings so the choice survives a reload; the
  // value is validated against the map registry when it is loaded.
  map: 'facility',
};

export const SETTINGS_LIMITS = {
  sensitivity: { min: 0.2, max: 3.0 },
  volume: { min: 0, max: 1 },
  fov: { min: 65, max: 100 },
  adsSensitivity: { min: 0.3, max: 1.5 },
  crosshairSize: { min: 3, max: 14 },
  crosshairGap: { min: 0, max: 16 },
  // Any #rrggbb. Kept as a whitelist rather than "anything goes" because this
  // value reaches a CSS property directly.
  crosshairColors: [
    '#54ff9f', '#ffffff', '#4fd1c5', '#ffd166', '#ff5d5d', '#6ea8ff',
  ],
  qualities: ['low', 'medium', 'high'],
};
