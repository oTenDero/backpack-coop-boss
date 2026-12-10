const fs = require('fs');
const http = require('http');
const path = require('path');
const express = require('express');
const WebSocket = require('ws');

function loadGiIconsPkg() {
  try {
    return require('react-icons/gi');
  } catch (err) {
    // 備援：若部署環境缺少 peerDependency，仍可直接從 react-icons/gi 檔案解析 SVG 路徑避免伺服器崩潰
    try {
      const giEntry = require.resolve('react-icons/gi');
      const code = fs.readFileSync(giEntry, 'utf8');
      const shim = {};
      const re = /module\.exports\.(\w+)\s*=\s*function\s+\w+\s*\(props\)\s*\{\s*return\s+GenIcon\(([\s\S]*?)\)\(props\);\s*\};/g;
      let m;
      while ((m = re.exec(code)) !== null) {
        const iconName = m[1];
        const jsonTree = m[2];
        shim[iconName] = { __rawTree: jsonTree };
      }
      return shim;
    } catch {
      console.warn('[GiIcons] Failed to load react-icons/gi, using GiCube fallback:', err.message);
      return {};
    }
  }
}

const GiIconsPkg = loadGiIconsPkg();
const StatPipeline = require('./shared/statPipeline');
const {
  REGISTERED_GI_ICONS,
  FALLBACK_GI_ICON
} = require('./shared/giIconMapper');
const {
  STAMINA_CONFIG,
  PERSONAL_GOLD_CONFIG,
  SHOP_AUTO_REFRESH_SEC,
  GOLD_UPGRADE_CONFIG,
  COMBAT_BALANCE_CONFIG,
  CHAOS_DUST_CONFIG,
  CHAOS_MUTATIONS,
  CHEER_REACTIONS,
  getShopRarityOdds,
  rollShopWithClassWeights,
  evaluateBoardStaminaProfile,
  applyStatusStackDelta,
  computeBloodErosionCorruptScale,
  computeBloodErosionDamage,
  computeShieldDetonationDamage,
  getPersonalStartGold,
  computeDamagePerPersonalGold,
  getBossMilestonePersonalGold,
  getStageClearPersonalGold,
  getGoldUpgradeBonus,
  computeShieldDecay,
  computeBossShieldShredMultiplier,
  computeStageEntryProtection,
  buildDamageFormulaBreakdown,
  clampChaosDust,
  rollChaosMutation,
  pickChaosRouletteTarget,
  mergeShopWithFrozenSlots,
  buildStageMvpAwards
} = require('./shared/gameRules');
const {
  BASE_STAGE_COUNT,
  STAGES,
  resolveStageConfig,
  CLASSES,
  ITEM_DEFS,
  CLASS_ITEMS_BY_RARITY,
  SHARED_ITEMS_BY_RARITY,
  getRotatedGeometry
} = require('./shared/classesAndItems');
const {
  CHAT_CONFIG,
  CHAT_STICKER_MAP,
  validateChatPayload,
  createChatRateLimiter
} = require('./shared/chatStickers');

function extractGiSvgData(iconFn) {
  let jsonStr = null;
  if (iconFn && typeof iconFn === 'object' && typeof iconFn.__rawTree === 'string') {
    jsonStr = iconFn.__rawTree;
  } else if (typeof iconFn === 'function') {
    const src = iconFn.toString();
    const startToken = 'GenIcon(';
    const startIdx = src.indexOf(startToken);
    if (startIdx === -1) return null;
    const endIdx = src.lastIndexOf(')(props)');
    if (endIdx <= startIdx) return null;
    jsonStr = src.slice(startIdx + startToken.length, endIdx);
  } else {
    return null;
  }
  try {
    const tree = JSON.parse(jsonStr);
    const paths = [];
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (node.tag === 'path' && node.attr && node.attr.d) {
        paths.push({ d: node.attr.d, fillOpacity: node.attr.fillOpacity || null });
      }
      if (Array.isArray(node.child)) {
        for (const ch of node.child) walk(ch);
      }
    };
    walk(tree);
    if (paths.length === 0) return null;
    return {
      vb: (tree.attr && tree.attr.viewBox) || '0 0 512 512',
      paths
    };
  } catch {
    return null;
  }
}

function buildGiIconBundleJs() {
  const bundle = {};
  const names = new Set([...REGISTERED_GI_ICONS, FALLBACK_GI_ICON]);
  for (const name of names) {
    const data = extractGiSvgData(GiIconsPkg[name]);
    if (data) bundle[name] = data;
  }
  if (!bundle[FALLBACK_GI_ICON]) {
    bundle[FALLBACK_GI_ICON] = {
      vb: '0 0 512 512',
      paths: [{ d: 'M256 24.585L51.47 118.989 256 213.394l204.53-94.405zM38.998 133.054v258.353L247 487.415V229.063zm434.004 0L265 229.063v258.352l208.002-96.008z' }]
    };
  }
  return `window.GiIcons = ${JSON.stringify(bundle)};\n`;
}

