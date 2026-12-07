const http = require('http');
const path = require('path');
const express = require('express');
const WebSocket = require('ws');

const PORT = process.env.PORT || 3000;
const TICK_RATE = 20; // 20Hz
const DT = 1 / TICK_RATE; // 0.05s

const GRID_COLS = 14;
const GRID_ROWS = 10;
const MAX_PLAYERS = 8;
const LOCK_DURATION = 2.0; // 放置後鎖定 2 秒
const REFRESH_COST = 2;

// 道具定義（4欄×3列相對網格編號 1~12）
const ITEM_DEFS = {
  wood_sword: {
    key: 'wood_sword',
    name: '木劍',
    type: 'weapon',
    cost: 6,
    shape: [1, 2], // 1x2
    cooldown: 2.0,
    staminaCost: 6,
    damage: 12,
    starMode: 'none',
    color: '#c98a4b',
    desc: '基礎輸出武器。消耗 6 體力，造成 12 點傷害。'
  },
  hero_sword: {
    key: 'hero_sword',
    name: '勇者之劍',
    type: 'weapon',
    cost: 14,
    shape: [3, 5, 6, 7, 8, 11], // 6格長劍
    cooldown: 2.8,
    staminaCost: 12,
    damage: 35,
    starMode: 'orthogonal_weapon_haste',
    color: '#e5a93c',
    desc: '進階武器。消耗 12 體力造成 35 傷害；上下左右每緊貼 1 把其他武器，冷卻速度 +15%。'
  },
  tower_shield: {
    key: 'tower_shield',
    name: '塔盾',
    type: 'shield',
    cost: 10,
    shape: [2, 5, 6, 7, 8, 10], // 6格盾形
    cooldown: 3.0,
    staminaCost: 0,
    shield: 20,
    starMode: 'none',
    color: '#4c8bf5',
    desc: '防禦盾牌。不消耗體力，每 3.0 秒獲得 20 點全隊護盾。'
  },
  vitality_potion: {
    key: 'vitality_potion',
    name: '活力魔藥',
    type: 'potion',
    cost: 9,
    shape: [2, 5, 6, 7], // 4格凸字形
    cooldown: 4.0,
    staminaCost: 0,
    staminaGain: 15,
    heal: 10,
    starMode: 'none',
    color: '#38b764',
    desc: '支援藥水。不消耗體力，每 4.0 秒恢復 15 點全隊體力並治療 10 點生命。'
  },
  whetstone: {
    key: 'whetstone',
    name: '磨刀石',
    type: 'passive',
    cost: 7,
    shape: [1, 5], // 2x1 直條
    cooldown: 0,
    staminaCost: 0,
    starMode: 'sides_weapon_damage',
    color: '#8f9aa8',
    desc: '純被動強化。使左右緊貼的所有武器基礎傷害 +5（旋轉後隨兩側長邊生效）。'
  }
};

const ITEM_KEYS = Object.keys(ITEM_DEFS);

// 將 1~12 編號轉為 (x, y) 座標
function shapeIdsToCoords(ids) {
  return ids.map((id) => ({
    x: (id - 1) % 4,
    y: Math.floor((id - 1) / 4)
  }));
}

// 取得基礎星星相對座標（旋轉前）
function getBaseStarCoords(def) {
  const cells = shapeIdsToCoords(def.shape);
  const cellSet = new Set(cells.map((c) => `${c.x},${c.y}`));
  const starMap = new Map();

  if (def.starMode === 'orthogonal_weapon_haste') {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    for (const c of cells) {
      for (const [dx, dy] of dirs) {
        const nx = c.x + dx;
        const ny = c.y + dy;
        const k = `${nx},${ny}`;
        if (!cellSet.has(k)) {
          starMap.set(k, { x: nx, y: ny });
        }
      }
    }
  } else if (def.starMode === 'sides_weapon_damage') {
    // 磨刀石基礎形狀 [1, 5] 為 (0,0), (0,1)，左右緊貼即 x-1 與 x+1
    for (const c of cells) {
      for (const dx of [-1, 1]) {
        const nx = c.x + dx;
        const ny = c.y;
        const k = `${nx},${ny}`;
        if (!cellSet.has(k)) {
          starMap.set(k, { x: nx, y: ny });
        }
      }
    }
  }

  return Array.from(starMap.values());
}

