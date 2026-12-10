const http = require('http');
const path = require('path');
const express = require('express');
const WebSocket = require('ws');

const StatPipeline = require('./shared/statPipeline');
const {
  STAMINA_CONFIG,
  getShopRarityOdds,
  rollShopWithClassWeights,
  evaluateBoardStaminaProfile,
  computeBloodErosionDamage,
  computeShieldDetonationDamage
} = require('./shared/gameRules');
const {
  STAGES,
  CLASSES,
  ITEM_DEFS,
  CLASS_ITEMS_BY_RARITY,
  SHARED_ITEMS_BY_RARITY,
  getRotatedGeometry
} = require('./shared/classesAndItems');

const PORT = process.env.PORT || 3000;
const TICK_RATE = 20;
const DT = 1 / TICK_RATE;

const GRID_COLS = 14;
const GRID_ROWS = 10;
const MAX_PLAYERS = 8;
const REMOVE_LOCK_DURATION = 3.0;
const REFRESH_COST = 2;
const SHOP_SLOTS = 4;

const CLASS_IDS = Object.keys(CLASSES);

const TACTICS_DEFS = {
  overdrive: { key: 'overdrive', name: '🔥 全力猛攻', cooldown: 28, duration: 5.0 },
  fortify: { key: 'fortify', name: '🛡️ 緊急鐵壁', cooldown: 24, duration: 0 },
  breathe: { key: 'breathe', name: '⚡ 戰術調息', cooldown: 24, duration: 0 }
};

function createEmptyTeamBuffs() {
  return { might: 0, thorns: 0, fortify: 0, focus: 0, haste: 0, empower: 0, resonance: 0, revive: 0 };
}

function createEmptyBossDebuffs() {
  return { bleed: 0, vulnerable: 0, mark: 0, corrupt: 0, weaken: 0, scorch: 0 };
}

function getOccupiedCells(item) {
  const { cells } = getRotatedGeometry(item.key, item.rotation);
  return cells.map((c) => ({ x: item.x + c.x, y: item.y + c.y }));
}

function getStarCells(item) {
  const { stars } = getRotatedGeometry(item.key, item.rotation);
  return stars.map((s) => ({ x: item.x + s.x, y: item.y + s.y }));
}

function canPlace(boardItems, itemKey, x, y, rotation, ignoreItemId = null) {
  const { cells } = getRotatedGeometry(itemKey, rotation);
  const occupied = new Set();

  for (const item of boardItems) {
    if (item.id === ignoreItemId) continue;
    for (const c of getOccupiedCells(item)) {
      occupied.add(`${c.x},${c.y}`);
    }
  }

  for (const c of cells) {
    const gx = x + c.x;
    const gy = y + c.y;
    if (gx < 0 || gx >= GRID_COLS || gy < 0 || gy >= GRID_ROWS) return false;
    if (occupied.has(`${gx},${gy}`)) return false;
  }
  return true;
}

function getBossHpPercent(room) {
  if (!room || !room.boss || !room.boss.maxHp) return 100;
  return (room.boss.hp / room.boss.maxHp) * 100;
}

function rollShopForClass(classId, bossHpPercent = 100) {
  const cid = CLASSES[classId] ? classId : CLASS_IDS[0];
  return rollShopWithClassWeights({
    classId: cid,
    classBucketsByClass: CLASS_ITEMS_BY_RARITY,
    sharedBuckets: SHARED_ITEMS_BY_RARITY,
    itemDefs: ITEM_DEFS,
    slotsCount: SHOP_SLOTS,
    bossHpPercent
  }).shop;
}

function getBoardClassDiversity(room) {
  const clsSet = new Set();
  const ownerSet = new Set();
  for (const it of room.boardItems) {
    if (it.ownerClassId) clsSet.add(it.ownerClassId);
    if (it.ownerId) ownerSet.add(it.ownerId);
    const def = ITEM_DEFS[it.key];
    if (def && def.cls && def.cls !== 'shared') clsSet.add(def.cls);
  }
  return {
    distinctClasses: Math.max(1, clsSet.size),
    distinctOwners: Math.max(1, ownerSet.size),
    allyBonus: Math.max(0, clsSet.size - 1) * 0.25 + Math.max(0, ownerSet.size - 1) * 0.15
  };
}

let nextEntityId = 1;
const genId = () => `e_${nextEntityId++}`;
const rooms = new Map();

function buildBossForStage(stageNum) {
  const cfg = STAGES[stageNum] || STAGES[1];
  return {
    stage: cfg.stage,
    name: cfg.name,
    title: cfg.title,
    traitDesc: cfg.traitDesc,
    hp: cfg.hp,
    maxHp: cfg.hp,
    phase: 1,
    attackDamage: cfg.attackDamage,
    attackInterval: cfg.attackInterval,
    attackTimer: 0,
    stunTimer: 0,
    regenTimer: 0,
    drainTimer: 0,
    cleanseInterval: cfg.cleanseInterval,
    cleanseTimer: 0,
    chargeTimer: cfg.chargeInterval * 0.65,
    charging: null
  };
}

function createRoom(code) {
  const pipeline = new StatPipeline();

  // 1. 道具鄰接星號加成
  pipeline.registerProvider('adjacency', (ctx) => {
    if (!ctx.item || !ctx.item.adjMods) return [];
    return ctx.item.adjMods;
  });

  // 2. 職業被動
  pipeline.registerProvider('class_passive', (ctx) => {
    const cls = CLASSES[ctx.ownerClassId];
    if (!cls || typeof cls.passiveMods !== 'function') return [];
    return cls.passiveMods(ctx);
  });

  // 3. 團隊正面 & Boss 負面狀態自動接入數值管線
  pipeline.registerProvider('status_effects', (ctx) => {
    const r = ctx.room;
    if (!r) return [];
    const mods = [];
    const tb = r.teamBuffs;
    const bd = r.bossDebuffs;

    if (tb.might > 0) mods.push({ stat: 'damage', op: 'add', value: tb.might * 2 });
    if (tb.fortify > 0) mods.push({ stat: 'shield', op: 'add', value: tb.fortify * 2 });
    if (tb.haste > 0) mods.push({ stat: 'cooldownSpeed', op: 'pctAdd', value: tb.haste * 0.02 });
    if (tb.empower > 0 && ctx.def && (ctx.def.type === 'weapon' || ctx.def.type === 'relic')) {
      mods.push({ stat: 'damage', op: 'pctAdd', value: tb.empower * 0.04 });
    }
    if (bd.vulnerable > 0) mods.push({ stat: 'damage', op: 'pctAdd', value: bd.vulnerable * 0.025 });

    return mods;
  });

  // 4. 全隊戰術指令
  pipeline.registerProvider('team_tactics', (ctx) => {
    if (ctx.room && ctx.room.overdriveRemaining > 0) {
      return [
        { stat: 'cooldownSpeed', op: 'pctAdd', value: 0.35 },
        { stat: 'staminaCost', op: 'pctAdd', value: 0.20 }
      ];
    }
    return [];
  });

  // 5. 多武器負荷懲罰（超過 3 把主力武器時，武器體力消耗隨把數急劇上升）
  pipeline.registerProvider('weapon_overload', (ctx) => {
    if (ctx.def && ctx.def.type === 'weapon' && ctx.def.staminaCost > 0 && ctx.room && ctx.room.staminaProfile) {
      const mult = ctx.room.staminaProfile.overloadMultiplier || 1;
      if (mult > 1) {
        return [{ stat: 'staminaCost', op: 'mul', value: mult }];
      }
    }
    return [];
  });

  const room = {
    code,
    statPipeline: pipeline,
    status: 'lobby',
    selectedStage: 1,
    paused: false,
    pausedBy: '',
    players: new Map(),
    boardItems: [],
    links: [],
    gold: 36,
    goldDamageBuffer: 0,
    passiveGoldTimer: 0,
    elapsedTime: 0,
    dotTimer: 0,
    decayTimer: 0,
    overdriveRemaining: 0,
    tacticCooldowns: { overdrive: 0, fortify: 0, breathe: 0 },
    teamBuffs: createEmptyTeamBuffs(),
    bossDebuffs: createEmptyBossDebuffs(),
    team: {
      hp: 320,
      maxHp: 320,
      shield: 0,
      stamina: STAMINA_CONFIG.startStamina,
      maxStamina: STAMINA_CONFIG.baseMaxStamina,
      staminaRegen: STAMINA_CONFIG.baseRegenPerSec
    },
    staminaProfile: null,
    boss: buildBossForStage(1),
    metrics: { totalDamage: 0, totalHeal: 0, totalShield: 0, recentLog: [] },
    pendingEvents: []
  };
  refreshStaminaProfile(room);
  return room;
}

