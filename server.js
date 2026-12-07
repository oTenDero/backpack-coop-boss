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
const REMOVE_LOCK_DURATION = 3.0; // 放入後 3 秒才能拔出（移動免冷卻）
const REFRESH_COST = 2;

const CLASS_IDS = Object.keys(CLASSES);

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

// === 建立房間並掛載 StatPipeline ===
function createRoom(code) {
  const pipeline = new StatPipeline();

  // 1. 註冊「道具鄰接加成」修正提供者
  pipeline.registerProvider('adjacency', (ctx) => {
    if (!ctx.item || !ctx.item.adjMods) return [];
    return ctx.item.adjMods;
  });

  // 2. 註冊「職業被動」修正提供者
  pipeline.registerProvider('class_passive', (ctx) => {
    const cls = CLASSES[ctx.ownerClassId];
    if (!cls || typeof cls.passiveMods !== 'function') return [];
    return cls.passiveMods(ctx);
  });

  // 【未來擴充示範】之後若要加天賦系統1、天賦系統2，只要在這裡加一行 registerProvider，
  // 戰鬥迴圈內的所有傷害、治療、護盾、冷卻計算完全不需要改動：
  // pipeline.registerProvider('talent_system_1', (ctx) => getTalent1Mods(ctx.owner));

  return {
    code,
    statPipeline: pipeline,
    status: 'lobby', // 'lobby' | 'playing' | 'victory' | 'defeat'
    players: new Map(),
    boardItems: [],
    links: [],
    gold: 30,
    goldDamageBuffer: 0,
    passiveGoldTimer: 0,
    elapsedTime: 0,
    team: { hp: 280, maxHp: 280, shield: 0, stamina: 100, maxStamina: 100, staminaRegen: 5 },
    boss: {
      name: '深淵鍛造巨像',
      hp: 3200,
      maxHp: 3200,
      phase: 1,
      attackDamage: 18,
      attackInterval: 3.5,
      attackTimer: 0
    },
    metrics: {
      totalDamage: 0,
      totalHeal: 0,
      totalShield: 0,
      recentLog: [] // { t, dmg, heal, shield } 用於計算近 5 秒 DPS/HPS/SPS
    },
    pendingEvents: []
  };
}

function startBattle(room) {
  room.status = 'playing';
  room.boardItems = [];
  room.links = [];
  room.gold = 30;
  room.goldDamageBuffer = 0;
  room.passiveGoldTimer = 0;
  room.elapsedTime = 0;
  room.team = { hp: 280, maxHp: 280, shield: 0, stamina: 100, maxStamina: 100, staminaRegen: 5 };
  room.boss = {
    name: '深淵鍛造巨像',
    hp: 3200,
    maxHp: 3200,
    phase: 1,
    attackDamage: 18,
    attackInterval: 3.5,
    attackTimer: 0
  };
  room.metrics = { totalDamage: 0, totalHeal: 0, totalShield: 0, recentLog: [] };
  room.pendingEvents = [{ type: 'banner', text: '戰鬥開始！合力擊敗深淵鍛造巨像！' }];

  for (const p of room.players.values()) {
    p.shop = rollShopForClass(p.classId);
    p.stash = [];
  }
}

// === 事件驅動：僅在棋盤道具變動時重算鄰接加成 ===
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

