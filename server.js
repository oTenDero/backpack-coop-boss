const http = require('http');
const path = require('path');
const express = require('express');
const WebSocket = require('ws');

const StatPipeline = require('./shared/statPipeline');
const { CLASSES, ITEM_DEFS, CLASS_ITEMS, getRotatedGeometry } = require('./shared/classesAndItems');

const PORT = process.env.PORT || 3000;
const TICK_RATE = 20;
const DT = 1 / TICK_RATE;

const GRID_COLS = 14;
const GRID_ROWS = 10;
const MAX_PLAYERS = 8;
const REMOVE_LOCK_DURATION = 3.0;
const REFRESH_COST = 2;

const CLASS_IDS = Object.keys(CLASSES);

// 全隊戰術指令定義
const TACTICS_DEFS = {
  overdrive: { key: 'overdrive', name: '🔥 全力猛攻', cooldown: 28, duration: 5.0, desc: '5秒內全隊道具冷卻速度 +35%，但體力消耗 +20%' },
  fortify: { key: 'fortify', name: '🛡️ 緊急鐵壁', cooldown: 24, duration: 0, desc: '立即為全隊附加 38 點護盾' },
  breathe: { key: 'breathe', name: '⚡ 戰術調息', cooldown: 24, duration: 0, desc: '立即為全隊恢復 45 點體力' }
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

  // 3. 全隊戰術指令增益（示範外部系統無痛接入 StatPipeline）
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
    paused: false,
    pausedBy: '',
    players: new Map(),
    boardItems: [],
    links: [],
    gold: 30,
    goldDamageBuffer: 0,
    passiveGoldTimer: 0,
    elapsedTime: 0,
    overdriveRemaining: 0,
    tacticCooldowns: { overdrive: 0, fortify: 0, breathe: 0 },
    team: { hp: 280, maxHp: 280, shield: 0, stamina: 100, maxStamina: 100, staminaRegen: 5 },
    boss: {
      name: '深淵鍛造巨像',
      hp: 3400,
      maxHp: 3400,
      phase: 1,
      attackDamage: 18,
      attackInterval: 3.5,
      attackTimer: 0,
      stunTimer: 0,
      chargeTimer: 14.0,
      charging: null
    },
    metrics: { totalDamage: 0, totalHeal: 0, totalShield: 0, recentLog: [] },
    pendingEvents: []
  };
}