function addTeamBuff(room, id, stacks) {
  if (!id || !stacks || stacks <= 0) return;
  if (room.teamBuffs[id] === undefined) room.teamBuffs[id] = 0;
  room.teamBuffs[id] = Math.min(50, room.teamBuffs[id] + stacks);
}

function addBossDebuff(room, id, stacks) {
  if (!id || !stacks || stacks <= 0) return;
  if (room.bossDebuffs[id] === undefined) room.bossDebuffs[id] = 0;
  const cap = id === 'vulnerable' ? 50 : id === 'weaken' ? 35 : 99;
  room.bossDebuffs[id] = Math.min(cap, room.bossDebuffs[id] + stacks);
}

function cleanseBossDebuffs(room, ratio, reasonText) {
  let removedAny = false;
  for (const k of Object.keys(room.bossDebuffs)) {
    const cur = room.bossDebuffs[k];
    if (cur > 0) {
      removedAny = true;
      room.bossDebuffs[k] = Math.max(0, Math.floor(cur * (1 - ratio)));
    }
  }
  if (removedAny) {
    room.pendingEvents.push({
      type: 'toast',
      text: reasonText
    });
  }
}

function startBattle(room, stageNum = room.selectedStage) {
  const cfg = STAGES[stageNum] || STAGES[1];
  room.selectedStage = cfg.stage;
  room.status = 'playing';
  room.paused = false;
  room.pausedBy = '';
  room.boardItems = [];
  room.links = [];
  room.gold = cfg.startGold;
  room.goldDamageBuffer = 0;
  room.passiveGoldTimer = 0;
  room.elapsedTime = 0;
  room.dotTimer = 0;
  room.decayTimer = 0;
  room.overdriveRemaining = 0;
  room.tacticCooldowns = { overdrive: 0, fortify: 0, breathe: 0 };
  room.teamBuffs = createEmptyTeamBuffs();
  room.bossDebuffs = createEmptyBossDebuffs();
  room.team = {
    hp: 320,
    maxHp: 320,
    shield: 0,
    stamina: STAMINA_CONFIG.startStamina,
    maxStamina: STAMINA_CONFIG.baseMaxStamina,
    staminaRegen: STAMINA_CONFIG.baseRegenPerSec
  };
  room.boss = buildBossForStage(cfg.stage);
  refreshStaminaProfile(room);
  room.metrics = { totalDamage: 0, totalHeal: 0, totalShield: 0, recentLog: [] };
  room.pendingEvents = [
    { type: 'banner', text: `第 ${cfg.stage} 關開始！迎戰【${cfg.name}】（每 ${cfg.cleanseInterval}s 會淨化負面）` }
  ];

  const bossHpPct = getBossHpPercent(room);
  for (const p of room.players.values()) {
    p.shop = rollShopForClass(p.classId, bossHpPct);
    p.stash = [];
    p.triggerCounter = 0;
  }
}

function advanceNextStage(room) {
  const nextNum = room.boss.stage + 1;
  const cfg = STAGES[nextNum];
  if (!cfg) return;

  const prevCfg = STAGES[room.boss.stage];
  const bonus = prevCfg ? prevCfg.clearBonusGold : 30;

  room.selectedStage = nextNum;
  room.status = 'playing';
  room.paused = false;
  room.pausedBy = '';
  room.gold += bonus;
  room.elapsedTime = 0;
  room.dotTimer = 0;
  room.decayTimer = 0;
  room.overdriveRemaining = 0;
  room.tacticCooldowns = { overdrive: 0, fortify: 0, breathe: 0 };
  room.teamBuffs = createEmptyTeamBuffs();
  room.bossDebuffs = createEmptyBossDebuffs();
  room.team.hp = room.team.maxHp;
  room.team.shield = 0;
  room.team.stamina = STAMINA_CONFIG.startStamina;
  room.boss = buildBossForStage(nextNum);
  room.metrics.recentLog = [];

  for (const it of room.boardItems) {
    it.cdElapsed = 0;
    it.outOfStamina = false;
    it.pantingRemaining = 0;
  }
  refreshStaminaProfile(room);
  const bossHpPct = getBossHpPercent(room);
  for (const p of room.players.values()) {
    p.shop = rollShopForClass(p.classId, bossHpPct);
  }

  room.pendingEvents = [
    {
      type: 'banner',
      text: `🔥 進入第 ${nextNum} 關【${cfg.name}】（HP ${cfg.hp}）！全隊回滿並獲得 +${bonus}💰 賞金！`
    }
  ];
}

function dealDirectDamageToBoss(room, amount) {
  if (amount <= 0) return 0;
  room.boss.hp = Math.max(0, room.boss.hp - amount);
  room.metrics.totalDamage += amount;
  room.goldDamageBuffer += amount;
  const earned = Math.floor(room.goldDamageBuffer / 24);
  if (earned > 0) {
    room.goldDamageBuffer -= earned * 24;
    room.gold += earned;
  }

  if (room.boss.charging) {
    room.boss.charging.damageTaken += amount;
    if (room.boss.charging.damageTaken >= room.boss.charging.damageNeeded) {
      room.boss.charging = null;
      room.boss.stunTimer = 2.5;
      room.gold += 6;
      room.pendingEvents.push({
        type: 'banner',
        text: '⚡ 成功打斷 Boss 蓄力！Boss 暈眩 2.5 秒並掉落 +6 金幣！'
      });
    }
  }
  return amount;
}

function applyTeamIncomingDamage(room, rawDamage) {
  // 虛弱狀態降低 Boss 造成的傷害
  const weakenMult = Math.max(0.45, 1 - (room.bossDebuffs.weaken || 0) * 0.015);
  let incoming = Math.max(1, Math.round(rawDamage * weakenMult));
  let blocked = 0;
  if (room.team.shield > 0) {
    blocked = Math.min(room.team.shield, incoming);
    room.team.shield -= blocked;
    incoming -= blocked;
  }
  if (incoming > 0) {
    room.team.hp = Math.max(0, room.team.hp - incoming);
  }

  // 【尖刺反傷】：Boss 攻擊時全隊尖刺立即反彈無視護甲的穿刺傷害
  let thornsReflect = 0;
  if ((room.teamBuffs.thorns || 0) > 0 && room.boss.hp > 0) {
    thornsReflect = room.teamBuffs.thorns * 7;
    dealDirectDamageToBoss(room, thornsReflect);
    room.metrics.recentLog.push({ t: room.elapsedTime, dmg: thornsReflect, heal: 0, shield: 0 });
    room.pendingEvents.push({
      type: 'thorns_reflect',
      amount: thornsReflect,
      stacks: room.teamBuffs.thorns
    });
  }

  return { blocked, hpLost: incoming, thornsReflect };
}

function evaluateEffectiveStaminaCost(room, item, def) {
  if (!def || def.staminaCost <= 0) return 0;
  const ctx = { item, def, ownerClassId: item.ownerClassId, room };
  const evaluated = room.statPipeline.evaluate('staminaCost', def.staminaCost, ctx);
  const floorVal = def.staminaCost * STAMINA_CONFIG.minCostMultiplier;
  return Number(Math.max(floorVal, evaluated).toFixed(1));
}