const GI_ICON_BUNDLE_JS = buildGiIconBundleJs();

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
const MAX_COMBAT_LOGS = 80;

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
  const cfg = resolveStageConfig(stageNum);
  return {
    stage: cfg.stage,
    baseStage: cfg.baseStage,
    loopCycle: cfg.loopCycle,
    endlessStep: cfg.endlessStep,
    scaleMultiplier: cfg.scaleMultiplier,
    isEndless: cfg.isEndless,
    themeColor: cfg.themeColor,
    name: cfg.name,
    title: cfg.title,
    traitDesc: cfg.traitDesc,
    hp: cfg.hp,
    maxHp: cfg.hp,
    phase: 1,
    phaseShield: 0,
    phaseShieldMax: 0,
    phaseShieldThresholds: [70, 40],
    nextMilestonePct: 90,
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

function buildVictoryBannerText(boss) {
  if (boss.stage === BASE_STAGE_COUNT) {
    return `🏆 傳說制霸！全隊通關全部 ${BASE_STAGE_COUNT} 大頭目！點擊「挑戰第 ${boss.stage + 1} 關」進入【無盡循環】模式（每關 +10% 強化）！`;
  }
  if (boss.isEndless) {
    return `🔥 突破無盡第 ${boss.stage} 關 ${boss.name}！可點擊「挑戰第 ${boss.stage + 1} 關（再強 +10%）」持續刷新紀錄！`;
  }
  return `🎉 擊敗第 ${boss.stage} 關【${boss.name}】！可點擊「挑戰第 ${boss.stage + 1} 關」繼續迎戰更強頭目！`;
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

  // 4. 多武器負荷懲罰（超過 3 把主力武器時，武器體力消耗隨把數急劇上升）
  pipeline.registerProvider('weapon_overload', (ctx) => {
    if (ctx.def && ctx.def.type === 'weapon' && ctx.def.staminaCost > 0 && ctx.room && ctx.room.staminaProfile) {
      const mult = ctx.room.staminaProfile.overloadMultiplier || 1;
      if (mult > 1) {
        return [{ stat: 'staminaCost', op: 'mul', value: mult }];
      }
    }
    return [];
  });

  // 6. 命運大輪盤【混沌突變】詞條修飾
  pipeline.registerProvider('chaos_mutation', (ctx) => {
    const mut = ctx.item && ctx.item.mutation;
    if (!mut) return [];
    const mods = [];
    if (mut.powerMult && mut.powerMult !== 1.0) {
      mods.push({ stat: 'damage', op: 'mul', value: mut.powerMult });
      mods.push({ stat: 'shield', op: 'mul', value: mut.powerMult });
      mods.push({ stat: 'heal', op: 'mul', value: mut.powerMult });
      mods.push({ stat: 'staminaGain', op: 'mul', value: mut.powerMult });
    }
    if (mut.hasteBonus && mut.hasteBonus !== 0) {
      mods.push({ stat: 'cooldownSpeed', op: 'pctAdd', value: mut.hasteBonus });
    }
    if (mut.staminaMult && mut.staminaMult !== 1.0 && ctx.def && ctx.def.staminaCost > 0) {
      mods.push({ stat: 'staminaCost', op: 'mul', value: mut.staminaMult });
    }
    return mods;
  });

  // 6. 個人金幣淬鍊強化（純強化效能，無冷卻加速，避免高頻觸發造成卡頓或失衡）
  pipeline.registerProvider('gold_blessing', (ctx) => {
    const ownerId = ctx.item && ctx.item.ownerId;
    if (!ownerId || !ctx.room || !ctx.room.players) return [];
    const owner = ctx.room.players.get(ownerId);
    if (!owner || !owner.upgradeLevel) return [];
    const b = getGoldUpgradeBonus(owner.upgradeLevel);
    const mods = [];
    if (b.powerBonus > 0) {
      mods.push({ stat: 'damage', op: 'pctAdd', value: b.powerBonus });
      mods.push({ stat: 'shield', op: 'pctAdd', value: b.powerBonus });
      mods.push({ stat: 'heal', op: 'pctAdd', value: b.powerBonus });
    }
    return mods;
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
    chaosDust: CHAOS_DUST_CONFIG.initial,
    lastCoopDustTime: -999,
    elapsedTime: 0,
    dotTimer: 0,
    decayTimer: 0,
    shopAutoRefreshTimer: SHOP_AUTO_REFRESH_SEC,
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
    metrics: {
      totalDamage: 0,
      totalHeal: 0,
      totalShield: 0,
      recentLog: [],
      playerRecentLog: [],
      playerTotals: new Map()
    },
    combatLogSeq: 1,
    combatLogs: [],
    pendingCombatLogs: [],
    pendingEvents: [],
    lastHighlightTime: -99,
    maxSingleHit: 90,
    chatHistory: [],
    chatLimiter: createChatRateLimiter()
  };
  refreshStaminaProfile(room);
  return room;
}

function emitRoomHighlight(room, actorName, text, tone = 'crit', force = false) {
  if (!room || !text) return;
  if (!force && room.elapsedTime - (room.lastHighlightTime || -99) < 6.0) return;
  room.lastHighlightTime = room.elapsedTime;
  room.pendingEvents.push({
    type: 'highlight',
    id: genId(),
    actorName: actorName || '隊友',
    text,
    tone
  });
}

function countItemLinks(room, itemId) {
  if (!room || !itemId || !Array.isArray(room.links)) return 0;
  let c = 0;
  for (const lk of room.links) {
    if (lk.fromId === itemId || lk.toId === itemId) c += 1;
  }
  return c;
}

function emitVictoryCelebration(room) {
  const m = getLiveMetrics(room);
  const awards = buildStageMvpAwards(m.byPlayer);
  room.pendingEvents.push({
    type: 'break_callout',
    kind: 'ko',
    title: '⚔️ BOSS K.O.!!',
    sub: buildVictoryBannerText(room.boss),
    coins: 14,
    awards
  });
  room.pendingEvents.push({
    type: 'banner',
    text: buildVictoryBannerText(room.boss)
  });
}

function broadcastChatMessage(room, chatMessage) {
  if (!room || !chatMessage) return;
  room.chatHistory.push(chatMessage);
  if (room.chatHistory.length > CHAT_CONFIG.maxHistory) {
    room.chatHistory.splice(0, room.chatHistory.length - CHAT_CONFIG.maxHistory);
  }
  const serialized = JSON.stringify({ type: 'chat_message', message: chatMessage });
  for (const p of room.players.values()) {
    if (p.ws && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(serialized);
    }
  }
}

function pushCombatLog(room, entry) {
  if (!room || !entry) return;
  const item = {
    id: room.combatLogSeq++,
    t: Number((room.elapsedTime || 0).toFixed(1)),
    ...entry
  };
  room.combatLogs.push(item);
  if (room.combatLogs.length > MAX_COMBAT_LOGS) {
    room.combatLogs.splice(0, room.combatLogs.length - MAX_COMBAT_LOGS);
  }
  room.pendingCombatLogs.push(item);
  if (room.pendingCombatLogs.length > 40) {
    room.pendingCombatLogs.splice(0, room.pendingCombatLogs.length - 40);
  }
}

function recordPlayerMetric(room, playerId, playerName, classId, dmg, heal, shield) {
  if (!room || !playerId) return;
  if (dmg > 0 || heal > 0 || shield > 0) {
    room.metrics.playerRecentLog.push({
      t: room.elapsedTime,
      playerId,
      dmg: dmg || 0,
      heal: heal || 0,
      shield: shield || 0
    });
  }
  let rec = room.metrics.playerTotals.get(playerId);
  if (!rec) {
    rec = { id: playerId, name: playerName || '隊友', classId: classId || CLASS_IDS[0], totalDamage: 0, totalHeal: 0, totalShield: 0 };
    room.metrics.playerTotals.set(playerId, rec);
  }
  if (playerName) rec.name = playerName;
  if (classId) rec.classId = classId;
  rec.totalDamage += dmg || 0;
  rec.totalHeal += heal || 0;
  rec.totalShield += shield || 0;
}

function grantChaosDust(room, amount, reason = '') {
  if (!room || amount <= 0) return false;
  const before = room.chaosDust;
  room.chaosDust = clampChaosDust(room.chaosDust + amount);
  const gained = room.chaosDust - before;
  if (gained > 0) {
    room.pendingEvents.push({
      type: 'chaos_dust_gain',
      amount: gained,
      total: room.chaosDust,
      reason
    });
    return true;
  }
  return false;
}

function grantPersonalGoldToAll(room, amount) {
  if (!room || amount <= 0) return;
  for (const p of room.players.values()) {
    p.gold += amount;
  }
}

function addTeamBuff(room, id, stacks) {
  if (!id || !stacks || stacks <= 0) return;
  if (room.teamBuffs[id] === undefined) room.teamBuffs[id] = 0;
  room.teamBuffs[id] = applyStatusStackDelta(id, room.teamBuffs[id], stacks);
}

function addBossDebuff(room, id, stacks) {
  if (!id || !stacks || stacks <= 0) return;
  if (room.bossDebuffs[id] === undefined) room.bossDebuffs[id] = 0;
  room.bossDebuffs[id] = applyStatusStackDelta(id, room.bossDebuffs[id], stacks);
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
  const cfg = resolveStageConfig(stageNum);
  room.selectedStage = cfg.stage;
  room.status = 'playing';
  room.paused = false;
  room.pausedBy = '';
  room.boardItems = [];
  room.links = [];
  room.chaosDust = CHAOS_DUST_CONFIG.initial;
  room.lastCoopDustTime = -999;
  room.lastHighlightTime = -99;
  room.maxSingleHit = 90;
  room.elapsedTime = 0;
  room.dotTimer = 0;
  room.decayTimer = 0;
  room.shopAutoRefreshTimer = SHOP_AUTO_REFRESH_SEC;
  room.teamBuffs = createEmptyTeamBuffs();
  room.bossDebuffs = createEmptyBossDebuffs();
  const protection = computeStageEntryProtection(cfg.attackDamage, 0);
  room.team = {
    hp: 320,
    maxHp: 320,
    shield: protection.shield,
    stamina: STAMINA_CONFIG.startStamina,
    maxStamina: STAMINA_CONFIG.baseMaxStamina,
    staminaRegen: STAMINA_CONFIG.baseRegenPerSec
  };
  room.boss = buildBossForStage(cfg.stage);
  room.boss.attackTimer = -protection.graceSec;
  refreshStaminaProfile(room);
  room.metrics = {
    totalDamage: 0,
    totalHeal: 0,
    totalShield: 0,
    recentLog: [],
    playerRecentLog: [],
    playerTotals: new Map()
  };
  room.combatLogs = [];
  room.pendingCombatLogs = [];
  const startGold = getPersonalStartGold(cfg.stage);
  const endlessTag = cfg.isEndless ? `（無盡循環 ×${cfg.scaleMultiplier.toFixed(2)}）` : '';
  const bossTitle = cfg.isEndless ? cfg.name : `【${cfg.name}】`;
  room.pendingEvents = [
    { type: 'banner', text: `第 ${cfg.stage} 關開始！迎戰 ${bossTitle}${endlessTag}｜開局護盾 +${protection.shield}🛡️・每人起始 ${startGold}💰・混沌星塵 ${room.chaosDust}/${CHAOS_DUST_CONFIG.max}` }
  ];

  const bossHpPct = getBossHpPercent(room);
  for (const p of room.players.values()) {
    p.gold = startGold;
    p.upgradeLevel = 0;
    p.goldDamageBuffer = 0;
    p.passiveGoldFrac = 0;
    p.needsClassPick = false;
    p.shop = rollShopForClass(p.classId, bossHpPct);
    p.stash = [];
    p.triggerCounter = 0;
  }
}

function advanceNextStage(room) {
  const nextNum = room.boss.stage + 1;
  const cfg = resolveStageConfig(nextNum);

  const bonus = getStageClearPersonalGold(room.boss.stage);
  const prevShield = room.team ? room.team.shield : 0;
  const protection = computeStageEntryProtection(cfg.attackDamage, prevShield);

  room.selectedStage = nextNum;
  room.status = 'playing';
  room.paused = false;
  room.pausedBy = '';
  grantPersonalGoldToAll(room, bonus);
  room.chaosDust = clampChaosDust(room.chaosDust + 1);
  room.lastCoopDustTime = -999;
  room.elapsedTime = 0;
  room.dotTimer = 0;
  room.decayTimer = 0;
  room.shopAutoRefreshTimer = SHOP_AUTO_REFRESH_SEC;
  room.teamBuffs = createEmptyTeamBuffs();
  room.bossDebuffs = createEmptyBossDebuffs();
  room.team.hp = room.team.maxHp;
  room.team.shield = protection.shield;
  room.team.stamina = STAMINA_CONFIG.startStamina;
  room.boss = buildBossForStage(nextNum);
  room.boss.attackTimer = -protection.graceSec;
  room.metrics.recentLog = [];
  room.metrics.playerRecentLog = [];
  room.combatLogs = [];
  room.pendingCombatLogs = [];

  for (const it of room.boardItems) {
    const def = ITEM_DEFS[it.key];
    it.cdElapsed = def && def.cooldown > 0 ? Number((def.cooldown * protection.cdPrecharge).toFixed(2)) : 0;
    it.outOfStamina = false;
    it.pantingRemaining = 0;
  }
  refreshStaminaProfile(room);
  const bossHpPct = getBossHpPercent(room);
  for (const p of room.players.values()) {
    p.goldDamageBuffer = 0;
    p.shop = rollShopForClass(p.classId, bossHpPct);
  }

  const bossTitle = cfg.isEndless ? cfg.name : `【${cfg.name}】`;
  room.pendingEvents = [
    {
      type: 'banner',
      text: cfg.isEndless
        ? `♾️ 進入無盡第 ${nextNum} 關 ${bossTitle}（強度 ×${cfg.scaleMultiplier.toFixed(2)}）！開局護盾 +${protection.shield}🛡️・每人 +${bonus}💰・團隊 +1 星塵！`
        : `🔥 進入第 ${nextNum} 關 ${bossTitle}（HP ${cfg.hp.toLocaleString()}）！開局護盾 +${protection.shield}🛡️・每人 +${bonus}💰・團隊 +1 星塵！`
    }
  ];
}

function dealDirectDamageToBoss(room, amount) {
  if (amount <= 0) return 0;

  // 若 Boss 處於階段護盾狀態，優先消耗階段護盾；擊破即獎勵團隊 +1 混沌星塵
  let remainingDmg = amount;
  if (room.boss.phaseShield > 0) {
    const absorbed = Math.min(room.boss.phaseShield, remainingDmg);
    room.boss.phaseShield = Math.max(0, room.boss.phaseShield - absorbed);
    remainingDmg -= absorbed;
    if (room.boss.phaseShield === 0) {
      room.boss.phaseShieldMax = 0;
      room.boss.stunTimer = Math.max(room.boss.stunTimer, 1.5);
      const gained = grantChaosDust(room, CHAOS_DUST_CONFIG.gainOnPhaseBreak, '擊破 Boss 階段護盾');
      room.pendingEvents.push({
        type: 'break_callout',
        kind: 'shield_break',
        title: '💥 SHIELD BREAK!!',
        sub: gained ? '擊破階段護盾！全隊 +1 混沌星塵✨' : '擊破階段護盾！Boss 暈眩 1.5s',
        coins: 8
      });
      room.pendingEvents.push({
        type: 'banner',
        text: gained
          ? '💥 擊破 Boss 階段護盾！團隊獲得 +1 混沌星塵✨！'
          : '💥 擊破 Boss 階段護盾！（混沌星塵已達上限 10）'
      });
    }
  }

  if (remainingDmg > 0) {
    room.boss.hp = Math.max(0, room.boss.hp - remainingDmg);
  }
  room.metrics.totalDamage += amount;

  // 依 Boss 最大血量與人數動態折算每人獨立金幣
  const dmgPerGold = computeDamagePerPersonalGold(room.boss.maxHp, room.players.size);
  for (const p of room.players.values()) {
    p.goldDamageBuffer = (p.goldDamageBuffer || 0) + amount;
    const earned = Math.floor(p.goldDamageBuffer / dmgPerGold);
    if (earned > 0) {
      p.goldDamageBuffer -= earned * dmgPerGold;
      p.gold += earned;
    }
  }

  // Boss 每掉 10% 血量：每位玩家各自獲得階段賞金
  const hpPct = getBossHpPercent(room);
  while (room.boss.nextMilestonePct > 0 && hpPct <= room.boss.nextMilestonePct) {
    const milestonePct = room.boss.nextMilestonePct;
    room.boss.nextMilestonePct -= PERSONAL_GOLD_CONFIG.milestoneStepPct;
    const reward = getBossMilestonePersonalGold(room.boss.stage);
    grantPersonalGoldToAll(room, reward);
    room.pendingEvents.push({
      type: 'gold_fountain',
      amount: reward,
      coins: Math.min(10, Math.max(5, reward + 3))
    });
    room.pendingEvents.push({
      type: 'toast',
      text: `💰 Boss 血量跌破 ${milestonePct}%！每位玩家各自獲得 +${reward} 個人金幣！`
    });
  }

  // Boss 跌破 70% / 40% 血量時展開【階段護盾】，擊破可獲得 +1 混沌星塵
  if (room.boss.hp > 0 && Array.isArray(room.boss.phaseShieldThresholds) && room.boss.phaseShieldThresholds.length > 0) {
    if (hpPct <= room.boss.phaseShieldThresholds[0] && room.boss.phaseShield <= 0) {
      room.boss.phaseShieldThresholds.shift();
      const shieldHp = Math.max(180, Math.round(room.boss.maxHp * 0.045));
      room.boss.phaseShield = shieldHp;
      room.boss.phaseShieldMax = shieldHp;
      room.pendingEvents.push({
        type: 'toast',
        text: `🛡️ ${room.boss.name} 展開【階段護盾 (${shieldHp})】！擊破可獲得 +1 混沌星塵✨！`
      });
    }
  }

  if (room.boss.charging) {
    room.boss.charging.damageTaken += amount;
    if (room.boss.charging.damageTaken >= room.boss.charging.damageNeeded) {
      room.boss.charging = null;
      room.boss.stunTimer = 2.5;
      grantPersonalGoldToAll(room, PERSONAL_GOLD_CONFIG.chargeInterruptBonus);
      const gained = grantChaosDust(room, CHAOS_DUST_CONFIG.gainOnPhaseBreak, '打斷 Boss 蓄力護盾');
      room.pendingEvents.push({
        type: 'break_callout',
        kind: 'interrupt',
        title: '⚡ INTERRUPT!!',
        sub: gained
          ? `打斷蓄力！每人 +${PERSONAL_GOLD_CONFIG.chargeInterruptBonus}💰 · +1 星塵✨`
          : `打斷蓄力！每人 +${PERSONAL_GOLD_CONFIG.chargeInterruptBonus}💰`,
        coins: 10
      });
      room.pendingEvents.push({
        type: 'banner',
        text: gained
          ? `⚡ 打斷 Boss 蓄力！每人 +${PERSONAL_GOLD_CONFIG.chargeInterruptBonus}💰，團隊 +1 混沌星塵✨！`
          : `⚡ 打斷 Boss 蓄力！每人 +${PERSONAL_GOLD_CONFIG.chargeInterruptBonus}💰！`
      });
    }
  }
  return amount;
}

function applyTeamIncomingDamage(room, rawDamage, attackLabel = '頭目猛擊') {
  // 虛弱狀態降低 Boss 造成的傷害；Boss 第 2 階段起附帶破盾倍率
  const weakenMult = Math.max(0.45, 1 - (room.bossDebuffs.weaken || 0) * 0.015);
  const afterWeaken = Math.max(1, Math.round(rawDamage * weakenMult));
  const shredMult = computeBossShieldShredMultiplier(room.boss.phase);

  let blocked = 0;
  let hpLost = afterWeaken;
  if (room.team.shield > 0) {
    const shieldCostForFull = Math.round(afterWeaken * shredMult);
    if (room.team.shield >= shieldCostForFull) {
      blocked = shieldCostForFull;
      room.team.shield -= shieldCostForFull;
      hpLost = 0;
    } else {
      blocked = room.team.shield;
      room.team.shield = 0;
      hpLost = Math.max(1, Math.round((shieldCostForFull - blocked) / shredMult));
    }
  }
  if (hpLost > 0) {
    room.team.hp = Math.max(0, room.team.hp - hpLost);
  }

  const fParts = [`原攻 ${rawDamage}`];
  if (weakenMult < 1) fParts.push(`× 虛弱 ${weakenMult.toFixed(2)} (${afterWeaken})`);
  if (shredMult > 1 && blocked > 0) fParts.push(`× 階段破盾 ${shredMult.toFixed(2)}`);
  if (blocked > 0) fParts.push(`− 護盾消耗 ${blocked}`);
  fParts.push(`＝ 實扣 ${hpLost} HP`);
  pushCombatLog(room, {
    kind: 'boss_hit',
    actor: room.boss.name,
    itemName: attackLabel,
    amount: hpLost,
    blocked,
    summary: `${attackLabel}：${hpLost > 0 ? `實扣 ${hpLost} HP` : '完全格擋'}${blocked > 0 ? `（護盾 −${blocked}）` : ''}`,
    formula: fParts.join(' ')
  });

  // 【尖刺反傷】：Boss 攻擊時全隊尖刺立即反彈無視護甲的穿刺傷害
  let thornsReflect = 0;
  if ((room.teamBuffs.thorns || 0) > 0 && room.boss.hp > 0) {
    thornsReflect = room.teamBuffs.thorns * 7;
    dealDirectDamageToBoss(room, thornsReflect);
    room.metrics.recentLog.push({ t: room.elapsedTime, dmg: thornsReflect, heal: 0, shield: 0 });
    pushCombatLog(room, {
      kind: 'thorns',
      actor: '全隊尖刺',
      itemName: '尖刺反傷',
      amount: thornsReflect,
      summary: `全隊尖刺反彈 ${thornsReflect} 傷害`,
      formula: `尖刺 ${room.teamBuffs.thorns} 層 × 7 ＝ ${thornsReflect}`
    });
    room.pendingEvents.push({
      type: 'thorns_reflect',
      amount: thornsReflect,
      stacks: room.teamBuffs.thorns
    });
  }

  return { blocked, hpLost, thornsReflect };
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
    if (room.elapsedTime - room.lastCoopDustTime >= CHAOS_DUST_CONFIG.coopGainCooldownSec) {
      room.lastCoopDustTime = room.elapsedTime;
      grantChaosDust(room, CHAOS_DUST_CONFIG.gainOnCoopReaction, `[團隊連攜] ${coop.label}`);
    }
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
  while (room.metrics.playerRecentLog.length > 0 && room.metrics.playerRecentLog[0].t < cutoff) {
    room.metrics.playerRecentLog.shift();
  }
  const windowSec = Math.max(1.0, Math.min(5.0, room.elapsedTime));
  let dmg = 0, heal = 0, shield = 0;
  for (const entry of room.metrics.recentLog) {
    dmg += entry.dmg;
    heal += entry.heal;
    shield += entry.shield;
  }

  const recentByPlayer = new Map();
  for (const entry of room.metrics.playerRecentLog) {
    recentByPlayer.set(entry.playerId, (recentByPlayer.get(entry.playerId) || 0) + entry.dmg);
  }

  const totalAll = Math.max(1, room.metrics.totalDamage);
  const byPlayer = [];
  for (const p of room.players.values()) {
    const recDmg = recentByPlayer.get(p.id) || 0;
    const tot = room.metrics.playerTotals.get(p.id);
    const pTotalDmg = tot ? Math.round(tot.totalDamage) : 0;
    const pTotalHeal = tot ? Math.round(tot.totalHeal) : 0;
    const pTotalShield = tot ? Math.round(tot.totalShield) : 0;
    byPlayer.push({
      id: p.id,
      name: p.name,
      classId: p.classId,
      dps: Number((recDmg / windowSec).toFixed(1)),
      totalDamage: pTotalDmg,
      totalHeal: pTotalHeal,
      totalShield: pTotalShield,
      sharePct: room.metrics.totalDamage > 0 ? Math.min(100, Math.round((pTotalDmg / totalAll) * 100)) : 0
    });
  }
  byPlayer.sort((a, b) => (b.dps - a.dps) || (b.totalDamage - a.totalDamage));

  return {
    dps: Number((dmg / windowSec).toFixed(1)),
    hps: Number((heal / windowSec).toFixed(1)),
    sps: Number((shield / windowSec).toFixed(1)),
    totalDamage: Math.round(room.metrics.totalDamage),
    totalHeal: Math.round(room.metrics.totalHeal),
    totalShield: Math.round(room.metrics.totalShield),
    byPlayer
  };
}

function tickRoom(room) {
  if (room.players.size === 0) return;

  if (room.status === 'playing' && !room.paused) {
    const stageCfg = resolveStageConfig(room.boss.stage);
    room.elapsedTime += DT;

    // 1. 每位玩家獨立被動低保金幣 & 商店 15 秒免費自動刷新
    for (const p of room.players.values()) {
      p.passiveGoldFrac = (p.passiveGoldFrac || 0) + PERSONAL_GOLD_CONFIG.basePassivePerSec * DT;
      if (p.passiveGoldFrac >= 1.0) {
        const gain = Math.floor(p.passiveGoldFrac);
        p.passiveGoldFrac -= gain;
        p.gold += gain;
      }
    }

    room.shopAutoRefreshTimer -= DT;
    if (room.shopAutoRefreshTimer <= 0) {
      room.shopAutoRefreshTimer = SHOP_AUTO_REFRESH_SEC;
      const bossHpPctNow = getBossHpPercent(room);
      for (const p of room.players.values()) {
        p.shop = mergeShopWithFrozenSlots(p.shop, rollShopForClass(p.classId, bossHpPctNow));
      }
      room.pendingEvents.push({ type: 'shop_auto_refresh', text: '🔄 個人商店已自動免費刷新！（已鎖住商品保留）' });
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
        const dotParts = [];
        if (bd.bleed > 0) dotParts.push(`流血 ${bd.bleed}×4`);
        if (bd.corrupt > 0) dotParts.push(`腐化 ${bd.corrupt}×4`);
        if (bd.scorch > 0) dotParts.push(`熾灼 ${bd.scorch}×4`);
        pushCombatLog(room, {
          kind: 'dot',
          actor: '持續異常',
          itemName: '異常結算',
          amount: dotDmg,
          summary: `異常狀態造成 ${dotDmg} 持續傷害`,
          formula: `${dotParts.join(' + ')} ＝ ${dotDmg}`
        });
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
            const corrScale = computeBloodErosionCorruptScale(bd.corrupt);
            const allyScale = 1 + Math.max(0, div.allyBonus);
            pushCombatLog(room, {
              kind: 'coop',
              actor: '團隊連攜',
              itemName: '血蝕反應',
              amount: erosionDmg,
              summary: `血蝕反應造成 ${erosionDmg} 傷害`,
              formula: `回生 ${reviveHeal} × 轉化 ${Math.round(ratio * 100)}% × 腐化 ${corrScale.toFixed(2)} × 隊伍共鳴 ${allyScale.toFixed(2)} ＝ ${erosionDmg}`
            });
            if (room.elapsedTime - room.lastCoopDustTime >= CHAOS_DUST_CONFIG.coopGainCooldownSec) {
              room.lastCoopDustTime = room.elapsedTime;
              grantChaosDust(room, CHAOS_DUST_CONFIG.gainOnCoopReaction, '血蝕反應');
            }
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

    // 3. 每 2.0 秒所有正負面狀態自然衰減 1 層，並適度衰減過高團隊護盾
    room.decayTimer += DT;
    if (room.decayTimer >= 2.0) {
      room.decayTimer -= 2.0;

      const shieldDecay = computeShieldDecay(room.team.shield, room.elapsedTime);
      if (shieldDecay > 0) {
        room.team.shield = Math.max(0, room.team.shield - shieldDecay);
      }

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

        const preMight = room.teamBuffs.might || 0;
        const preEmpower = room.teamBuffs.empower || 0;
        const preResonance = room.teamBuffs.resonance || 0;
        const preVulnerable = room.bossDebuffs.vulnerable || 0;

        let baseDmg = def.damage > 0 ? room.statPipeline.evaluate('damage', def.damage, ctx) : 0;
        let shd = def.shield > 0
          ? Math.max(1, Math.round(room.statPipeline.evaluate('shield', def.shield, ctx) * COMBAT_BALANCE_CONFIG.shieldGainMultiplier))
          : 0;
        let heal = def.heal > 0 ? Math.round(room.statPipeline.evaluate('heal', def.heal, ctx)) : 0;
        let stamGain = def.staminaGain > 0 ? Math.round(room.statPipeline.evaluate('staminaGain', def.staminaGain, ctx)) : 0;

        // 魔導器受【魔力共鳴】加成（每層 +3 奧術傷害）
        let resonanceBonus = 0;
        if (def.type === 'relic' && preResonance > 0 && baseDmg > 0) {
          resonanceBonus = preResonance * 3;
          baseDmg += resonanceBonus;
        }

        // 施加道具內建正負面狀態與混沌突變附加效果
        if (def.addBuff) addTeamBuff(room, def.addBuff.id, def.addBuff.stacks);
        if (def.addBuff2) addTeamBuff(room, def.addBuff2.id, def.addBuff2.stacks);
        if (def.addDebuff) addBossDebuff(room, def.addDebuff.id, def.addDebuff.stacks);
        if (def.addDebuff2) addBossDebuff(room, def.addDebuff2.id, def.addDebuff2.stacks);
        if (item.mutation) {
          if (item.mutation.extraBuff) addTeamBuff(room, item.mutation.extraBuff.id, item.mutation.extraBuff.stacks);
          if (item.mutation.extraDebuff) addBossDebuff(room, item.mutation.extraDebuff.id, item.mutation.extraDebuff.stacks);
          if (item.mutation.extraHeal) heal += item.mutation.extraHeal;
        }

        // 處理道具專屬連動（共鳴增幅 / 引爆消耗 / 護盾引爆 / 條件追加）
        let comboScaleBonus = 0;
        let comboBurstDmg = 0;
        let isComboStrike = false;
        if (def.combo) {
          const c = def.combo;
          if (c.scaleDmgByDebuff) {
            const st = room.bossDebuffs[c.scaleDmgByDebuff.id] || 0;
            const add = st * c.scaleDmgByDebuff.perStack;
            baseDmg += add;
            comboScaleBonus += add;
          }
          if (c.scaleDmgByBuff) {
            const st = room.teamBuffs[c.scaleDmgByBuff.id] || 0;
            const add = st * c.scaleDmgByBuff.perStack;
            baseDmg += add;
            comboScaleBonus += add;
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
              if (cond.bonusDmg) {
                baseDmg += cond.bonusDmg;
                comboScaleBonus += cond.bonusDmg;
              }
              if (cond.bonusHeal) heal += cond.bonusHeal;
              if (cond.bonusShield) shd += Math.max(1, Math.round(cond.bonusShield * COMBAT_BALANCE_CONFIG.shieldGainMultiplier));
              if (cond.addBuff) addTeamBuff(room, cond.addBuff.id, cond.addBuff.stacks);
              if (cond.addDebuff) addBossDebuff(room, cond.addDebuff.id, cond.addDebuff.stacks);
            }
          }
          if (c.ifBuffAtLeast) {
            const cond = c.ifBuffAtLeast;
            if ((room.teamBuffs[cond.id] || 0) >= cond.stacks) {
              if (cond.bonusDmg) {
                baseDmg += cond.bonusDmg;
                comboScaleBonus += cond.bonusDmg;
              }
              if (cond.bonusHeal) heal += cond.bonusHeal;
              if (cond.bonusShield) shd += Math.max(1, Math.round(cond.bonusShield * COMBAT_BALANCE_CONFIG.shieldGainMultiplier));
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
        const preCoopBurst = comboBurstDmg;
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
        let coopBonusDmg = 0;
        if (def.coopSynergy) {
          const coopRes = resolveCoopSynergy(room, item, def, heal);
          if (coopRes.dmg > 0) {
            dmg += coopRes.dmg;
            coopBonusDmg = coopRes.dmg;
            comboBurstDmg += coopRes.dmg;
          }
          if (coopRes.heal > 0) heal += coopRes.heal;
          if (coopRes.shield > 0) {
            const adjCoopShd = Math.max(1, Math.round(coopRes.shield * COMBAT_BALANCE_CONFIG.shieldGainMultiplier));
            shd += adjCoopShd;
            room.team.shield += adjCoopShd;
            room.metrics.totalShield += adjCoopShd;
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
              const adjBonusShd = Math.max(1, Math.round(bonus.shield * COMBAT_BALANCE_CONFIG.shieldGainMultiplier));
              shd += adjBonusShd;
              room.team.shield += adjBonusShd;
              room.metrics.totalShield += adjBonusShd;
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
        recordPlayerMetric(room, item.ownerId, item.ownerName, item.ownerClassId, dmg, heal, shd);

        if (dmg > 0) {
          let classPct = 0;
          if (clsDef && typeof clsDef.passiveMods === 'function') {
            for (const m of clsDef.passiveMods(ctx)) {
              if (m && m.stat === 'damage' && m.op === 'pctAdd') classPct += Math.round(m.value * 100);
            }
          }
          const upgradePct = ownerPlayer ? getGoldUpgradeBonus(ownerPlayer.upgradeLevel || 0).powerPct : 0;
          const empowerPct = (def.type === 'weapon' || def.type === 'relic') ? preEmpower * 4 : 0;
          const vulnerablePct = Math.round(preVulnerable * 2.5);
          const formula = buildDamageFormulaBreakdown({
            baseDamage: def.damage || 0,
            adjDamage: item.adjSummary ? item.adjSummary.bonusDamage : 0,
            mightBonus: def.damage > 0 ? preMight * 2 : 0,
            resonanceBonus,
            comboScaleBonus,
            classPct,
            upgradePct,
            empowerPct,
            vulnerablePct,
            mutationMult: item.mutation ? item.mutation.powerMult : 1,
            comboBurst: preCoopBurst,
            isCrit,
            isComboStrike,
            armorFlat: stageCfg.armorFlat,
            markBonus,
            coopBonus: coopBonusDmg,
            finalDamage: dmg
          });
          const tag = isComboStrike ? '💥 暴擊連擊' : isCrit ? '⚡ 暴擊' : coopBonusDmg > 0 ? '✨ 連攜' : '';
          pushCombatLog(room, {
            kind: isCrit ? 'crit' : (coopBonusDmg > 0 || preCoopBurst > 0 ? 'burst' : 'hit'),
            playerId: item.ownerId,
            actor: item.ownerName,
            classId: item.ownerClassId,
            itemName: def.name,
            amount: dmg,
            isCrit,
            isComboStrike,
            summary: `${item.ownerName} 的【${def.name}】${tag ? ` ${tag}` : ''} 造成 ${dmg} 傷害`,
            formula
          });
          if (dmg >= Math.max(115, Math.round((room.maxSingleHit || 90) * 1.18))) {
            room.maxSingleHit = dmg;
            emitRoomHighlight(
              room,
              item.ownerName,
              `🔥 ${item.ownerName} 的【${def.name}】轟出全場新高 ${dmg.toLocaleString()} ${isCrit ? '暴擊' : '巨傷'}！`,
              isCrit ? 'crit' : 'burst'
            );
          }
        }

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
          emitVictoryCelebration(room);
          break;
        }
      }
    }

    // 9. 檢查是否因 DoT / 反傷 / 血蝕擊殺 Boss
    if (room.status === 'playing' && room.boss.hp <= 0) {
      room.status = 'victory';
      emitVictoryCelebration(room);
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
            const res = applyTeamIncomingDamage(room, bigDmg, `${room.boss.name} 毀滅重擊`);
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
          const res = applyTeamIncomingDamage(room, room.boss.attackDamage, `${room.boss.name} 猛擊`);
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
          room.pendingEvents.push({
            type: 'banner',
            text: buildVictoryBannerText(room.boss)
          });
        } else if (room.team.hp <= 0) {
          room.status = 'defeat';
          room.pendingEvents.push({ type: 'banner', text: '💀 全隊陣亡！可點擊「重開本關」或「返回大廳」。' });
        }
      }
    }
  }

  const stageCfg = resolveStageConfig(room.boss.stage);
  const staminaProfile = refreshStaminaProfile(room);
  const shopOdds = getShopRarityOdds(getBossHpPercent(room));
  const sharedState = {
    code: room.code,
    status: room.status,
    selectedStage: room.selectedStage,
    paused: room.paused,
    pausedBy: room.pausedBy,
    elapsedTime: Number(room.elapsedTime.toFixed(1)),
    shopAutoRefreshIn: Number(Math.max(0, room.shopAutoRefreshTimer).toFixed(1)),
    chaosDust: room.chaosDust,
    chaosDustMax: CHAOS_DUST_CONFIG.max,
    rouletteCost: CHAOS_DUST_CONFIG.rouletteCost,
    shopOdds,
    staminaProfile,
    metrics: getLiveMetrics(room),
    teamBuffs: { ...room.teamBuffs },
    bossDebuffs: { ...room.bossDebuffs },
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
      baseStage: room.boss.baseStage || ((room.boss.stage - 1) % BASE_STAGE_COUNT) + 1,
      loopCycle: room.boss.loopCycle || 0,
      endlessStep: room.boss.endlessStep || 0,
      scaleMultiplier: room.boss.scaleMultiplier || 1,
      isEndless: Boolean(room.boss.isEndless),
      themeColor: room.boss.themeColor || stageCfg.themeColor,
      name: room.boss.name,
      title: room.boss.title,
      traitDesc: room.boss.traitDesc,
      hp: Math.round(room.boss.hp),
      maxHp: room.boss.maxHp,
      phase: room.boss.phase,
      phaseShield: Math.round(room.boss.phaseShield || 0),
      phaseShieldMax: Math.round(room.boss.phaseShieldMax || 0),
      attackDamage: room.boss.attackDamage,
      attackInterval: room.boss.attackInterval,
      attackTimer: Number(Math.max(0, room.boss.attackTimer).toFixed(2)),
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
      classId: p.classId,
      gold: p.gold,
      upgradeLevel: p.upgradeLevel || 0
    })),
    boardItems: room.boardItems.map((it) => ({
      id: it.id,
      key: it.key,
      x: it.x,
      y: it.y,
      rotation: it.rotation,
      ownerId: it.ownerId,
      ownerName: it.ownerName,
      ownerClassId: it.ownerClassId,
      chaosLocked: Boolean(it.chaosLocked),
      removeLockRemaining: Number(it.removeLockRemaining.toFixed(2)),
      cdElapsed: Number(it.cdElapsed.toFixed(2)),
      effectiveCooldown: Number((it.effectiveCooldown || ITEM_DEFS[it.key].cooldown).toFixed(2)),
      effectiveStaminaCost: Number((it.effectiveStaminaCost !== undefined ? it.effectiveStaminaCost : ITEM_DEFS[it.key].staminaCost).toFixed(1)),
      outOfStamina: Boolean(it.outOfStamina),
      pantingRemaining: Number((it.pantingRemaining || 0).toFixed(2)),
      mutation: it.mutation || null,
      adjSummary: it.adjSummary || { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0, staminaReducePct: 0 }
    })),
    links: room.links,
    events: room.pendingEvents,
    combatLogs: room.pendingCombatLogs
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
            needsClassPick: Boolean(player.needsClassPick),
            gold: player.gold,
            upgradeLevel: player.upgradeLevel || 0,
            goldUpgrade: getGoldUpgradeBonus(player.upgradeLevel || 0),
            shop: player.shop,
            stash: player.stash
          }
        })
      );
    }
  }

  room.pendingEvents = [];
  room.pendingCombatLogs = [];
}