// === 計算目前即時 DPS / HPS / SPS ===
function getLiveMetrics(room) {
  const cutoff = room.elapsedTime - 5.0;
  while (room.metrics.recentLog.length > 0 && room.metrics.recentLog[0].t < cutoff) {
    room.metrics.recentLog.shift();
  }
  const windowSec = Math.max(1.0, Math.min(5.0, room.elapsedTime));
  let dmg = 0;
  let heal = 0;
  let shield = 0;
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

// === 20Hz 房間主迴圈 ===
function tickRoom(room) {
  if (room.players.size === 0) return;

  if (room.status === 'playing') {
    room.elapsedTime += DT;

    // 1. 被動金幣（每秒 +1）
    room.passiveGoldTimer += DT;
    if (room.passiveGoldTimer >= 1.0) {
      room.passiveGoldTimer -= 1.0;
      room.gold += 1;
    }

    // 2. Boss 階段成長（每 30 秒）
    const newPhase = Math.floor(room.elapsedTime / 30) + 1;
    if (newPhase > room.boss.phase) {
      room.boss.phase = newPhase;
      room.boss.attackDamage = 18 + (newPhase - 1) * 12;
      room.boss.attackInterval = Math.max(1.5, Number((3.5 - (newPhase - 1) * 0.4).toFixed(2)));
      room.pendingEvents.push({
        type: 'phase',
        text: `Boss 進入第 ${newPhase} 階段！攻擊力提升至 ${room.boss.attackDamage}`
      });
    }

    // 3. 體力自動恢復
    room.team.stamina = Math.min(
      room.team.maxStamina,
      room.team.stamina + room.team.staminaRegen * DT
    );

    // 4. 更新道具拔出鎖定倒數 & 獨立冷卻結算（放入後立刻運作，不需等 3 秒）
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

        // 觸發道具！
        room.team.stamina = Math.max(0, room.team.stamina - stamCost);
        item.cdElapsed = 0;
        item.outOfStamina = false;

        const dmg = def.damage > 0 ? Math.round(room.statPipeline.evaluate('damage', def.damage, ctx)) : 0;
        const shd = def.shield > 0 ? Math.round(room.statPipeline.evaluate('shield', def.shield, ctx)) : 0;
        const heal = def.heal > 0 ? Math.round(room.statPipeline.evaluate('heal', def.heal, ctx)) : 0;
        const stamGain = def.staminaGain > 0 ? Math.round(room.statPipeline.evaluate('staminaGain', def.staminaGain, ctx)) : 0;

        if (dmg > 0) {
          room.boss.hp = Math.max(0, room.boss.hp - dmg);
          room.metrics.totalDamage += dmg;
          room.goldDamageBuffer += dmg;
          const earned = Math.floor(room.goldDamageBuffer / 20);
          if (earned > 0) {
            room.goldDamageBuffer -= earned * 20;
            room.gold += earned;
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

    // 5. Boss 攻擊倒數
    if (room.status === 'playing') {
      room.boss.attackTimer += DT;
      if (room.boss.attackTimer >= room.boss.attackInterval) {
        room.boss.attackTimer -= room.boss.attackInterval;
        let incoming = room.boss.attackDamage;
        let blocked = 0;
        if (room.team.shield > 0) {
          blocked = Math.min(room.team.shield, incoming);
          room.team.shield -= blocked;
          incoming -= blocked;
        }
        if (incoming > 0) {
          room.team.hp = Math.max(0, room.team.hp - incoming);
        }
        room.pendingEvents.push({
          type: 'boss_attack',
          damage: room.boss.attackDamage,
          blocked,
          hpLost: incoming
        });

        if (room.team.hp <= 0) {
          room.status = 'defeat';
          room.pendingEvents.push({ type: 'banner', text: '全隊陣亡！可點擊「重新開局」或「返回大廳換職業」。' });
        }
      }
    }
  }

  // 6. 廣播狀態
  const sharedState = {
    code: room.code,
    status: room.status,
    elapsedTime: Number(room.elapsedTime.toFixed(1)),
    gold: room.gold,
    metrics: getLiveMetrics(room),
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
      nextPhaseIn: Number((30 - (room.elapsedTime % 30)).toFixed(1))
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

// === Express 與 WebSocket 伺服器 ===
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
        stash: []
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
      currentRoom.boardItems = [];
      currentRoom.links = [];
      return;
    }

    if (currentRoom.status !== 'playing') return;

    switch (msg.type) {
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
          ownerName: currentPlayer.name,
          ownerClassId: currentPlayer.classId,
          removeLockRemaining: REMOVE_LOCK_DURATION, // 3 秒內不可拔出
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
          ownerName: currentPlayer.name,
          ownerClassId: currentPlayer.classId,
          removeLockRemaining: REMOVE_LOCK_DURATION, // 3 秒內不可拔出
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
        // 移動完全不需要冷卻，且保留原冷卻進度與拔出鎖定倒數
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