// 順時針旋轉 90 度 rotation 次，並以實體格的 minX/minY 對齊 (0,0)
function getRotatedGeometry(itemKey, rotation) {
  const def = ITEM_DEFS[itemKey];
  const rot = ((rotation % 4) + 4) % 4;
  let cells = shapeIdsToCoords(def.shape);
  let stars = getBaseStarCoords(def);

  for (let i = 0; i < rot; i++) {
    cells = cells.map((c) => ({ x: -c.y, y: c.x }));
    stars = stars.map((s) => ({ x: -s.y, y: s.x }));
  }

  const minX = Math.min(...cells.map((c) => c.x));
  const minY = Math.min(...cells.map((c) => c.y));

  return {
    cells: cells.map((c) => ({ x: c.x - minX, y: c.y - minY })),
    stars: stars.map((s) => ({ x: s.x - minX, y: s.y - minY }))
  };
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
    if (gx < 0 || gx >= GRID_COLS || gy < 0 || gy >= GRID_ROWS) {
      return false;
    }
    if (occupied.has(`${gx},${gy}`)) {
      return false;
    }
  }
  return true;
}

function rollShop() {
  const shop = [];
  for (let i = 0; i < 3; i++) {
    const key = ITEM_KEYS[Math.floor(Math.random() * ITEM_KEYS.length)];
    shop.push({ key, bought: false });
  }
  return shop;
}

let nextEntityId = 1;
const genId = () => `e_${nextEntityId++}`;

const rooms = new Map();

function createRoom(code) {
  return {
    code,
    players: new Map(), // playerId -> player obj
    boardItems: [], // 放在 10x14 背包中的道具
    links: [], // 鄰接發光連線
    gold: 30,
    goldDamageBuffer: 0,
    passiveGoldTimer: 0,
    elapsedTime: 0,
    status: 'playing', // 'playing' | 'victory' | 'defeat'
    team: {
      hp: 250,
      maxHp: 250,
      shield: 0,
      stamina: 100,
      maxStamina: 100,
      staminaRegen: 5
    },
    boss: {
      name: '深淵鍛造巨像',
      hp: 2800,
      maxHp: 2800,
      phase: 1,
      attackDamage: 18,
      attackInterval: 3.5,
      attackTimer: 0
    },
    pendingEvents: []
  };
}

function resetRoom(room) {
  room.boardItems = [];
  room.links = [];
  room.gold = 30;
  room.goldDamageBuffer = 0;
  room.passiveGoldTimer = 0;
  room.elapsedTime = 0;
  room.status = 'playing';
  room.team = {
    hp: 250,
    maxHp: 250,
    shield: 0,
    stamina: 100,
    maxStamina: 100,
    staminaRegen: 5
  };
  room.boss = {
    name: '深淵鍛造巨像',
    hp: 2800,
    maxHp: 2800,
    phase: 1,
    attackDamage: 18,
    attackInterval: 3.5,
    attackTimer: 0
  };
  room.pendingEvents = [
    { type: 'banner', text: '戰鬥重新開始！' }
  ];

  for (const player of room.players.values()) {
    player.shop = rollShop();
    player.stash = [];
  }
}

// 計算鄰接星星加成與連線
function computeAdjacency(room) {
  const cellToItem = new Map();
  for (const item of room.boardItems) {
    for (const c of getOccupiedCells(item)) {
      cellToItem.set(`${c.x},${c.y}`, item);
    }
    item.bonusDamage = 0;
    item.hasteStacks = 0;
    item.speedMultiplier = 1.0;
  }

  const links = [];

  for (const item of room.boardItems) {
    const def = ITEM_DEFS[item.key];
    const isUnlocked = item.lockRemaining <= 0;

    if (def.starMode === 'orthogonal_weapon_haste') {
      // 勇者之劍：上下左右緊貼其他武器 -> 每把 +15% 冷卻速度
      const adjacentWeapons = new Set();
      for (const sc of getStarCells(item)) {
        const neighbor = cellToItem.get(`${sc.x},${sc.y}`);
        if (neighbor && neighbor.id !== item.id && ITEM_DEFS[neighbor.key].type === 'weapon') {
          adjacentWeapons.add(neighbor);
        }
      }
      for (const w of adjacentWeapons) {
        const active = isUnlocked && w.lockRemaining <= 0;
        if (active) {
          item.hasteStacks += 1;
        }
        links.push({
          fromId: w.id,
          toId: item.id,
          kind: 'haste',
          active
        });
      }
      item.speedMultiplier = 1 + item.hasteStacks * 0.15;
    } else if (def.starMode === 'sides_weapon_damage') {
      // 磨刀石：左右緊貼的武器基礎傷害 +5
      const adjacentWeapons = new Set();
      for (const sc of getStarCells(item)) {
        const neighbor = cellToItem.get(`${sc.x},${sc.y}`);
        if (neighbor && neighbor.id !== item.id && ITEM_DEFS[neighbor.key].type === 'weapon') {
          adjacentWeapons.add(neighbor);
        }
      }
      for (const w of adjacentWeapons) {
        const active = isUnlocked && w.lockRemaining <= 0;
        if (active) {
          w.bonusDamage += 5;
        }
        links.push({
          fromId: item.id,
          toId: w.id,
          kind: 'damage',
          active
        });
      }
    }
  }

  room.links = links;
}