const app = express();
app.get('/shared/giIconBundle.js', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(GI_ICON_BUNDLE_JS);
});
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

      const joinedMidGame = room.status === 'playing';
      const defaultClass = CLASS_IDS[room.players.size % CLASS_IDS.length];
      const activeStage = room.boss ? room.boss.stage : room.selectedStage;
      const player = {
        id: genId(),
        name: nickname,
        classId: defaultClass,
        needsClassPick: joinedMidGame,
        ws,
        gold: getPersonalStartGold(activeStage),
        upgradeLevel: 0,
        goldDamageBuffer: 0,
        passiveGoldFrac: 0,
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
          needsClassPick: joinedMidGame,
          grid: { cols: GRID_COLS, rows: GRID_ROWS },
          chatHistory: room.chatHistory,
          combatLogs: room.combatLogs
        })
      );

      broadcastChatMessage(room, {
        id: genId(),
        system: true,
        text: `${player.name} 加入了房間`,
        ts: Date.now()
      });
      return;
    }

    if (!currentRoom || !currentPlayer) return;

    if (msg.type === 'select_class') {
      if (CLASSES[msg.classId]) {
        currentPlayer.classId = msg.classId;
        currentPlayer.needsClassPick = false;
        currentPlayer.shop = rollShopForClass(msg.classId, getBossHpPercent(currentRoom));
        const tot = currentRoom.metrics.playerTotals.get(currentPlayer.id);
        if (tot) tot.classId = msg.classId;
        if (currentRoom.status === 'playing' && ws.readyState === WebSocket.OPEN) {
          const cls = CLASSES[msg.classId];
          ws.send(JSON.stringify({
            type: 'toast',
            text: `🎭 已選擇職業【${cls.icon} ${cls.name}】並刷新個人商店（不影響隊友戰局）`
          }));
        }
      }
      return;
    }

    if (msg.type === 'leave_room') {
      const leftName = currentPlayer.name;
      currentRoom.players.delete(currentPlayer.id);
      currentRoom.chatLimiter.reset(currentPlayer.id);
      if (currentRoom.players.size === 0) {
        rooms.delete(currentRoom.code);
      } else {
        broadcastChatMessage(currentRoom, {
          id: genId(),
          system: true,
          text: `${leftName} 離開了房間`,
          ts: Date.now()
        });
      }
      currentRoom = null;
      currentPlayer = null;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'left_room' }));
      }
      return;
    }

    if (msg.type === 'select_stage') {
      const st = Math.floor(Number(msg.stage));
      if (Number.isFinite(st) && st >= 1 && st <= BASE_STAGE_COUNT + 1 && currentRoom.status === 'lobby') {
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
      if (currentRoom.status === 'victory') {
        advanceNextStage(currentRoom);
      }
      return;
    }

    if (msg.type === 'back_to_lobby') {
      if (currentRoom.status === 'playing' && currentRoom.players.size > 1) {
        sendError('戰鬥進行中不可強制全房重開！若要退出請點「🚪 離開」，或點「🎭 職業」切換職業。');
        return;
      }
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

    if (msg.type === 'chat_send') {
      const rate = currentRoom.chatLimiter.allow(currentPlayer.id, Date.now());
      if (!rate.ok) {
        sendError('發言太快囉，請稍等一下再送出！');
        return;
      }
      const checked = validateChatPayload(msg, CHAT_STICKER_MAP);
      if (!checked.ok) {
        if (checked.reason === 'invalid_sticker') sendError('無效的貼圖代碼');
        return;
      }
      const cls = CLASSES[currentPlayer.classId] || CLASSES[CLASS_IDS[0]];
      broadcastChatMessage(currentRoom, {
        id: genId(),
        system: false,
        playerId: currentPlayer.id,
        senderName: currentPlayer.name,
        classId: currentPlayer.classId,
        classIcon: cls ? cls.icon : '💬',
        classColor: cls ? cls.color : '#cbd5e1',
        text: checked.text,
        stickerId: checked.stickerId,
        ts: Date.now()
      });
      return;
    }

    if (msg.type === 'cheer_reaction') {
      const def = CHEER_REACTIONS[String(msg.kind || '')];
      if (!def) return;
      const nowMs = Date.now();
      if (nowMs - (currentPlayer.lastCheerAt || 0) < 1200) return;
      currentPlayer.lastCheerAt = nowMs;
      currentRoom.pendingEvents.push({
        type: 'cheer_burst',
        senderName: currentPlayer.name,
        kind: def.id,
        icon: def.icon,
        label: def.label,
        color: def.color
      });
      return;
    }

    if (currentRoom.status !== 'playing') return;

    switch (msg.type) {
      case 'toggle_item_lock': {
        const item = currentRoom.boardItems.find((it) => it.id === msg.itemId);
        if (!item) return;
        if (item.ownerId !== currentPlayer.id) {
          return sendError('只能鎖定或解鎖自己擺放的裝備！');
        }
        item.chaosLocked = !item.chaosLocked;
        const def = ITEM_DEFS[item.key];
        currentRoom.pendingEvents.push({
          type: 'toast',
          text: item.chaosLocked
            ? `🔒 ${currentPlayer.name} 鎖定了【${def ? def.name : item.key}】（不受命運大輪盤轉化）`
            : `🔓 ${currentPlayer.name} 解除了【${def ? def.name : item.key}】的星塵保護鎖`
        });
        break;
      }

      case 'toggle_shop_lock': {
        const idx = Number(msg.shopIndex);
        const slot = currentPlayer.shop && currentPlayer.shop[idx];
        if (!slot || slot.bought) return;
        slot.locked = !slot.locked;
        break;
      }

      case 'chaos_roulette': {
        if (currentRoom.chaosDust < CHAOS_DUST_CONFIG.rouletteCost) {
          return sendError(`混沌星塵不足（需要 ${CHAOS_DUST_CONFIG.rouletteCost} 顆，目前 ${currentRoom.chaosDust} 顆）！`);
        }
        if (currentRoom.boardItems.length === 0) {
          return sendError('棋盤上尚未擺放任何道具，無法啟動命運大輪盤！');
        }
        const pickRes = pickChaosRouletteTarget(currentRoom.boardItems);
        if (!pickRes.target) {
          return sendError('棋盤上所有道具皆已🔒鎖定保護！請先解鎖至少 1 件再轉動命運大輪盤。');
        }
        currentRoom.chaosDust = clampChaosDust(currentRoom.chaosDust - CHAOS_DUST_CONFIG.rouletteCost);
        const target = pickRes.target;
        const targetDef = ITEM_DEFS[target.key];
        const mutation = rollChaosMutation(targetDef, Math.random, target.mutation ? target.mutation.id : null);
        target.mutation = mutation;
        refreshStaminaProfile(currentRoom);

        // 組裝 8 格輪盤切片（確保包含本次擲出的突變並精準停在 landingIndex）
        const decoys = CHAOS_MUTATIONS.filter((m) => m.id !== mutation.id)
          .sort(() => Math.random() - 0.5)
          .slice(0, 7);
        const landingIndex = Math.floor(Math.random() * 8);
        const wheelSlices = [];
        let decoyPtr = 0;
        for (let i = 0; i < 8; i++) {
          const src = i === landingIndex ? mutation : decoys[decoyPtr++];
          wheelSlices.push({
            id: src.id,
            name: src.name,
            icon: src.icon,
            tier: src.tier,
            color: src.color
          });
        }

        currentRoom.pendingEvents.push({
          type: 'chaos_roulette',
          casterName: currentPlayer.name,
          itemId: target.id,
          itemKey: target.key,
          itemName: targetDef ? targetDef.name : target.key,
          itemRarity: targetDef ? targetDef.rarity : 'common',
          mutation,
          wheelSlices,
          landingIndex
        });
        if (mutation.tier === 'blessed' || mutation.tier === 'cursed') {
          emitRoomHighlight(
            currentRoom,
            currentPlayer.name,
            mutation.tier === 'blessed'
              ? `🎰 ${currentPlayer.name} 歐皇附體！【${targetDef ? targetDef.name : target.key}】骰出【${mutation.name}】！`
              : `💀 ${currentPlayer.name} 輪盤翻車！【${targetDef ? targetDef.name : target.key}】抽到【${mutation.name}】！`,
            mutation.tier === 'blessed' ? 'blessed' : 'cursed',
            true
          );
        }
        break;
      }

      case 'refresh_shop': {
        if (currentPlayer.gold < REFRESH_COST) return sendError('個人金幣不足，無法刷新商店！');
        currentPlayer.gold -= REFRESH_COST;
        currentPlayer.shop = mergeShopWithFrozenSlots(
          currentPlayer.shop,
          rollShopForClass(currentPlayer.classId, getBossHpPercent(currentRoom))
        );
        break;
      }

      case 'gold_upgrade': {
        const curLvl = currentPlayer.upgradeLevel || 0;
        const curInfo = getGoldUpgradeBonus(curLvl);
        if (curInfo.isCapped) {
          return sendError(`個人淬鍊已達上限（+${curInfo.powerPct}% 效能）！`);
        }
        const cost = curInfo.nextCost;
        if (currentPlayer.gold < cost) {
          return sendError(`個人金幣不足（淬鍊 Lv.${curLvl + 1} 需要 ${cost}💰，目前 ${currentPlayer.gold}💰）！`);
        }
        currentPlayer.gold -= cost;
        currentPlayer.upgradeLevel = curLvl + 1;
        const nextInfo = getGoldUpgradeBonus(currentPlayer.upgradeLevel);
        const shieldGain = GOLD_UPGRADE_CONFIG.teamShieldPerUpgrade;
        currentRoom.team.shield += shieldGain;
        currentRoom.metrics.totalShield += shieldGain;
        refreshStaminaProfile(currentRoom);
        currentRoom.pendingEvents.push({
          type: 'gold_upgrade',
          playerId: currentPlayer.id,
          playerName: currentPlayer.name,
          level: nextInfo.level,
          powerPct: nextInfo.powerPct,
          hastePct: nextInfo.hastePct,
          shieldGain
        });
        break;
      }

      case 'buy_to_stash': {
        const slot = currentPlayer.shop[Number(msg.shopIndex)];
        if (!slot || slot.bought) return;
        const def = ITEM_DEFS[slot.key];
        if (currentPlayer.gold < def.cost) return sendError('個人金幣不足！');
        if (currentPlayer.stash.length >= 12) return sendError('個人暫存區已滿（上限 12 件）！');
        currentPlayer.gold -= def.cost;
        slot.bought = true;
        slot.locked = false;
        currentPlayer.stash.push({ id: genId(), key: slot.key, mutation: null, chaosLocked: false });
        if (def.rarity === 'epic' || def.rarity === 'legendary') {
          currentRoom.pendingEvents.push({
            type: 'rare_pull',
            playerId: currentPlayer.id,
            playerName: currentPlayer.name,
            itemName: def.name,
            rarity: def.rarity
          });
        }
        break;
      }

      case 'buy_and_place': {
        const slot = currentPlayer.shop[Number(msg.shopIndex)];
        if (!slot || slot.bought) return;
        const def = ITEM_DEFS[slot.key];
        const x = Number(msg.x);
        const y = Number(msg.y);
        const rotation = ((Number(msg.rotation) || 0) % 4 + 4) % 4;
        if (currentPlayer.gold < def.cost) return sendError('個人金幣不足！');
        if (!canPlace(currentRoom.boardItems, slot.key, x, y, rotation)) return sendError('無法放置（重疊或超出邊界）');

        currentPlayer.gold -= def.cost;
        slot.bought = true;
        slot.locked = false;
        const newId = genId();
        currentRoom.boardItems.push({
          id: newId,
          key: slot.key,
          x,
          y,
          rotation,
          ownerId: currentPlayer.id,
          ownerName: currentPlayer.name,
          ownerClassId: currentPlayer.classId,
          chaosLocked: false,
          removeLockRemaining: REMOVE_LOCK_DURATION,
          cdElapsed: 0,
          effectiveCooldown: def.cooldown,
          effectiveStaminaCost: def.staminaCost,
          outOfStamina: false,
          pantingRemaining: 0,
          mutation: null,
          adjMods: [],
          adjSummary: { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0, staminaReducePct: 0 }
        });
        computeAdjacency(currentRoom);
        currentRoom.pendingEvents.push({
          type: 'item_placed',
          itemId: newId,
          playerId: currentPlayer.id,
          itemName: def.name,
          rarity: def.rarity,
          linksCount: countItemLinks(currentRoom, newId),
          isBuy: true
        });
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
        const newId = genId();
        currentRoom.boardItems.push({
          id: newId,
          key: st.key,
          x,
          y,
          rotation,
          ownerId: currentPlayer.id,
          ownerName: currentPlayer.name,
          ownerClassId: currentPlayer.classId,
          chaosLocked: Boolean(st.chaosLocked),
          removeLockRemaining: REMOVE_LOCK_DURATION,
          cdElapsed: 0,
          effectiveCooldown: def.cooldown,
          effectiveStaminaCost: def.staminaCost,
          outOfStamina: false,
          pantingRemaining: 0,
          mutation: st.mutation || null,
          adjMods: [],
          adjSummary: { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0, staminaReducePct: 0 }
        });
        computeAdjacency(currentRoom);
        currentRoom.pendingEvents.push({
          type: 'item_placed',
          itemId: newId,
          playerId: currentPlayer.id,
          itemName: def.name,
          rarity: def.rarity,
          linksCount: countItemLinks(currentRoom, newId),
          isBuy: false
        });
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
        const def = ITEM_DEFS[item.key];
        currentRoom.pendingEvents.push({
          type: 'item_placed',
          itemId: item.id,
          playerId: currentPlayer.id,
          itemName: def ? def.name : item.key,
          rarity: def ? def.rarity : 'common',
          linksCount: countItemLinks(currentRoom, item.id),
          isBuy: false
        });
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
        currentPlayer.stash.push({
          id: genId(),
          key: item.key,
          mutation: item.mutation || null,
          chaosLocked: Boolean(item.chaosLocked)
        });
        computeAdjacency(currentRoom);
        break;
      }

      case 'sell_stash': {
        const idx = currentPlayer.stash.findIndex((s) => s.id === msg.stashId);
        if (idx === -1) return;
        const [removed] = currentPlayer.stash.splice(idx, 1);
        currentPlayer.gold += Math.floor(ITEM_DEFS[removed.key].cost / 2);
        break;
      }
    }
  });

  ws.on('close', () => {
    if (currentRoom && currentPlayer) {
      const leftName = currentPlayer.name;
      currentRoom.players.delete(currentPlayer.id);
      currentRoom.chatLimiter.reset(currentPlayer.id);
      if (currentRoom.players.size === 0) {
        rooms.delete(currentRoom.code);
      } else {
        broadcastChatMessage(currentRoom, {
          id: genId(),
          system: true,
          text: `${leftName} 離開了房間`,
          ts: Date.now()
        });
      }
    }
  });
});

setInterval(() => {
  for (const room of rooms.values()) tickRoom(room);
}, 1000 / TICK_RATE);

server.listen(PORT, () => {
  console.log(`Backpack Co-op Boss server listening on port ${PORT}`);
});
