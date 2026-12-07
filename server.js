const http = require('http');
const path = require('path');
const express = require('express');
const WebSocket = require('ws');

const StatPipeline = require('./shared/statPipeline');
const { STATUS_DEFS, STAGES, CLASSES, ITEM_DEFS, CLASS_ITEMS, getRotatedGeometry } = require('./shared/classesAndItems');

const PORT = process.env.PORT || 3000;
const TICK_RATE = 20;
const DT = 1 / TICK_RATE;

const GRID_COLS = 14;
const GRID_ROWS = 10;
const MAX_PLAYERS = 8;
const REMOVE_LOCK_DURATION = 3.0;
const REFRESH_COST = 2;
const SHOP_SLOTS = 4; // 擴充為 4 格商店方便湊狀態連動

const CLASS_IDS = Object.keys(CLASSES);

const TACTICS_DEFS = {
  overdrive: { key: 'overdrive', name: '🔥 全力猛攻', cooldown: 28, duration: 5.0 },
  fortify: { key: 'fortify', name: '🛡️ 緊急鐵壁', cooldown: 24, duration: 0 },
  breathe: { key: 'breathe', name: '⚡ 戰術調息', cooldown: 24, duration: 0 }
};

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

function rollShopForClass(classId) {
  const pool = CLASS_ITEMS[classId] || CLASS_ITEMS[CLASS_IDS[0]];
  const shop = [];
  const picked = new Set();
  for (let i = 0; i < SHOP_SLOTS; i++) {
    let key = pool[Math.floor(Math.random() * pool.length)];
    for (let tries = 0; tries < 5 && picked.has(key); tries++) {
      key = pool[Math.floor(Math.random() * pool.length)];
    }
    picked.add(key);
    shop.push({ key, bought: false });
  }
  return shop;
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

  // 1. 道具鄰接加成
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

  // 3. 團隊正面 & Boss 負面狀態自動接入數值管線！
  pipeline.registerProvider('status_effects', (ctx) => {
    const r = ctx.room;
    if (!r) return [];
    const mods = [];
    const tb = r.teamBuffs;
    const bd = r.bossDebuffs;

    if (tb.might > 0) mods.push({ stat: 'damage', op: 'add', value: tb.might * 2 });
    if (tb.fortify > 0) mods.push({ stat: 'shield', op: 'add', value: tb.fortify * 2 });
    if (tb.haste > 0) mods.push({ stat: 'cooldownSpeed', op: 'pctAdd', value: tb.haste * 0.02 });
    if (bd.vulnerable > 0) mods.push({ stat: 'damage', op: 'pctAdd', value: bd.vulnerable * 0.02 });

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

  return {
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
    teamBuffs: { might: 0, fortify: 0, haste: 0, regen: 0, focus: 0 },
    bossDebuffs: { bleed: 0, poison: 0, burn: 0, vulnerable: 0, weaken: 0, shock: 0 },
    team: { hp: 320, maxHp: 320, shield: 0, stamina: 100, maxStamina: 100, staminaRegen: 5 },
    boss: buildBossForStage(1),
    metrics: { totalDamage: 0, totalHeal: 0, totalShield: 0, recentLog: [] },
    pendingEvents: []
  };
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
  room.teamBuffs = { might: 0, fortify: 0, haste: 0, regen: 0, focus: 0 };
  room.bossDebuffs = { bleed: 0, poison: 0, burn: 0, vulnerable: 0, weaken: 0, shock: 0 };
  room.team = { hp: 320, maxHp: 320, shield: 0, stamina: 100, maxStamina: 100, staminaRegen: 5 };
  room.boss = buildBossForStage(cfg.stage);
  room.metrics = { totalDamage: 0, totalHeal: 0, totalShield: 0, recentLog: [] };
  room.pendingEvents = [
    { type: 'banner', text: `第 ${cfg.stage} 關開始！迎戰【${cfg.name}】（每 ${cfg.cleanseInterval}s 會淨化負面）` }
  ];

  for (const p of room.players.values()) {
    p.shop = rollShopForClass(p.classId);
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
  room.teamBuffs = { might: 0, fortify: 0, haste: 0, regen: 0, focus: 0 };
  room.bossDebuffs = { bleed: 0, poison: 0, burn: 0, vulnerable: 0, weaken: 0, shock: 0 };
  room.team.hp = room.team.maxHp;
  room.team.shield = 0;
  room.team.stamina = room.team.maxStamina;
  room.boss = buildBossForStage(nextNum);
  room.metrics.recentLog = [];

  for (const it of room.boardItems) {
    it.cdElapsed = 0;
    it.outOfStamina = false;
  }
  for (const p of room.players.values()) {
    p.shop = rollShopForClass(p.classId);
  }

  room.pendingEvents = [
    {
      type: 'banner',
      text: `🔥 進入第 ${nextNum} 關【${cfg.name}】（HP ${cfg.hp}）！全隊回滿並獲得 +${bonus}💰 賞金！`
    }
  ];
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
  return { blocked, hpLost: incoming };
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

function computeAdjacency(room) {
  const cellToItem = new Map();
  for (const item of room.boardItems) {
    for (const c of getOccupiedCells(item)) {
      cellToItem.set(`${c.x},${c.y}`, item);
    }
    item.adjMods = [];
    item.adjSummary = { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0 };
  }

  const links = [];
  const applyEffect = (targetItem, stat, val) => {
    if (stat === 'haste') {
      targetItem.adjMods.push({ stat: 'cooldownSpeed', op: 'pctAdd', value: val });
      targetItem.adjSummary.hastePct += Math.round(val * 100);
    } else if (stat === 'damage') {
      targetItem.adjMods.push({ stat: 'damage', op: 'add', value: val });
      targetItem.adjSummary.bonusDamage += val;
    } else if (stat === 'shield') {
      targetItem.adjMods.push({ stat: 'shield', op: 'add', value: val });
      targetItem.adjSummary.bonusShield += val;
    } else if (stat === 'allPower') {
      targetItem.adjMods.push({ stat: 'damage', op: 'add', value: val });
      targetItem.adjMods.push({ stat: 'shield', op: 'add', value: val });
      targetItem.adjMods.push({ stat: 'heal', op: 'add', value: val });
      targetItem.adjSummary.bonusDamage += val;
      targetItem.adjSummary.bonusShield += val;
      targetItem.adjSummary.bonusHeal += val;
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
      if (def.star.target === 'all' || nbDef.type === def.star.target) {
        matchedNeighbors.add(nb);
      }
    }

    for (const nb of matchedNeighbors) {
      if (def.star.mode === 'self') {
        applyEffect(item, def.star.stat, def.star.value);
        links.push({ fromId: nb.id, toId: item.id, kind: def.star.stat });
      } else {
        applyEffect(nb, def.star.stat, def.star.value);
        links.push({ fromId: item.id, toId: nb.id, kind: def.star.stat });
      }
    }
  }

  room.links = links;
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

    // 2. 每 1.0 秒結算 Boss 持續傷害（流血、中毒、燃燒）
    room.dotTimer += DT;
    if (room.dotTimer >= 1.0) {
      room.dotTimer -= 1.0;
      const bd = room.bossDebuffs;
      const dotDmg = (bd.bleed || 0) * 3 + (bd.poison || 0) * 3 + (bd.burn || 0) * 4;
      if (dotDmg > 0) {
        dealDirectDamageToBoss(room, dotDmg);
        room.metrics.recentLog.push({ t: room.elapsedTime, dmg: dotDmg, heal: 0, shield: 0 });
        room.pendingEvents.push({ type: 'dot_tick', amount: dotDmg });
      }
    }

    // 3. 每 2.0 秒結算「再生」治療，以及所有正負面狀態自然衰減 1 層
    room.decayTimer += DT;
    if (room.decayTimer >= 2.0) {
      room.decayTimer -= 2.0;

      if (room.teamBuffs.regen > 0) {
        const regenHeal = room.teamBuffs.regen * 2;
        room.team.hp = Math.min(room.team.maxHp, room.team.hp + regenHeal);
        room.metrics.totalHeal += regenHeal;
        room.metrics.recentLog.push({ t: room.elapsedTime, dmg: 0, heal: regenHeal, shield: 0 });
        room.pendingEvents.push({ type: 'regen_tick', amount: regenHeal });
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

    // 6. Boss 專屬環境光環（中毒會使 Boss 再生減半）
    if (stageCfg.regenPer3s > 0 && room.boss.hp < room.boss.maxHp) {
      room.boss.regenTimer += DT;
      if (room.boss.regenTimer >= 3.0) {
        room.boss.regenTimer -= 3.0;
        const regenAmt = room.bossDebuffs.poison > 0 ? Math.floor(stageCfg.regenPer3s * 0.5) : stageCfg.regenPer3s;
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

    // 7. 體力恢復
    room.team.stamina = Math.min(
      room.team.maxStamina,
      room.team.stamina + room.team.staminaRegen * DT
    );

    // 8. 道具冷卻與狀態連動結算
    for (const item of room.boardItems) {
      if (item.removeLockRemaining > 0) {
        item.removeLockRemaining = Math.max(0, item.removeLockRemaining - DT);
      }

      const def = ITEM_DEFS[item.key];
      if (!def || def.cooldown <= 0) {
        item.outOfStamina = false;
        continue;
      }

      const ctx = { item, def, ownerClassId: item.ownerClassId, room };
      const speedMult = room.statPipeline.evaluate('cooldownSpeed', 1.0, ctx);
      const effectiveCd = Math.max(0.25, def.cooldown / speedMult);
      item.effectiveCooldown = effectiveCd;
      item.cdElapsed = Math.min(effectiveCd, item.cdElapsed + DT);

      if (item.cdElapsed >= effectiveCd) {
        const stamCost = def.staminaCost > 0
          ? Number(room.statPipeline.evaluate('staminaCost', def.staminaCost, ctx).toFixed(1))
          : 0;

        if (stamCost > 0 && room.team.stamina < stamCost) {
          item.outOfStamina = true;
          continue;
        }

        const teamStaminaBefore = room.team.stamina;
        room.team.stamina = Math.max(0, room.team.stamina - stamCost);
        item.cdElapsed = 0;
        item.outOfStamina = false;

        let baseDmg = def.damage > 0 ? room.statPipeline.evaluate('damage', def.damage, ctx) : 0;
        let shd = def.shield > 0 ? Math.round(room.statPipeline.evaluate('shield', def.shield, ctx)) : 0;
        let heal = def.heal > 0 ? Math.round(room.statPipeline.evaluate('heal', def.heal, ctx)) : 0;
        let stamGain = def.staminaGain > 0 ? Math.round(room.statPipeline.evaluate('staminaGain', def.staminaGain, ctx)) : 0;

        // 施加道具內建正負面狀態
        if (def.addBuff) addTeamBuff(room, def.addBuff.id, def.addBuff.stacks);
        if (def.addBuff2) addTeamBuff(room, def.addBuff2.id, def.addBuff2.stacks);
        if (def.addDebuff) addBossDebuff(room, def.addDebuff.id, def.addDebuff.stacks);
        if (def.addDebuff2) addBossDebuff(room, def.addDebuff2.id, def.addDebuff2.stacks);

        // 處理道具專屬狀態連動（共鳴增幅 / 引爆消耗 / 條件追加）
        let comboBurstDmg = 0;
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

        // 暴擊判定（每層專注 +3% 暴擊率）
        let isCrit = false;
        let totalRawDmg = Math.round(baseDmg) + comboBurstDmg;
        if (totalRawDmg > 0) {
          const critChance = Math.min(0.85, (room.teamBuffs.focus || 0) * 0.03);
          if (critChance > 0 && Math.random() < critChance) {
            isCrit = true;
            totalRawDmg = Math.round(totalRawDmg * 1.6);
          }
        }

        // 感電追加傷害（Boss 每次受擊額外承受 感電層數 × 2）
        const shockBonus = totalRawDmg > 0 ? (room.bossDebuffs.shock || 0) * 2 : 0;
        const dmg = totalRawDmg > 0 ? Math.max(1, totalRawDmg - stageCfg.armorFlat) + shockBonus : 0;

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
            shd += bonus.shield || 0;
            stamGain += bonus.stamGain || 0;
            if (bonus.addBuff) addTeamBuff(room, bonus.addBuff.id, bonus.addBuff.stacks);
            if (bonus.addBuff2) addTeamBuff(room, bonus.addBuff2.id, bonus.addBuff2.stacks);
            if (bonus.addDebuff) addBossDebuff(room, bonus.addDebuff.id, bonus.addDebuff.stacks);
          }
        }

        if (dmg > 0) dealDirectDamageToBoss(room, dmg);
        if (shd > 0) {
          room.team.shield += shd;
          room.metrics.totalShield += shd;
        }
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

    // 9. 檢查是否因 DoT 擊殺 Boss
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

    // 10. Boss 攻擊與蓄力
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
              blocked: res.blocked,
              hpLost: res.hpLost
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
            blocked: res.blocked,
            hpLost: res.hpLost
          });
        }

        if (room.team.hp <= 0) {
          room.status = 'defeat';
          room.pendingEvents.push({ type: 'banner', text: '💀 全隊陣亡！可點擊「重開本關」或「返回大廳」。' });
        }
      }
    }
  }

  const stageCfg = STAGES[room.boss.stage] || STAGES[1];
  const sharedState = {
    code: room.code,
    status: room.status,
    selectedStage: room.selectedStage,
    paused: room.paused,
    pausedBy: room.pausedBy,
    elapsedTime: Number(room.elapsedTime.toFixed(1)),
    gold: room.gold,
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
      maxStamina: room.team.maxStamina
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
      outOfStamina: Boolean(it.outOfStamina),
      adjSummary: it.adjSummary || { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0 }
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
      const nickname = String(msg.name || '').trim().slice(0, 16) || '冒險者';
      const roomCode = String(msg.room || '').trim().toUpperCase().slice(0, 12) || 'BOSS01';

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
        shop: rollShopForClass(defaultClass),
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
          currentPlayer.shop = rollShopForClass(msg.classId);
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
          currentRoom.pendingEvents.push({ type: 'toast', text: `${currentPlayer.name} 發動「🛡️ 緊急鐵壁」！獲得 +38 護盾與 3 層堅壁！` });
        } else if (key === 'breathe') {
          currentRoom.team.stamina = Math.min(currentRoom.team.maxStamina, currentRoom.team.stamina + 45);
          addTeamBuff(currentRoom, 'focus', 3);
          currentRoom.pendingEvents.push({ type: 'toast', text: `${currentPlayer.name} 發動「⚡ 戰術調息」！恢復 +45 體力與 3 層專注！` });
        }
        break;
      }

      case 'refresh_shop': {
        if (currentRoom.gold < REFRESH_COST) return sendError('全隊金幣不足，無法刷新商店！');
        currentRoom.gold -= REFRESH_COST;
        currentPlayer.shop = rollShopForClass(currentPlayer.classId);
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
          outOfStamina: false,
          adjMods: [],
          adjSummary: { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0 }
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
          outOfStamina: false,
          adjMods: [],
          adjSummary: { bonusDamage: 0, bonusShield: 0, bonusHeal: 0, hastePct: 0 }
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