function startBattle(room) {
  room.status = 'playing';
  room.paused = false;
  room.pausedBy = '';
  room.boardItems = [];
  room.links = [];
  room.gold = 30;
  room.goldDamageBuffer = 0;
  room.passiveGoldTimer = 0;
  room.elapsedTime = 0;
  room.overdriveRemaining = 0;
  room.tacticCooldowns = { overdrive: 0, fortify: 0, breathe: 0 };
  room.team = { hp: 280, maxHp: 280, shield: 0, stamina: 100, maxStamina: 100, staminaRegen: 5 };
  room.boss = {
    name: '深淵鍛造巨像',
    hp: 3400,
    maxHp: 3400,
    phase: 1,
    attackDamage: 18,
    attackInterval: 3.5,
    attackTimer: 0,
    stunTimer: 0,
    chargeTimer: 14.0,
    charging: null
  };
  room.metrics = { totalDamage: 0, totalHeal: 0, totalShield: 0, recentLog: [] };
  room.pendingEvents = [{ type: 'banner', text: '戰鬥開始！善用戰術指令打斷 Boss 蓄力！' }];

  for (const p of room.players.values()) {
    p.shop = rollShopForClass(p.classId);
    p.stash = [];
    p.triggerCounter = 0;
  }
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

    // 2. Boss 階段成長（每 30 秒）
    const newPhase = Math.floor(room.elapsedTime / 30) + 1;
    if (newPhase > room.boss.phase) {
      room.boss.phase = newPhase;
      room.boss.attackDamage = 18 + (newPhase - 1) * 11;
      room.boss.attackInterval = Math.max(1.6, Number((3.5 - (newPhase - 1) * 0.35).toFixed(2)));
      room.pendingEvents.push({
        type: 'phase',
        text: `Boss 進入第 ${newPhase} 階段！攻擊力提升至 ${room.boss.attackDamage}`
      });
    }

    // 3. 體力恢復
    room.team.stamina = Math.min(
      room.team.maxStamina,
      room.team.stamina + room.team.staminaRegen * DT
    );

    // 4. 道具拔出鎖定與獨立冷卻結算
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

        let dmg = def.damage > 0 ? Math.round(room.statPipeline.evaluate('damage', def.damage, ctx)) : 0;
        let shd = def.shield > 0 ? Math.round(room.statPipeline.evaluate('shield', def.shield, ctx)) : 0;
        let heal = def.heal > 0 ? Math.round(room.statPipeline.evaluate('heal', def.heal, ctx)) : 0;
        let stamGain = def.staminaGain > 0 ? Math.round(room.statPipeline.evaluate('staminaGain', def.staminaGain, ctx)) : 0;

        // 職業專屬觸發被動（每個職業自己的回血手段）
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
          const earned = Math.floor(room.goldDamageBuffer / 20);
          if (earned > 0) {
            room.goldDamageBuffer -= earned * 20;
            room.gold += earned;
          }

          if (room.boss.charging) {
            room.boss.charging.damageTaken += dmg;
            if (room.boss.charging.damageTaken >= room.boss.charging.damageNeeded) {
              room.boss.charging = null;
              room.boss.stunTimer = 2.5;
              room.gold += 5;
              room.pendingEvents.push({
                type: 'banner',
                text: '⚡ 成功打斷 Boss 蓄力！Boss 暈眩 2.5 秒並掉落 +5 金幣！'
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
          room.pendingEvents.push({ type: 'banner', text: '勝利！全隊成功擊倒深淵鍛造巨像！' });
          break;
        }
      }
    }

    // 5. Boss 行動（暈眩 / 蓄力打斷 / 普通攻擊）
    if (room.status === 'playing') {
      if (room.boss.stunTimer > 0) {
        room.boss.stunTimer = Math.max(0, room.boss.stunTimer - DT);
      } else {
        if (!room.boss.charging) {
          room.boss.chargeTimer -= DT;
          if (room.boss.chargeTimer <= 0) {
            room.boss.chargeTimer = 22.0;
            const needed = 85 + room.boss.phase * 35;
            const bigDmg = 45 + room.boss.phase * 15;
            room.boss.charging = {
              remaining: 6.0,
              maxTime: 6.0,
              damageNeeded: needed,
              damageTaken: 0,
              bigDamage: bigDmg
            };
            room.pendingEvents.push({
              type: 'toast',
              text: `⚠️ Boss 開始蓄力重擊！6 秒內造成 ${needed} 傷害即可打斷！`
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
              label: 'Boss 毀滅重擊',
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
            label: 'Boss 攻擊',
            blocked: res.blocked,
            hpLost: res.hpLost
          });
        }

        if (room.team.hp <= 0) {
          room.status = 'defeat';
          room.pendingEvents.push({ type: 'banner', text: '全隊陣亡！可點擊「重新開局」或「返回大廳」。' });
        }
      }
    }
  }

  // 6. 廣播狀態
  const sharedState = {
    code: room.code,
    status: room.status,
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
      name: room.boss.name,
      hp: Math.round(room.boss.hp),
      maxHp: room.boss.maxHp,
      phase: room.boss.phase,
      attackDamage: room.boss.attackDamage,
      attackInterval: room.boss.attackInterval,
      attackTimer: Number(room.boss.attackTimer.toFixed(2)),
      nextPhaseIn: Number((30 - (room.elapsedTime % 30)).toFixed(1)),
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

    if (msg.type === 'start_game' || msg.type === 'restart') {
      startBattle(currentRoom);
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
    if (currentRoom.paused) {
      sendError('遊戲暫停中，請先恢復戰鬥再進行操作');
      return;
    }

    switch (msg.type) {
      case 'use_tactic': {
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