// 20Hz 主模擬迴圈
function tickRoom(room) {
  if (room.players.size === 0) return;

  // 即使結束也先維持連線，若進行中才結算戰鬥
  if (room.status === 'playing') {
    room.elapsedTime += DT;

    // 1. 隨時間給予少量金幣（每秒 +1）
    room.passiveGoldTimer += DT;
    if (room.passiveGoldTimer >= 1.0) {
      room.passiveGoldTimer -= 1.0;
      room.gold += 1;
    }

    // 2. Boss 階段成長（每 30 秒進入下一階段）
    const newPhase = Math.floor(room.elapsedTime / 30) + 1;
    if (newPhase > room.boss.phase) {
      room.boss.phase = newPhase;
      room.boss.attackDamage = 18 + (newPhase - 1) * 12;
      room.boss.attackInterval = Math.max(1.5, Number((3.5 - (newPhase - 1) * 0.4).toFixed(2)));
      room.pendingEvents.push({
        type: 'phase',
        phase: newPhase,
        text: `Boss 進入第 ${newPhase} 階段！攻擊力提升至 ${room.boss.attackDamage}`
      });
    }

    // 3. 全隊體力自動恢復（每秒 +5）
    room.team.stamina = Math.min(
      room.team.maxStamina,
      room.team.stamina + room.team.staminaRegen * DT
    );

    // 4. 更新道具鎖定倒數
    for (const item of room.boardItems) {
      if (item.lockRemaining > 0) {
        item.lockRemaining = Math.max(0, item.lockRemaining - DT);
      }
    }

    // 5. 計算鄰接加成
    computeAdjacency(room);

    // 6. 結算每個主動道具的獨立冷卻
    for (const item of room.boardItems) {
      const def = ITEM_DEFS[item.key];
      if (def.cooldown <= 0 || item.lockRemaining > 0) {
        item.outOfStamina = false;
        continue;
      }

      const effectiveCd = def.cooldown / item.speedMultiplier;
      item.effectiveCooldown = effectiveCd;
      item.cdElapsed = Math.min(effectiveCd, item.cdElapsed + DT);

      if (item.cdElapsed >= effectiveCd) {
        if (def.type === 'weapon') {
          if (room.team.stamina >= def.staminaCost) {
            room.team.stamina -= def.staminaCost;
            const totalDamage = def.damage + item.bonusDamage;
            room.boss.hp = Math.max(0, room.boss.hp - totalDamage);
            item.cdElapsed = 0;
            item.outOfStamina = false;

            // 對 Boss 造成傷害累積金幣（每 20 傷害 +1 金幣）
            room.goldDamageBuffer += totalDamage;
            const goldEarned = Math.floor(room.goldDamageBuffer / 20);
            if (goldEarned > 0) {
              room.goldDamageBuffer -= goldEarned * 20;
              room.gold += goldEarned;
            }

            room.pendingEvents.push({
              type: 'damage',
              itemId: item.id,
              amount: totalDamage,
              bonus: item.bonusDamage
            });

            if (room.boss.hp <= 0) {
              room.status = 'victory';
              room.pendingEvents.push({
                type: 'banner',
                text: '勝利！全隊成功擊倒深淵鍛造巨像！'
              });
              break;
            }
          } else {
            item.outOfStamina = true;
          }
        } else if (def.type === 'shield') {
          room.team.shield += def.shield;
          item.cdElapsed = 0;
          item.outOfStamina = false;
          room.pendingEvents.push({
            type: 'shield',
            itemId: item.id,
            amount: def.shield
          });
        } else if (def.type === 'potion') {
          room.team.stamina = Math.min(room.team.maxStamina, room.team.stamina + def.staminaGain);
          room.team.hp = Math.min(room.team.maxHp, room.team.hp + def.heal);
          item.cdElapsed = 0;
          item.outOfStamina = false;
          room.pendingEvents.push({
            type: 'heal',
            itemId: item.id,
            heal: def.heal,
            stamina: def.staminaGain
          });
        }
      }
    }

    // 7. Boss 攻擊倒數與結算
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
          room.pendingEvents.push({
            type: 'banner',
            text: '全隊陣亡！點擊「重新開局」再次挑戰。'
          });
        }
      }
    }
  } else {
    computeAdjacency(room);
  }

  // 8. 廣播狀態給房內所有玩家
  const sharedState = {
    code: room.code,
    status: room.status,
    elapsedTime: Number(room.elapsedTime.toFixed(1)),
    gold: room.gold,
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
      name: p.name
    })),
    boardItems: room.boardItems.map((it) => ({
      id: it.id,
      key: it.key,
      x: it.x,
      y: it.y,
      rotation: it.rotation,
      ownerName: it.ownerName,
      lockRemaining: Number(it.lockRemaining.toFixed(2)),
      cdElapsed: Number(it.cdElapsed.toFixed(2)),
      effectiveCooldown: Number((it.effectiveCooldown || ITEM_DEFS[it.key].cooldown).toFixed(2)),
      outOfStamina: Boolean(it.outOfStamina),
      bonusDamage: it.bonusDamage || 0,
      hasteStacks: it.hasteStacks || 0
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
            shop: player.shop,
            stash: player.stash
          }
        })
      );
    }
  }

  room.pendingEvents = [];
}

