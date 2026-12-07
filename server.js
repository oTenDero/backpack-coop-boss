const http = require('http');
const path = require('path');
const express = require('express');
const WebSocket = require('ws');

const StatPipeline = require('./shared/statPipeline');
const { STAGES, CLASSES, ITEM_DEFS, CLASS_ITEMS, getRotatedGeometry } = require('./shared/classesAndItems');

const PORT = process.env.PORT || 3000;
const TICK_RATE = 20;
const DT = 1 / TICK_RATE;

const GRID_COLS = 14;
const GRID_ROWS = 10;
const MAX_PLAYERS = 8;
const REMOVE_LOCK_DURATION = 3.0;
const REFRESH_COST = 2;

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
  for (let i = 0; i < 3; i++) {
    const key = pool[Math.floor(Math.random() * pool.length)];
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
    chargeTimer: cfg.chargeInterval * 0.65,
    charging: null
  };
}

function createRoom(code) {
  const pipeline = new StatPipeline();

  pipeline.registerProvider('adjacency', (ctx) => {
    if (!ctx.item || !ctx.item.adjMods) return [];
    return ctx.item.adjMods;
  });

  pipeline.registerProvider('class_passive', (ctx) => {
    const cls = CLASSES[ctx.ownerClassId];
    if (!cls || typeof cls.passiveMods !== 'function') return [];
    return cls.passiveMods(ctx);
  });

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
    status: 'lobby', // 'lobby' | 'playing' | 'victory' | 'defeat'
    selectedStage: 1,
    paused: false,
    pausedBy: '',
    players: new Map(),
    boardItems: [],
    links: [],
    gold: 32,
    goldDamageBuffer: 0,
    passiveGoldTimer: 0,
    elapsedTime: 0,
    overdriveRemaining: 0,
    tacticCooldowns: { overdrive: 0, fortify: 0, breathe: 0 },
    team: { hp: 300, maxHp: 300, shield: 0, stamina: 100, maxStamina: 100, staminaRegen: 5 },
    boss: buildBossForStage(1),
    metrics: { totalDamage: 0, totalHeal: 0, totalShield: 0, recentLog: [] },
    pendingEvents: []
  };
}

// 全新開局（重設背包與金幣）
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
  room.overdriveRemaining = 0;
  room.tacticCooldowns = { overdrive: 0, fortify: 0, breathe: 0 };
  room.team = { hp: 300, maxHp: 300, shield: 0, stamina: 100, maxStamina: 100, staminaRegen: 5 };
  room.boss = buildBossForStage(cfg.stage);
  room.metrics = { totalDamage: 0, totalHeal: 0, totalShield: 0, recentLog: [] };
  room.pendingEvents = [
    { type: 'banner', text: `第 ${cfg.stage} 關開始！迎戰【${cfg.name}】（HP ${cfg.hp}）！` }
  ];

  for (const p of room.players.values()) {
    p.shop = rollShopForClass(p.classId);
    p.stash = [];
    p.triggerCounter = 0;
  }
}

// 連戰下一關（保留目前背包陣型、暫存區與金幣，全隊回滿血並發放通關賞金）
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
  room.overdriveRemaining = 0;
  room.tacticCooldowns = { overdrive: 0, fortify: 0, breathe: 0 };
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
  let incoming = rawDamage;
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

    // 2. Boss 階段成長
    const newPhase = Math.floor(room.elapsedTime / stageCfg.phaseInterval) + 1;
    if (newPhase > room.boss.phase) {
      room.boss.phase = newPhase;
      room.boss.attackDamage = stageCfg.attackDamage + (newPhase - 1) * stageCfg.phaseAtkStep;
      room.boss.attackInterval = Math.max(1.3, Number((stageCfg.attackInterval - (newPhase - 1) * 0.28).toFixed(2)));
      room.pendingEvents.push({
        type: 'phase',
        text: `⚠️ ${room.boss.name} 進入第 ${newPhase} 階段！攻擊力飆升至 ${room.boss.attackDamage}！`
      });
    }

    // 3. Boss 專屬環境光環（再生 / 威壓抽體力）
    if (stageCfg.regenPer3s > 0 && room.boss.hp < room.boss.maxHp) {
      room.boss.regenTimer += DT;
      if (room.boss.regenTimer >= 3.0) {
        room.boss.regenTimer -= 3.0;
        room.boss.hp = Math.min(room.boss.maxHp, room.boss.hp + stageCfg.regenPer3s);
        room.pendingEvents.push({ type: 'boss_regen', amount: stageCfg.regenPer3s });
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

    // 4. 體力恢復
    room.team.stamina = Math.min(
      room.team.maxStamina,
      room.team.stamina + room.team.staminaRegen * DT
    );

    // 5. 道具結算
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

        let rawDmg = def.damage > 0 ? Math.round(room.statPipeline.evaluate('damage', def.damage, ctx)) : 0;
        let dmg = rawDmg > 0 ? Math.max(1, rawDmg - stageCfg.armorFlat) : 0;
        let shd = def.shield > 0 ? Math.round(room.statPipeline.evaluate('shield', def.shield, ctx)) : 0;
        let heal = def.heal > 0 ? Math.round(room.statPipeline.evaluate('heal', def.heal, ctx)) : 0;
        let stamGain = def.staminaGain > 0 ? Math.round(room.statPipeline.evaluate('staminaGain', def.staminaGain, ctx)) : 0;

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
          }
        }

        if (dmg > 0) {
          room.boss.hp = Math.max(0, room.boss.hp - dmg);
          room.metrics.totalDamage += dmg;
          room.goldDamageBuffer += dmg;
          const earned = Math.floor(room.goldDamageBuffer / 22);
          if (earned > 0) {
            room.goldDamageBuffer -= earned * 22;
            room.gold += earned;
          }

          if (room.boss.charging) {
            room.boss.charging.damageTaken += dmg;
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
        }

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
          stamGain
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

    // 6. Boss 攻擊與蓄力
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
          currentRoom.pendingEvents.push({ type: 'toast', text: `${currentPlayer.name} 發動「🔥 全力猛攻」！5秒內冷卻速度 +35%！` });
        } else if (key === 'fortify') {
          currentRoom.team.shield += 38;
          currentRoom.metrics.totalShield += 38;
          currentRoom.pendingEvents.push({ type: 'toast', text: `${currentPlayer.name} 發動「🛡️ 緊急鐵壁」！全隊獲得 +38 護盾！` });
        } else if (key === 'breathe') {
          currentRoom.team.stamina = Math.min(currentRoom.team.maxStamina, currentRoom.team.stamina + 45);
          currentRoom.pendingEvents.push({ type: 'toast', text: `${currentPlayer.name} 發動「⚡ 戰術調息」！全隊恢復 +45 體力！` });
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
