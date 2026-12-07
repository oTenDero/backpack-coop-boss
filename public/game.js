(() => {
  const CELL_SIZE = 48;
  let GRID_COLS = 14;
  let GRID_ROWS = 10;

  let ws = null;
  let myPlayerId = null;
  let itemDefs = {};
  let gameState = null;
  let meState = null;

  // 拖曳狀態
  // source: 'shop' | 'stash' | 'board'
  let drag = null;
  let mouseClientX = 0;
  let mouseClientY = 0;
  let hoveredBoardItemId = null;

  // 視覺特效陣列
  const floatingTexts = []; // { x, y, text, color, life, maxLife }
  const itemFlashes = new Map(); // itemId -> remainingTime (0..0.35)
  let bossShakeTimer = 0;
  let toastTimer = null;
  let bannerTimer = null;

  // DOM 參照
  const lobbyOverlay = document.getElementById('lobby-overlay');
  const gameContainer = document.getElementById('game-container');
  const inputName = document.getElementById('input-name');
  const inputRoom = document.getElementById('input-room');
  const btnJoin = document.getElementById('btn-join');
  const lobbyError = document.getElementById('lobby-error');

  const canvas = document.getElementById('board-canvas');
  const ctx = canvas.getContext('2d');
  const stashDropzone = document.getElementById('stash-dropzone');
  const shopListEl = document.getElementById('shop-list');
  const stashListEl = document.getElementById('stash-list');
  const stashCountEl = document.getElementById('stash-count');
  const tooltipEl = document.getElementById('tooltip');
  const toastMsgEl = document.getElementById('toast-msg');
  const bannerEl = document.getElementById('banner');

  const btnRefresh = document.getElementById('btn-refresh');
  const btnRestart = document.getElementById('btn-restart');

  // === 幾何與旋轉工具（與後端完全一致） ===
  function shapeIdsToCoords(ids) {
    return ids.map((id) => ({
      x: (id - 1) % 4,
      y: Math.floor((id - 1) / 4)
    }));
  }

  function getBaseStarCoords(def) {
    const cells = shapeIdsToCoords(def.shape);
    const cellSet = new Set(cells.map((c) => `${c.x},${c.y}`));
    const starMap = new Map();

    if (def.starMode === 'orthogonal_weapon_haste') {
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const c of cells) {
        for (const [dx, dy] of dirs) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          const k = `${nx},${ny}`;
          if (!cellSet.has(k)) starMap.set(k, { x: nx, y: ny });
        }
      }
    } else if (def.starMode === 'sides_weapon_damage') {
      for (const c of cells) {
        for (const dx of [-1, 1]) {
          const nx = c.x + dx;
          const ny = c.y;
          const k = `${nx},${ny}`;
          if (!cellSet.has(k)) starMap.set(k, { x: nx, y: ny });
        }
      }
    }
    return Array.from(starMap.values());
  }

  function getRotatedGeometry(itemKey, rotation) {
    const def = itemDefs[itemKey];
    if (!def) return { cells: [], stars: [] };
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

  function getItemCenterPx(item) {
    const { cells } = getRotatedGeometry(item.key, item.rotation);
    let sx = 0;
    let sy = 0;
    for (const c of cells) {
      sx += (item.x + c.x + 0.5) * CELL_SIZE;
      sy += (item.y + c.y + 0.5) * CELL_SIZE;
    }
    return { x: sx / cells.length, y: sy / cells.length };
  }

  function canPlaceClient(itemKey, gx, gy, rotation, ignoreItemId = null) {
    if (!gameState) return false;
    const { cells } = getRotatedGeometry(itemKey, rotation);
    const occupied = new Set();

    for (const it of gameState.boardItems) {
      if (it.id === ignoreItemId) continue;
      const geom = getRotatedGeometry(it.key, it.rotation);
      for (const c of geom.cells) {
        occupied.add(`${it.x + c.x},${it.y + c.y}`);
      }
    }

    for (const c of cells) {
      const tx = gx + c.x;
      const ty = gy + c.y;
      if (tx < 0 || tx >= GRID_COLS || ty < 0 || ty >= GRID_ROWS) return false;
      if (occupied.has(`${tx},${ty}`)) return false;
    }
    return true;
  }

  function getCanvasGridPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const inside = px >= 0 && py >= 0 && px < rect.width && py < rect.height;
    return {
      inside,
      px,
      py,
      gx: Math.floor(px / CELL_SIZE),
      gy: Math.floor(py / CELL_SIZE)
    };
  }

  function findBoardItemAt(gx, gy) {
    if (!gameState) return null;
    for (const it of gameState.boardItems) {
      const { cells } = getRotatedGeometry(it.key, it.rotation);
      for (const c of cells) {
        if (it.x + c.x === gx && it.y + c.y === gy) return it;
      }
    }
    return null;
  }

  function showToast(msg) {
    toastMsgEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastMsgEl.textContent = '';
    }, 2200);
  }

  function showBanner(msg) {
    bannerEl.textContent = msg;
    bannerEl.classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      bannerEl.classList.add('hidden');
    }, 3500);
  }

  function spawnFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, life: 1.1, maxLife: 1.1 });
  }

  // === WebSocket 連線 ===
  function connectAndJoin() {
    const name = inputName.value.trim() || `勇者${Math.floor(Math.random() * 90 + 10)}`;
    const room = inputRoom.value.trim().toUpperCase() || 'BOSS01';
    lobbyError.textContent = '連線中...';

    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'join', name, room }));
    };

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);

      if (msg.type === 'error') {
        if (!myPlayerId) {
          lobbyError.textContent = msg.message;
        } else {
          showToast(msg.message);
        }
        return;
      }

      if (msg.type === 'joined') {
        myPlayerId = msg.playerId;
        itemDefs = msg.itemDefs;
        GRID_COLS = msg.grid.cols;
        GRID_ROWS = msg.grid.rows;

        canvas.width = GRID_COLS * CELL_SIZE;
        canvas.height = GRID_ROWS * CELL_SIZE;

        lobbyOverlay.classList.add('hidden');
        gameContainer.classList.remove('hidden');
        return;
      }

      if (msg.type === 'state') {
        gameState = msg.state;
        meState = msg.me;
        processEvents(gameState.events || []);
        updateHUD();
        renderShopAndStash();
      }
    };

    ws.onclose = () => {
      if (myPlayerId) {
        showToast('與伺服器斷線，請重新整理頁面。');
      }
    };
  }

  function sendMsg(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function processEvents(events) {
    for (const ev of events) {
      if (ev.type === 'damage') {
        itemFlashes.set(ev.itemId, 0.3);
        const it = gameState.boardItems.find((i) => i.id === ev.itemId);
        if (it) {
          const pos = getItemCenterPx(it);
          const bonusTxt = ev.bonus > 0 ? ` (+${ev.bonus})` : '';
          spawnFloatingText(pos.x, pos.y - 10, `-${ev.amount}${bonusTxt}`, '#ff7b54');
        }
      } else if (ev.type === 'shield') {
        itemFlashes.set(ev.itemId, 0.3);
        const it = gameState.boardItems.find((i) => i.id === ev.itemId);
        if (it) {
          const pos = getItemCenterPx(it);
          spawnFloatingText(pos.x, pos.y - 10, `+${ev.amount} 護盾`, '#60a5fa');
        }
      } else if (ev.type === 'heal') {
        itemFlashes.set(ev.itemId, 0.3);
        const it = gameState.boardItems.find((i) => i.id === ev.itemId);
        if (it) {
          const pos = getItemCenterPx(it);
          spawnFloatingText(pos.x, pos.y - 12, `+${ev.heal}HP +${ev.stamina}體`, '#4ade80');
        }
      } else if (ev.type === 'boss_attack') {
        bossShakeTimer = 0.25;
        const msg =
          ev.blocked > 0
            ? `Boss 攻擊 -${ev.hpLost} HP (格擋 ${ev.blocked})`
            : `Boss 攻擊 -${ev.hpLost} HP`;
        spawnFloatingText(canvas.width / 2, 34, msg, '#f43f5e');
      } else if (ev.type === 'phase' || ev.type === 'banner') {
        showBanner(ev.text);
      }
    }
  }

  // === HUD 與商店/暫存區 DOM 更新 ===
  let lastShopStashSignature = '';

  function updateHUD() {
    if (!gameState) return;
    const { boss, team } = gameState;

    document.getElementById('boss-name').textContent = boss.name;
    document.getElementById('boss-phase').textContent = `階段 ${boss.phase}`;
    document.getElementById('phase-timer').textContent = `下一階段: ${boss.nextPhaseIn.toFixed(1)}s`;
    document.getElementById('boss-hp-fill').style.width = `${(boss.hp / boss.maxHp) * 100}%`;
    document.getElementById('boss-hp-text').textContent = `${boss.hp} / ${boss.maxHp}`;
    document.getElementById('boss-atk-dmg').textContent = boss.attackDamage;
    document.getElementById('boss-atk-fill').style.width = `${Math.min(100, (boss.attackTimer / boss.attackInterval) * 100)}%`;
    document.getElementById('boss-atk-cd').textContent = `${boss.attackInterval}s`;

    document.getElementById('hud-room-code').textContent = gameState.code;
    document.getElementById('hud-time').textContent = `${gameState.elapsedTime.toFixed(1)}s`;
    document.getElementById('hud-gold').textContent = gameState.gold;

    document.getElementById('team-shield').textContent = team.shield;
    document.getElementById('team-hp-fill').style.width = `${(team.hp / team.maxHp) * 100}%`;
    document.getElementById('team-hp-text').textContent = `HP ${team.hp} / ${team.maxHp}`;
    document.getElementById('team-stamina-fill').style.width = `${(team.stamina / team.maxStamina) * 100}%`;
    document.getElementById('team-stamina-text').textContent = `體力 ${Math.floor(team.stamina)} / ${team.maxStamina} (+5/s)`;

    const playersEl = document.getElementById('hud-players');
    playersEl.innerHTML = gameState.players
      .map(
        (p) =>
          `<span class="player-chip ${p.id === myPlayerId ? 'me' : ''}">${escapeHtml(p.name)}</span>`
      )
      .join('');
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function buildMiniShapeHtml(def) {
    const cellSet = new Set(def.shape);
    const stars = getBaseStarCoords(def);
    const starIds = new Set(
      stars
        .filter((s) => s.x >= 0 && s.x < 4 && s.y >= 0 && s.y < 3)
        .map((s) => s.y * 4 + s.x + 1)
    );
    let html = '<div class="mini-shape">';
    for (let id = 1; id <= 12; id++) {
      if (cellSet.has(id)) {
        html += `<div class="mini-cell" style="background:${def.color}"></div>`;
      } else if (starIds.has(id)) {
        html += '<div class="mini-cell star"></div>';
      } else {
        html += '<div class="mini-cell"></div>';
      }
    }
    html += '</div>';
    return html;
  }

  function renderShopAndStash() {
    if (!meState) return;
    const sig = JSON.stringify({ shop: meState.shop, stash: meState.stash });
    if (sig === lastShopStashSignature) return;
    lastShopStashSignature = sig;

    // 商店
    shopListEl.innerHTML = '';
    meState.shop.forEach((slot, idx) => {
      const def = itemDefs[slot.key];
      const card = document.createElement('div');
      card.className = `item-card ${slot.bought ? 'bought' : ''}`;
      card.innerHTML = `
        <div class="item-card-top">
          <span style="color:${def.color}">${def.name}</span>
          <span class="item-price">${def.cost}💰</span>
        </div>
        ${buildMiniShapeHtml(def)}
        <div class="item-card-meta">
          ${def.cooldown > 0 ? `CD ${def.cooldown}s` : '純被動'}
          ${def.staminaCost > 0 ? `｜體力 ${def.staminaCost}` : ''}
        </div>
      `;

      card.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || slot.bought) return;
        e.preventDefault();
        drag = {
          source: 'shop',
          shopIndex: idx,
          key: slot.key,
          rotation: 0,
          startX: e.clientX,
          startY: e.clientY,
          moved: false
        };
      });

      card.addEventListener('mouseenter', (e) => showDefTooltip(def, e.clientX, e.clientY));
      card.addEventListener('mousemove', (e) => moveTooltip(e.clientX, e.clientY));
      card.addEventListener('mouseleave', hideTooltip);

      shopListEl.appendChild(card);
    });

    // 暫存區
    stashCountEl.textContent = `${meState.stash.length} / 12`;
    stashListEl.innerHTML = '';
    meState.stash.forEach((st) => {
      const def = itemDefs[st.key];
      const card = document.createElement('div');
      card.className = 'item-card';
      card.innerHTML = `
        <div class="item-card-top">
          <span style="color:${def.color}">${def.name}</span>
          <span class="muted">賣${Math.floor(def.cost / 2)}💰</span>
        </div>
        ${buildMiniShapeHtml(def)}
      `;

      card.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        drag = {
          source: 'stash',
          stashId: st.id,
          key: st.key,
          rotation: 0,
          startX: e.clientX,
          startY: e.clientY,
          moved: false
        };
      });

      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!drag) {
          sendMsg({ type: 'sell_stash', stashId: st.id });
        }
      });

      card.addEventListener('mouseenter', (e) => showDefTooltip(def, e.clientX, e.clientY));
      card.addEventListener('mousemove', (e) => moveTooltip(e.clientX, e.clientY));
      card.addEventListener('mouseleave', hideTooltip);

      stashListEl.appendChild(card);
    });
  }

  // === Tooltip ===
  function showDefTooltip(def, cx, cy, boardItem = null) {
    let extra = '';
    if (boardItem) {
      const effCd = boardItem.effectiveCooldown || def.cooldown;
      extra = `<div style="margin-top:4px;color:#93c5fd;">
        放置者：${escapeHtml(boardItem.ownerName)}<br/>
        ${boardItem.lockRemaining > 0 ? `🔒 鎖定中：${boardItem.lockRemaining.toFixed(1)}s` : '✅ 運作中'}
        ${def.type === 'weapon' ? `<br/>目前傷害：${def.damage + (boardItem.bonusDamage || 0)}（加成 +${boardItem.bonusDamage || 0}）` : ''}
        ${boardItem.hasteStacks > 0 ? `<br/>冷卻加速：+${boardItem.hasteStacks * 15}%（${effCd.toFixed(2)}s）` : ''}
      </div>`;
    }
    tooltipEl.innerHTML = `
      <div class="tooltip-title">${def.name}（${def.cost}💰）</div>
      <div>${def.desc}</div>
      ${extra}
    `;
    tooltipEl.classList.remove('hidden');
    moveTooltip(cx, cy);
  }

  function moveTooltip(cx, cy) {
    tooltipEl.style.left = `${Math.min(window.innerWidth - 270, cx + 14)}px`;
    tooltipEl.style.top = `${Math.min(window.innerHeight - 140, cy + 14)}px`;
  }

  function hideTooltip() {
    tooltipEl.classList.add('hidden');
  }

  // === 滑鼠與鍵盤互動 ===
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !gameState) return;
    const pos = getCanvasGridPos(e.clientX, e.clientY);
    if (!pos.inside) return;

    const item = findBoardItemAt(pos.gx, pos.gy);
    if (!item) return;

    if (item.lockRemaining > 0) {
      showToast(`道具鎖定中（剩餘 ${item.lockRemaining.toFixed(1)}s），無法移動`);
      return;
    }

    drag = {
      source: 'board',
      itemId: item.id,
      key: item.key,
      rotation: item.rotation,
      startX: e.clientX,
      startY: e.clientY,
      moved: false
    };
    hideTooltip();
  });

  window.addEventListener('mousemove', (e) => {
    mouseClientX = e.clientX;
    mouseClientY = e.clientY;

    if (drag) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
        drag.moved = true;
      }
      // 拖曳背包道具經過暫存區時高亮
      const stashRect = stashDropzone.getBoundingClientRect();
      const overStash =
        drag.source === 'board' &&
        e.clientX >= stashRect.left &&
        e.clientX <= stashRect.right &&
        e.clientY >= stashRect.top &&
        e.clientY <= stashRect.bottom;
      stashDropzone.classList.toggle('drop-highlight', overStash);
      return;
    }

    // 未拖曳時檢查滑鼠是否懸停在背包道具上
    if (gameState) {
      const pos = getCanvasGridPos(e.clientX, e.clientY);
      if (pos.inside) {
        const it = findBoardItemAt(pos.gx, pos.gy);
        if (it) {
          hoveredBoardItemId = it.id;
          showDefTooltip(itemDefs[it.key], e.clientX, e.clientY, it);
          return;
        }
      }
      if (hoveredBoardItemId) {
        hoveredBoardItemId = null;
        hideTooltip();
      }
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (!drag || e.button !== 0) return;

    const currentDrag = drag;
    drag = null;
    stashDropzone.classList.remove('drop-highlight');

    const pos = getCanvasGridPos(e.clientX, e.clientY);

    // 情況 1：從商店點擊（未拖曳進入背包） -> 直接買進暫存區
    if (currentDrag.source === 'shop' && !pos.inside && !currentDrag.moved) {
      sendMsg({ type: 'buy_to_stash', shopIndex: currentDrag.shopIndex });
      return;
    }

    // 情況 2：從背包拖到暫存區 -> 取回暫存區
    if (currentDrag.source === 'board') {
      const stashRect = stashDropzone.getBoundingClientRect();
      const overStash =
        e.clientX >= stashRect.left &&
        e.clientX <= stashRect.right &&
        e.clientY >= stashRect.top &&
        e.clientY <= stashRect.bottom;
      if (overStash) {
        sendMsg({ type: 'retrieve_item', itemId: currentDrag.itemId });
        return;
      }
    }

    // 情況 3：在背包內放下
    if (pos.inside) {
      const ignoreId = currentDrag.source === 'board' ? currentDrag.itemId : null;
      if (!canPlaceClient(currentDrag.key, pos.gx, pos.gy, currentDrag.rotation, ignoreId)) {
        showToast('無法放置：與其他道具重疊或超出邊界');
        return;
      }

      if (currentDrag.source === 'shop') {
        sendMsg({
          type: 'buy_and_place',
          shopIndex: currentDrag.shopIndex,
          x: pos.gx,
          y: pos.gy,
          rotation: currentDrag.rotation
        });
      } else if (currentDrag.source === 'stash') {
        sendMsg({
          type: 'place_from_stash',
          stashId: currentDrag.stashId,
          x: pos.gx,
          y: pos.gy,
          rotation: currentDrag.rotation
        });
      } else if (currentDrag.source === 'board') {
        sendMsg({
          type: 'move_item',
          itemId: currentDrag.itemId,
          x: pos.gx,
          y: pos.gy,
          rotation: currentDrag.rotation
        });
      }
    }
  });

  // 拖曳時按 R 鍵順時針旋轉 90°
  window.addEventListener('keydown', (e) => {
    if (drag && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      drag.rotation = (drag.rotation + 1) % 4;
    }
  });

  // 拖曳時按滑鼠右鍵順時針旋轉 90°
  window.addEventListener('contextmenu', (e) => {
    if (drag) {
      e.preventDefault();
      drag.rotation = (drag.rotation + 1) % 4;
    }
  });

  btnJoin.addEventListener('click', connectAndJoin);
  inputRoom.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') connectAndJoin();
  });
  inputName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') connectAndJoin();
  });

  btnRefresh.addEventListener('click', () => sendMsg({ type: 'refresh_shop' }));
  btnRestart.addEventListener('click', () => sendMsg({ type: 'restart' }));

  // === Canvas 60fps 渲染主迴圈 ===
  let lastFrameTime = performance.now();

  function renderFrame(now) {
    const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    if (bossShakeTimer > 0) bossShakeTimer = Math.max(0, bossShakeTimer - dt);
    for (const [id, t] of itemFlashes.entries()) {
      if (t - dt <= 0) itemFlashes.delete(id);
      else itemFlashes.set(id, t - dt);
    }

    drawBoard(dt);
    requestAnimationFrame(renderFrame);
  }

  function drawBoard(dt) {
    if (!canvas.width || !canvas.height) return;

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Boss 攻擊時輕微震動
    if (bossShakeTimer > 0) {
      const mag = bossShakeTimer * 16;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. 繪製 14x10 網格底板
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#161c2b' : '#192031';
        ctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE, CELL_SIZE);
        ctx.strokeStyle = '#252f44';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * CELL_SIZE + 0.5, y * CELL_SIZE + 0.5, CELL_SIZE - 1, CELL_SIZE - 1);
      }
    }

    if (!gameState) {
      ctx.restore();
      return;
    }

    // 2. 繪製已放置道具
    const itemById = new Map();
    for (const it of gameState.boardItems) {
      itemById.set(it.id, it);
      const isBeingDragged = drag && drag.source === 'board' && drag.itemId === it.id;
      drawBoardItem(it, isBeingDragged ? 0.3 : 1.0);
    }

    // 3. 若滑鼠懸停在有星星的道具上，繪製其星星影響格
    if (hoveredBoardItemId && !drag) {
      const hovered = itemById.get(hoveredBoardItemId);
      if (hovered) {
        const { stars } = getRotatedGeometry(hovered.key, hovered.rotation);
        drawStars(hovered.x, hovered.y, stars, '#facc15');
      }
    }

    // 4. 繪製鄰接加成發光連線
    for (const link of gameState.links || []) {
      const from = itemById.get(link.fromId);
      const to = itemById.get(link.toId);
      if (!from || !to) continue;
      const p1 = getItemCenterPx(from);
      const p2 = getItemCenterPx(to);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = link.kind === 'haste' ? '#38bdf8' : '#facc15';
      ctx.lineWidth = link.active ? 3 : 1.5;
      ctx.globalAlpha = link.active ? 0.85 : 0.35;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = link.active ? 10 : 0;
      ctx.stroke();

      // 連線中點繪製小星星
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', mx, my);
      ctx.restore();
    }

    // 5. 繪製拖曳預覽（綠可放 / 紅不可放 + 星星位置）
    if (drag) {
      const pos = getCanvasGridPos(mouseClientX, mouseClientY);
      if (pos.inside) {
        const ignoreId = drag.source === 'board' ? drag.itemId : null;
        const valid = canPlaceClient(drag.key, pos.gx, pos.gy, drag.rotation, ignoreId);
        const { cells, stars } = getRotatedGeometry(drag.key, drag.rotation);

        // 先畫星星預覽
        drawStars(pos.gx, pos.gy, stars, valid ? '#fde047' : '#fca5a5');

        // 再畫實體格預覽
        for (const c of cells) {
          const tx = pos.gx + c.x;
          const ty = pos.gy + c.y;
          ctx.fillStyle = valid ? 'rgba(34, 197, 94, 0.45)' : 'rgba(239, 68, 68, 0.5)';
          ctx.fillRect(tx * CELL_SIZE + 2, ty * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4);
          ctx.strokeStyle = valid ? '#4ade80' : '#f87171';
          ctx.lineWidth = 2;
          ctx.strokeRect(tx * CELL_SIZE + 2, ty * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4);
        }
      }
    }

    // 6. 繪製傷害/治療/護盾跳字
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.life -= dt;
      ft.y -= 28 * dt;
      if (ft.life <= 0) {
        floatingTexts.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.font = 'bold 16px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }

  function drawStars(originX, originY, stars, color) {
    ctx.save();
    for (const s of stars) {
      const tx = originX + s.x;
      const ty = originY + s.y;
      if (tx < 0 || tx >= GRID_COLS || ty < 0 || ty >= GRID_ROWS) continue;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      ctx.fillRect(tx * CELL_SIZE + 4, ty * CELL_SIZE + 4, CELL_SIZE - 8, CELL_SIZE - 8);
      ctx.fillStyle = color;
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', (tx + 0.5) * CELL_SIZE, (ty + 0.5) * CELL_SIZE);
    }
    ctx.restore();
  }

  function drawBoardItem(item, alpha) {
    const def = itemDefs[item.key];
    if (!def) return;
    const { cells } = getRotatedGeometry(item.key, item.rotation);
    const flash = itemFlashes.get(item.id) || 0;

    ctx.save();
    ctx.globalAlpha = alpha;

    // 繪製每個佔位格
    for (const c of cells) {
      const px = (item.x + c.x) * CELL_SIZE;
      const py = (item.y + c.y) * CELL_SIZE;

      ctx.fillStyle = def.color;
      ctx.fillRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4);

      // 觸發閃光特效
      if (flash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${flash * 2.2})`;
        ctx.fillRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4);
      }

      // 獨立冷卻填充遮罩（由下往上填滿）
      if (def.cooldown > 0 && item.lockRemaining <= 0) {
        const effCd = item.effectiveCooldown || def.cooldown;
        const ratio = Math.min(1, item.cdElapsed / effCd);
        const h = (CELL_SIZE - 4) * (1 - ratio);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
        ctx.fillRect(px + 2, py + 2, CELL_SIZE - 4, h);
      }

      // 鎖定遮罩
      if (item.lockRemaining > 0) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.62)';
        ctx.fillRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4);
      }

      ctx.strokeStyle = item.outOfStamina ? '#ef4444' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = item.outOfStamina ? 2.5 : 1.5;
      ctx.strokeRect(px + 2.5, py + 2.5, CELL_SIZE - 5, CELL_SIZE - 5);
    }

    // 中心文字、冷卻進度條與狀態標示
    const center = getItemCenterPx(item);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = 'bold 12px Microsoft JhengHei, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(def.name, center.x + 1, center.y - 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(def.name, center.x, center.y - 6);

    if (item.lockRemaining > 0) {
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`🔒 ${item.lockRemaining.toFixed(1)}s`, center.x, center.y + 10);
    } else if (item.outOfStamina) {
      ctx.font = 'bold 11px Microsoft JhengHei, sans-serif';
      ctx.fillStyle = '#fca5a5';
      ctx.fillText('體力不足!', center.x, center.y + 10);
    } else if (def.cooldown > 0) {
      // 獨立冷卻小進度條
      const effCd = item.effectiveCooldown || def.cooldown;
      const ratio = Math.min(1, item.cdElapsed / effCd);
      const bw = 38;
      const bh = 5;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(center.x - bw / 2, center.y + 7, bw, bh);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(center.x - bw / 2, center.y + 7, bw * ratio, bh);
    } else {
      ctx.font = '10px Microsoft JhengHei, sans-serif';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText('被動 +5傷', center.x, center.y + 10);
    }

    ctx.restore();
  }

  requestAnimationFrame(renderFrame);
})();