function refreshStaminaProfile(room) {
  const preProfile = evaluateBoardStaminaProfile(room.boardItems, ITEM_DEFS);
  room.staminaProfile = preProfile;
  const fullProfile = evaluateBoardStaminaProfile(room.boardItems, ITEM_DEFS, (item, def) => {
    const ctx = { item, def, ownerClassId: item.ownerClassId, room };
    const speedMult = room.statPipeline.evaluate('cooldownSpeed', 1.0, ctx);
    const effectiveCooldown = Math.max(0.25, def.cooldown / speedMult);
    const staminaCost = evaluateEffectiveStaminaCost(room, item, def);
    const staminaGain = def.staminaGain > 0 ? room.statPipeline.evaluate('staminaGain', def.staminaGain, ctx) : 0;
    item.effectiveCooldown = effectiveCooldown;
    item.effectiveStaminaCost = staminaCost;
    return { effectiveCooldown, staminaCost, staminaGain };
  });
  room.staminaProfile = fullProfile;
  room.team.staminaRegen = fullProfile.totalRegenPerSec;
  return fullProfile;
}

function matchesStarTarget(target, nbDef) {
  if (!nbDef) return false;
  if (target === 'all') return true;
  if (target === 'shield') return nbDef.type === 'armor';
  return nbDef.type === target;
}

function computeAdjacency(room) {
  const cellToItem = new Map();
  for (const item of room.boardItems) {
    for (const c of getOccupiedCells(item)) {
      cellToItem.set(`${c.x},${c.y}`, item);
    }
    item.adjMods = [];
    item.adjSummary = { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0, staminaReducePct: 0 };
  }

  const links = [];
  const applyEffect = (targetItem, stat, val, staminaReduce = 0) => {
    if (stat === 'haste' && val > 0) {
      targetItem.adjMods.push({ stat: 'cooldownSpeed', op: 'pctAdd', value: val });
      targetItem.adjSummary.hastePct += Math.round(val * 100);
    } else if (stat === 'damage' && val > 0) {
      targetItem.adjMods.push({ stat: 'damage', op: 'add', value: val });
      targetItem.adjSummary.bonusDamage += val;
    } else if (stat === 'shield' && val > 0) {
      targetItem.adjMods.push({ stat: 'shield', op: 'add', value: val });
      targetItem.adjSummary.bonusShield += val;
    } else if (stat === 'allPower' && val > 0) {
      targetItem.adjMods.push({ stat: 'damage', op: 'add', value: val });
      targetItem.adjMods.push({ stat: 'shield', op: 'add', value: val });
      targetItem.adjMods.push({ stat: 'heal', op: 'add', value: val });
      targetItem.adjSummary.bonusDamage += val;
      targetItem.adjSummary.bonusShield += val;
      targetItem.adjSummary.bonusHeal += val;
    }
    if (staminaReduce > 0) {
      targetItem.adjMods.push({ stat: 'staminaCost', op: 'pctAdd', value: -staminaReduce });
      targetItem.adjSummary.staminaReducePct += Math.round(staminaReduce * 100);
    }
  };

  for (const item of room.boardItems) {
    const def = ITEM_DEFS[item.key];
    if (!def || !def.star) continue;

    const matchedNeighbors = new Set();
    for (const sc of getStarCells(item)) {
      const nb = cellToItem.get(`${sc.x},${sc.y}`);
      if (!nb || nb.id === item.id) continue;
      const nbDef = ITEM_DEFS[nb.key];
      if (matchesStarTarget(def.star.target, nbDef)) {
        matchedNeighbors.add(nb);
      }
    }

    for (const nb of matchedNeighbors) {
      const linkKind = def.star.staminaReduce > 0 && (!def.star.value || def.star.stat === 'staminaReduce')
        ? 'stamina'
        : def.star.staminaReduce > 0
          ? 'stamina'
          : def.star.stat;
      if (def.star.mode === 'self') {
        applyEffect(item, def.star.stat, def.star.value, def.star.staminaReduce || 0);
        links.push({ fromId: nb.id, toId: item.id, kind: linkKind });
      } else {
        applyEffect(nb, def.star.stat, def.star.value, def.star.staminaReduce || 0);
        links.push({ fromId: item.id, toId: nb.id, kind: linkKind });
      }
    }
  }

  room.links = links;
  refreshStaminaProfile(room);
}

/**
 * 查詢場上最高的【血蝕反應】轉化倍率（若場上有【回生】+【腐化】基礎即可觸發 50%，裝備血蝕連攜道具最高可達 80%）
 */
function getActiveBloodErosionRatio(room) {
  let maxRatio = 0.50;
  let hasCoopCatalyst = false;
  for (const it of room.boardItems) {
    const def = ITEM_DEFS[it.key];
    if (def && def.coopSynergy && def.coopSynergy.trigger === 'revive_and_corrupt') {
      hasCoopCatalyst = true;
      maxRatio = Math.max(maxRatio, def.coopSynergy.convertRatio || 0.50);
    }
  }
  return { ratio: maxRatio, hasCoopCatalyst };
}

/**
 * 執行道具的【團隊連攜】效果並回傳額外傷害/治療/護盾/體力與特效事件
 */