// Express 與 WebSocket 伺服器設定
const app = express();
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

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
      const roomCode = String(msg.room || '').trim().toUpperCase().slice(0, 12) || 'ROOM1';

      if (!rooms.has(roomCode)) {
        rooms.set(roomCode, createRoom(roomCode));
      }
      const room = rooms.get(roomCode);

      if (room.players.size >= MAX_PLAYERS) {
        sendError('房間人數已滿（上限 8 人）');
        return;
      }

      const player = {
        id: genId(),
        name: nickname,
        ws,
        shop: rollShop(),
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
          itemDefs: ITEM_DEFS,
          grid: { cols: GRID_COLS, rows: GRID_ROWS }
        })
      );
      return;
    }

    if (!currentRoom || !currentPlayer) return;

    // 允許在遊戲結束或隨時重開
    if (msg.type === 'restart') {
      resetRoom(currentRoom);
      return;
    }

    if (currentRoom.status !== 'playing') return;

    switch (msg.type) {
      case 'refresh_shop': {
        if (currentRoom.gold < REFRESH_COST) {
          sendError('全隊金幣不足，無法刷新商店！');
          return;
        }
        currentRoom.gold -= REFRESH_COST;
        currentPlayer.shop = rollShop();
        break;
      }

      case 'buy_to_stash': {
        const idx = Number(msg.shopIndex);
        const slot = currentPlayer.shop[idx];
        if (!slot || slot.bought) return;
        const def = ITEM_DEFS[slot.key];
        if (currentRoom.gold < def.cost) {
          sendError('全隊金幣不足！');
          return;
        }
        if (currentPlayer.stash.length >= 12) {
          sendError('個人暫存區已滿（上限 12 件）！');
          return;
        }
        currentRoom.gold -= def.cost;
        slot.bought = true;
        currentPlayer.stash.push({
          id: genId(),
          key: slot.key
        });
        break;
      }

      case 'buy_and_place': {
        const idx = Number(msg.shopIndex);
        const slot = currentPlayer.shop[idx];
        if (!slot || slot.bought) return;
        const def = ITEM_DEFS[slot.key];
        const x = Number(msg.x);
        const y = Number(msg.y);
        const rotation = ((Number(msg.rotation) || 0) % 4 + 4) % 4;

        if (currentRoom.gold < def.cost) {
          sendError('全隊金幣不足！');
          return;
        }
        if (!canPlace(currentRoom.boardItems, slot.key, x, y, rotation)) {
          sendError('無法放置在該位置（重疊或超出邊界）');
          return;
        }

        currentRoom.gold -= def.cost;
        slot.bought = true;
        currentRoom.boardItems.push({
          id: genId(),
          key: slot.key,
          x,
          y,
          rotation,
          ownerName: currentPlayer.name,
          lockRemaining: LOCK_DURATION,
          cdElapsed: 0,
          effectiveCooldown: def.cooldown,
          outOfStamina: false,
          bonusDamage: 0,
          hasteStacks: 0,
          speedMultiplier: 1.0
        });
        break;
      }

      case 'place_from_stash': {
        const stashIdx = currentPlayer.stash.findIndex((s) => s.id === msg.stashId);
        if (stashIdx === -1) return;
        const stashItem = currentPlayer.stash[stashIdx];
        const x = Number(msg.x);
        const y = Number(msg.y);
        const rotation = ((Number(msg.rotation) || 0) % 4 + 4) % 4;

        if (!canPlace(currentRoom.boardItems, stashItem.key, x, y, rotation)) {
          sendError('無法放置在該位置（重疊或超出邊界）');
          return;
        }

        currentPlayer.stash.splice(stashIdx, 1);
        const def = ITEM_DEFS[stashItem.key];
        currentRoom.boardItems.push({
          id: genId(),
          key: stashItem.key,
          x,
          y,
          rotation,
          ownerName: currentPlayer.name,
          lockRemaining: LOCK_DURATION,
          cdElapsed: 0,
          effectiveCooldown: def.cooldown,
          outOfStamina: false,
          bonusDamage: 0,
          hasteStacks: 0,
          speedMultiplier: 1.0
        });
        break;
      }

      case 'move_item': {
        const item = currentRoom.boardItems.find((it) => it.id === msg.itemId);
        if (!item) return;
        if (item.lockRemaining > 0) {
          sendError('該道具正在鎖定冷卻中，暫時無法移動！');
          return;
        }
        const x = Number(msg.x);
        const y = Number(msg.y);
        const rotation = ((Number(msg.rotation) || 0) % 4 + 4) % 4;

        if (!canPlace(currentRoom.boardItems, item.key, x, y, rotation, item.id)) {
          sendError('無法移動至該位置（重疊或超出邊界）');
          return;
        }

        item.x = x;
        item.y = y;
        item.rotation = rotation;
        item.lockRemaining = LOCK_DURATION;
        item.cdElapsed = 0;
        item.outOfStamina = false;
        item.ownerName = currentPlayer.name;
        break;
      }

      case 'retrieve_item': {
        const idx = currentRoom.boardItems.findIndex((it) => it.id === msg.itemId);
        if (idx === -1) return;
        const item = currentRoom.boardItems[idx];
        if (item.lockRemaining > 0) {
          sendError('該道具正在鎖定冷卻中，暫時無法取下！');
          return;
        }
        if (currentPlayer.stash.length >= 12) {
          sendError('個人暫存區已滿！');
          return;
        }
        currentRoom.boardItems.splice(idx, 1);
        currentPlayer.stash.push({
          id: genId(),
          key: item.key
        });
        break;
      }

      case 'sell_stash': {
        const idx = currentPlayer.stash.findIndex((s) => s.id === msg.stashId);
        if (idx === -1) return;
        const [removed] = currentPlayer.stash.splice(idx, 1);
        const refund = Math.floor(ITEM_DEFS[removed.key].cost / 2);
        currentRoom.gold += refund;
        break;
      }

      default:
        break;
    }
  });

  ws.on('close', () => {
    if (currentRoom && currentPlayer) {
      currentRoom.players.delete(currentPlayer.id);
      if (currentRoom.players.size === 0) {
        rooms.delete(currentRoom.code);
      }
    }
  });
});

// 啟動 20Hz 全局主迴圈
setInterval(() => {
  for (const room of rooms.values()) {
    tickRoom(room);
  }
}, 1000 / TICK_RATE);

server.listen(PORT, () => {
  console.log(`Backpack Co-op Boss server listening on port ${PORT}`);
});