function resolveCoopSynergy(room, item, def, currentHeal) {
  const coop = def.coopSynergy;
  if (!coop) return { dmg: 0, heal: 0, shield: 0, stamGain: 0 };

  const div = getBoardClassDiversity(room);
  const tb = room.teamBuffs;
  const bd = room.bossDebuffs;
  let bonusDmg = 0;
  let bonusHeal = 0;
  let bonusShield = 0;
  let bonusStam = 0;
  let theme = 'crimson_violet';
  let fired = false;

  if (coop.trigger === 'revive_and_corrupt') {
    const reviveHealBase = Math.max(currentHeal, (tb.revive || 0) * 4 + 12);
    if ((tb.revive || 0) > 0 && (bd.corrupt || 0) > 0) {
      bonusDmg = computeBloodErosionDamage(reviveHealBase, bd.corrupt, coop.convertRatio || 0.5, div.allyBonus);
      if (coop.bonusCorrupt) addBossDebuff(room, 'corrupt', coop.bonusCorrupt);
      theme = 'blood_erosion';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'shield_and_thorns') {
    if (room.team.shield > 0 && (tb.thorns || 0) > 0) {
      const refShield = Math.min(room.team.shield, 60);
      bonusDmg = computeShieldDetonationDamage(refShield, tb.thorns, coop.shieldMult || 1.25, coop.thornsMult || 10, div.allyBonus);
      bonusShield = 10;
      theme = 'holy_nova';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'shield_detonate_team') {
    const consumed = Math.floor(room.team.shield * (coop.consumeRatio || 0.5));
    if (consumed >= 8 || (tb.thorns || 0) >= 3) {
      room.team.shield = Math.max(0, room.team.shield - consumed);
      bonusDmg = computeShieldDetonationDamage(consumed, tb.thorns, coop.shieldMult || 1.85, coop.thornsMult || 12, div.allyBonus);
      addTeamBuff(room, 'revive', 3);
      theme = 'holy_nova';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'thorns_and_revive') {
    if ((tb.thorns || 0) > 0) {
      bonusDmg = Math.round(((tb.thorns || 0) * (coop.thornsMult || 16)) * (1 + div.allyBonus));
      bonusShield = (coop.bonusShieldPerAlly || 14) * div.distinctClasses;
      bonusHeal = Math.round(bonusDmg * 0.15);
      theme = 'holy_nova';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'ally_crit_or_bleed') {
    if ((bd.bleed || 0) >= 4) {
      bonusDmg = Math.round(bd.bleed * (coop.dmgPerBleed || 12) * (1 + div.allyBonus));
      bonusHeal = Math.round(bonusDmg * (coop.healRatio || 0.25));
      theme = 'blood_slash';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'bleed_and_vulnerable') {
    if ((bd.bleed || 0) > 0 && (bd.vulnerable || 0) > 0) {
      bonusDmg = Math.round((bd.bleed + bd.vulnerable) * (coop.dmgPerStack || 16) * (1 + div.allyBonus));
      if (coop.teamHaste) addTeamBuff(room, 'haste', coop.teamHaste);
      theme = 'blood_slash';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'blood_erosion_or_bleed') {
    const stacks = (bd.bleed || 0) + (bd.corrupt || 0);
    if (stacks >= 3) {
      bonusDmg = Math.round(stacks * (coop.dmgPerBleed || 18) * (1 + div.allyBonus));
      bonusHeal = Math.round(bonusDmg * (coop.convertHealRatio || 0.35));
      theme = 'blood_erosion';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'mark_and_focus') {
    if ((bd.mark || 0) > 0) {
      bonusDmg = Math.round(bd.mark * (coop.dmgPerMark || 14) * (1 + div.allyBonus));
      bonusStam = coop.teamStamGain || 14;
      theme = 'star_volley';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'mark_and_ally') {
    if ((bd.mark || 0) > 0) {
      bonusDmg = Math.round(bd.mark * (coop.dmgPerMark || 18) * (1 + div.allyBonus));
      if (coop.teamFocus) addTeamBuff(room, 'focus', coop.teamFocus);
      theme = 'star_volley';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'haste_and_focus') {
    const stacks = (tb.haste || 0) + (tb.focus || 0);
    if (stacks >= 3) {
      bonusDmg = Math.round(stacks * (coop.dmgPerBuff || 14) * (1 + div.allyBonus));
      bonusStam = coop.teamStamGain || 22;
      theme = 'star_volley';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'empower_and_resonance') {
    const stacks = (tb.empower || 0) + (tb.resonance || 0);
    if (stacks >= 2) {
      bonusDmg = Math.round(stacks * (coop.dmgPerEmpower || 14) * (1 + div.allyBonus));
      bonusStam = coop.teamStamGain || 15;
      theme = 'arcane_overload';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'resonance_and_scorch') {
    const stacks = (tb.resonance || 0) + (bd.scorch || 0);
    if (stacks >= 3) {
      bonusDmg = Math.round(stacks * (coop.dmgPerStack || 18) * (1 + div.allyBonus));
      if (coop.teamEmpower) addTeamBuff(room, 'empower', coop.teamEmpower);
      theme = 'arcane_overload';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'multi_debuff_arcane') {
    const uniqueDebuffs = Object.values(bd).filter((v) => v > 0).length;
    if (uniqueDebuffs >= 2) {
      bonusDmg = Math.round(uniqueDebuffs * (coop.dmgPerUniqueStatus || 48) * (1 + div.allyBonus));
      bonusStam = coop.teamStamGain || 24;
      theme = 'arcane_overload';
      fired = bonusDmg > 0;
    }
  } else if (coop.trigger === 'multi_class_ally') {
    bonusDmg = Math.round(div.distinctClasses * (coop.dmgPerClass || 36) * (1 + div.allyBonus * 0.5));
    bonusShield = div.distinctClasses * (coop.teamShieldPerClass || 10);
    theme = 'holy_nova';
    fired = bonusDmg > 0;
  } else if (coop.trigger === 'team_synergy_nexus') {
    const uniqueBuffs = Object.values(tb).filter((v) => v > 0).length;
    if (uniqueBuffs >= 2) {
      bonusDmg = Math.round(uniqueBuffs * (coop.dmgPerBuffType || 42) * (1 + div.allyBonus));
      bonusHeal = Math.round(bonusDmg * (coop.teamHealRatio || 0.25));
      theme = 'arcane_overload';
      fired = bonusDmg > 0;
    }
  }

  if (fired) {
    room.pendingEvents.push({
      type: 'coop_reaction',
      itemId: item.id,
      reactionId: coop.id,
      title: `✨ [團隊連攜] ${coop.label}`,
      amount: bonusDmg,
      heal: bonusHeal,
      shield: bonusShield,
      stamGain: bonusStam,
      theme
    });
  }

  return { dmg: bonusDmg, heal: bonusHeal, shield: bonusShield, stamGain: bonusStam };
}

function getLiveMetrics(room) {
  const cutoff = room.elapsedTime - 5.0;
  while (room.metrics.recentLog.length > 0 && room.metrics.recentLog[0].t < cutoff) {
    room.metrics.recentLog.shift();
  }
  const windowSec = Math.max(1.0, Math.min(5.0, room.elapsedTime));
  let dmg = 0, heal = 0, shield = 0;
  for (const entry of room.metrics.recentLog) {
    dmg += entry.dmg;
    heal += entry.heal;
    shield += entry.shield;
  }
  return {
    dps: Number((dmg / windowSec).toFixed(1)),
    hps: Number((heal / windowSec).toFixed(1)),
    sps: Number((shield / windowSec).toFixed(1)),
    totalDamage: Math.round(room.metrics.totalDamage),
    totalHeal: Math.round(room.metrics.totalHeal),
    totalShield: Math.round(room.metrics.totalShield)
  };
}

function tickRoom(room) {
  if (room.players.size === 0) return;

  if (room.status === 'playing' && !room.paused) {
    const stageCfg = STAGES[room.boss.stage] || STAGES[1];
    room.elapsedTime += DT;

    // 1. 被動金幣與戰術指令冷卻
    room.passiveGoldTimer += DT;
    if (room.passiveGoldTimer >= 1.0) {
      room.passiveGoldTimer -= 1.0;
      room.gold += 1;
    }
    if (room.overdriveRemaining > 0) {
      room.overdriveRemaining = Math.max(0, room.overdriveRemaining - DT);
    }
    for (const k of Object.keys(room.tacticCooldowns)) {
      if (room.tacticCooldowns[k] > 0) {
        room.tacticCooldowns[k] = Math.max(0, room.tacticCooldowns[k] - DT);
      }
    }

    // 2. 每 1.0 秒結算 Boss 持續傷害（流血、腐化、熾灼）與全隊【回生】+【血蝕反應】
    room.dotTimer += DT;
    if (room.dotTimer >= 1.0) {
      room.dotTimer -= 1.0;
      const bd = room.bossDebuffs;
      const dotDmg = (bd.bleed || 0) * 4 + (bd.corrupt || 0) * 4 + (bd.scorch || 0) * 4;
      if (dotDmg > 0) {
        dealDirectDamageToBoss(room, dotDmg);
        room.metrics.recentLog.push({ t: room.elapsedTime, dmg: dotDmg, heal: 0, shield: 0 });
        room.pendingEvents.push({ type: 'dot_tick', amount: dotDmg });
      }

      // 每秒【回生】治療結算；若 Boss 同時帶有【腐化】，將 50%~80% 回復量轉化為強大【血蝕反應】！
      if ((room.teamBuffs.revive || 0) > 0) {
        const reviveHeal = room.teamBuffs.revive * 3;
        room.team.hp = Math.min(room.team.maxHp, room.team.hp + reviveHeal);
        room.metrics.totalHeal += reviveHeal;
        room.metrics.recentLog.push({ t: room.elapsedTime, dmg: 0, heal: reviveHeal, shield: 0 });
        room.pendingEvents.push({ type: 'revive_tick', amount: reviveHeal });

        if ((bd.corrupt || 0) > 0) {
          const div = getBoardClassDiversity(room);
          const { ratio } = getActiveBloodErosionRatio(room);
          const erosionDmg = computeBloodErosionDamage(reviveHeal, bd.corrupt, ratio, div.allyBonus);
          if (erosionDmg > 0) {
            dealDirectDamageToBoss(room, erosionDmg);
            room.metrics.recentLog.push({ t: room.elapsedTime, dmg: erosionDmg, heal: 0, shield: 0 });
            room.pendingEvents.push({
              type: 'coop_reaction',
              reactionId: 'blood_erosion_tick',
              title: `🩸 血蝕反應（回生×腐化 ${Math.round(ratio * 100)}%）`,
              amount: erosionDmg,
              heal: 0,
              shield: 0,
              stamGain: 0,
              theme: 'blood_erosion'
            });
          }
        }
      }
    }

    // 3. 每 2.0 秒所有正負面狀態自然衰減 1 層
    room.decayTimer += DT;
    if (room.decayTimer >= 2.0) {
      room.decayTimer -= 2.0;

      for (const k of Object.keys(room.teamBuffs)) {
        if (room.teamBuffs[k] > 0) room.teamBuffs[k] -= 1;
      }
      for (const k of Object.keys(room.bossDebuffs)) {
        if (room.bossDebuffs[k] > 0) room.bossDebuffs[k] -= 1;
      }
    }

    // 4. Boss 週期性「覇體淨化」清除自身負面狀態
    room.boss.cleanseTimer += DT;
    if (room.boss.cleanseTimer >= room.boss.cleanseInterval) {
      room.boss.cleanseTimer -= room.boss.cleanseInterval;
      cleanseBossDebuffs(
        room,
        stageCfg.cleanseRatio,
        `✨ ${room.boss.name} 發動「覇體淨化」！清除了 ${Math.round(stageCfg.cleanseRatio * 100)}% 負面狀態層數！`
      );
    }

    // 5. Boss 階段成長（階段提升時也會淨化 40% 負面）
    const newPhase = Math.floor(room.elapsedTime / stageCfg.phaseInterval) + 1;
    if (newPhase > room.boss.phase) {
      room.boss.phase = newPhase;
      room.boss.attackDamage = stageCfg.attackDamage + (newPhase - 1) * stageCfg.phaseAtkStep;
      room.boss.attackInterval = Math.max(1.3, Number((stageCfg.attackInterval - (newPhase - 1) * 0.28).toFixed(2)));
      cleanseBossDebuffs(room, 0.4, `⚠️ ${room.boss.name} 進入第 ${newPhase} 階段並淨化了 40% 負面！`);
      room.pendingEvents.push({
        type: 'phase',
        text: `⚠️ ${room.boss.name} 進入第 ${newPhase} 階段！攻擊力提升至 ${room.boss.attackDamage}！`
      });
    }

    // 6. Boss 專屬環境光環（腐化會使 Boss 再生減半）
    if (stageCfg.regenPer3s > 0 && room.boss.hp < room.boss.maxHp) {
      room.boss.regenTimer += DT;
      if (room.boss.regenTimer >= 3.0) {
        room.boss.regenTimer -= 3.0;
        const regenAmt = (room.bossDebuffs.corrupt || 0) > 0
          ? Math.floor(stageCfg.regenPer3s * 0.5)
          : stageCfg.regenPer3s;
        room.boss.hp = Math.min(room.boss.maxHp, room.boss.hp + regenAmt);
        room.pendingEvents.push({ type: 'boss_regen', amount: regenAmt });
      }
    }
    if (stageCfg.staminaDrainInterval > 0) {
      room.boss.drainTimer += DT;
      if (room.boss.drainTimer >= stageCfg.staminaDrainInterval) {
        room.boss.drainTimer -= stageCfg.staminaDrainInterval;
        room.team.stamina = Math.max(0, room.team.stamina - stageCfg.staminaDrainAmount);
        room.pendingEvents.push({
          type: 'toast',
          text: `⚡ ${room.boss.name} 釋放威壓！全隊體力流失 ${stageCfg.staminaDrainAmount} 點！`
        });
      }
    }

    // 7. 更新體力負荷概況並恢復體力（含輔助回體光環）
    refreshStaminaProfile(room);
    room.team.stamina = Math.min(
      room.team.maxStamina,
      room.team.stamina + room.team.staminaRegen * DT
    );

    // 8. 道具冷卻、嚴格體力消耗、喘氣空窗與團隊連攜結算
    for (const item of room.boardItems) {
      if (item.removeLockRemaining > 0) {
        item.removeLockRemaining = Math.max(0, item.removeLockRemaining - DT);
      }

      const def = ITEM_DEFS[item.key];
      if (!def || def.cooldown <= 0) {
        item.outOfStamina = false;
        item.pantingRemaining = 0;
        continue;
      }

      const ctx = { item, def, ownerClassId: item.ownerClassId, room };
      const speedMult = room.statPipeline.evaluate('cooldownSpeed', 1.0, ctx);
      const effectiveCd = Math.max(0.25, def.cooldown / speedMult);
      item.effectiveCooldown = effectiveCd;
      const stamCost = evaluateEffectiveStaminaCost(room, item, def);
      item.effectiveStaminaCost = stamCost;

      if (item.pantingRemaining > 0) {
        item.pantingRemaining = Math.max(0, item.pantingRemaining - DT);
        item.outOfStamina = true;
        continue;
      }

      item.cdElapsed = Math.min(effectiveCd, item.cdElapsed + DT);

      if (item.cdElapsed >= effectiveCd) {
        if (stamCost > 0 && room.team.stamina < stamCost) {
          item.outOfStamina = true;
          item.pantingRemaining = STAMINA_CONFIG.pantingDuration;
          room.pendingEvents.push({
            type: 'stamina_exhausted',
            itemId: item.id,
            needed: stamCost,
            current: Number(room.team.stamina.toFixed(1))
          });
          continue;
        }

        const teamStaminaBefore = room.team.stamina;
        room.team.stamina = Math.max(0, room.team.stamina - stamCost);
        item.cdElapsed = 0;
        item.outOfStamina = false;
        item.pantingRemaining = 0;

        let baseDmg = def.damage > 0 ? room.statPipeline.evaluate('damage', def.damage, ctx) : 0;
        let shd = def.shield > 0 ? Math.round(room.statPipeline.evaluate('shield', def.shield, ctx)) : 0;
        let heal = def.heal > 0 ? Math.round(room.statPipeline.evaluate('heal', def.heal, ctx)) : 0;
        let stamGain = def.staminaGain > 0 ? Math.round(room.statPipeline.evaluate('staminaGain', def.staminaGain, ctx)) : 0;

        // 魔導器受【魔力共鳴】加成（每層 +3 奧術傷害）
        if (def.type === 'relic' && (room.teamBuffs.resonance || 0) > 0 && baseDmg > 0) {
          baseDmg += room.teamBuffs.resonance * 3;
        }

        // 施加道具內建正負面狀態
        if (def.addBuff) addTeamBuff(room, def.addBuff.id, def.addBuff.stacks);
        if (def.addBuff2) addTeamBuff(room, def.addBuff2.id, def.addBuff2.stacks);
        if (def.addDebuff) addBossDebuff(room, def.addDebuff.id, def.addDebuff.stacks);
        if (def.addDebuff2) addBossDebuff(room, def.addDebuff2.id, def.addDebuff2.stacks);

        // 處理道具專屬連動（共鳴增幅 / 引爆消耗 / 護盾引爆 / 條件追加）
        let comboBurstDmg = 0;
        let isComboStrike = false;
        if (def.combo) {
          const c = def.combo;
          if (c.scaleDmgByDebuff) {
            const st = room.bossDebuffs[c.scaleDmgByDebuff.id] || 0;
            baseDmg += st * c.scaleDmgByDebuff.perStack;
          }
          if (c.scaleDmgByBuff) {
            const st = room.teamBuffs[c.scaleDmgByBuff.id] || 0;
            baseDmg += st * c.scaleDmgByBuff.perStack;
          }
          if (c.consumeDebuff) {
            const cur = room.bossDebuffs[c.consumeDebuff.id] || 0;
            const used = Math.min(c.consumeDebuff.max, cur);
            if (used > 0) {
              room.bossDebuffs[c.consumeDebuff.id] = cur - used;
              comboBurstDmg += used * (c.consumeDebuff.dmgPerStack || 0);
            }
          }
          if (c.consumeBuff) {
            const cur = room.teamBuffs[c.consumeBuff.id] || 0;
            const used = Math.min(c.consumeBuff.max, cur);
            if (used > 0) {
              room.teamBuffs[c.consumeBuff.id] = cur - used;
              comboBurstDmg += used * (c.consumeBuff.dmgPerStack || 0);
            }
          }
          if (c.shieldDetonate && room.team.shield >= (c.shieldDetonate.minShield || 10)) {
            const consumed = Math.floor(room.team.shield * (c.shieldDetonate.consumeRatio || 0.35));
            if (consumed > 0) {
              room.team.shield = Math.max(0, room.team.shield - consumed);
              comboBurstDmg += computeShieldDetonationDamage(
                consumed,
                room.teamBuffs.thorns || 0,
                c.shieldDetonate.shieldMult || 1.35,
                c.shieldDetonate.thornsMult || 4,
                0
              );
            }
          }
          if (c.ifDebuffAtLeast) {
            const cond = c.ifDebuffAtLeast;
            if ((room.bossDebuffs[cond.id] || 0) >= cond.stacks) {
              if (cond.bonusDmg) baseDmg += cond.bonusDmg;
              if (cond.bonusHeal) heal += cond.bonusHeal;
              if (cond.bonusShield) shd += cond.bonusShield;
              if (cond.addBuff) addTeamBuff(room, cond.addBuff.id, cond.addBuff.stacks);
              if (cond.addDebuff) addBossDebuff(room, cond.addDebuff.id, cond.addDebuff.stacks);
            }
          }
          if (c.ifBuffAtLeast) {
            const cond = c.ifBuffAtLeast;
            if ((room.teamBuffs[cond.id] || 0) >= cond.stacks) {
              if (cond.bonusDmg) baseDmg += cond.bonusDmg;
              if (cond.bonusHeal) heal += cond.bonusHeal;
              if (cond.bonusShield) shd += cond.bonusShield;
              if (cond.addBuff) addTeamBuff(room, cond.addBuff.id, cond.addBuff.stacks);
              if (cond.addDebuff) addBossDebuff(room, cond.addDebuff.id, cond.addDebuff.stacks);
            }
          }
        }

        // 先結算【護盾 / 治療 / 體力】讓團隊連攜可即時取用最新數值
        if (shd > 0) {
          room.team.shield += shd;
          room.metrics.totalShield += shd;
        }

        // 暴擊與【暴擊連擊】判定（每層專注 +3% 暴擊率，暴擊 1.65 倍）
        let isCrit = false;
        let totalRawDmg = Math.round(baseDmg) + comboBurstDmg;
        if (totalRawDmg > 0) {
          const critChance = Math.min(0.85, (room.teamBuffs.focus || 0) * 0.03);
          if (critChance > 0 && Math.random() < critChance) {
            isCrit = true;
            totalRawDmg = Math.round(totalRawDmg * 1.65);
            if (def.combo && def.combo.critDoubleStrike) {
              isComboStrike = true;
              const cs = def.combo.critDoubleStrike;
              totalRawDmg += Math.round(totalRawDmg * (cs.ratio || 0.75));
              if (cs.addBuff) addTeamBuff(room, cs.addBuff.id, cs.addBuff.stacks);
              if (cs.addDebuff) addBossDebuff(room, cs.addDebuff.id, cs.addDebuff.stacks);
            }
          }
        }

        // 【獵印】穿透追擊傷害（Boss 每次受擊額外承受 獵印層數 × 2）
        const markBonus = totalRawDmg > 0 ? (room.bossDebuffs.mark || 0) * 2 : 0;
        let dmg = totalRawDmg > 0 ? Math.max(1, totalRawDmg - stageCfg.armorFlat) + markBonus : 0;

        // 【團隊連攜】效果結算
        if (def.coopSynergy) {
          const coopRes = resolveCoopSynergy(room, item, def, heal);
          if (coopRes.dmg > 0) {
            dmg += coopRes.dmg;
            comboBurstDmg += coopRes.dmg;
          }
          if (coopRes.heal > 0) heal += coopRes.heal;
          if (coopRes.shield > 0) {
            shd += coopRes.shield;
            room.team.shield += coopRes.shield;
            room.metrics.totalShield += coopRes.shield;
          }
          if (coopRes.stamGain > 0) stamGain += coopRes.stamGain;
        }

        // 職業被動觸發
        const ownerPlayer = room.players.get(item.ownerId);
        const clsDef = CLASSES[item.ownerClassId];
        if (clsDef && typeof clsDef.onTrigger === 'function') {
          const bonus = clsDef.onTrigger({
            dmg,
            shield: shd,
            heal,
            stamGain,
            teamStaminaBefore,
            ownerPlayer,
            item,
            def
          });
          if (bonus) {
            heal += bonus.heal || 0;
            if (bonus.shield > 0) {
              shd += bonus.shield;
              room.team.shield += bonus.shield;
              room.metrics.totalShield += bonus.shield;
            }
            stamGain += bonus.stamGain || 0;
            if (bonus.addBuff) addTeamBuff(room, bonus.addBuff.id, bonus.addBuff.stacks);
            if (bonus.addBuff2) addTeamBuff(room, bonus.addBuff2.id, bonus.addBuff2.stacks);
            if (bonus.addDebuff) addBossDebuff(room, bonus.addDebuff.id, bonus.addDebuff.stacks);
          }
        }

        if (dmg > 0) dealDirectDamageToBoss(room, dmg);
        if (heal > 0) {
          room.team.hp = Math.min(room.team.maxHp, room.team.hp + heal);
          room.metrics.totalHeal += heal;
        }
        if (stamGain > 0) {
          room.team.stamina = Math.min(room.team.maxStamina, room.team.stamina + stamGain);
        }

        room.metrics.recentLog.push({ t: room.elapsedTime, dmg, heal, shield: shd });
        room.pendingEvents.push({
          type: 'trigger',
          itemId: item.id,
          dmg,
          shield: shd,
          heal,
          stamGain,
          isCrit,
          isComboStrike,
          isBurst: comboBurstDmg > 0
        });

        if (room.boss.hp <= 0) {
          room.status = 'victory';
          const isFinal = room.boss.stage >= 4;
          room.pendingEvents.push({
            type: 'banner',
            text: isFinal
              ? '🏆 傳說達成！全隊制霸第 4 關【星穹終焉龍皇】！'
              : `🎉 擊敗第 ${room.boss.stage} 關【${room.boss.name}】！可點擊「挑戰下一關」繼續！`
          });
          break;
        }
      }
    }

    // 9. 檢查是否因 DoT / 反傷 / 血蝕擊殺 Boss
    if (room.status === 'playing' && room.boss.hp <= 0) {
      room.status = 'victory';
      const isFinal = room.boss.stage >= 4;
      room.pendingEvents.push({
        type: 'banner',
        text: isFinal
          ? '🏆 傳說達成！全隊制霸第 4 關【星穹終焉龍皇】！'
          : `🎉 擊敗第 ${room.boss.stage} 關【${room.boss.name}】！可點擊「挑戰下一關」繼續！`
      });
    }

    // 10. Boss 攻擊與蓄力（嚴禁任何破壞/打亂棋盤的技能）
    if (room.status === 'playing') {
      if (room.boss.stunTimer > 0) {
        room.boss.stunTimer = Math.max(0, room.boss.stunTimer - DT);
      } else {
        if (!room.boss.charging) {
          room.boss.chargeTimer -= DT;
          if (room.boss.chargeTimer <= 0) {
            room.boss.chargeTimer = stageCfg.chargeInterval;
            const needed = stageCfg.chargeBaseNeeded + (room.boss.phase - 1) * stageCfg.chargePhaseStep;
            const bigDmg = stageCfg.chargeBigDamage + (room.boss.phase - 1) * 25;
            room.boss.charging = {
              remaining: stageCfg.chargeDuration,
              maxTime: stageCfg.chargeDuration,
              damageNeeded: needed,
              damageTaken: 0,
              bigDamage: bigDmg
            };
            room.pendingEvents.push({
              type: 'toast',
              text: `⚠️ ${room.boss.name} 蓄力毀滅技！${stageCfg.chargeDuration} 秒內打出 ${needed} 傷害打斷！`
            });
          }
        } else {
          room.boss.charging.remaining -= DT;
          if (room.boss.charging.remaining <= 0) {
            const bigDmg = room.boss.charging.bigDamage;
            room.boss.charging = null;
            const res = applyTeamIncomingDamage(room, bigDmg);
            room.pendingEvents.push({
              type: 'boss_attack',
              label: `${room.boss.name} 毀滅重擊`,
              isHeavy: true,
              rawDamage: bigDmg,
              blocked: res.blocked,
              hpLost: res.hpLost,
              thornsReflect: res.thornsReflect
            });
          }
        }

        room.boss.attackTimer += DT;
        if (room.boss.attackTimer >= room.boss.attackInterval) {
          room.boss.attackTimer -= room.boss.attackInterval;
          const res = applyTeamIncomingDamage(room, room.boss.attackDamage);
          room.pendingEvents.push({
            type: 'boss_attack',
            label: `${room.boss.name} 猛擊`,
            isHeavy: false,
            rawDamage: room.boss.attackDamage,
            blocked: res.blocked,
            hpLost: res.hpLost,
            thornsReflect: res.thornsReflect
          });
        }

        if (room.boss.hp <= 0) {
          room.status = 'victory';
          const isFinal = room.boss.stage >= 4;
          room.pendingEvents.push({
            type: 'banner',
            text: isFinal
              ? '🏆 傳說達成！全隊制霸第 4 關【星穹終焉龍皇】！'
              : `🎉 擊敗第 ${room.boss.stage} 關【${room.boss.name}】！可點擊「挑戰下一關」繼續！`
          });
        } else if (room.team.hp <= 0) {
          room.status = 'defeat';
          room.pendingEvents.push({ type: 'banner', text: '💀 全隊陣亡！可點擊「重開本關」或「返回大廳」。' });
        }
      }
    }
  }

  const stageCfg = STAGES[room.boss.stage] || STAGES[1];
  const staminaProfile = refreshStaminaProfile(room);
  const shopOdds = getShopRarityOdds(getBossHpPercent(room));
  const sharedState = {
    code: room.code,
    status: room.status,
    selectedStage: room.selectedStage,
    paused: room.paused,
    pausedBy: room.pausedBy,
    elapsedTime: Number(room.elapsedTime.toFixed(1)),
    gold: room.gold,
    shopOdds,
    staminaProfile,
    metrics: getLiveMetrics(room),
    teamBuffs: { ...room.teamBuffs },
    bossDebuffs: { ...room.bossDebuffs },
    overdriveRemaining: Number(room.overdriveRemaining.toFixed(1)),
    tacticCooldowns: {
      overdrive: Number(room.tacticCooldowns.overdrive.toFixed(1)),
      fortify: Number(room.tacticCooldowns.fortify.toFixed(1)),
      breathe: Number(room.tacticCooldowns.breathe.toFixed(1))
    },
    team: {
      hp: Math.round(room.team.hp),
      maxHp: room.team.maxHp,
      shield: Math.round(room.team.shield),
      stamina: Number(room.team.stamina.toFixed(1)),
      maxStamina: room.team.maxStamina,
      staminaRegen: staminaProfile.totalRegenPerSec
    },
    boss: {
      stage: room.boss.stage,
      name: room.boss.name,
      title: room.boss.title,
      traitDesc: room.boss.traitDesc,
      hp: Math.round(room.boss.hp),
      maxHp: room.boss.maxHp,
      phase: room.boss.phase,
      attackDamage: room.boss.attackDamage,
      attackInterval: room.boss.attackInterval,
      attackTimer: Number(room.boss.attackTimer.toFixed(2)),
      nextPhaseIn: Number((stageCfg.phaseInterval - (room.elapsedTime % stageCfg.phaseInterval)).toFixed(1)),
      cleanseIn: Number(Math.max(0, room.boss.cleanseInterval - room.boss.cleanseTimer).toFixed(1)),
      cleanseInterval: room.boss.cleanseInterval,
      stunTimer: Number(room.boss.stunTimer.toFixed(1)),
      charging: room.boss.charging
        ? {
            remaining: Number(room.boss.charging.remaining.toFixed(1)),
            maxTime: room.boss.charging.maxTime,
            damageNeeded: room.boss.charging.damageNeeded,
            damageTaken: room.boss.charging.damageTaken
          }
        : null
    },
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      classId: p.classId
    })),
    boardItems: room.boardItems.map((it) => ({
      id: it.id,
      key: it.key,
      x: it.x,
      y: it.y,
      rotation: it.rotation,
      ownerName: it.ownerName,
      ownerClassId: it.ownerClassId,
      removeLockRemaining: Number(it.removeLockRemaining.toFixed(2)),
      cdElapsed: Number(it.cdElapsed.toFixed(2)),
      effectiveCooldown: Number((it.effectiveCooldown || ITEM_DEFS[it.key].cooldown).toFixed(2)),
      effectiveStaminaCost: Number((it.effectiveStaminaCost !== undefined ? it.effectiveStaminaCost : ITEM_DEFS[it.key].staminaCost).toFixed(1)),
      outOfStamina: Boolean(it.outOfStamina),
      pantingRemaining: Number((it.pantingRemaining || 0).toFixed(2)),
      adjSummary: it.adjSummary || { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0, staminaReducePct: 0 }
    })),
    links: room.links,
    events: room.pendingEvents
  };

  for (const player of room.players.values()) {
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(
        JSON.stringify({
          type: 'state',
          state: sharedState,
          me: {
            id: player.id,
            name: player.name,
            classId: player.classId,
            shop: player.shop,
            stash: player.stash
          }
        })
      );
    }
  }

  room.pendingEvents = [];
}

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.use('/shared', express.static(path.join(__dirname, 'shared')));
app.use('/src/assets', express.static(path.join(__dirname, 'src', 'assets')));
app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size }));

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
  let currentRoom = null;
  let currentPlayer = null;

  const sendError = (message) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'error', message }));
    }
  };

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'join') {
      const nickname = String(msg.name || '').trim().slice(0, 16) || 'User';
      const roomCode = String(msg.room || '').trim().toUpperCase().slice(0, 12) || 'TEST01';

      if (!rooms.has(roomCode)) rooms.set(roomCode, createRoom(roomCode));
      const room = rooms.get(roomCode);

      if (room.players.size >= MAX_PLAYERS) {
        sendError('房間人數已滿（上限 8 人）');
        return;
      }

      const defaultClass = CLASS_IDS[room.players.size % CLASS_IDS.length];
      const player = {
        id: genId(),
        name: nickname,
        classId: defaultClass,
        ws,
        shop: rollShopForClass(defaultClass, getBossHpPercent(room)),
        stash: [],
        triggerCounter: 0
      };

      room.players.set(player.id, player);
      currentRoom = room;
      currentPlayer = player;

      ws.send(
        JSON.stringify({
          type: 'joined',
          playerId: player.id,
          roomCode: room.code,
          grid: { cols: GRID_COLS, rows: GRID_ROWS }
        })
      );
      return;
    }

    if (!currentRoom || !currentPlayer) return;

    if (msg.type === 'select_class') {
      if (CLASSES[msg.classId]) {
        currentPlayer.classId = msg.classId;
        if (currentRoom.status === 'lobby') {
          currentPlayer.shop = rollShopForClass(msg.classId, getBossHpPercent(currentRoom));
        }
      }
      return;
    }

    if (msg.type === 'select_stage') {
      const st = Number(msg.stage);
      if (STAGES[st] && currentRoom.status === 'lobby') {
        currentRoom.selectedStage = st;
      }
      return;
    }

    if (msg.type === 'start_game') {
      startBattle(currentRoom, currentRoom.selectedStage);
      return;
    }

    if (msg.type === 'restart') {
      startBattle(currentRoom, currentRoom.boss.stage);
      return;
    }

    if (msg.type === 'next_stage') {
      if (currentRoom.status === 'victory' && currentRoom.boss.stage < 4) {
        advanceNextStage(currentRoom);
      }
      return;
    }

    if (msg.type === 'back_to_lobby') {
      currentRoom.status = 'lobby';
      currentRoom.paused = false;
      currentRoom.boardItems = [];
      currentRoom.links = [];
      return;
    }

    if (msg.type === 'toggle_pause') {
      if (currentRoom.status !== 'playing') return;
      currentRoom.paused = !currentRoom.paused;
      currentRoom.pausedBy = currentRoom.paused ? currentPlayer.name : '';
      return;
    }

    if (currentRoom.status !== 'playing') return;

    switch (msg.type) {
      case 'use_tactic': {
        if (currentRoom.paused) return sendError('戰鬥暫停中，恢復戰鬥後才能施放戰術指令');
        const key = msg.tactic;
        const tDef = TACTICS_DEFS[key];
        if (!tDef) return;
        if (currentRoom.tacticCooldowns[key] > 0) {
          return sendError(`${tDef.name} 冷卻中（剩餘 ${currentRoom.tacticCooldowns[key].toFixed(1)}s）`);
        }
        currentRoom.tacticCooldowns[key] = tDef.cooldown;
        if (key === 'overdrive') {
          currentRoom.overdriveRemaining = tDef.duration;
          addTeamBuff(currentRoom, 'haste', 3);
          currentRoom.pendingEvents.push({ type: 'toast', text: `${currentPlayer.name} 發動「🔥 全力猛攻」！冷卻加速 +35% 並獲得 3 層迅捷！` });
        } else if (key === 'fortify') {
          currentRoom.team.shield += 38;
          currentRoom.metrics.totalShield += 38;
          addTeamBuff(currentRoom, 'fortify', 3);
          addTeamBuff(currentRoom, 'thorns', 2);
          currentRoom.pendingEvents.push({ type: 'toast', text: `${currentPlayer.name} 發動「🛡️ 緊急鐵壁」！獲得 +38 護盾、3 層堅壁與 2 層尖刺！` });
        } else if (key === 'breathe') {
          currentRoom.team.stamina = Math.min(currentRoom.team.maxStamina, currentRoom.team.stamina + 38);
          for (const it of currentRoom.boardItems) {
            it.pantingRemaining = 0;
            it.outOfStamina = false;
          }
          addTeamBuff(currentRoom, 'focus', 3);
          currentRoom.pendingEvents.push({ type: 'toast', text: `${currentPlayer.name} 發動「⚡ 戰術調息」！恢復 +38 體力、解除喘氣並獲得 3 層專注！` });
        }
        break;
      }

      case 'refresh_shop': {
        if (currentRoom.gold < REFRESH_COST) return sendError('全隊金幣不足，無法刷新商店！');
        currentRoom.gold -= REFRESH_COST;
        currentPlayer.shop = rollShopForClass(currentPlayer.classId, getBossHpPercent(currentRoom));
        break;
      }

      case 'buy_to_stash': {
        const slot = currentPlayer.shop[Number(msg.shopIndex)];
        if (!slot || slot.bought) return;
        const def = ITEM_DEFS[slot.key];
        if (currentRoom.gold < def.cost) return sendError('全隊金幣不足！');
        if (currentPlayer.stash.length >= 12) return sendError('個人暫存區已滿（上限 12 件）！');
        currentRoom.gold -= def.cost;
        slot.bought = true;
        currentPlayer.stash.push({ id: genId(), key: slot.key });
        break;
      }

      case 'buy_and_place': {
        const slot = currentPlayer.shop[Number(msg.shopIndex)];
        if (!slot || slot.bought) return;
        const def = ITEM_DEFS[slot.key];
        const x = Number(msg.x);
        const y = Number(msg.y);
        const rotation = ((Number(msg.rotation) || 0) % 4 + 4) % 4;
        if (currentRoom.gold < def.cost) return sendError('全隊金幣不足！');
        if (!canPlace(currentRoom.boardItems, slot.key, x, y, rotation)) return sendError('無法放置（重疊或超出邊界）');

        currentRoom.gold -= def.cost;
        slot.bought = true;
        currentRoom.boardItems.push({
          id: genId(),
          key: slot.key,
          x,
          y,
          rotation,
          ownerId: currentPlayer.id,
          ownerName: currentPlayer.name,
          ownerClassId: currentPlayer.classId,
          removeLockRemaining: REMOVE_LOCK_DURATION,
          cdElapsed: 0,
          effectiveCooldown: def.cooldown,
          effectiveStaminaCost: def.staminaCost,
          outOfStamina: false,
          pantingRemaining: 0,
          adjMods: [],
          adjSummary: { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0, staminaReducePct: 0 }
        });
        computeAdjacency(currentRoom);
        break;
      }

      case 'place_from_stash': {
        const idx = currentPlayer.stash.findIndex((s) => s.id === msg.stashId);
        if (idx === -1) return;
        const st = currentPlayer.stash[idx];
        const x = Number(msg.x);
        const y = Number(msg.y);
        const rotation = ((Number(msg.rotation) || 0) % 4 + 4) % 4;
        if (!canPlace(currentRoom.boardItems, st.key, x, y, rotation)) return sendError('無法放置（重疊或超出邊界）');

        currentPlayer.stash.splice(idx, 1);
        const def = ITEM_DEFS[st.key];
        currentRoom.boardItems.push({
          id: genId(),
          key: st.key,
          x,
          y,
          rotation,
          ownerId: currentPlayer.id,
          ownerName: currentPlayer.name,
          ownerClassId: currentPlayer.classId,
          removeLockRemaining: REMOVE_LOCK_DURATION,
          cdElapsed: 0,
          effectiveCooldown: def.cooldown,
          effectiveStaminaCost: def.staminaCost,
          outOfStamina: false,
          pantingRemaining: 0,
          adjMods: [],
          adjSummary: { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0, staminaReducePct: 0 }
        });
        computeAdjacency(currentRoom);
        break;
      }

      case 'move_item': {
        const item = currentRoom.boardItems.find((it) => it.id === msg.itemId);
        if (!item) return;
        const x = Number(msg.x);
        const y = Number(msg.y);
        const rotation = ((Number(msg.rotation) || 0) % 4 + 4) % 4;
        if (!canPlace(currentRoom.boardItems, item.key, x, y, rotation, item.id)) {
          return sendError('無法移動至該位置（重疊或超出邊界）');
        }
        item.x = x;
        item.y = y;
        item.rotation = rotation;
        computeAdjacency(currentRoom);
        break;
      }

      case 'retrieve_item': {
        const idx = currentRoom.boardItems.findIndex((it) => it.id === msg.itemId);
        if (idx === -1) return;
        const item = currentRoom.boardItems[idx];
        if (item.removeLockRemaining > 0) {
          return sendError(`剛放入的道具需等待 ${item.removeLockRemaining.toFixed(1)}s 才能拔出！`);
        }
        if (currentPlayer.stash.length >= 12) return sendError('個人暫存區已滿！');
        currentRoom.boardItems.splice(idx, 1);
        currentPlayer.stash.push({ id: genId(), key: item.key });
        computeAdjacency(currentRoom);
        break;
      }

      case 'sell_stash': {
        const idx = currentPlayer.stash.findIndex((s) => s.id === msg.stashId);
        if (idx === -1) return;
        const [removed] = currentPlayer.stash.splice(idx, 1);
        currentRoom.gold += Math.floor(ITEM_DEFS[removed.key].cost / 2);
        break;
      }
    }
  });

  ws.on('close', () => {
    if (currentRoom && currentPlayer) {
      currentRoom.players.delete(currentPlayer.id);
      if (currentRoom.players.size === 0) rooms.delete(currentRoom.code);
    }
  });
});

setInterval(() => {
  for (const room of rooms.values()) tickRoom(room);
}, 1000 / TICK_RATE);

server.listen(PORT, () => {
  console.log(`Backpack Co-op Boss server listening on port ${PORT}`);
});
