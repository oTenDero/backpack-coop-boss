(() => {
  const {
    RARITY_DEFS,
    KEYWORD_STYLES,
    ANIME_TRIO_GUIDES,
    MAIN_FIGHTER_IDS,
    MAIN_FIGHTERS,
    normalizeMainFighterId,
    resolveMainFighterAction,
    getShopUpgradeInfo,
    getShopRarityOdds,
    getHpUpgradeInfo,
    PLAYER_COLORS,
    computeLowHpVignetteParams,
    summarizeItemPool,
    filterCompendiumItems,
    pickCompanionTip,
    getGoldUpgradeBonus,
    getStatusStackCap,
    CHEER_REACTIONS,
    normalizeVfxLevel,
    getVfxProfile
  } = window.GameRules;
  const { AudioMixLimiter } = window.AudioLimiter;
  const { mapClientToGrid, createTouchDragController } = window.TouchGesture;
  const {
    CHAT_STICKER_TABS,
    CHAT_STICKERS,
    CHAT_STICKER_MAP,
    QUICK_EMOTES,
    BOARD_STICKER_CONFIG,
    createBoardStickerDirector
  } = window.ChatStickers;
  const {
    GENERATED_ASSETS,
    buildItemSvgDataUrl,
    getClassFallbackSvg,
    getBossFallbackSvg,
    getGuideFallbackSvg,
    getFighterFallbackSvg,
    getManagedImage,
    attachSafeImgFallback
  } = window.AnimeAssets;
  const { STATUS_DEFS, BASE_STAGE_COUNT, STAGES, resolveStageConfig, CLASSES, ITEM_DEFS, CLASS_ITEMS, SHARED_ITEMS, getBaseStarCoords, getRotatedGeometry } = window.GameData;
  const { drawItemGraphic, getItemSpriteDataUrl, drawBossPortrait, getChibiArchetype, hashString } = window.ItemSprites;

  const CELL_SIZE = 48;
  let GRID_COLS = 14;
  let GRID_ROWS = 10;

  const touchDragCtrl = createTouchDragController({ moveThreshold: 7, liftOffsetY: 36 });
  let touchDragAnglePulseTimer = null;

  let ws = null;
  let myPlayerId = null;
  let gameState = null;
  let meState = null;

  let drag = null;
  let mouseClientX = 0;
  let mouseClientY = 0;
  let hoveredBoardItemId = null;

  const floatingTexts = [];
  const coopVfxList = [];
  const slashVfxList = [];
  const itemTriggerAnim = new Map();
  const itemPantingAnim = new Map();
  const itemPlaceAnim = new Map();
  const fxProjectiles = [];
  const fxCoins = [];
  let fxOverlayActive = false;
  let lastBossJoltAt = 0;
  let lastGoldPopAt = 0;
  let selectedQuickItemId = null;
  let impactCalloutTimer = null;
  let highlightBarTimer = null;
  let lastBossStunned = false;
  let bossShakeTimer = 0;
  let bossHitFlash = 0;
  let screenShakeTrauma = 0;
  let hitFlashTimer = 0;
  let hitFlashDuration = 0.38;
  let hitFlashIsShield = false;
  let lowHpPhase = 0;
  let teamBoxFlashTimer = null;
  let toastTimer = null;
  let bannerTimer = null;
  let audioCtx = null;
  let masterCompressor = null;
  let masterGain = null;
  const audioLimiter = new AudioMixLimiter({ maxVoices: 5, muted: false });

  // 特效強度設定（100% / 70% / 50% / 30% / 0%，儲存在 localStorage）
  let vfxLevel = 100;
  try {
    const savedVfx = localStorage.getItem('bpc_vfx_level');
    if (savedVfx !== null) vfxLevel = normalizeVfxLevel(savedVfx);
  } catch {}
  let vfxProfile = getVfxProfile(vfxLevel);

  // 離屏靜態棋盤底圖快取（避免每幀重畫 140 格 strokeRect/fillRect）
  let gridBgCanvas = null;
  let gridBgCols = 0;
  let gridBgRows = 0;
  let lastBossPortraitDraw = 0;
  let hasPromptedMidJoinClass = false;
  let voluntaryLeaving = false;

  // DOM 參照
  const screenShakeRoot = document.getElementById('screen-shake-root');
  const hitFlashOverlay = document.getElementById('hit-flash-overlay');
  const lowHpVignetteEl = document.getElementById('low-hp-vignette');
  const lowHpVeinsEl = document.getElementById('low-hp-veins');
  const floatingDamageLayer = document.getElementById('floating-damage-layer');
  const fxOverlayCanvas = document.getElementById('fx-overlay-canvas');
  const fxOverlayCtx = fxOverlayCanvas ? fxOverlayCanvas.getContext('2d') : null;
  const impactCalloutEl = document.getElementById('impact-callout');
  const highlightCheerBarEl = document.getElementById('highlight-cheer-bar');
  const boardQuickBarEl = document.getElementById('board-quick-bar');

  const loginOverlay = document.getElementById('login-overlay');
  const roomLobby = document.getElementById('room-lobby');
  const gameContainer = document.getElementById('game-container');
  const inputName = document.getElementById('input-name');
  const inputRoom = document.getElementById('input-room');
  const btnJoin = document.getElementById('btn-join');
  const lobbyError = document.getElementById('lobby-error');

  const lobbyRoomCodeEl = document.getElementById('lobby-room-code');
  const lobbyPlayerCountEl = document.getElementById('lobby-player-count');
  const lobbyPlayersListEl = document.getElementById('lobby-players-list');
  const stageSelectGridEl = document.getElementById('stage-select-grid');
  const classSelectGridEl = document.getElementById('class-select-grid');
  const btnStartGame = document.getElementById('btn-start-game');

  const bossHudBoxEl = document.getElementById('boss-hud-box');
  const bossPortraitCanvas = document.getElementById('boss-portrait');
  const bossPortraitCtx = bossPortraitCanvas.getContext('2d');
  const bossHpGhostEl = document.getElementById('boss-hp-ghost');
  const bossPhaseShieldFillEl = document.getElementById('boss-phase-shield-fill');
  const bossDebuffsRowEl = document.getElementById('boss-debuffs-row');
  const teamBuffsRowEl = document.getElementById('team-buffs-row');
  const teamHudBoxEl = document.getElementById('team-hud-box');
  const teamHpGhostEl = document.getElementById('team-hp-ghost');
  const teamHpFillEl = document.getElementById('team-hp-fill');
  const teamStaminaBarWrapEl = document.getElementById('team-stamina-bar-wrap');
  const weaponLoadLabelEl = document.getElementById('weapon-load-label');
  const staminaBalanceLabelEl = document.getElementById('stamina-balance-label');
  const shopRarityOddsEl = document.getElementById('shop-rarity-odds');

  const chaosDustPanelEl = document.getElementById('chaos-dust-panel');
  const chaosDustCountEl = document.getElementById('chaos-dust-count');
  const chaosDustPipsEl = document.getElementById('chaos-dust-pips');
  const btnChaosRoulette = document.getElementById('btn-chaos-roulette');
  const btnAutoRoulette = document.getElementById('btn-auto-roulette');
  const chaosRouletteOverlayEl = document.getElementById('chaos-roulette-overlay');
  const btnCloseRoulette = document.getElementById('btn-close-roulette');
  const rouletteSubtitleEl = document.getElementById('roulette-subtitle');
  const rouletteWheelDiscEl = document.getElementById('roulette-wheel-disc');
  const rouletteResultBoxEl = document.getElementById('roulette-result-box');
  const rouletteItemFrameSlotEl = document.getElementById('roulette-item-frame-slot');
  const rouletteItemNameEl = document.getElementById('roulette-item-name');
  const rouletteMutationRevealEl = document.getElementById('roulette-mutation-reveal');

  const canvas = document.getElementById('board-canvas');
  const ctx = canvas.getContext('2d');
  const boardStickerLayerEl = document.getElementById('board-sticker-layer');
  const pauseBadgeEl = document.getElementById('pause-badge');
  const stashDropzone = document.getElementById('stash-dropzone');
  const shopListEl = document.getElementById('shop-list');
  const stashListEl = document.getElementById('stash-list');
  const stashCountEl = document.getElementById('stash-count');
  const myClassBadgeEl = document.getElementById('my-class-badge');
  const tooltipEl = document.getElementById('tooltip');
  const touchDragHintEl = document.getElementById('touch-drag-hint');
  const touchDragAnglePillEl = document.getElementById('touch-drag-angle-pill');
  const touchDragGhostEl = document.getElementById('touch-drag-ghost');
  const toastMsgEl = document.getElementById('toast-msg');
  const bannerEl = document.getElementById('banner');

  const btnNextStage = document.getElementById('btn-next-stage');
  const btnAutoNext = document.getElementById('btn-auto-next');
  const btnSavePreset = document.getElementById('btn-save-preset');
  const btnAutoArrange = document.getElementById('btn-auto-arrange');
  const boardPresetBtns = Array.from(document.querySelectorAll('[data-board-preset]'));
  const btnPause = document.getElementById('btn-pause');
  const btnMute = document.getElementById('btn-mute');
  const btnShopUpgrade = document.getElementById('btn-shop-upgrade');
  const btnHpUpgrade = document.getElementById('btn-hp-upgrade');
  const btnGoldUpgrade = document.getElementById('btn-gold-upgrade');
  const btnRefresh = document.getElementById('btn-refresh');
  const btnRestart = document.getElementById('btn-restart');
  const btnBackLobby = document.getElementById('btn-back-lobby');
  const btnSwitchClass = document.getElementById('btn-switch-class');
  const vfxLevelSelectEl = document.getElementById('vfx-level-select');
  const shopAutoRefreshTagEl = document.getElementById('shop-auto-refresh-tag');
  const dpsPlayersStripEl = document.getElementById('dps-players-strip');
  const teamHpBarWrapEl = document.getElementById('team-hp-bar-wrap');

  const btnToggleCombatLog = document.getElementById('btn-toggle-combat-log');
  const combatLogPanelEl = document.getElementById('combat-log-panel');
  const combatLogTabsEl = document.getElementById('combat-log-tabs');
  const combatLogSummaryEl = document.getElementById('combat-log-summary');
  const combatLogScopeBarEl = document.getElementById('combat-log-scope-bar');
  const combatLogSourceCountEl = document.getElementById('combat-log-source-count');
  const combatLogListEl = document.getElementById('combat-log-list');
  const btnClearCombatLog = document.getElementById('btn-clear-combat-log');
  const btnCloseCombatLog = document.getElementById('btn-close-combat-log');

  const classPickerModalEl = document.getElementById('class-picker-modal');
  const classPickerBackdropEl = document.getElementById('class-picker-backdrop');
  const classPickerGridEl = document.getElementById('class-picker-grid');
  const btnCloseClassPicker = document.getElementById('btn-close-class-picker');

  const boardStickerDirector = createBoardStickerDirector();

  let mainFighterReady = false;
  let workModeOpen = false;

  function applyVfxLevel(nextLevel) {
    vfxLevel = normalizeVfxLevel(nextLevel);
    vfxProfile = getVfxProfile(vfxLevel);
    if (vfxLevelSelectEl) vfxLevelSelectEl.value = String(vfxLevel);
    try { localStorage.setItem('bpc_vfx_level', String(vfxLevel)); } catch {}
    if (vfxLevel === 0) {
      floatingTexts.length = 0;
      slashVfxList.length = 0;
      coopVfxList.length = 0;
      itemTriggerAnim.clear();
      screenShakeTrauma = 0;
      bossShakeTimer = 0;
      hitFlashTimer = 0;
      if (screenShakeRoot) screenShakeRoot.style.transform = '';
      if (hitFlashOverlay) hitFlashOverlay.style.opacity = '0';
      if (boardStickerLayerEl) boardStickerLayerEl.innerHTML = '';
    }
    const mfDock = document.getElementById('main-fighter-dock');
    if (mfDock) {
      mfDock.classList.toggle('vfx-calm', vfxLevel === 0);
      if (mainFighterReady && fighterStageAnimator) {
        fighterStageAnimator.setCalmMode(vfxLevel === 0);
      }
    }
  }
  applyVfxLevel(vfxLevel);
  if (vfxLevelSelectEl) {
    vfxLevelSelectEl.addEventListener('change', () => {
      applyVfxLevel(vfxLevelSelectEl.value);
      showToast(`✨ 特效強度已切換為 ${vfxLevel}%${vfxLevel === 0 ? '（極速流暢模式）' : ''}`);
    });
  }

  function rebuildGridBgCache() {
    if (gridBgCanvas && gridBgCols === GRID_COLS && gridBgRows === GRID_ROWS) return;
    gridBgCols = GRID_COLS;
    gridBgRows = GRID_ROWS;
    gridBgCanvas = document.createElement('canvas');
    gridBgCanvas.width = GRID_COLS * CELL_SIZE;
    gridBgCanvas.height = GRID_ROWS * CELL_SIZE;
    const gctx = gridBgCanvas.getContext('2d');
    for (let y = 0; y < GRID_ROWS; y++) {
      for (let x = 0; x < GRID_COLS; x++) {
        gctx.fillStyle = (x + y) % 2 === 0 ? '#161c2b' : '#192031';
        gctx.fillRect(x * CELL_SIZE, y * CELL_SIZE, CELL_SIZE, CELL_SIZE);
        gctx.strokeStyle = '#252f44';
        gctx.lineWidth = 1;
        gctx.strokeRect(x * CELL_SIZE + 0.5, y * CELL_SIZE + 0.5, CELL_SIZE - 1, CELL_SIZE - 1);
      }
    }
  }

  function maybeTriggerBoardSticker(contextKey, customCaption = null) {
    if (!vfxProfile.enableBoardStickers) return false;
    if (!boardStickerLayerEl || !gameState || gameState.status !== 'playing' || gameState.paused) return false;
    if (boardStickerLayerEl.children.length >= BOARD_STICKER_CONFIG.maxActive) return false;

    const res = boardStickerDirector.tryTrigger(contextKey, Date.now(), Math.random, customCaption);
    if (!res.ok || !res.sticker) return false;

    const el = document.createElement('div');
    el.className = 'board-auto-sticker';
    el.dataset.context = contextKey;
    el.dataset.stickerId = res.sticker.id;
    const jitterX = (Math.random() - 0.5) * 6;
    const jitterY = (Math.random() - 0.5) * 6;
    const tilt = ((Math.random() - 0.5) * 10).toFixed(1);
    el.style.left = `${Math.max(10, Math.min(90, res.zone.xPct + jitterX))}%`;
    el.style.top = `${Math.max(12, Math.min(84, res.zone.yPct + jitterY))}%`;
    el.style.setProperty('--sticker-accent', res.sticker.accent || '#f0abfc');
    el.style.setProperty('--sticker-tilt', `${tilt}deg`);
    el.style.setProperty('--sticker-duration', `${res.durationMs}ms`);
    el.innerHTML = `
      <div class="board-sticker-frame">
        <img class="board-sticker-img" src="${res.sticker.src}" alt="${escapeHtml(res.sticker.name)}" decoding="async" referrerpolicy="no-referrer" />
      </div>
      <span class="board-sticker-pill">${escapeHtml(res.caption)}</span>
    `;
    boardStickerLayerEl.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, res.durationMs + 80);
    return true;
  }

  // 詳細分頁戰鬥日誌（平時只進環狀緩衝區零卡頓，展開後即時顯示個別武器DPS／受擊／護盾回復／明細）
  const MAX_CLIENT_COMBAT_LOGS = 200;
  const RARITY_SHORT_LABEL = { common: '普', rare: '稀', epic: '史', legendary: '傳' };
  let combatLogEntries = [];
  const combatLogById = new Map();
  let combatLogOpen = false;
  let combatLogTab = 'damage_stats';
  let combatLogScope = 'mine';
  let combatLogLastRefreshAt = 0;

  function resetCombatLog() {
    combatLogEntries = [];
    combatLogById.clear();
    if (combatLogOpen) {
      renderCombatLogPanel(true);
    } else if (combatLogListEl) {
      combatLogListEl.innerHTML = '<div class="combat-log-empty">尚無戰鬥紀錄，開戰後切換上方分頁查看詳細統計。</div>';
    }
  }

  function appendCombatLogs(deltaList) {
    if (!Array.isArray(deltaList) || deltaList.length === 0) return;
    let added = false;
    for (const entry of deltaList) {
      if (!entry || !entry.id || combatLogById.has(entry.id)) continue;
      combatLogEntries.push(entry);
      combatLogById.set(entry.id, entry);
      added = true;
    }
    while (combatLogEntries.length > MAX_CLIENT_COMBAT_LOGS) {
      const dropped = combatLogEntries.shift();
      if (dropped) combatLogById.delete(dropped.id);
    }
    if (added && combatLogOpen && combatLogTab !== 'damage_stats') {
      renderCombatLogPanel();
    }
  }

  function filterCombatLogEntries(tab) {
    if (tab === 'incoming') {
      return combatLogEntries.filter((e) => e.category === 'incoming' || e.kind === 'boss_hit');
    }
    if (tab === 'sustain') {
      return combatLogEntries.filter((e) => e.category === 'sustain' || e.kind === 'sustain' || e.kind === 'shield_decay');
    }
    return combatLogEntries;
  }

  function renderCombatLogSummary(metrics, filteredSources) {
    if (!combatLogSummaryEl) return;
    const m = metrics || {};
    const inc = m.incomingStats || { totalRaw: 0, totalBlocked: 0, totalHpLost: 0, hitCount: 0, maxHit: 0 };
    const sus = m.sustainStats || { totalShield: 0, totalHeal: 0, totalOverheal: 0, totalShieldDecay: 0 };

    if (combatLogTab === 'damage_stats') {
      const list = Array.isArray(filteredSources) ? filteredSources : [];
      let sumDps = 0;
      let sumTotal = 0;
      for (const s of list) {
        sumDps += Number(s.liveDps) || 0;
        sumTotal += Number(s.totalDamage) || 0;
      }
      combatLogSummaryEl.innerHTML = `
        <div class="clog-kpi-card"><span class="clog-kpi-label">${combatLogScope === 'mine' ? '我的即時 DPS' : '全隊即時 DPS'}</span><span class="clog-kpi-val" style="color:#fb923c">${sumDps.toFixed(1)}/s</span></div>
        <div class="clog-kpi-card"><span class="clog-kpi-label">統計總傷害</span><span class="clog-kpi-val">${Math.round(sumTotal).toLocaleString()}</span></div>
        <div class="clog-kpi-card"><span class="clog-kpi-label">輸出項目</span><span class="clog-kpi-val" style="color:#38bdf8">${list.length} 項</span></div>
      `;
      return;
    }

    if (combatLogTab === 'incoming') {
      combatLogSummaryEl.innerHTML = `
        <div class="clog-kpi-card"><span class="clog-kpi-label">Boss 總攻 (${inc.hitCount}次)</span><span class="clog-kpi-val" style="color:#fb7185">${Math.round(inc.totalRaw).toLocaleString()}</span></div>
        <div class="clog-kpi-card"><span class="clog-kpi-label">護盾擋下</span><span class="clog-kpi-val" style="color:#60a5fa">${Math.round(inc.totalBlocked).toLocaleString()}</span></div>
        <div class="clog-kpi-card"><span class="clog-kpi-label">實扣HP / 單下最高</span><span class="clog-kpi-val" style="color:#f87171">${Math.round(inc.totalHpLost)} / ${Math.round(inc.maxHit)}</span></div>
      `;
      return;
    }

    if (combatLogTab === 'sustain') {
      combatLogSummaryEl.innerHTML = `
        <div class="clog-kpi-card"><span class="clog-kpi-label">累積護盾 (${Number(m.sps || 0).toFixed(1)}/s)</span><span class="clog-kpi-val" style="color:#60a5fa">${Math.round(sus.totalShield).toLocaleString()}</span></div>
        <div class="clog-kpi-card"><span class="clog-kpi-label">有效治療 (${Number(m.hps || 0).toFixed(1)}/s)</span><span class="clog-kpi-val" style="color:#4ade80">${Math.round(sus.totalHeal).toLocaleString()}</span></div>
        <div class="clog-kpi-card"><span class="clog-kpi-label">溢療 / 盾衰減</span><span class="clog-kpi-val" style="color:#cbd5e1">${Math.round(sus.totalOverheal)} / -${Math.round(sus.totalShieldDecay)}</span></div>
      `;
      return;
    }

    combatLogSummaryEl.innerHTML = `
      <div class="clog-kpi-card"><span class="clog-kpi-label">團隊總傷</span><span class="clog-kpi-val" style="color:#fb923c">${Math.round(m.totalDamage || 0).toLocaleString()}</span></div>
      <div class="clog-kpi-card"><span class="clog-kpi-label">Boss 總攻</span><span class="clog-kpi-val" style="color:#fb7185">${Math.round(inc.totalRaw).toLocaleString()}</span></div>
      <div class="clog-kpi-card"><span class="clog-kpi-label">累積盾 / 治</span><span class="clog-kpi-val" style="color:#4ade80">${Math.round(sus.totalShield)} / ${Math.round(sus.totalHeal)}</span></div>
    `;
  }

  function renderCombatLogPanel(forceFull = false) {
    if (!combatLogListEl) return;
    const metrics = (gameState && gameState.metrics) || {};

    if (combatLogScopeBarEl) {
      combatLogScopeBarEl.classList.toggle('hidden', combatLogTab !== 'damage_stats');
    }

    if (combatLogTab === 'damage_stats') {
      const allSources = Array.isArray(metrics.damageSources) ? metrics.damageSources : [];
      const filtered = combatLogScope === 'mine'
        ? allSources.filter((s) => s.playerId === myPlayerId)
        : allSources;
      renderCombatLogSummary(metrics, filtered);
      if (combatLogSourceCountEl) {
        combatLogSourceCountEl.textContent = `${filtered.length} 項來源`;
      }
      if (filtered.length === 0) {
        combatLogListEl.innerHTML = combatLogScope === 'mine' && allSources.length > 0
          ? '<div class="combat-log-empty">你的裝備尚未造成傷害，請放置武器或切換「全隊來源」查看。</div>'
          : '<div class="combat-log-empty">尚無傷害統計資料，放置武器攻擊 Boss 後將逐一統計每把裝備與異常來源的獨立 DPS。</div>';
        return;
      }
      let scopeTotal = 0;
      for (const s of filtered) scopeTotal += Number(s.totalDamage) || 0;
      const denom = Math.max(1, scopeTotal);
      combatLogListEl.innerHTML = filtered
        .map((s) => {
          const share = Math.min(100, Number(((s.totalDamage / denom) * 100).toFixed(1)));
          const rDef = RARITY_DEFS[s.rarity] || RARITY_DEFS.common;
          const rShort = RARITY_SHORT_LABEL[s.rarity] || '普';
          const slotBadge = s.slotLabel ? `<span class="clog-source-slot">${escapeHtml(s.slotLabel)}</span>` : '';
          const critInfo = s.crits > 0 ? ` · 暴${s.critRate}%` : '';
          const ownerTag = combatLogScope === 'all' ? ` · ${escapeHtml(s.playerName || '團隊')}` : '';
          return `
            <div class="clog-source-row" style="--src-color:${s.playerColor || '#38bdf8'}">
              <div class="clog-source-bar-bg" style="width:${share}%"></div>
              <div class="clog-source-top">
                <div class="clog-source-name-wrap">
                  <span class="player-color-dot" style="background:${s.playerColor || '#38bdf8'};color:${s.playerColor || '#38bdf8'}"></span>
                  <span class="clog-source-name">${escapeHtml(s.name)}</span>
                  ${slotBadge}
                  <span class="clog-source-rarity" style="background:${rDef.color}">${rShort}</span>
                </div>
                <span class="clog-source-dps">${Number(s.liveDps || 0).toFixed(1)}/s</span>
              </div>
              <div class="clog-source-sub">
                <span><strong class="clog-source-total">${Math.round(s.totalDamage).toLocaleString()}</strong> (${share}%) · 均 ${Number(s.avgDps || 0).toFixed(1)}/s</span>
                <span>${s.hits}擊${critInfo}${ownerTag}</span>
              </div>
            </div>
          `;
        })
        .join('');
      return;
    }

    renderCombatLogSummary(metrics, null);
    const entries = filterCombatLogEntries(combatLogTab);
    if (entries.length === 0) {
      const emptyMsg = combatLogTab === 'incoming'
        ? '尚無 Boss 攻擊紀錄。'
        : combatLogTab === 'sustain'
          ? '尚無護盾或治療紀錄。'
          : '尚無戰鬥紀錄，開戰後滑鼠移上傷害列可查看詳細公式。';
      combatLogListEl.innerHTML = `<div class="combat-log-empty">${emptyMsg}</div>`;
      return;
    }

    const nearBottom = forceFull || (combatLogListEl.scrollHeight - combatLogListEl.scrollTop - combatLogListEl.clientHeight) < 46;
    const frag = document.createDocumentFragment();
    for (const entry of entries) {
      frag.appendChild(createCombatLogRowEl(entry));
    }
    combatLogListEl.innerHTML = '';
    combatLogListEl.appendChild(frag);
    if (nearBottom) {
      combatLogListEl.scrollTop = combatLogListEl.scrollHeight;
    }
  }

  function createCombatLogRowEl(entry) {
    const row = document.createElement('div');
    row.className = `combat-log-row kind-${entry.kind || 'hit'}`;
    row.dataset.logId = String(entry.id);
    const tStr = `${Number(entry.t || 0).toFixed(1)}s`;
    const dotHtml = entry.playerColor
      ? `<span class="player-color-dot" style="background:${entry.playerColor};color:${entry.playerColor};margin-top:3px"></span>`
      : '';
    row.innerHTML = `
      <span class="clog-time">${tStr}</span>
      ${dotHtml}
      <span class="clog-summary">${escapeHtml(entry.summary || '')}</span>
      ${entry.formula ? '<span class="clog-fx-badge" title="滑鼠懸停查看公式">ƒx</span>' : ''}
    `;
    return row;
  }

  function showCombatLogFormulaTooltip(entry, cx, cy) {
    if (!entry || !entry.formula) return;
    const isBoss = entry.kind === 'boss_hit';
    const isSustain = entry.kind === 'sustain' || entry.kind === 'shield_decay';
    const titleColor = isBoss ? '#fb7185' : isSustain ? '#4ade80' : entry.isCrit ? '#fde047' : entry.kind === 'coop' ? '#e879f9' : '#38bdf8';
    const titleText = isBoss ? '🩸 受擊計算公式' : isSustain ? '🛡️ 護盾／回復明細' : '📜 傷害計算公式';
    tooltipEl.classList.remove('coop-tooltip');
    tooltipEl.innerHTML = `
      <div class="tooltip-head">
        <span class="tooltip-title" style="color:${titleColor}">${titleText}</span>
        <span style="font-size:11px;color:#94a3b8;">${Number(entry.t || 0).toFixed(1)}s</span>
      </div>
      <div style="font-size:12px;color:#e2e8f0;margin-top:4px;">${escapeHtml(entry.summary || '')}</div>
      <div class="tooltip-formula-box">${escapeHtml(entry.formula)}</div>
    `;
    tooltipEl.classList.remove('hidden');
    moveTooltip(cx, cy);
  }

  function setCombatLogOpen(nextOpen) {
    combatLogOpen = Boolean(nextOpen);
    if (combatLogPanelEl) combatLogPanelEl.classList.toggle('hidden', !combatLogOpen);
    if (btnToggleCombatLog) btnToggleCombatLog.classList.toggle('active', combatLogOpen);
    if (combatLogOpen) {
      renderCombatLogPanel(true);
    } else {
      hideTooltip();
    }
  }

  if (combatLogTabsEl) {
    combatLogTabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-clog-tab]');
      if (!btn) return;
      const nextTab = btn.dataset.clogTab;
      if (!nextTab || nextTab === combatLogTab) return;
      combatLogTab = nextTab;
      combatLogTabsEl.querySelectorAll('[data-clog-tab]').forEach((b) => {
        const active = b.dataset.clogTab === combatLogTab;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      hideTooltip();
      renderCombatLogPanel(true);
    });
  }
  if (combatLogScopeBarEl) {
    combatLogScopeBarEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-clog-scope]');
      if (!btn) return;
      const nextScope = btn.dataset.clogScope;
      if (!nextScope || nextScope === combatLogScope) return;
      combatLogScope = nextScope;
      combatLogScopeBarEl.querySelectorAll('[data-clog-scope]').forEach((b) => {
        b.classList.toggle('active', b.dataset.clogScope === combatLogScope);
      });
      renderCombatLogPanel(true);
    });
  }
  if (btnToggleCombatLog) {
    btnToggleCombatLog.addEventListener('click', () => setCombatLogOpen(!combatLogOpen));
  }
  if (btnCloseCombatLog) {
    btnCloseCombatLog.addEventListener('click', () => setCombatLogOpen(false));
  }
  if (btnClearCombatLog) {
    btnClearCombatLog.addEventListener('click', () => {
      resetCombatLog();
      hideTooltip();
    });
  }
  if (combatLogListEl) {
    let hoveredLogId = null;
    combatLogListEl.addEventListener('mouseover', (e) => {
      const row = e.target.closest('.combat-log-row');
      if (!row) return;
      const lid = Number(row.dataset.logId);
      hoveredLogId = lid;
      const entry = combatLogById.get(lid);
      if (entry && entry.formula) showCombatLogFormulaTooltip(entry, e.clientX, e.clientY);
    });
    combatLogListEl.addEventListener('mousemove', (e) => {
      if (hoveredLogId !== null) moveTooltip(e.clientX, e.clientY);
    });
    combatLogListEl.addEventListener('mouseout', (e) => {
      const row = e.target.closest('.combat-log-row');
      if (!row) return;
      if (!e.relatedTarget || !combatLogListEl.contains(e.relatedTarget) || !e.relatedTarget.closest('.combat-log-row')) {
        hoveredLogId = null;
        hideTooltip();
      }
    });
  }

  const RARITY_STAR_MAP = { common: '★', rare: '★★', epic: '★★★', legendary: '★★★★' };
  function buildRpgIconFrameHtml(def, spriteUrl, extraClass = '', mutation = null) {
    const rarity = (def && def.rarity) || 'common';
    const stars = RARITY_STAR_MAP[rarity] || '★';
    const mutBadge = mutation
      ? `<span class="rpg-mutation-badge" title="混沌突變：${escapeHtml(mutation.name)}">${escapeHtml(mutation.icon || '🌀')}</span>`
      : '';
    return `
      <div class="rpg-icon-frame rarity-${rarity} ${extraClass}">
        <div class="rpg-icon-inner">
          <img class="rpg-icon-img" src="${spriteUrl}" alt="${escapeHtml((def && def.name) || '')}" loading="lazy" referrerpolicy="no-referrer" />
          <span class="rpg-shimmer" aria-hidden="true"></span>
        </div>
        ${mutBadge}
        <span class="rpg-stars-badge" aria-hidden="true">${stars}</span>
      </div>
    `;
  }

  // 登入主視覺掛載 onError 防破圖備援
  const loginBannerImg = document.getElementById('login-hero-banner');
  attachSafeImgFallback(loginBannerImg, getClassFallbackSvg('ranger'));

  document.body.dataset.state = 'login';

  function ensureAudioCtx() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) {
        audioCtx = new Ctx();
        // 加入硬體級動態壓縮器與總音量限制，避免大量道具同時觸發破音或刺耳
        masterCompressor = audioCtx.createDynamicsCompressor();
        masterCompressor.threshold.setValueAtTime(-14, audioCtx.currentTime);
        masterCompressor.knee.setValueAtTime(18, audioCtx.currentTime);
        masterCompressor.ratio.setValueAtTime(8, audioCtx.currentTime);
        masterCompressor.attack.setValueAtTime(0.005, audioCtx.currentTime);
        masterCompressor.release.setValueAtTime(0.14, audioCtx.currentTime);
        masterGain = audioCtx.createGain();
        masterGain.gain.setValueAtTime(0.55, audioCtx.currentTime);
        masterCompressor.connect(masterGain);
        masterGain.connect(audioCtx.destination);
      }
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch {
      return null;
    }
  }

  function playSfx(kind) {
    const decision = audioLimiter.requestPlay(kind, performance.now());
    if (!decision.play) return;
    const ac = ensureAudioCtx();
    if (!ac || ac.state !== 'running' || !masterCompressor) return;

    try {
      const now = ac.currentTime;
      const gVal = decision.gain;
      const p = decision.pitchRatio;

      const makeTone = (type, fStart, fEnd, dur, gainPeak, delay = 0) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(fStart * p, now + delay);
        osc.frequency.exponentialRampToValueAtTime(Math.max(24, fEnd * p), now + delay + dur);
        gain.gain.setValueAtTime(0.0001, now + delay);
        gain.gain.linearRampToValueAtTime(gainPeak, now + delay + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + dur);
        osc.connect(gain);
        gain.connect(masterCompressor);
        osc.start(now + delay);
        osc.stop(now + delay + dur + 0.02);
      };

      if (kind === 'boss_heavy' || kind === 'heavy_hit') {
        makeTone('sawtooth', 122, 34, 0.34, gVal);
        makeTone('triangle', 84, 28, 0.32, gVal * 0.7, 0.03);
      } else if (kind === 'boss_hit' || kind === 'hit') {
        makeTone('triangle', 148, 46, 0.21, gVal);
      } else if (kind === 'boss_break') {
        makeTone('triangle', 520, 880, 0.16, gVal);
        makeTone('sine', 780, 1180, 0.24, gVal * 0.85, 0.09);
      } else if (kind === 'block') {
        makeTone('sine', 540, 310, 0.13, gVal);
      } else if (kind === 'thorns') {
        makeTone('sawtooth', 420, 620, 0.11, gVal * 0.75);
      } else if (kind === 'panting') {
        makeTone('sine', 215, 130, 0.11, gVal);
      } else if (kind === 'weapon_slash') {
        makeTone('triangle', 620, 260, 0.095, gVal);
      } else if (kind === 'crit') {
        makeTone('triangle', 740, 1120, 0.13, gVal);
        makeTone('sine', 1120, 1480, 0.11, gVal * 0.65, 0.04);
      } else if (kind === 'heal_tick') {
        makeTone('sine', 520, 680, 0.12, gVal);
      } else if (kind === 'ui_buy' || kind === 'ui_place') {
        makeTone('sine', kind === 'ui_buy' ? 580 : 440, kind === 'ui_buy' ? 880 : 620, 0.09, gVal);
      } else if (kind === 'coop') {
        // 團隊連攜專屬雙音和弦（Tier 1 高優先，不被雜音淹沒）
        makeTone('triangle', 392, 784, 0.22, gVal);
        makeTone('sine', 587, 1174, 0.34, gVal * 0.85, 0.07);
      } else if (kind === 'chaos_dust') {
        makeTone('sine', 660, 990, 0.16, gVal);
        makeTone('triangle', 880, 1320, 0.22, gVal * 0.75, 0.06);
      } else if (kind === 'roulette_spin') {
        makeTone('triangle', 320, 760, 0.24, gVal);
        makeTone('sine', 480, 960, 0.26, gVal * 0.7, 0.14);
      } else if (kind === 'chat_ping') {
        makeTone('sine', 680, 920, 0.08, Math.min(0.08, gVal * 0.75));
      } else if (kind === 'roulette_blessed') {
        makeTone('triangle', 523, 784, 0.22, gVal);
        makeTone('sine', 659, 1046, 0.32, gVal * 0.85, 0.08);
      } else if (kind === 'roulette_cursed') {
        makeTone('sawtooth', 320, 140, 0.28, gVal * 0.85);
      } else if (kind === 'coin_clink') {
        makeTone('sine', 1240, 1680, 0.07, Math.min(0.09, gVal * 0.7));
        makeTone('triangle', 1760, 2120, 0.08, Math.min(0.06, gVal * 0.5), 0.03);
      } else if (kind === 'rare_pull') {
        makeTone('triangle', 587, 880, 0.14, gVal * 0.85);
        makeTone('sine', 880, 1318, 0.24, gVal * 0.85, 0.07);
        makeTone('sine', 1174, 1760, 0.26, gVal * 0.65, 0.14);
      } else if (kind === 'lock_click') {
        makeTone('triangle', 540, 820, 0.06, Math.min(0.10, gVal * 0.8));
      }
    } catch {
      // 忽略無音訊裝置環境錯誤
    }
  }

  // === 全螢幕零卡頓投射流光與金幣噴泉畫布（無粒子時 0ms CPU 待機） ===
  function syncFxOverlaySize() {
    if (!fxOverlayCanvas) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (fxOverlayCanvas.width !== w || fxOverlayCanvas.height !== h) {
      fxOverlayCanvas.width = w;
      fxOverlayCanvas.height = h;
    }
  }
  syncFxOverlaySize();
  window.addEventListener('resize', syncFxOverlaySize);

  function joltBossPortrait() {
    if (!bossPortraitCanvas || !vfxProfile.enableHitFlash) return;
    const now = performance.now();
    if (now - lastBossJoltAt < 135) return;
    lastBossJoltAt = now;
    bossPortraitCanvas.classList.remove('boss-hit-jolt');
    void bossPortraitCanvas.offsetWidth;
    bossPortraitCanvas.classList.add('boss-hit-jolt');
  }

  function popGoldPill() {
    const pill = document.querySelector('.shop-gold-pill');
    if (!pill || !vfxProfile.enablePlacementJuice) return;
    const now = performance.now();
    if (now - lastGoldPopAt < 180) return;
    lastGoldPopAt = now;
    pill.classList.remove('gold-pop');
    void pill.offsetWidth;
    pill.classList.add('gold-pop');
  }

  function spawnBossProjectile(boardItem, color, isBig = false) {
    if (!fxOverlayCtx || !vfxProfile.maxProjectiles || !boardItem || !bossPortraitCanvas) return;
    if (fxProjectiles.length >= vfxProfile.maxProjectiles) return;
    const cRect = canvas.getBoundingClientRect();
    const bRect = bossPortraitCanvas.getBoundingClientRect();
    if (!cRect.width || !bRect.width) return;
    const pos = getItemCenterPx(boardItem);
    const sx = cRect.left + (pos.x / canvas.width) * cRect.width;
    const sy = cRect.top + (pos.y / canvas.height) * cRect.height;
    const tx = bRect.left + bRect.width * 0.5 + (Math.random() - 0.5) * 24;
    const ty = bRect.top + bRect.height * 0.5 + (Math.random() - 0.5) * 20;
    const cx = (sx + tx) * 0.5 + (Math.random() - 0.5) * 90;
    const cy = Math.min(sy, ty) - 30 - Math.random() * 45;
    fxProjectiles.push({
      sx, sy, cx, cy, tx, ty,
      t: 0,
      dur: isBig ? 0.25 : 0.20,
      color: color || '#fb923c',
      isBig
    });
    fxOverlayActive = true;
  }

  function spawnCoinFountain(count = 8) {
    if (!fxOverlayCtx || !vfxProfile.maxCoins || !bossPortraitCanvas) return;
    const bRect = bossPortraitCanvas.getBoundingClientRect();
    const goldEl = document.getElementById('hud-gold');
    const gRect = goldEl ? goldEl.getBoundingClientRect() : null;
    if (!bRect.width || !gRect || !gRect.width) return;
    const n = Math.min(Math.max(3, count), vfxProfile.maxCoins);
    const sx = bRect.left + bRect.width * 0.5;
    const sy = bRect.top + bRect.height * 0.5;
    const tx = gRect.left + gRect.width * 0.5;
    const ty = gRect.top + gRect.height * 0.5;
    for (let i = 0; i < n; i++) {
      if (fxCoins.length >= vfxProfile.maxCoins * 2) break;
      const spreadX = (Math.random() - 0.5) * 180;
      const spreadY = -60 - Math.random() * 110;
      fxCoins.push({
        sx: sx + (Math.random() - 0.5) * 24,
        sy: sy + (Math.random() - 0.5) * 24,
        cx: (sx + tx) * 0.45 + spreadX,
        cy: Math.min(sy, ty) + spreadY,
        tx, ty,
        delay: i * 0.032,
        t: 0,
        dur: 0.54 + Math.random() * 0.18,
        r: 6 + Math.random() * 2
      });
    }
    fxOverlayActive = true;
  }

  function renderFxOverlay(dt) {
    if (!fxOverlayCtx || !fxOverlayCanvas) return;
    if (!fxOverlayActive && fxProjectiles.length === 0 && fxCoins.length === 0) return;

    fxOverlayCtx.clearRect(0, 0, fxOverlayCanvas.width, fxOverlayCanvas.height);

    // 1. 武器飛向 Boss 的流光彈道（零 shadowBlur 雙層描邊）
    for (let i = fxProjectiles.length - 1; i >= 0; i--) {
      const p = fxProjectiles[i];
      p.t += dt;
      const u = Math.min(1, p.t / p.dur);
      const uTail = Math.max(0, u - 0.28);
      const bx = (t) => (1 - t) * (1 - t) * p.sx + 2 * (1 - t) * t * p.cx + t * t * p.tx;
      const by = (t) => (1 - t) * (1 - t) * p.sy + 2 * (1 - t) * t * p.cy + t * t * p.ty;
      const hx = bx(u), hy = by(u);
      const tx = bx(uTail), ty = by(uTail);

      fxOverlayCtx.save();
      fxOverlayCtx.lineCap = 'round';
      fxOverlayCtx.strokeStyle = p.color;
      fxOverlayCtx.globalAlpha = 0.35 * (1 - u * 0.35);
      fxOverlayCtx.lineWidth = p.isBig ? 9 : 6;
      fxOverlayCtx.beginPath();
      fxOverlayCtx.moveTo(tx, ty);
      fxOverlayCtx.lineTo(hx, hy);
      fxOverlayCtx.stroke();

      fxOverlayCtx.strokeStyle = '#ffffff';
      fxOverlayCtx.globalAlpha = 0.92 * (1 - u * 0.25);
      fxOverlayCtx.lineWidth = p.isBig ? 3.2 : 2;
      fxOverlayCtx.beginPath();
      fxOverlayCtx.moveTo(tx, ty);
      fxOverlayCtx.lineTo(hx, hy);
      fxOverlayCtx.stroke();
      fxOverlayCtx.restore();

      if (u >= 1) {
        fxProjectiles.splice(i, 1);
        joltBossPortrait();
      }
    }

    // 2. Boss 噴向個人金幣欄的金幣噴泉
    for (let i = fxCoins.length - 1; i >= 0; i--) {
      const c = fxCoins[i];
      if (c.delay > 0) {
        c.delay -= dt;
        continue;
      }
      c.t += dt;
      const u = Math.min(1, c.t / c.dur);
      const ease = u * u * (3 - 2 * u);
      const x = (1 - ease) * (1 - ease) * c.sx + 2 * (1 - ease) * ease * c.cx + ease * ease * c.tx;
      const y = (1 - ease) * (1 - ease) * c.sy + 2 * (1 - ease) * ease * c.cy + ease * ease * c.ty;

      fxOverlayCtx.save();
      fxOverlayCtx.translate(x, y);
      const spin = Math.max(0.35, Math.abs(Math.cos(c.t * 14)));
      fxOverlayCtx.scale(spin, 1);
      fxOverlayCtx.fillStyle = '#facc15';
      fxOverlayCtx.strokeStyle = '#92400e';
      fxOverlayCtx.lineWidth = 1.6;
      fxOverlayCtx.beginPath();
      fxOverlayCtx.arc(0, 0, c.r, 0, Math.PI * 2);
      fxOverlayCtx.fill();
      fxOverlayCtx.stroke();
      fxOverlayCtx.fillStyle = '#fef9c3';
      fxOverlayCtx.beginPath();
      fxOverlayCtx.arc(-1.5, -1.5, c.r * 0.32, 0, Math.PI * 2);
      fxOverlayCtx.fill();
      fxOverlayCtx.restore();

      if (u >= 1) {
        fxCoins.splice(i, 1);
        popGoldPill();
        playSfx('coin_clink');
      }
    }

    if (fxProjectiles.length === 0 && fxCoins.length === 0) {
      fxOverlayActive = false;
    }
  }

  function showImpactCallout(ev) {
    if (!impactCalloutEl) return;
    if (ev.coins > 0) spawnCoinFountain(ev.coins);
    if (!vfxProfile.enableCallouts && ev.kind !== 'ko') return;
    const awardsHtml = Array.isArray(ev.awards) && ev.awards.length > 0
      ? `<div class="impact-mvp-row">${ev.awards.map((a) => `<span class="impact-mvp-chip" style="border-color:${a.color}"><span style="color:${a.color}">${escapeHtml(a.badge)}</span> <strong>${escapeHtml(a.playerName)}</strong> <span class="muted">${escapeHtml(a.detail)}</span></span>`).join('')}</div>`
      : '';
    impactCalloutEl.className = `impact-callout kind-${ev.kind || 'shield_break'}`;
    impactCalloutEl.innerHTML = `
      <div class="impact-callout-title">${escapeHtml(ev.title || '💥 BREAK!!')}</div>
      <div class="impact-callout-sub">${escapeHtml(ev.sub || '')}</div>
      ${awardsHtml}
    `;
    impactCalloutEl.classList.remove('hidden');
    clearTimeout(impactCalloutTimer);
    impactCalloutTimer = setTimeout(() => {
      impactCalloutEl.classList.add('hidden');
    }, ev.kind === 'ko' ? 4600 : 1750);
  }

  function showHighlightCheerBar(ev) {
    if (!highlightCheerBarEl || !ev || !ev.text) return;
    const reactions = Object.values(CHEER_REACTIONS || {});
    highlightCheerBarEl.className = `highlight-cheer-bar tone-${ev.tone || 'crit'}`;
    highlightCheerBarEl.innerHTML = `
      <div class="highlight-cheer-text">${escapeHtml(ev.text)}</div>
      <div class="highlight-cheer-actions">
        ${reactions.map((r) => `<button type="button" class="btn-cheer-react" data-cheer-kind="${r.id}">${r.icon} ${r.label}</button>`).join('')}
      </div>
    `;
    highlightCheerBarEl.classList.remove('hidden');
    highlightCheerBarEl.querySelectorAll('[data-cheer-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ensureAudioCtx();
        sendMsg({ type: 'cheer_reaction', kind: btn.dataset.cheerKind });
        highlightCheerBarEl.classList.add('hidden');
      });
    });
    clearTimeout(highlightBarTimer);
    highlightBarTimer = setTimeout(() => {
      highlightCheerBarEl.classList.add('hidden');
    }, 5600);
  }

  function renderBoardQuickBar(item) {
    if (!boardQuickBarEl) return;
    if (!item || !myPlayerId || item.ownerId !== myPlayerId) {
      selectedQuickItemId = null;
      boardQuickBarEl.classList.add('hidden');
      return;
    }
    const def = ITEM_DEFS[item.key];
    selectedQuickItemId = item.id;
    const isLocked = Boolean(item.chaosLocked);
    boardQuickBarEl.innerHTML = `
      <span>${def ? escapeHtml(def.name) : ''}</span>
      <button type="button" class="bqb-btn ${isLocked ? 'locked' : ''}" id="btn-bqb-toggle-lock">
        ${isLocked ? '🔓 解除星塵保護鎖' : '🔒 鎖定防命運突變'}
      </button>
      <button type="button" class="bqb-close" id="btn-bqb-close" aria-label="關閉">✕</button>
    `;
    boardQuickBarEl.classList.remove('hidden');
    const lockBtn = document.getElementById('btn-bqb-toggle-lock');
    if (lockBtn) {
      lockBtn.addEventListener('click', () => {
        ensureAudioCtx();
        playSfx('lock_click');
        sendMsg({ type: 'toggle_item_lock', itemId: item.id });
        boardQuickBarEl.classList.add('hidden');
        selectedQuickItemId = null;
      });
    }
    const closeBtn = document.getElementById('btn-bqb-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        boardQuickBarEl.classList.add('hidden');
        selectedQuickItemId = null;
      });
    }
  }

  function triggerBossHitFeedback(ev) {
    const isHeavy = Boolean(ev.isHeavy);
    const hpLost = Number(ev.hpLost) || 0;
    const blocked = Number(ev.blocked) || 0;

    // 1. 全螢幕微震動（依特效等級決定是否啟用）
    if (vfxProfile.enableShake) {
      const traumaAdd = (isHeavy ? 0.95 : hpLost > 0 ? 0.62 : 0.34) * vfxProfile.ratio;
      screenShakeTrauma = Math.min(1.0, Math.max(screenShakeTrauma, traumaAdd));
      bossShakeTimer = (isHeavy ? 0.42 : 0.28) * vfxProfile.ratio;
    }

    // 2. 全螢幕邊緣紅光閃爍（全格擋時改為藍光護盾閃爍）
    if (vfxProfile.enableHitFlash) {
      hitFlashIsShield = hpLost <= 0 && blocked > 0;
      hitFlashDuration = isHeavy ? 0.56 : hpLost > 0 ? 0.40 : 0.26;
      hitFlashTimer = hitFlashDuration;
      hitFlashOverlay.classList.toggle('shield-mode', hitFlashIsShield);

      if (teamHudBoxEl) {
        teamHudBoxEl.classList.remove('hit-flash', 'shield-flash');
        void teamHudBoxEl.offsetWidth;
        teamHudBoxEl.classList.add(hitFlashIsShield ? 'shield-flash' : 'hit-flash');
        clearTimeout(teamBoxFlashTimer);
        teamBoxFlashTimer = setTimeout(() => {
          teamHudBoxEl.classList.remove('hit-flash', 'shield-flash');
        }, 360);
      }
    }

    // 3. 螢幕空間浮動受擊傷害數字跳出
    if (vfxProfile.enableDomPops) {
      const rect = teamHudBoxEl ? teamHudBoxEl.getBoundingClientRect() : null;
      const baseX = rect ? rect.left + rect.width * 0.5 : window.innerWidth * 0.78;
      const baseY = rect ? rect.top + rect.height * 0.48 : 90;
      const jitterX = (Math.random() - 0.5) * 44;

      if (hpLost > 0) {
        const dmgText = isHeavy ? `💥 -${hpLost} HP` : `-${hpLost} HP`;
        spawnScreenDamagePop(baseX + jitterX, baseY, dmgText, isHeavy ? 'boss-heavy' : 'boss-hit');
        spawnScreenDamagePop(
          window.innerWidth * 0.5 + (Math.random() - 0.5) * 60,
          Math.min(window.innerHeight * 0.34, 240),
          isHeavy ? `💥 毀滅重擊 -${hpLost}` : `-${hpLost}`,
          isHeavy ? 'boss-heavy' : 'boss-hit'
        );
      }
      if (blocked > 0) {
        spawnScreenDamagePop(baseX - jitterX * 0.6, baseY + 26, `🛡️ 格擋 ${blocked}`, 'shield-block');
      }
    }

    playSfx(isHeavy ? 'boss_heavy' : hpLost > 0 ? 'boss_hit' : 'block');
  }

  function spawnScreenDamagePop(x, y, text, variantClass) {
    if (!floatingDamageLayer || !vfxProfile.enableDomPops) return;
    if (floatingDamageLayer.children.length >= 10) return;
    const el = document.createElement('div');
    el.className = `screen-dmg-pop ${variantClass}`;
    el.textContent = text;
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    floatingDamageLayer.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 1200);
  }

  function updateLowHpVignette(dt) {
    if (!lowHpVignetteEl) return;
    if (!gameState || gameState.status !== 'playing') {
      lowHpVignetteEl.style.opacity = '0';
      if (lowHpVeinsEl) lowHpVeinsEl.style.opacity = '0';
      lowHpVignetteEl.dataset.active = 'false';
      lowHpVignetteEl.dataset.severity = '0';
      return;
    }

    const params = computeLowHpVignetteParams(gameState.team.hp, gameState.team.maxHp);
    if (!params.active) {
      lowHpVignetteEl.style.opacity = '0';
      if (lowHpVeinsEl) lowHpVeinsEl.style.opacity = '0';
      lowHpVignetteEl.dataset.active = 'false';
      lowHpVignetteEl.dataset.severity = '0';
      return;
    }

    // 雙拍心跳脈動（血量越低，pulseHz 越快、暗角越深）
    lowHpPhase = (lowHpPhase + dt * params.pulseHz) % 1;
    const p = lowHpPhase;
    const beat1 = Math.exp(-Math.pow((p - 0.16) / 0.085, 2));
    const beat2 = 0.68 * Math.exp(-Math.pow((p - 0.36) / 0.095, 2));
    const pulseWave = Math.min(1, beat1 + beat2);

    const opacity = params.minOpacity + (params.maxOpacity - params.minOpacity) * pulseWave;
    const veinAlpha = params.veinOpacity * (0.65 + 0.35 * pulseWave);

    lowHpVignetteEl.style.opacity = opacity.toFixed(3);
    if (lowHpVeinsEl) lowHpVeinsEl.style.opacity = veinAlpha.toFixed(3);
    lowHpVignetteEl.dataset.active = 'true';
    lowHpVignetteEl.dataset.severity = String(params.severity);
    lowHpVignetteEl.dataset.pulseHz = String(params.pulseHz);
  }

  function updateScreenEffects(dt) {
    // 1. 全螢幕震動衰減（transform: translate3d，僅操作 compositor）
    if (screenShakeRoot) {
      if (screenShakeTrauma > 0) {
        screenShakeTrauma = Math.max(0, screenShakeTrauma - dt * 2.45);
        const shake = screenShakeTrauma * screenShakeTrauma;
        const maxOffset = 14;
        const dx = (Math.random() * 2 - 1) * maxOffset * shake;
        const dy = (Math.random() * 2 - 1) * maxOffset * shake;
        screenShakeRoot.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
      } else if (screenShakeRoot.style.transform) {
        screenShakeRoot.style.transform = '';
      }
    }

    // 2. 全螢幕受擊紅光（或護盾藍光）邊緣閃爍
    if (hitFlashOverlay) {
      if (hitFlashTimer > 0) {
        hitFlashTimer = Math.max(0, hitFlashTimer - dt);
        const norm = hitFlashTimer / Math.max(0.01, hitFlashDuration);
        const eased = norm * norm;
        hitFlashOverlay.style.opacity = (eased * (hitFlashIsShield ? 0.72 : 0.94)).toFixed(3);
      } else if (hitFlashOverlay.style.opacity !== '0') {
        hitFlashOverlay.style.opacity = '0';
      }
    }

    // 3. 瀕死動態血絲暗角
    updateLowHpVignette(dt);
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function highlightKeywordsHtml(rawText) {
    const safe = escapeHtml(rawText || '');
    return safe.replace(/【([^】]+)】/g, (full, kw) => {
      const st = KEYWORD_STYLES[kw] || { color: '#facc15', bg: 'rgba(250, 204, 21, 0.15)', border: '#ca8a04' };
      return `<span class="kw-tag" style="color:${st.color};background:${st.bg};border-color:${st.border}">${full}</span>`;
    });
  }

  function spawnCoopReactionVfx(ev) {
    const themeMap = {
      blood_erosion:   { primary: '#e879f9', secondary: '#e11d48', glow: '#f0abfc', popClass: 'coop-blood' },
      blood_slash:     { primary: '#f43f5e', secondary: '#fb923c', glow: '#fda4af', popClass: 'coop-blood' },
      holy_nova:       { primary: '#38bdf8', secondary: '#fbbf24', glow: '#7dd3fc', popClass: 'coop-holy' },
      star_volley:     { primary: '#fde047', secondary: '#34d399', glow: '#fef08a', popClass: 'coop-volley' },
      arcane_overload: { primary: '#c084fc', secondary: '#fbbf24', glow: '#d8b4fe', popClass: 'coop-arcane' }
    };
    const palette = themeMap[ev.theme] || themeMap.blood_erosion;
    const item = ev.itemId && gameState ? gameState.boardItems.find((i) => i.id === ev.itemId) : null;
    const origin = item ? getItemCenterPx(item) : { x: canvas.width * 0.5, y: canvas.height * 0.52 };

    if (vfxProfile.maxCoopVfx > 0) {
      const pCount = vfxProfile.coopParticleCount;
      const particles = [];
      for (let i = 0; i < pCount; i++) {
        const ang = (Math.PI * 2 * i) / Math.max(1, pCount) + (Math.random() - 0.5) * 0.22;
        const spd = 70 + Math.random() * 145;
        particles.push({
          x: origin.x,
          y: origin.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 2.5 + Math.random() * 3.5,
          color: i % 2 === 0 ? palette.primary : palette.secondary
        });
      }
      coopVfxList.push({
        x: origin.x,
        y: origin.y,
        life: 0.95,
        maxLife: 0.95,
        palette,
        title: ev.title || '✨ 團隊連攜',
        amount: ev.amount || 0,
        particles
      });
      while (coopVfxList.length > vfxProfile.maxCoopVfx) coopVfxList.shift();
    }

    if (vfxProfile.enableHitFlash) bossHitFlash = 0.35;
    if (vfxProfile.enableShake) screenShakeTrauma = Math.min(1.0, Math.max(screenShakeTrauma, 0.32 * vfxProfile.ratio));
    playSfx('coop');

    const popParts = [];
    if (ev.amount > 0) popParts.push(`-${ev.amount}`);
    if (ev.heal > 0) popParts.push(`+${ev.heal}HP`);
    if (ev.shield > 0) popParts.push(`+${ev.shield}盾`);
    if (ev.stamGain > 0) popParts.push(`+${ev.stamGain}體`);
    const label = `${ev.title || '✨ 團隊連攜'} ${popParts.join(' ')}`.trim();

    spawnFloatingText(origin.x, Math.max(32, origin.y - 26), label, palette.glow);
    spawnScreenDamagePop(
      window.innerWidth * 0.5 + (Math.random() - 0.5) * 90,
      Math.min(window.innerHeight * 0.28, 200),
      label,
      palette.popClass
    );
  }

  function getItemCenterPx(item) {
    const { cells } = getRotatedGeometry(item.key, item.rotation);
    let sx = 0, sy = 0;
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
      for (const c of getRotatedGeometry(it.key, it.rotation).cells) {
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
    return mapClientToGrid(clientX, clientY, rect, GRID_COLS, GRID_ROWS, canvas.width, canvas.height);
  }

  function findBoardItemAt(gx, gy) {
    if (!gameState) return null;
    for (const it of gameState.boardItems) {
      for (const c of getRotatedGeometry(it.key, it.rotation).cells) {
        if (it.x + c.x === gx && it.y + c.y === gy) return it;
      }
    }
    return null;
  }

  function showToast(msg) {
    toastMsgEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastMsgEl.textContent = ''; }, 2800);
  }

  function showBanner(msg) {
    bannerEl.textContent = msg;
    bannerEl.classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { bannerEl.classList.add('hidden'); }, 4000);
  }

  function spawnFloatingText(x, y, text, color, scale = 1.0) {
    if (vfxProfile.maxFloatingTexts <= 0) return;
    if (scale <= 1.05 && vfxProfile.floatTextSampleRate < 1 && Math.random() > vfxProfile.floatTextSampleRate) return;
    floatingTexts.push({ x, y, text, color, scale, life: 1.05, maxLife: 1.05 });
    while (floatingTexts.length > vfxProfile.maxFloatingTexts) floatingTexts.shift();
  }

  function sendMsg(payload) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  }

  function initStageCards() {
    stageSelectGridEl.innerHTML = '';
    const stageList = [];
    for (let s = 1; s <= BASE_STAGE_COUNT; s++) {
      stageList.push(resolveStageConfig(s));
    }
    // 額外提供第 9 關【無盡循環起點（+10%/關）】快速入口，也可從前 8 關一路打上無盡循環
    stageList.push(resolveStageConfig(BASE_STAGE_COUNT + 1));

    for (const st of stageList) {
      const card = document.createElement('div');
      card.className = `stage-card ${st.isEndless ? 'is-endless-card' : ''}`;
      card.dataset.stage = String(st.stage);

      const portraitStage = st.baseStage || st.stage;
      const bossImg = document.createElement('img');
      bossImg.className = 'stage-boss-img';
      bossImg.src = GENERATED_ASSETS.bosses[portraitStage] || getBossFallbackSvg(portraitStage);
      bossImg.alt = `第 ${st.stage} 關 Boss：${st.name}`;
      bossImg.style.borderColor = st.isEndless ? '#e879f9' : st.themeColor;
      attachSafeImgFallback(bossImg, getBossFallbackSvg(portraitStage));

      const titlePrefix = st.isEndless ? `♾️ 無盡起點・第 ${st.stage} 關` : `第 ${st.stage} 關`;
      const info = document.createElement('div');
      info.className = 'stage-card-info';
      info.innerHTML = `
        <div class="stage-card-title" style="color:${st.isEndless ? '#f0abfc' : st.themeColor}">${titlePrefix}：${st.name}</div>
        <div class="stage-card-stats">HP ${st.hp.toLocaleString()} ｜ 攻 ${st.attackDamage} ｜ 淨化 ${st.cleanseInterval}s${st.isEndless ? ' ｜ 每關 +10%' : ''}</div>
        <div class="stage-card-desc">${st.traitDesc}</div>
      `;

      card.appendChild(bossImg);
      card.appendChild(info);
      card.addEventListener('click', () => sendMsg({ type: 'select_stage', stage: st.stage }));
      stageSelectGridEl.appendChild(card);
    }
  }

  function hydrateClassAvatar(imgEl, classId) {
    const meta = GENERATED_ASSETS.classAvatars[classId];
    const fallback = getClassFallbackSvg(classId);
    imgEl.src = fallback;
    if (!meta) return;
    if (meta.isFullPortrait) {
      imgEl.style.objectPosition = meta.bgPos || '50% 24%';
      imgEl.src = meta.src;
      return;
    }
    const managed = getManagedImage(meta.src, fallback);
    const applyCrop = () => {
      try {
        const iw = managed.img.naturalWidth;
        const ih = managed.img.naturalHeight;
        if (!iw || !ih) return;
        const off = document.createElement('canvas');
        off.width = 88;
        off.height = 88;
        const octx = off.getContext('2d');
        const sx = Math.round(iw * meta.cropX);
        const sy = Math.round(ih * meta.cropY);
        const sw = Math.round(iw * meta.cropW);
        const sh = Math.round(ih * meta.cropH);
        octx.drawImage(managed.img, sx, sy, sw, sh, 0, 0, 88, 88);
        imgEl.src = off.toDataURL('image/jpeg', 0.9);
      } catch {
        imgEl.src = fallback;
      }
    };
    if (managed.loaded) applyCrop();
    else if (!managed.failed) managed.img.addEventListener('load', applyCrop, { once: true });
  }

  function buildClassCardsInto(containerEl, onSelectFn) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    for (const cls of Object.values(CLASSES)) {
      const keys = CLASS_ITEMS[cls.id] || [];
      const coopNames = keys
        .filter((k) => ITEM_DEFS[k] && ITEM_DEFS[k].coopSynergy)
        .map((k) => ITEM_DEFS[k].name)
        .join('、');
      const sigTags = (cls.signatureKeywords || []).map((kw) => highlightKeywordsHtml(`【${kw}】`)).join(' ');
      const avatarMeta = GENERATED_ASSETS.classAvatars[cls.id] || { label: cls.name, accent: cls.color };
      const card = document.createElement('div');
      card.className = 'class-card';
      card.dataset.classId = cls.id;
      card.innerHTML = `
        <div class="class-card-head" style="color:${cls.color}">
          <div class="class-avatar-wrap" style="border-color:${avatarMeta.accent}">
            <img class="class-avatar-thumb" alt="${cls.name}：${avatarMeta.label}" referrerpolicy="no-referrer" />
          </div>
          <div class="class-head-meta">
            <span>${cls.icon} ${cls.name}</span>
            <span class="class-heroine-sub">${avatarMeta.label}</span>
          </div>
        </div>
        <div class="class-passive">${highlightKeywordsHtml(cls.passiveDesc)}</div>
        <div class="class-items-preview">
          <strong>${keys.length} 件專屬（21普/16稀/12史/11傳）＋${SHARED_ITEMS.length} 通用</strong><br/>
          <div>${sigTags}</div>
          <div style="margin-top:3px;"><span class="coop-card-tag">[團隊連攜]</span> ${coopNames}</div>
        </div>
      `;
      const avatarImg = card.querySelector('.class-avatar-thumb');
      attachSafeImgFallback(avatarImg, getClassFallbackSvg(cls.id));
      hydrateClassAvatar(avatarImg, cls.id);
      card.addEventListener('click', () => onSelectFn(cls.id));
      containerEl.appendChild(card);
    }
  }

  function openClassPickerModal() {
    if (!classPickerModalEl) return;
    classPickerModalEl.classList.remove('hidden');
    if (classPickerGridEl && meState) {
      for (const card of classPickerGridEl.querySelectorAll('.class-card')) {
        card.classList.toggle('selected', card.dataset.classId === meState.classId);
      }
    }
    hideTooltip();
  }

  function closeClassPickerModal() {
    if (!classPickerModalEl) return;
    classPickerModalEl.classList.add('hidden');
  }

  function initClassCards() {
    buildClassCardsInto(classSelectGridEl, (classId) => sendMsg({ type: 'select_class', classId }));
    buildClassCardsInto(classPickerGridEl, (classId) => {
      sendMsg({ type: 'select_class', classId });
      closeClassPickerModal();
    });
  }
  initStageCards();
  initClassCards();

  if (btnSwitchClass) btnSwitchClass.addEventListener('click', openClassPickerModal);
  if (btnCloseClassPicker) btnCloseClassPicker.addEventListener('click', closeClassPickerModal);
  if (classPickerBackdropEl) classPickerBackdropEl.addEventListener('click', closeClassPickerModal);

  function resetClientToLogin(notice = '') {
    myPlayerId = null;
    gameState = null;
    meState = null;
    drag = null;
    hasPromptedMidJoinClass = false;
    lastLobbySig = '';
    lastShopSig = '';
    lastPlayersHtml = '';
    lastDpsHtml = '';
    closeClassPickerModal();
    closeChaosRoulette();
    setCombatLogOpen(false);
    resetCombatLog();
    hideTooltip();
    if (chatDockEl) chatDockEl.classList.add('hidden');
    if (chatPanelEl) chatPanelEl.classList.add('hidden');
    roomLobby.classList.add('hidden');
    gameContainer.classList.add('hidden');
    loginOverlay.classList.remove('hidden');
    document.body.dataset.state = 'login';
    lobbyError.textContent = notice;
  }

  function connectAndJoin() {
    const name = inputName.value.trim() || `User${Math.floor(Math.random() * 90 + 10)}`;
    const room = inputRoom.value.trim().toUpperCase() || 'TEST01';
    lobbyError.textContent = '連線中...';
    voluntaryLeaving = false;

    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}`);

    ws.onopen = () => ws.send(JSON.stringify({
      type: 'join',
      name,
      room,
      token: window.__PORTAL_SESSION_TOKEN__ || ''
    }));

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'error') {
        if (!myPlayerId) lobbyError.textContent = msg.message;
        else showToast(msg.message);
        return;
      }
      if (msg.type === 'toast') {
        if (msg.text) showToast(msg.text);
        return;
      }
      if (msg.type === 'left_room') {
        voluntaryLeaving = true;
        try { if (ws && ws.readyState === WebSocket.OPEN) ws.close(); } catch {}
        resetClientToLogin('已安全離開房間（隊友的戰鬥不受影響）。');
        return;
      }
      if (msg.type === 'joined') {
        myPlayerId = msg.playerId;
        GRID_COLS = msg.grid.cols;
        GRID_ROWS = msg.grid.rows;
        canvas.width = GRID_COLS * CELL_SIZE;
        canvas.height = GRID_ROWS * CELL_SIZE;
        rebuildGridBgCache();
        loginOverlay.classList.add('hidden');
        hasPromptedMidJoinClass = false;
        resetCombatLog();
        if (Array.isArray(msg.combatLogs) && msg.combatLogs.length) {
          appendCombatLogs(msg.combatLogs);
        }
        initRoomChatSession(msg.roomCode, msg.chatHistory || []);
        return;
      }
      if (msg.type === 'chat_message') {
        if (msg.message) appendChatMessage(msg.message, { isHistory: false });
        return;
      }
      if (msg.type === 'state') {
        const prevElapsed = gameState ? gameState.elapsedTime : 0;
        const prevStage = gameState && gameState.boss ? gameState.boss.stage : 0;
        gameState = msg.state;
        meState = msg.me;
        // 偵測新關卡或重開戰鬥，自動清空前端戰報緩存
        if ((gameState.elapsedTime < prevElapsed - 1) || (gameState.boss && prevStage && gameState.boss.stage !== prevStage)) {
          resetCombatLog();
        }
        if (Array.isArray(gameState.combatLogs) && gameState.combatLogs.length) {
          appendCombatLogs(gameState.combatLogs);
        }
        syncViewMode();
        if (gameState.status === 'lobby') {
          updateRoomLobby();
        } else {
          if (meState && meState.needsClassPick && !hasPromptedMidJoinClass) {
            hasPromptedMidJoinClass = true;
            openClassPickerModal();
          }
          processEvents(gameState.events || []);
          updateHUD();
          updateBattleGuide(false);
          renderShopAndStash();
        }
      }
    };

    ws.onclose = () => {
      if (voluntaryLeaving) {
        voluntaryLeaving = false;
        return;
      }
      if (myPlayerId) showToast('與伺服器斷線，請重新整理頁面。');
    };
  }

  function syncViewMode() {
    if (!gameState) return;
    if (gameState.status === 'lobby') {
      roomLobby.classList.remove('hidden');
      gameContainer.classList.add('hidden');
      drag = null;
      hideTooltip();
      document.body.dataset.state = 'lobby';
    } else {
      roomLobby.classList.add('hidden');
      gameContainer.classList.remove('hidden');
      document.body.dataset.state = gameState.paused ? 'paused' : gameState.status;
    }
  }

  let lastLobbySig = '';
  function updateRoomLobby() {
    const sig = JSON.stringify({
      players: gameState.players,
      myCls: meState.classId,
      code: gameState.code,
      stage: gameState.selectedStage
    });
    if (sig === lastLobbySig) return;
    lastLobbySig = sig;

    lobbyRoomCodeEl.textContent = gameState.code;
    lobbyPlayerCountEl.textContent = gameState.players.length;
    lobbyPlayersListEl.innerHTML = gameState.players
      .map((p) => {
        const cls = CLASSES[p.classId];
        return `<div class="lobby-player-pill ${p.id === myPlayerId ? 'me' : ''}">
          <span>${cls.icon}</span>
          <strong>${escapeHtml(p.name)}</strong>
          <span style="color:${cls.color};font-size:12px;">(${cls.name})</span>
        </div>`;
      })
      .join('');

    for (const card of stageSelectGridEl.querySelectorAll('.stage-card')) {
      card.classList.toggle('selected', Number(card.dataset.stage) === gameState.selectedStage);
    }
    for (const card of classSelectGridEl.querySelectorAll('.class-card')) {
      card.classList.toggle('selected', card.dataset.classId === meState.classId);
    }
  }

  function spawnWeaponSlashVfx(origin, def, isCrit) {
    if (!origin || !def || vfxProfile.maxSlashVfx <= 0) return;
    if (vfxProfile.slashSpawnChance < 1 && Math.random() > vfxProfile.slashSpawnChance) return;
    const arch = getChibiArchetype(def, '');
    const colorMap = {
      diva_leek: '#2dd4bf',
      yumeko_blade: '#f43f5e',
      remilia_scarlet: '#e11d48',
      paladin_knight: '#7dd3fc',
      shrine_miko: '#f472b6',
      ranger_elf: '#34d399',
      alchemist_goth: '#e879f9'
    };
    const col = isCrit ? '#fde047' : (colorMap[arch] || def.color || '#fb923c');
    const name = def.name || '';
    slashVfxList.push({
      x: origin.x,
      y: origin.y,
      targetX: canvas.width * 0.5 + (Math.random() - 0.5) * 90,
      targetY: 8,
      color: col,
      isCrit: Boolean(isCrit),
      isLeek: name.includes('蔥') || arch === 'diva_leek',
      isCard: name.includes('賭牌') || name.includes('同花順') || name.includes('王牌') || arch === 'yumeko_blade',
      isGungnir: name.includes('岡格尼爾') || name.includes('紅魔') || arch === 'remilia_scarlet',
      life: 0.34,
      maxLife: 0.34,
      angle: -0.7 + (Math.random() - 0.5) * 0.5
    });
    while (slashVfxList.length > vfxProfile.maxSlashVfx) slashVfxList.shift();
  }

  function processEvents(events) {
    for (const ev of events) {
      if (ev.type === 'trigger') {
        if (vfxProfile.enableTriggerAnim) itemTriggerAnim.set(ev.itemId, 0.35);
        const it = gameState.boardItems.find((i) => i.id === ev.itemId);
        const def = it ? ITEM_DEFS[it.key] : null;
        if (ev.dmg > 0) {
          if (vfxProfile.enableHitFlash) bossHitFlash = Math.min(1, bossHitFlash + (ev.isCrit ? 0.38 : 0.22));
          playSfx(ev.isCrit || ev.isBurst ? 'crit' : 'weapon_slash');
        } else if (ev.heal > 0) {
          playSfx('heal_tick');
        }
        if (it) {
          const pos = getItemCenterPx(it);
          if (ev.dmg > 0 && def) {
            spawnWeaponSlashVfx(pos, def, ev.isCrit || ev.isBurst);
            const projColor = ev.isBurst ? '#f43f5e' : ev.isCrit ? '#fde047' : (def.color || '#fb923c');
            if (ev.isCrit || ev.isBurst || ev.dmg >= 24 || Math.random() < 0.45) {
              spawnBossProjectile(it, projColor, ev.isCrit || ev.isBurst);
            }
          }
          const parts = [];
          let color = '#fb923c';
          let scale = 1.0;
          if (ev.dmg > 0) {
            const tag = ev.isBurst ? '💥引爆 ' : ev.isComboStrike ? '⚡連擊 ' : ev.isCrit ? '⚡暴擊 ' : '';
            parts.push(`${tag}-${ev.dmg}`);
            color = ev.isBurst ? '#f43f5e' : ev.isCrit ? '#fde047' : '#ff7b54';
            scale = ev.isBurst ? 1.32 : ev.isCrit ? 1.20 : 1.0;
            if (ev.isBurst || ev.isCrit || ev.dmg >= 85) {
              const popCap = ev.isBurst ? `💥引爆 -${ev.dmg}` : ev.isCrit ? `⚡暴擊 -${ev.dmg}` : `超高傷害 -${ev.dmg}`;
              maybeTriggerBoardSticker('big_damage', popCap);
            }
          }
          if (ev.shield > 0) { parts.push(`+${ev.shield}盾`); if (!ev.dmg) color = '#60a5fa'; }
          if (ev.heal > 0) { parts.push(`+${ev.heal}HP`); if (!ev.dmg) color = '#4ade80'; }
          if (ev.stamGain > 0) { parts.push(`+${ev.stamGain}體`); if (!ev.dmg && !ev.heal) color = '#facc15'; }
          if (parts.length) spawnFloatingText(pos.x, pos.y - 12, parts.join(' '), color, scale);
          if (it.ownerId === myPlayerId || !myPlayerId) {
            if (ev.isBurst || ev.isCrit || ev.isComboStrike) {
              triggerMainFighterAction('crit');
            } else if (ev.dmg > 0) {
              triggerMainFighterAction('attack');
            } else if (ev.heal > 0 || ev.shield > 0) {
              triggerMainFighterAction('heal');
            }
          }
        }
      } else if (ev.type === 'item_placed') {
        if (vfxProfile.enablePlacementJuice) {
          itemPlaceAnim.set(ev.itemId, 0.28);
          const it = gameState.boardItems.find((i) => i.id === ev.itemId);
          if (it) {
            const pos = getItemCenterPx(it);
            if (ev.linksCount > 0) {
              spawnFloatingText(pos.x, pos.y - 18, `✨ 連結 ${ev.linksCount} 件！`, '#fde047', 1.15);
            }
          }
        }
        if (ev.playerId === myPlayerId) {
          if (ev.isBuy && (ev.rarity === 'epic' || ev.rarity === 'legendary')) {
            playSfx('rare_pull');
          } else {
            playSfx('ui_place');
          }
        }
      } else if (ev.type === 'rare_pull') {
        if (ev.playerId === myPlayerId) {
          playSfx('rare_pull');
          showToast(`✨ 入手${ev.rarity === 'legendary' ? '傳說神兵' : '史詩裝備'}【${ev.itemName}】！`);
        }
      } else if (ev.type === 'gold_fountain') {
        spawnCoinFountain(ev.coins || 7);
      } else if (ev.type === 'break_callout') {
        playSfx(ev.kind === 'ko' ? 'roulette_blessed' : 'boss_break');
        showImpactCallout(ev);
        if (ev.kind === 'ko') triggerMainFighterAction('victory');
        else triggerMainFighterAction('crit');
      } else if (ev.type === 'highlight') {
        showHighlightCheerBar(ev);
      } else if (ev.type === 'cheer_burst') {
        playSfx('chat_ping');
        if (vfxProfile.enableDomPops) {
          const cx = window.innerWidth * (0.28 + Math.random() * 0.44);
          const cy = Math.min(window.innerHeight * 0.28, 220) + (Math.random() - 0.5) * 40;
          const el = document.createElement('div');
          el.className = 'screen-dmg-pop cheer-pop';
          el.style.color = ev.color || '#fde047';
          el.style.left = `${Math.round(cx)}px`;
          el.style.top = `${Math.round(cy)}px`;
          el.textContent = `${ev.icon} ${ev.senderName}：${ev.label}！`;
          if (floatingDamageLayer && floatingDamageLayer.children.length < 12) {
            floatingDamageLayer.appendChild(el);
            setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1350);
          }
        }
      } else if (ev.type === 'coop_reaction') {
        recentCoopReactionUntil = performance.now() + 4500;
        spawnCoopReactionVfx(ev);
        joltBossPortrait();
        maybeTriggerBoardSticker('coop_reaction');
        updateBattleGuide(false);
        triggerMainFighterAction('coop');
      } else if (ev.type === 'thorns_reflect') {
        bossHitFlash = 0.22;
        joltBossPortrait();
        playSfx('thorns');
        spawnFloatingText(canvas.width * 0.5, 52, `🌵 尖刺反傷 -${ev.amount}`, '#fb923c', 1.15);
        spawnScreenDamagePop(window.innerWidth * 0.25, 115, `🌵 尖刺反傷 -${ev.amount}`, 'thorns-pop');
      } else if (ev.type === 'summon_spawn') {
        const verb = ev.action === 'upgraded' ? `合體升階 Lv.${ev.tier}！` : `召喚出擊！`;
        spawnFloatingText(canvas.width * 0.5, 42, `${ev.icon} ${ev.name} ${verb}`, ev.color || '#06b6d4', 1.08);
      } else if (ev.type === 'summon_act') {
        if (ev.dmg > 0) {
          bossHitFlash = Math.max(bossHitFlash, 0.1);
          spawnFloatingText(canvas.width * (0.28 + Math.random() * 0.44), 30, `${ev.icon} -${ev.dmg}`, ev.color || '#38bdf8', 0.94);
        }
      } else if (ev.type === 'stamina_exhausted') {
        itemPantingAnim.set(ev.itemId, 0.55);
        const it = gameState.boardItems.find((i) => i.id === ev.itemId);
        if (it) {
          const pos = getItemCenterPx(it);
          spawnFloatingText(pos.x, pos.y - 16, `💦 喘氣! 需${ev.needed}體`, '#f87171');
        }
        maybeTriggerBoardSticker('low_stamina');
        playSfx('panting');
      } else if (ev.type === 'dot_tick') {
        spawnFloatingText(canvas.width * 0.25, 24, `☠️ 持續傷害 -${ev.amount}`, '#fb923c');
      } else if (ev.type === 'revive_tick' || ev.type === 'regen_tick') {
        spawnFloatingText(canvas.width * 0.75, 24, `🌿 回生 +${ev.amount} HP`, '#4ade80');
      } else if (ev.type === 'boss_regen') {
        spawnFloatingText(canvas.width / 2, 24, `Boss 再生 +${ev.amount} HP`, '#fb7185');
      } else if (ev.type === 'boss_attack') {
        triggerBossHitFeedback(ev);
        triggerMainFighterAction(ev.hpLost > 0 ? 'hurt' : 'heal');
        const label = ev.label || 'Boss 攻擊';
        const txt = ev.blocked > 0 ? `${label} -${ev.hpLost} HP (格擋 ${ev.blocked})` : `${label} -${ev.hpLost} HP`;
        spawnFloatingText(canvas.width / 2, 36, txt, '#f43f5e', 1.12);
        if (ev.hpLost > 0) {
          maybeTriggerBoardSticker('boss_hit', `好痛 -${ev.hpLost}💧`);
        } else if (ev.blocked > 0) {
          maybeTriggerBoardSticker('shield_save', `完美格擋 ${ev.blocked}🛡️`);
        }
      } else if (ev.type === 'gold_upgrade') {
        playSfx('roulette_blessed');
        showToast(`⚒️ ${ev.playerName} 淬鍊至 Lv.${ev.level}（個人效能 +${ev.powerPct}%，全隊 +${ev.shieldGain}🛡️）`);
        if (ev.playerId === myPlayerId) {
          maybeTriggerBoardSticker('gold_upgrade', `淬鍊 Lv.${ev.level} ✨`);
        }
      } else if (ev.type === 'shop_upgraded') {
        if (ev.playerId === myPlayerId) {
          playSfx('roulette_blessed');
          const o = ev.odds || {};
          showToast(`⬆️ 商店升級至 Lv.${ev.level}/${ev.maxLevel}！普${o.common}% · 稀${o.rare}% · 史${o.epic}% · 傳${o.legendary}%`);
        }
      } else if (ev.type === 'hp_upgraded') {
        playSfx('roulette_blessed');
        triggerMainFighterAction('heal');
        showToast(`❤️ ${ev.playerName} 強化體質 Lv.${ev.level}：全隊血量上限 +${ev.gain}（目前 ${ev.newMaxHp}）！`);
      } else if (ev.type === 'shop_auto_refresh') {
        showToast(ev.text || '🔄 個人商店已自動免費刷新！');
      } else if (ev.type === 'chaos_dust_gain') {
        playSfx('chaos_dust');
        if (chaosDustPanelEl) {
          chaosDustPanelEl.classList.remove('dust-pulse');
          void chaosDustPanelEl.offsetWidth;
          chaosDustPanelEl.classList.add('dust-pulse');
          setTimeout(() => chaosDustPanelEl.classList.remove('dust-pulse'), 650);
        }
        spawnScreenDamagePop(
          window.innerWidth * 0.5,
          104,
          `✨ +${ev.amount} 混沌星塵 (${ev.reason || '團隊共鳴'})`,
          'coop-arcane'
        );
      } else if (ev.type === 'chaos_roulette') {
        playChaosRouletteAnimation(ev);
      } else if (ev.type === 'toast') {
        showToast(ev.text);
      } else if (ev.type === 'phase' || ev.type === 'banner') {
        showBanner(ev.text);
      }
    }
  }

  let rouletteRevealTimer = null;
  let rouletteAutoCloseTimer = null;

  function closeChaosRoulette() {
    clearTimeout(rouletteRevealTimer);
    clearTimeout(rouletteAutoCloseTimer);
    if (chaosRouletteOverlayEl) chaosRouletteOverlayEl.classList.add('hidden');
  }

  function buildRouletteWheelSvg(slices) {
    const list = Array.isArray(slices) && slices.length === 8 ? slices : [];
    const cx = 100;
    const cy = 100;
    const r = 98;
    const sliceColors = ['#3b0764', '#581c87', '#4c1d95', '#6b21a8', '#3b0764', '#701a75', '#4c1d95', '#5b21b6'];
    let paths = '';

    list.forEach((sl, idx) => {
      const startDeg = idx * 45 - 90;
      const endDeg = startDeg + 45;
      const rad1 = (startDeg * Math.PI) / 180;
      const rad2 = (endDeg * Math.PI) / 180;
      const x1 = cx + r * Math.cos(rad1);
      const y1 = cy + r * Math.sin(rad1);
      const x2 = cx + r * Math.cos(rad2);
      const y2 = cy + r * Math.sin(rad2);
      const midDeg = idx * 45 + 22.5;
      const midRad = ((midDeg - 90) * Math.PI) / 180;
      const tx = cx + 64 * Math.cos(midRad);
      const ty = cy + 64 * Math.sin(midRad);
      const ix = cx + 43 * Math.cos(midRad);
      const iy = cy + 43 * Math.sin(midRad);
      const shortName = String(sl.name || '').slice(0, 4);
      const fill = sliceColors[idx % sliceColors.length];

      paths += `
        <path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z"
              fill="${fill}" stroke="#d8b4fe" stroke-width="1.2" />
        <text x="${ix.toFixed(1)}" y="${iy.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="14"
              transform="rotate(${midDeg}, ${ix.toFixed(1)}, ${iy.toFixed(1)})">${escapeHtml(sl.icon || '✦')}</text>
        <text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" dominant-baseline="central"
              fill="#f5d0fe" font-size="8.6" font-weight="800"
              transform="rotate(${midDeg}, ${tx.toFixed(1)}, ${ty.toFixed(1)})">${escapeHtml(shortName)}</text>
      `;
    });

    return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">${paths}</svg>`;
  }

  function playChaosRouletteAnimation(ev) {
    if (!chaosRouletteOverlayEl || !rouletteWheelDiscEl) return;
    clearTimeout(rouletteRevealTimer);
    clearTimeout(rouletteAutoCloseTimer);

    const def = ITEM_DEFS[ev.itemKey] || { key: ev.itemKey, name: ev.itemName, rarity: ev.itemRarity || 'common' };
    const rDef = RARITY_DEFS[def.rarity] || RARITY_DEFS.common;
    const spriteUrl = getItemSpriteDataUrl(def.key);
    const mut = ev.mutation || {};

    if (rouletteSubtitleEl) {
      rouletteSubtitleEl.textContent = `${ev.casterName || '隊友'} 啟動命運大輪盤！隨機鎖定棋盤上的【${def.name}】…`;
    }
    if (rouletteItemFrameSlotEl) {
      rouletteItemFrameSlotEl.innerHTML = buildRpgIconFrameHtml(def, spriteUrl, 'roulette-frame', null);
      attachSafeImgFallback(rouletteItemFrameSlotEl.querySelector('.rpg-icon-img'), buildItemSvgDataUrl(def));
    }
    if (rouletteItemNameEl) {
      rouletteItemNameEl.textContent = def.name;
      rouletteItemNameEl.style.color = rDef.color;
    }
    if (rouletteResultBoxEl) {
      rouletteResultBoxEl.className = 'roulette-result-box spinning';
    }
    if (rouletteMutationRevealEl) {
      rouletteMutationRevealEl.innerHTML = '<span class="roulette-spinning-text">🌀 命運齒輪高速轉動中…</span>';
    }

    // 建構 8 格紫色輪盤並執行 5 圈高速減速旋轉，精準對齊頂端指針
    rouletteWheelDiscEl.innerHTML = buildRouletteWheelSvg(ev.wheelSlices || []);
    rouletteWheelDiscEl.style.transition = 'none';
    rouletteWheelDiscEl.style.transform = 'rotate(0deg)';
    chaosRouletteOverlayEl.classList.remove('hidden');
    void rouletteWheelDiscEl.offsetWidth;

    const landingIndex = Number(ev.landingIndex) || 0;
    const targetDeg = 360 * 5 + (360 - (landingIndex * 45 + 22.5));
    rouletteWheelDiscEl.style.transition = 'transform 1.85s cubic-bezier(0.14, 0.88, 0.22, 1)';
    rouletteWheelDiscEl.style.transform = `rotate(${targetDeg}deg)`;
    playSfx('roulette_spin');

    rouletteRevealTimer = setTimeout(() => {
      const tierMap = {
        blessed: { label: '✨ 正向神恩', cls: 'blessed' },
        volatile: { label: '⚡ 雙刃異變', cls: 'volatile' },
        cursed: { label: '🪨 混沌翻車', cls: 'cursed' }
      };
      const tInfo = tierMap[mut.tier] || tierMap.volatile;

      if (rouletteItemFrameSlotEl) {
        rouletteItemFrameSlotEl.innerHTML = buildRpgIconFrameHtml(def, spriteUrl, 'roulette-frame', mut);
        attachSafeImgFallback(rouletteItemFrameSlotEl.querySelector('.rpg-icon-img'), buildItemSvgDataUrl(def));
      }
      if (rouletteResultBoxEl) {
        rouletteResultBoxEl.className = `roulette-result-box revealed tier-${tInfo.cls}`;
      }
      if (rouletteMutationRevealEl) {
        rouletteMutationRevealEl.innerHTML = `
          <div class="roulette-mut-head">
            <span class="roulette-mut-name" style="color:${mut.color || '#f0abfc'}">${escapeHtml(mut.icon || '🌀')} ${escapeHtml(mut.name || '混沌突變')}</span>
            <span class="roulette-tier-pill ${tInfo.cls}">${tInfo.label}</span>
          </div>
          <div class="roulette-mut-summary">${highlightKeywordsHtml(mut.summary || '')}</div>
        `;
      }

      playSfx(mut.tier === 'cursed' ? 'roulette_cursed' : 'roulette_blessed');
      spawnCoopReactionVfx({
        itemId: ev.itemId,
        theme: 'arcane_overload',
        title: `🌀 ${def.name} → ${mut.name}`,
        amount: 0,
        heal: 0,
        shield: 0,
        stamGain: 0
      });
      showToast(`🌀 命運大輪盤：【${def.name}】獲得「${mut.name}」（${mut.summary}）`);

      rouletteAutoCloseTimer = setTimeout(closeChaosRoulette, 3200);
    }, 1880);
  }

  const prevStatusCounts = new WeakMap();
  const prevStatusSig = new WeakMap();
  function renderStatusBadges(containerEl, statusMap, emptyText) {
    const active = Object.entries(statusMap || {}).filter(([, count]) => count > 0);
    const sig = active.map(([id, c]) => `${id}:${c}`).join(',');
    if (prevStatusSig.get(containerEl) === sig) return;
    prevStatusSig.set(containerEl, sig);

    const prev = prevStatusCounts.get(containerEl) || {};
    const nextSnapshot = {};
    for (const [id, count] of active) nextSnapshot[id] = count;
    prevStatusCounts.set(containerEl, nextSnapshot);

    if (active.length === 0) {
      containerEl.innerHTML = `<span class="st-badge empty">${emptyText}</span>`;
      return;
    }
    containerEl.innerHTML = active
      .map(([id, count]) => {
        const s = STATUS_DEFS[id];
        if (!s) return '';
        const popped = (prev[id] || 0) < count;
        const cap = getStatusStackCap ? getStatusStackCap(id) : null;
        const stackText = cap !== null && count >= cap ? `×${count}/${cap}` : `×${count}`;
        return `<span class="st-badge ${popped ? 'stack-pop' : ''}" style="border-color:${s.color};color:${s.color}" title="${s.desc}">${s.icon}${s.name} ${stackText}</span>`;
      })
      .join('');
  }

  let lastOddsSig = '';
  function renderShopRarityOdds(odds) {
    if (!shopRarityOddsEl || !odds) return;
    const lvl = Number(odds.shopLevel || 0);
    const maxLvl = Number(odds.maxLevel || 10);
    const sig = `${lvl}-${odds.common}-${odds.rare}-${odds.epic}-${odds.legendary}`;
    if (sig === lastOddsSig) return;
    lastOddsSig = sig;
    shopRarityOddsEl.innerHTML = `
      <span class="odds-prefix">商店 Lv.${lvl}/${maxLvl}</span>
      <span class="odds-item rarity-common">普通 ${odds.common}%</span>
      <span class="odds-sep">|</span>
      <span class="odds-item rarity-rare">稀有 ${odds.rare}%</span>
      <span class="odds-sep">|</span>
      <span class="odds-item rarity-epic">史詩 ${odds.epic}%</span>
      <span class="odds-sep">|</span>
      <span class="odds-item rarity-legendary">傳說 ${odds.legendary}%</span>
    `;
  }

  let lastChaosDustCount = -1;
  function renderChaosDustHud(dust, maxDust, rouletteCost) {
    const safeDust = Math.max(0, Number(dust) || 0);
    const safeMax = Math.max(1, Number(maxDust) || 10);
    const safeCost = Math.max(1, Number(rouletteCost) || 2);

    if (chaosDustCountEl) chaosDustCountEl.textContent = `${safeDust} / ${safeMax}`;
    if (chaosDustPipsEl && (chaosDustPipsEl.children.length !== safeMax || lastChaosDustCount !== safeDust)) {
      const gained = lastChaosDustCount >= 0 && safeDust > lastChaosDustCount;
      let html = '';
      for (let i = 0; i < safeMax; i++) {
        const filled = i < safeDust;
        const justGained = gained && i >= lastChaosDustCount && i < safeDust;
        html += `<span class="dust-pip ${filled ? 'filled' : ''} ${justGained ? 'just-gained' : ''}"></span>`;
      }
      chaosDustPipsEl.innerHTML = html;
      lastChaosDustCount = safeDust;
    }

    if (btnChaosRoulette) {
      const hasBoardItem = Boolean(gameState && Array.isArray(gameState.boardItems) && gameState.boardItems.length > 0);
      const canUse = Boolean(gameState && gameState.status === 'playing' && safeDust >= safeCost && hasBoardItem);
      btnChaosRoulette.disabled = !canUse;
      btnChaosRoulette.textContent = `🌀 命運大輪盤 (${safeCost}星塵)`;
      btnChaosRoulette.title = !hasBoardItem
        ? '請先在棋盤上擺放至少 1 件道具再啟動命運大輪盤'
        : safeDust < safeCost
          ? `混沌星塵不足（需 ${safeCost} 顆；擊破 Boss 階段護盾或觸發 [團隊連攜] +1）`
          : `消耗 ${safeCost} 顆團隊混沌星塵，對棋盤上 1 件隨機道具觸發混沌突變（保留原圖，隨機骰詞條）`;
    }
  }

  let lastPlayersHtml = '';
  let lastDpsHtml = '';
  let lastMyClassId = '';
  let lastAutoRefreshSec = -1;

  function updateHUD() {
    const { boss, team, metrics } = gameState;
    const bossHpPct = boss.maxHp > 0 ? (boss.hp / boss.maxHp) * 100 : 0;
    const hasPhaseShield = (boss.phaseShield || 0) > 0;
    const stageTagEl = document.getElementById('boss-stage-tag');
    if (boss.isEndless) {
      stageTagEl.textContent = `♾️ 第${boss.stage}關 ×${Number(boss.scaleMultiplier || 1).toFixed(2)}`;
      stageTagEl.classList.add('is-endless');
    } else {
      stageTagEl.textContent = `第${boss.stage}關`;
      stageTagEl.classList.remove('is-endless');
    }
    document.getElementById('boss-name').textContent = boss.name;
    document.getElementById('boss-phase').textContent = boss.stunTimer > 0
      ? `💫 暈眩 ${boss.stunTimer}s`
      : hasPhaseShield
        ? `🛡️ 階段護盾 ${boss.phaseShield.toLocaleString()}`
        : `階段 ${boss.phase}`;
    document.getElementById('boss-hp-fill').style.width = `${bossHpPct}%`;
    if (bossHpGhostEl) bossHpGhostEl.style.width = `${bossHpPct}%`;
    if (bossPhaseShieldFillEl) {
      const shPct = hasPhaseShield && boss.phaseShieldMax > 0
        ? Math.min(100, (boss.phaseShield / boss.phaseShieldMax) * 100)
        : 0;
      bossPhaseShieldFillEl.style.width = `${shPct}%`;
    }
    document.getElementById('boss-hp-text').textContent = hasPhaseShield
      ? `🛡️ 階段護盾 ${boss.phaseShield.toLocaleString()} ｜ HP ${boss.hp.toLocaleString()} / ${boss.maxHp.toLocaleString()}`
      : `${boss.hp.toLocaleString()} / ${boss.maxHp.toLocaleString()} (${Math.ceil(bossHpPct)}%)`;
    document.getElementById('boss-atk-dmg').textContent = boss.attackDamage;
    document.getElementById('boss-atk-fill').style.width = `${Math.min(100, (boss.attackTimer / boss.attackInterval) * 100)}%`;
    document.getElementById('boss-cleanse-timer').textContent = `✨淨化: ${boss.cleanseIn}s`;

    renderStatusBadges(bossDebuffsRowEl, gameState.bossDebuffs, 'Boss 無負面狀態');
    renderStatusBadges(teamBuffsRowEl, gameState.teamBuffs, '全隊無增益狀態');
    const myShopOdds = (meState && meState.shopOdds) || getShopRarityOdds((meState && meState.shopLevel) || 0);
    renderShopRarityOdds(myShopOdds);
    renderChaosDustHud(gameState.chaosDust, gameState.chaosDustMax, gameState.rouletteCost);

    const chargeBox = document.getElementById('boss-charge-box');
    const isCharging = Boolean(boss.charging);
    if (bossHudBoxEl) bossHudBoxEl.classList.toggle('boss-charging', isCharging);
    if (boss.stunTimer > 0 && !lastBossStunned) playSfx('boss_break');
    lastBossStunned = boss.stunTimer > 0;

    if (isCharging) {
      chargeBox.classList.remove('hidden');
      document.getElementById('boss-charge-label').textContent = `⚠️ 終極大招蓄力中！剩 ${boss.charging.remaining}s（打斷 +1 星塵！）`;
      document.getElementById('boss-charge-progress').textContent = `打斷進度 ${boss.charging.damageTaken} / ${boss.charging.damageNeeded}`;
      document.getElementById('boss-charge-fill').style.width = `${Math.min(100, (boss.charging.damageTaken / boss.charging.damageNeeded) * 100)}%`;
    } else {
      chargeBox.classList.add('hidden');
    }

    if (gameState.status === 'victory') {
      btnNextStage.classList.remove('hidden');
      const baseNextLabel = boss.stage >= BASE_STAGE_COUNT
        ? `♾️ 挑戰第 ${boss.stage + 1} 關 (+10%)`
        : `🔥 挑戰第 ${boss.stage + 1} 關`;
      btnNextStage.textContent = (gameState.autoNextStage && gameState.autoNextCountdown !== null && gameState.autoNextCountdown !== undefined)
        ? `${baseNextLabel} (${Number(gameState.autoNextCountdown).toFixed(1)}s)`
        : baseNextLabel;
    } else {
      btnNextStage.classList.add('hidden');
    }

    syncAutoAndPresetUI();

    const myGold = meState && typeof meState.gold === 'number' ? meState.gold : 0;
    const upg = (meState && meState.goldUpgrade) || getGoldUpgradeBonus((meState && meState.upgradeLevel) || 0);
    const shopUpg = (meState && meState.shopUpgrade) || getShopUpgradeInfo((meState && meState.shopLevel) || 0);
    const hpUpg = (meState && meState.hpUpgrade) || getHpUpgradeInfo((meState && meState.hpUpgradeLevel) || 0);

    document.getElementById('hud-room-code').textContent = gameState.code;
    document.getElementById('hud-time').textContent = `${gameState.elapsedTime.toFixed(1)}s`;
    document.getElementById('hud-gold').textContent = myGold;
    if (btnRefresh) btnRefresh.disabled = myGold < 2 || gameState.status !== 'playing';
    if (shopAutoRefreshTagEl) {
      const sec = Math.ceil(Number(gameState.shopAutoRefreshIn !== undefined ? gameState.shopAutoRefreshIn : 15));
      if (sec !== lastAutoRefreshSec) {
        lastAutoRefreshSec = sec;
        shopAutoRefreshTagEl.textContent = `⏱️ ${sec}s 免費刷新`;
        shopAutoRefreshTagEl.classList.toggle('soon', sec <= 3);
      }
    }
    if (btnShopUpgrade) {
      if (shopUpg.isMax) {
        btnShopUpgrade.disabled = true;
        btnShopUpgrade.textContent = `⬆️ 商店 MAX (Lv.${shopUpg.maxLevel})`;
        btnShopUpgrade.title = '商店已滿級！機率：普通 10% / 稀有 40% / 史詩 30% / 傳說 20%';
      } else {
        btnShopUpgrade.disabled = myGold < shopUpg.nextCost || gameState.status !== 'playing';
        btnShopUpgrade.textContent = `⬆️ 升商店 Lv.${shopUpg.level}/${shopUpg.maxLevel} (${shopUpg.nextCost}💰)`;
        const n = shopUpg.nextOdds;
        btnShopUpgrade.title = n
          ? `花費 ${shopUpg.nextCost}💰 升至 Lv.${shopUpg.level + 1}：普通 ${n.common}% / 稀有 ${n.rare}% / 史詩 ${n.epic}% / 傳說 ${n.legendary}%`
          : '升級個人商店品質機率';
      }
    }
    if (btnHpUpgrade) {
      if (hpUpg.isMax) {
        btnHpUpgrade.disabled = true;
        btnHpUpgrade.textContent = `❤️ 強體 MAX (+${hpUpg.bonusHp})`;
        btnHpUpgrade.title = `個人強體已達上限 Lv.${hpUpg.maxLevel}（全隊血量上限 +${hpUpg.bonusHp}）`;
      } else {
        btnHpUpgrade.disabled = myGold < hpUpg.nextCost || gameState.status !== 'playing';
        btnHpUpgrade.textContent = hpUpg.level > 0
          ? `❤️ 強體 Lv.${hpUpg.level} (+${hpUpg.gainPerLevel}HP · ${hpUpg.nextCost}💰)`
          : `❤️ 血量上限 +${hpUpg.gainPerLevel} (${hpUpg.nextCost}💰)`;
        btnHpUpgrade.title = `消耗 ${hpUpg.nextCost}💰 強化體質：全隊血量上限永久 +${hpUpg.gainPerLevel} 並立即回復 +${hpUpg.gainPerLevel} HP（目前個人已提供 +${hpUpg.bonusHp}）`;
      }
    }
    if (btnGoldUpgrade) {
      if (upg.isCapped) {
        btnGoldUpgrade.disabled = true;
        btnGoldUpgrade.textContent = `⚒️ 淬鍊 MAX (+${upg.powerPct}%)`;
        btnGoldUpgrade.title = `個人裝備淬鍊已達上限：效能 +${upg.powerPct}%（無冷卻加速，防卡頓）`;
      } else {
        btnGoldUpgrade.disabled = myGold < upg.nextCost || gameState.status !== 'playing';
        btnGoldUpgrade.textContent = upg.level > 0
          ? `⚒️ 淬鍊 Lv.${upg.level} (+${upg.powerPct}%) · ${upg.nextCost}💰`
          : `⚒️ 淬鍊 Lv.0 (${upg.nextCost}💰)`;
        btnGoldUpgrade.title = `滿版後花費 ${upg.nextCost} 個人金幣升級至 Lv.${upg.level + 1}：目前個人裝備效能 +${upg.powerPct}%（遞減上限 +35%，不含冷卻加速），每次附贈全隊 +10 護盾`;
      }
    }

    if (gameState.paused) {
      btnPause.textContent = '▶️ 繼續';
      btnPause.classList.add('paused');
      pauseBadgeEl.classList.remove('hidden');
      pauseBadgeEl.textContent = `⏸️ ${gameState.pausedBy || '玩家'} 暫停了戰鬥 — 可自由買商店、擺放與調整陣型（Space 繼續）`;
    } else {
      btnPause.textContent = '⏸️ 暫停';
      btnPause.classList.remove('paused');
      pauseBadgeEl.classList.add('hidden');
    }

    const hpRatio = team.maxHp > 0 ? team.hp / team.maxHp : 0;
    const hpPct = `${Math.max(0, Math.min(100, hpRatio * 100))}%`;
    document.getElementById('team-shield').textContent = team.shield;
    const mechRowEl = document.getElementById('team-mechanics-row');
    if (mechRowEl) {
      const pills = [];
      if (team.hasBloodmage) {
        const uCd = Number(team.undyingCooldown || 0);
        if (uCd <= 0) {
          pills.push('<span class="mech-pill undying-ready" title="猩紅契約師防秒殺容錯：致命傷害時鎖血 15% + 28% 緊急血盾">🩸 不屈契約 就緒</span>');
        } else {
          pills.push(`<span class="mech-pill undying-cd" title="不屈契約冷卻中">🩸 不屈 ${Math.ceil(uCd)}s</span>`);
        }
        const mMult = Number(team.missingHpMult || 1);
        if (mMult > 1.02) {
          pills.push(`<span class="mech-pill blood-mult" title="依已損失血量放大猩紅契約師傷害">⚡ 背水 ×${mMult.toFixed(2)}</span>`);
        }
      }
      if (pills.length > 0) {
        mechRowEl.classList.remove('hidden');
        mechRowEl.innerHTML = pills.join('');
      } else {
        mechRowEl.classList.add('hidden');
        mechRowEl.innerHTML = '';
      }
    }
    teamHpFillEl.style.width = hpPct;
    teamHpFillEl.classList.toggle('low-hp', hpRatio > 0 && hpRatio < 0.3);
    if (teamHpGhostEl) teamHpGhostEl.style.width = hpPct;
    document.getElementById('team-hp-text').textContent = `HP ${team.hp} / ${team.maxHp}`;
    if (teamHpBarWrapEl && team.maxHpBreakdown) {
      const b = team.maxHpBreakdown;
      const clsStr = b.classBonus > 0 ? ` ＋ 狂戰士職業 +${b.classBonus}` : '';
      teamHpBarWrapEl.title = `血量上限 ${team.maxHp} ＝ 基礎 ${b.base} ＋ 關卡 +${b.stageBonus}${clsStr} ＋ 強體升級 +${b.upgradeBonus} ＋ 棋盤防具/食物 +${b.boardBonus}`;
    }

    // 召靈師【召喚編隊】精簡頂列（最多 6 隻、顯示星階與攻速條，絕不遮擋主棋盤）
    const summonStripEl = document.getElementById('summon-fleet-strip');
    if (summonStripEl) {
      const fleet = Array.isArray(gameState.summons) ? gameState.summons : [];
      if (fleet.length === 0) {
        summonStripEl.classList.add('hidden');
      } else {
        summonStripEl.classList.remove('hidden');
        const unitsHtml = fleet.map((u) => {
          const pct = Math.round(Math.max(0, Math.min(1, u.cdRatio || 0)) * 100);
          return `<div class="summon-unit-pill" style="--s-color:${u.color || '#06b6d4'};--o-color:${u.ownerColor || '#06b6d4'}" title="${escapeHtml(u.name)} Lv.${u.tier}（剩餘 ${u.remainSec}s）">
            <span class="su-icon">${u.icon}</span>
            <span class="su-name">${escapeHtml(u.name)}</span>
            <span class="su-tier">Lv.${u.tier}</span>
            <span class="su-time">${Number(u.remainSec || 0).toFixed(0)}s</span>
            <span class="su-cd-bar"><span class="su-cd-fill" style="width:${pct}%"></span></span>
          </div>`;
        }).join('');
        summonStripEl.innerHTML = `<span class="summon-fleet-label">🌟 召喚編隊 (${fleet.length}/6)</span><div class="summon-units-row">${unitsHtml}</div>`;
      }
    }

    const stamRegen = Number(team.staminaRegen !== undefined ? team.staminaRegen : 3.6);
    const sp = gameState.staminaProfile || {
      activeWeaponCount: 0,
      weaponSoftCap: 3,
      overloadPct: 0,
      estimatedDrainPerSec: 0,
      estimatedSupplyPerSec: stamRegen,
      netPerSec: stamRegen,
      pantingCount: 0,
      loadStatus: 'optimal'
    };

    document.getElementById('team-stamina-fill').style.width = `${(team.stamina / team.maxStamina) * 100}%`;
    document.getElementById('team-stamina-text').textContent =
      `體力 ${Math.floor(team.stamina)} / ${team.maxStamina} (+${stamRegen.toFixed(1)}/s)`;
    if (teamStaminaBarWrapEl) {
      teamStaminaBarWrapEl.classList.toggle('panting', sp.pantingCount > 0);
    }

    if (gameState.status === 'playing' && !gameState.paused) {
      if (team.hp > 0 && hpRatio < 0.35) {
        maybeTriggerBoardSticker('low_hp');
      } else if (team.maxStamina > 0 && (team.stamina / team.maxStamina) < 0.25) {
        maybeTriggerBoardSticker('low_stamina');
      }
    }

    if (weaponLoadLabelEl) {
      weaponLoadLabelEl.className = `weapon-load-tag ${sp.loadStatus === 'overload' ? 'overload' : sp.loadStatus === 'strained' ? 'strained' : ''}`;
      weaponLoadLabelEl.textContent = sp.overloadPct > 0
        ? `主力武器 ${sp.activeWeaponCount}把 (負荷+${sp.overloadPct}%)`
        : `主力武器 ${sp.activeWeaponCount} / ${sp.weaponSoftCap}`;
    }
    if (staminaBalanceLabelEl) {
      if (sp.pantingCount > 0) {
        staminaBalanceLabelEl.className = 'stamina-balance-text panting';
        staminaBalanceLabelEl.textContent = `💦 ${sp.pantingCount}把喘氣中｜耗${sp.estimatedDrainPerSec}/s 回${sp.estimatedSupplyPerSec}/s`;
      } else {
        staminaBalanceLabelEl.className = `stamina-balance-text ${sp.netPerSec < -0.2 ? 'deficit' : ''}`;
        staminaBalanceLabelEl.textContent = `耗 ${sp.estimatedDrainPerSec.toFixed(1)}/s ｜ 回 ${sp.estimatedSupplyPerSec.toFixed(1)}/s`;
      }
    }

    document.getElementById('m-dps').textContent = metrics.dps.toFixed(1);
    document.getElementById('m-hps').textContent = metrics.hps.toFixed(1);
    document.getElementById('m-sps').textContent = metrics.sps.toFixed(1);
    document.getElementById('m-total-dmg').textContent = metrics.totalDamage;

    // 展開詳細戰報且位於「傷害統計」時，每 300ms 節流刷新個別武器 DPS 條
    if (combatLogOpen) {
      const nowMs = performance.now();
      if (nowMs - combatLogLastRefreshAt >= 300) {
        combatLogLastRefreshAt = nowMs;
        if (combatLogTab === 'damage_stats') {
          renderCombatLogPanel();
        } else {
          renderCombatLogSummary(metrics, null);
        }
      }
    }
    if (workModeOpen) {
      renderWorkModeOverlay(false);
    }

    // 玩家各自獨立 DPS 排行條（左側色條對應主棋盤裝備外框顏色）
    if (dpsPlayersStripEl) {
      const list = Array.isArray(metrics.byPlayer) ? metrics.byPlayer : [];
      const dpsHtml = list.length === 0
        ? '<span class="dps-empty-hint">📊 等待玩家輸出…</span>'
        : list
            .map((p, idx) => {
              const c = CLASSES[p.classId] || { icon: '⚔️', color: '#cbd5e1' };
              const pColor = p.color || c.color || '#38bdf8';
              const isMe = p.id === myPlayerId;
              const rankCrown = idx === 0 && p.totalDamage > 0 ? '👑' : '';
              return `<span class="dps-player-chip ${isMe ? 'is-me' : ''}" style="--p-color:${pColor}" title="玩家框色 · 總傷害 ${p.totalDamage.toLocaleString()} (${p.sharePct}%)">
                <span class="player-color-dot" style="background:${pColor};color:${pColor}"></span>
                <span>${rankCrown}${c.icon}</span>
                <span class="dps-p-name" style="color:${pColor}">${escapeHtml(p.name)}</span>
                <strong class="dps-p-val">${Number(p.dps || 0).toFixed(1)}/s</strong>
                <span class="dps-p-share">${p.sharePct}%</span>
              </span>`;
            })
            .join('');
      if (dpsHtml !== lastDpsHtml) {
        lastDpsHtml = dpsHtml;
        dpsPlayersStripEl.innerHTML = dpsHtml;
      }
    }

    if (meState.classId !== lastMyClassId) {
      lastMyClassId = meState.classId;
      const myCls = CLASSES[meState.classId];
      myClassBadgeEl.innerHTML = `<span style="color:${myCls.color}">${myCls.icon} ${myCls.name}</span>`;
    }

    const playersHtml = gameState.players
      .map((p) => {
        const c = CLASSES[p.classId];
        const pColor = p.color || '#38bdf8';
        const gText = typeof p.gold === 'number' ? ` · ${p.gold}💰` : '';
        const upgText = p.upgradeLevel > 0 ? ` · ⚒️${p.upgradeLevel}` : '';
        return `<span class="player-chip ${p.id === myPlayerId ? 'me' : ''}" style="border-color:${pColor}" title="裝備外框代表色"><span class="player-color-dot" style="background:${pColor};color:${pColor}"></span> ${c.icon} ${escapeHtml(p.name)}${gText}${upgText}</span>`;
      })
      .join('');
    if (playersHtml !== lastPlayersHtml) {
      lastPlayersHtml = playersHtml;
      document.getElementById('hud-players').innerHTML = playersHtml;
    }
  }

  function buildMiniShapeHtml(def) {
    const cellSet = new Set(def.shape);
    const starIds = new Set(
      getBaseStarCoords(def)
        .filter((s) => s.x >= 0 && s.x < 4 && s.y >= 0 && s.y < 3)
        .map((s) => s.y * 4 + s.x + 1)
    );
    let html = '<div class="mini-shape">';
    for (let id = 1; id <= 12; id++) {
      if (cellSet.has(id)) html += `<div class="mini-cell" style="background:${def.color}"></div>`;
      else if (starIds.has(id)) html += `<div class="mini-cell star"></div>`;
      else html += `<div class="mini-cell"></div>`;
    }
    return html + '</div>';
  }

  let lastShopSig = '';
  function renderShopAndStash() {
    const myGold = meState && typeof meState.gold === 'number' ? meState.gold : 0;
    const affordMask = (meState.shop || []).map((sl) => {
      const d = ITEM_DEFS[sl.key];
      return d && myGold >= d.cost ? '1' : '0';
    }).join('');
    const sig = JSON.stringify({ shop: meState.shop, stash: meState.stash, affordMask });
    if (sig === lastShopSig) return;
    lastShopSig = sig;

    shopListEl.innerHTML = '';
    meState.shop.forEach((slot, idx) => {
      const def = ITEM_DEFS[slot.key];
      if (!def) return;
      const rDef = RARITY_DEFS[def.rarity] || RARITY_DEFS.common;
      const spriteUrl = getItemSpriteDataUrl(slot.key);
      const canAfford = myGold >= def.cost;
      const isShopLocked = Boolean(slot.locked && !slot.bought);
      const isRareHigh = !slot.bought && (def.rarity === 'epic' || def.rarity === 'legendary');
      const card = document.createElement('div');
      card.className = `item-card rarity-border-${def.rarity} ${def.coopSynergy ? 'has-coop' : ''} ${slot.bought ? 'bought' : ''} ${!canAfford ? 'cant-afford' : ''} ${isShopLocked ? 'is-shop-locked' : ''} ${isRareHigh && vfxProfile.enablePlacementJuice ? 'rare-pull-sheen' : ''}`;
      card.dataset.rarity = def.rarity;
      card.dataset.itemKey = def.key;
      if (def.coopSynergy) card.dataset.coop = 'true';
      card.innerHTML = `
        <div class="item-card-top">
          <span class="item-card-name" style="color:${rDef.color}">${def.typeIcon || ''} ${def.name}</span>
          <span class="item-price-group">
            <span class="item-price">${def.cost}💰</span>
            ${!slot.bought ? `<button type="button" class="btn-shop-lock ${isShopLocked ? 'locked' : ''}" aria-pressed="${isShopLocked ? 'true' : 'false'}" title="${isShopLocked ? '已凍結：自動/手動刷新都會保留此商品（點擊解凍）' : '凍結此商品格：下次刷新保留不洗掉'}">❄️</button>` : ''}
          </span>
        </div>
        <div class="item-card-visual">
          ${buildRpgIconFrameHtml(def, spriteUrl, 'slot-frame', null)}
          ${buildMiniShapeHtml(def)}
        </div>
        <div class="item-card-meta">
          <span>
            <span class="item-rarity-label rarity-${def.rarity}">${rDef.name}</span>
            ${def.coopSynergy ? '<span class="coop-card-tag">[團隊連攜]</span>' : `<span class="item-origin-tag ${def.isShared ? 'shared' : ''}">${def.isShared ? '通用' : def.typeName}</span>`}
          </span>
          <span>${def.cooldown > 0 ? `CD ${def.cooldown}s` : '被動'}${def.staminaCost > 0 ? `｜體${def.staminaCost}` : ''}</span>
        </div>
      `;
      attachSafeImgFallback(card.querySelector('.rpg-icon-img'), buildItemSvgDataUrl(def));
      const shopLockBtn = card.querySelector('.btn-shop-lock');
      if (shopLockBtn) {
        shopLockBtn.addEventListener('mousedown', (e) => e.stopPropagation());
        shopLockBtn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
        shopLockBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          ensureAudioCtx();
          playSfx('lock_click');
          sendMsg({ type: 'toggle_shop_lock', shopIndex: idx });
        });
      }
      card.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || slot.bought) return;
        e.preventDefault();
        ensureAudioCtx();
        playSfx('ui_buy');
        drag = { source: 'shop', shopIndex: idx, key: slot.key, rotation: 0, startX: e.clientX, startY: e.clientY, moved: false };
      });
      card.addEventListener('touchstart', (e) => {
        if (slot.bought || drag) return;
        const touch = e.changedTouches && e.changedTouches[0];
        if (!touch) return;
        e.preventDefault();
        ensureAudioCtx();
        playSfx('ui_buy');
        startTouchDrag(touch, { source: 'shop', shopIndex: idx, key: slot.key, rotation: 0 });
      }, { passive: false });
      card.addEventListener('mouseenter', (e) => showDefTooltip(def, e.clientX, e.clientY));
      card.addEventListener('mousemove', (e) => moveTooltip(e.clientX, e.clientY));
      card.addEventListener('mouseleave', hideTooltip);
      shopListEl.appendChild(card);
    });

    stashCountEl.textContent = `${meState.stash.length} / 12`;
    stashListEl.innerHTML = '';
    meState.stash.forEach((st) => {
      const def = ITEM_DEFS[st.key];
      if (!def) return;
      const rDef = RARITY_DEFS[def.rarity] || RARITY_DEFS.common;
      const spriteUrl = getItemSpriteDataUrl(st.key);
      const sellValue = Math.floor(def.cost / 2);
      const card = document.createElement('div');
      card.className = `item-card rarity-border-${def.rarity} ${def.coopSynergy ? 'has-coop' : ''} ${st.mutation ? 'is-mutated' : ''}`;
      card.dataset.rarity = def.rarity;
      card.dataset.itemKey = def.key;
      if (def.coopSynergy) card.dataset.coop = 'true';
      card.innerHTML = `
        <div class="item-card-top">
          <span class="item-card-name" style="color:${rDef.color}">${def.typeIcon || ''} ${def.name}</span>
          <button type="button" class="btn-sell-stash" aria-label="半價賣出 ${escapeHtml(def.name)}">賣${sellValue}💰</button>
        </div>
        <div class="item-card-visual">
          ${buildRpgIconFrameHtml(def, spriteUrl, 'slot-frame', st.mutation || null)}
          ${buildMiniShapeHtml(def)}
        </div>
        <div class="item-card-meta">
          <span>
            <span class="item-rarity-label rarity-${def.rarity}">${rDef.name}</span>
            ${st.mutation ? `<span class="coop-card-tag">${escapeHtml(st.mutation.icon || '🌀')}${escapeHtml(st.mutation.name)}</span>` : def.coopSynergy ? '<span class="coop-card-tag">[團隊連攜]</span>' : `<span class="item-origin-tag">${def.typeName}</span>`}
          </span>
          <span>${def.staminaCost > 0 ? `體 ${def.staminaCost}` : def.cooldown > 0 ? `CD ${def.cooldown}s` : '被動'}</span>
        </div>
      `;
      attachSafeImgFallback(card.querySelector('.rpg-icon-img'), buildItemSvgDataUrl(def));
      const sellBtn = card.querySelector('.btn-sell-stash');
      if (sellBtn) {
        sellBtn.addEventListener('mousedown', (e) => e.stopPropagation());
        sellBtn.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
        sellBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          ensureAudioCtx();
          sendMsg({ type: 'sell_stash', stashId: st.id });
        });
      }
      card.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        ensureAudioCtx();
        playSfx('ui_place');
        drag = { source: 'stash', stashId: st.id, key: st.key, rotation: 0, startX: e.clientX, startY: e.clientY, moved: false };
      });
      card.addEventListener('touchstart', (e) => {
        if (drag || (e.target && e.target.closest('.btn-sell-stash'))) return;
        const touch = e.changedTouches && e.changedTouches[0];
        if (!touch) return;
        e.preventDefault();
        ensureAudioCtx();
        playSfx('ui_place');
        startTouchDrag(touch, { source: 'stash', stashId: st.id, key: st.key, rotation: 0, mutation: st.mutation || null });
      }, { passive: false });
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!drag) sendMsg({ type: 'sell_stash', stashId: st.id });
      });
      card.addEventListener('mouseenter', (e) => showDefTooltip(def, e.clientX, e.clientY, null, st));
      card.addEventListener('mousemove', (e) => moveTooltip(e.clientX, e.clientY));
      card.addEventListener('mouseleave', hideTooltip);
      stashListEl.appendChild(card);
    });
  }

  function showDefTooltip(def, cx, cy, boardItem = null, stashItem = null) {
    if (!def) return;
    const rDef = RARITY_DEFS[def.rarity] || RARITY_DEFS.common;
    const spriteUrl = getItemSpriteDataUrl(def.key);
    const activeMutation = (boardItem && boardItem.mutation) || (stashItem && stashItem.mutation) || null;
    let extra = '';
    if (boardItem) {
      const adj = boardItem.adjSummary || {};
      const effCd = boardItem.effectiveCooldown || def.cooldown;
      const effStam = boardItem.effectiveStaminaCost !== undefined ? boardItem.effectiveStaminaCost : def.staminaCost;
      const isMine = boardItem.ownerId === myPlayerId;
      const chaosLockLine = boardItem.chaosLocked
        ? `<br/><span style="color:#fde047;font-weight:800;">🔒 星塵保護鎖：已鎖定（免疫命運大輪盤突變${isMine ? '｜右鍵 / 按 L 解鎖' : ''}）</span>`
        : isMine
          ? `<br/><span style="color:#94a3b8;">🔓 未鎖定星塵保護（右鍵 / 按 L 可鎖定防突變）</span>`
          : '';
      extra = `<div style="margin-top:6px;padding-top:5px;border-top:1px solid #263148;color:#93c5fd;">
        放置者：${escapeHtml(boardItem.ownerName)}（${CLASSES[boardItem.ownerClassId].name}）<br/>
        ${boardItem.removeLockRemaining > 0 ? `⏳ ${boardItem.removeLockRemaining.toFixed(1)}s 後可拔出（可自由移動）` : '✅ 可自由移動與拔出'}
        ${chaosLockLine}
        ${def.staminaCost > 0 ? `<br/>實際耗體：${effStam}（基礎 ${def.staminaCost}）` : ''}
        ${boardItem.outOfStamina ? `<br/><span style="color:#f87171;font-weight:700;">💦 體力不足・喘氣停頓中！</span>` : ''}
        ${adj.bonusDamage > 0 ? `<br/>鄰接傷害加成：+${adj.bonusDamage}` : ''}
        ${adj.bonusShield > 0 ? `<br/>鄰接護盾加成：+${adj.bonusShield}` : ''}
        ${adj.bonusHeal > 0 ? `<br/>鄰接治療加成：+${adj.bonusHeal}` : ''}
        ${adj.hastePct > 0 ? `<br/>鄰接冷卻加速：+${adj.hastePct}%（實際 ${effCd.toFixed(2)}s）` : ''}
        ${adj.staminaReducePct > 0 ? `<br/>鄰接減耗輔助：-${adj.staminaReducePct}% 體力消耗` : ''}
      </div>`;
    }

    const mutationBoxHtml = activeMutation
      ? `<div class="tooltip-mutation-box tier-${activeMutation.tier || 'volatile'}"><strong>🌀 [混沌突變] ${escapeHtml(activeMutation.icon || '')} ${escapeHtml(activeMutation.name)}：</strong>${highlightKeywordsHtml(activeMutation.summary)}</div>`
      : '';

    const coopBoxHtml = def.coopSynergy
      ? `<div class="tooltip-coop-box"><strong>✨ [團隊連攜] ${escapeHtml(def.coopSynergy.label)}：</strong>${highlightKeywordsHtml(def.coopSynergy.summary)}</div>`
      : '';

    tooltipEl.classList.toggle('coop-tooltip', Boolean(def.coopSynergy || activeMutation));
    tooltipEl.innerHTML = `
      <div class="tooltip-head-wrap">
        ${buildRpgIconFrameHtml(def, spriteUrl, 'tooltip-frame', activeMutation)}
        <div class="tooltip-head-info">
          <div class="tooltip-head">
            <span class="tooltip-title" style="color:${rDef.color}">${def.typeIcon || ''} [${rDef.name}] ${escapeHtml(def.name)}</span>
            ${def.coopSynergy ? '<span class="tooltip-coop-badge">[團隊連攜]</span>' : ''}
          </div>
          <div class="tooltip-submeta">
            <span>${escapeHtml(def.clsName || '')}</span>
            <span>類型：${escapeHtml(def.typeName || def.type)}</span>
            <span>${def.cost}💰</span>
            <span>${def.cooldown > 0 ? `CD ${def.cooldown}s` : '被動光環'}</span>
            ${def.staminaCost > 0 ? `<span style="color:#fde047;">耗體 ${def.staminaCost}</span>` : ''}
          </div>
        </div>
      </div>
      <div class="tooltip-desc">${highlightKeywordsHtml(def.desc)}</div>
      ${mutationBoxHtml}
      ${coopBoxHtml}
      ${extra}
    `;
    attachSafeImgFallback(tooltipEl.querySelector('.rpg-icon-img'), buildItemSvgDataUrl(def));
    tooltipEl.classList.remove('hidden');
    moveTooltip(cx, cy);
  }
  function moveTooltip(cx, cy) {
    const w = tooltipEl.offsetWidth || 320;
    const h = tooltipEl.offsetHeight || 160;
    const left = Math.max(10, Math.min(window.innerWidth - w - 12, cx + 14));
    const top = Math.max(10, Math.min(window.innerHeight - h - 12, cy + 14));
    tooltipEl.style.left = `${left}px`;
    tooltipEl.style.top = `${top}px`;
  }
  function hideTooltip() { tooltipEl.classList.add('hidden'); }

  // === 手機觸控拖曳浮動預覽與旋轉提示 ===
  function renderTouchGhostPreview(key, rotation, mutation = null) {
    if (!touchDragGhostEl) return;
    const def = ITEM_DEFS[key];
    if (!def) return;
    const { cells, stars } = getRotatedGeometry(key, rotation);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const c of [...cells, ...stars]) {
      if (c.x < minX) minX = c.x;
      if (c.x > maxX) maxX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.y > maxY) maxY = c.y;
    }
    const cols = Math.max(1, maxX - minX + 1);
    const rows = Math.max(1, maxY - minY + 1);
    const cellSet = new Set(cells.map((c) => `${c.x - minX},${c.y - minY}`));
    const starSet = new Set(stars.map((s) => `${s.x - minX},${s.y - minY}`));
    let gridCellsHtml = '';
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const k = `${x},${y}`;
        if (cellSet.has(k)) {
          gridCellsHtml += `<span class="tdg-cell filled" style="background:${def.color};"></span>`;
        } else if (starSet.has(k)) {
          gridCellsHtml += `<span class="tdg-cell star">★</span>`;
        } else {
          gridCellsHtml += `<span class="tdg-cell empty"></span>`;
        }
      }
    }
    const spriteUrl = getItemSpriteDataUrl(key);
    touchDragGhostEl.innerHTML = `
      ${buildRpgIconFrameHtml(def, spriteUrl, 'touch-ghost-frame', mutation)}
      <div class="tdg-meta">
        <div class="tdg-name">${escapeHtml(def.name)}</div>
        <div class="tdg-grid" style="grid-template-columns:repeat(${cols}, 12px);">${gridCellsHtml}</div>
      </div>
    `;
    attachSafeImgFallback(touchDragGhostEl.querySelector('.rpg-icon-img'), buildItemSvgDataUrl(def));
  }

  function updateTouchDragVisuals(snap, didRotate = false) {
    if (!snap) {
      if (touchDragHintEl) touchDragHintEl.classList.add('hidden');
      if (touchDragGhostEl) touchDragGhostEl.classList.add('hidden');
      return;
    }
    if (touchDragHintEl) {
      touchDragHintEl.classList.remove('hidden');
      if (touchDragAnglePillEl) {
        touchDragAnglePillEl.textContent = `${snap.rotation * 90}°`;
        if (didRotate) {
          touchDragAnglePillEl.classList.remove('angle-pop');
          void touchDragAnglePillEl.offsetWidth;
          touchDragAnglePillEl.classList.add('angle-pop');
          clearTimeout(touchDragAnglePulseTimer);
          touchDragAnglePulseTimer = setTimeout(() => {
            touchDragAnglePillEl.classList.remove('angle-pop');
          }, 360);
        }
      }
    }
    if (touchDragGhostEl) {
      const pos = getCanvasGridPos(snap.targetX, snap.targetY);
      // 進入棋盤後由棋盤即時畫出精準格線與星號預覽；在商店／暫存區拖曳時顯示浮動卡塊
      if (pos.inside) {
        touchDragGhostEl.classList.add('hidden');
      } else {
        touchDragGhostEl.classList.remove('hidden');
        touchDragGhostEl.style.left = `${snap.targetX}px`;
        touchDragGhostEl.style.top = `${snap.targetY}px`;
      }
    }
  }

  function startTouchDrag(touch, payload) {
    hideTooltip();
    const snap = touchDragCtrl.start(touch.identifier, touch.clientX, touch.clientY, payload);
    drag = {
      ...payload,
      isTouch: true,
      startX: snap.startX,
      startY: snap.startY,
      moved: false,
      rotatedCount: 0
    };
    mouseClientX = snap.targetX;
    mouseClientY = snap.targetY;
    renderTouchGhostPreview(payload.key, snap.rotation, payload.mutation || null);
    updateTouchDragVisuals(snap, false);
  }

  function finishDragDrop(cur, clientX, clientY, opts = {}) {
    stashDropzone.classList.remove('drop-highlight');
    const pos = getCanvasGridPos(clientX, clientY);

    if (cur.source === 'shop' && !pos.inside && !cur.moved) {
      sendMsg({ type: 'buy_to_stash', shopIndex: cur.shopIndex });
      return;
    }

    // 單點已放置的棋盤裝備（未拖動且未旋轉）：顯示 Tooltip 與快速星塵保護鎖列
    if (cur.source === 'board' && !cur.moved && !cur.rotatedCount) {
      const it = gameState && gameState.boardItems.find((b) => b.id === cur.itemId);
      if (it && ITEM_DEFS[it.key]) {
        if (opts.isTouch) {
          hoveredBoardItemId = it.id;
          showDefTooltip(ITEM_DEFS[it.key], clientX, clientY, it);
        }
        renderBoardQuickBar(it);
      }
      return;
    }

    if (cur.source === 'board') {
      const r = stashDropzone.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        sendMsg({ type: 'retrieve_item', itemId: cur.itemId });
        return;
      }
    }

    if (pos.inside) {
      const ignoreId = cur.source === 'board' ? cur.itemId : null;
      if (!canPlaceClient(cur.key, pos.gx, pos.gy, cur.rotation, ignoreId)) {
        showToast('無法放置：與其他道具重疊或超出邊界');
        return;
      }
      if (cur.source === 'shop') {
        sendMsg({ type: 'buy_and_place', shopIndex: cur.shopIndex, x: pos.gx, y: pos.gy, rotation: cur.rotation });
      } else if (cur.source === 'stash') {
        sendMsg({ type: 'place_from_stash', stashId: cur.stashId, x: pos.gx, y: pos.gy, rotation: cur.rotation });
      } else if (cur.source === 'board') {
        sendMsg({ type: 'move_item', itemId: cur.itemId, x: pos.gx, y: pos.gy, rotation: cur.rotation });
      }
    }
  }

  // === 互動控制（滑鼠＋手機多指觸控） ===
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !gameState || gameState.status !== 'playing') return;
    const pos = getCanvasGridPos(e.clientX, e.clientY);
    if (!pos.inside) return;
    const item = findBoardItemAt(pos.gx, pos.gy);
    if (!item) return;

    drag = { source: 'board', itemId: item.id, key: item.key, rotation: item.rotation, startX: e.clientX, startY: e.clientY, moved: false };
    hideTooltip();
  });

  canvas.addEventListener('touchstart', (e) => {
    if (drag || !gameState || gameState.status !== 'playing') return;
    const touch = e.changedTouches && e.changedTouches[0];
    if (!touch) return;
    const pos = getCanvasGridPos(touch.clientX, touch.clientY);
    if (!pos.inside) return;
    const item = findBoardItemAt(pos.gx, pos.gy);
    if (!item) {
      hideTooltip();
      return;
    }
    e.preventDefault();
    ensureAudioCtx();
    playSfx('ui_place');
    startTouchDrag(touch, {
      source: 'board',
      itemId: item.id,
      key: item.key,
      rotation: item.rotation,
      mutation: item.mutation || null
    });
  }, { passive: false });

  window.addEventListener('touchstart', (e) => {
    const activeSnap = touchDragCtrl.getSnapshot();
    if (activeSnap && drag && drag.isTouch) {
      const res = touchDragCtrl.onTouchStart(Array.from(e.changedTouches || []));
      if (res.rotated) {
        e.preventDefault();
        drag.rotation = res.rotation;
        drag.rotatedCount = (drag.rotatedCount || 0) + 1;
        playSfx('ui_place');
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate(16); } catch {}
        }
        renderTouchGhostPreview(drag.key, drag.rotation, drag.mutation || null);
        updateTouchDragVisuals(res.session, true);
      }
      return;
    }
    // 非拖曳狀態下點空白區自動關閉手機 Tooltip
    if (tooltipEl && !tooltipEl.classList.contains('hidden')) {
      const target = e.target;
      if (target !== canvas && !tooltipEl.contains(target)) {
        hoveredBoardItemId = null;
        hideTooltip();
      }
    }
  }, { passive: false });

  window.addEventListener('touchmove', (e) => {
    if (!drag || !drag.isTouch) return;
    const res = touchDragCtrl.onTouchMove(Array.from(e.changedTouches || []));
    if (!res.updated || !res.session) return;
    e.preventDefault();
    const snap = res.session;
    drag.moved = snap.moved;
    mouseClientX = snap.targetX;
    mouseClientY = snap.targetY;
    const r = stashDropzone.getBoundingClientRect();
    const overStash = drag.source === 'board' && snap.targetX >= r.left && snap.targetX <= r.right && snap.targetY >= r.top && snap.targetY <= r.bottom;
    stashDropzone.classList.toggle('drop-highlight', overStash);
    updateTouchDragVisuals(snap, false);
  }, { passive: false });

  window.addEventListener('touchend', (e) => {
    if (!drag || !drag.isTouch) return;
    const res = touchDragCtrl.onTouchEnd(Array.from(e.changedTouches || []));
    if (!res.finished) return;
    e.preventDefault();
    const cur = { ...drag, rotation: res.payload.rotation, moved: res.payload.moved, rotatedCount: res.payload.rotatedCount };
    drag = null;
    updateTouchDragVisuals(null);
    finishDragDrop(cur, res.payload.targetX, res.payload.targetY, { isTouch: true });
  }, { passive: false });

  window.addEventListener('touchcancel', (e) => {
    if (!drag || !drag.isTouch) return;
    const res = touchDragCtrl.onTouchCancel(Array.from(e.changedTouches || []));
    if (!res.finished) return;
    drag = null;
    stashDropzone.classList.remove('drop-highlight');
    updateTouchDragVisuals(null);
  });

  window.addEventListener('mousemove', (e) => {
    mouseClientX = e.clientX;
    mouseClientY = e.clientY;
    if (drag) {
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) drag.moved = true;
      const r = stashDropzone.getBoundingClientRect();
      const overStash = drag.source === 'board' && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      stashDropzone.classList.toggle('drop-highlight', overStash);
      return;
    }
    if (gameState && gameState.status === 'playing') {
      const pos = getCanvasGridPos(e.clientX, e.clientY);
      if (pos.inside) {
        const it = findBoardItemAt(pos.gx, pos.gy);
        if (it) {
          hoveredBoardItemId = it.id;
          showDefTooltip(ITEM_DEFS[it.key], e.clientX, e.clientY, it);
          return;
        }
      }
      if (hoveredBoardItemId) { hoveredBoardItemId = null; hideTooltip(); }
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (!drag || drag.isTouch || e.button !== 0) return;
    const cur = drag;
    drag = null;
    finishDragDrop(cur, e.clientX, e.clientY, { isTouch: false });
  });

  // === 360 件神兵道具圖鑑（隨時可查） ===
  const compendiumModalEl = document.getElementById('compendium-modal');
  const compendiumBackdropEl = document.getElementById('compendium-backdrop');
  const compendiumPoolStatsEl = document.getElementById('compendium-pool-stats');
  const compendiumPoolTabsEl = document.getElementById('compendium-pool-tabs');
  const compendiumRarityTabsEl = document.getElementById('compendium-rarity-tabs');
  const compendiumTypeSelectEl = document.getElementById('compendium-type-select');
  const compendiumCoopToggleEl = document.getElementById('compendium-coop-toggle');
  const compendiumSearchEl = document.getElementById('compendium-search');
  const compendiumResultCountEl = document.getElementById('compendium-result-count');
  const compendiumGridEl = document.getElementById('compendium-grid');
  const btnCloseCompendium = document.getElementById('btn-close-compendium');
  const compendiumTriggers = [
    document.getElementById('btn-open-compendium-login'),
    document.getElementById('btn-open-compendium-lobby'),
    document.getElementById('btn-open-compendium-hud')
  ].filter(Boolean);

  const poolSummary = summarizeItemPool(ITEM_DEFS);
  const compendiumState = {
    open: false,
    pool: 'all',
    rarity: 'all',
    type: 'all',
    coopOnly: false,
    query: ''
  };

  function initCompendiumTabs() {
    if (!compendiumPoolTabsEl) return;
    const tabs = [
      { id: 'all', label: `全部項目 (${poolSummary.overall.total})` },
      ...Object.values(CLASSES).map((c) => ({
        id: c.id,
        label: `${c.icon} ${c.name} (${(poolSummary.byPool[c.id] || {}).total || 0})`
      })),
      { id: 'shared', label: `🌐 全職業共用 (${(poolSummary.byPool.shared || {}).total || 0})` }
    ];
    compendiumPoolTabsEl.innerHTML = tabs
      .map((t) => `<button type="button" class="pool-tab-btn ${t.id === compendiumState.pool ? 'active' : ''}" data-pool="${t.id}" role="tab">${t.label}</button>`)
      .join('');
    compendiumPoolTabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.pool-tab-btn');
      if (!btn) return;
      compendiumState.pool = btn.dataset.pool;
      for (const el of compendiumPoolTabsEl.querySelectorAll('.pool-tab-btn')) {
        el.classList.toggle('active', el.dataset.pool === compendiumState.pool);
      }
      renderCompendium();
    });
  }

  function renderCompendium() {
    if (!compendiumGridEl) return;
    const stats = compendiumState.pool === 'all'
      ? poolSummary.overall
      : (poolSummary.byPool[compendiumState.pool] || poolSummary.overall);
    const poolTitle = compendiumState.pool === 'all'
      ? '資料總計'
      : compendiumState.pool === 'shared'
        ? '全職業共用池'
        : `${CLASSES[compendiumState.pool].name}專屬池`;

    if (compendiumPoolStatsEl) {
      compendiumPoolStatsEl.textContent =
        `${poolTitle} ${stats.total} 件 · 普通 ${stats.common} / 稀有 ${stats.rare} / 史詩 ${stats.epic} / 傳說 ${stats.legendary} · 武器 ${stats.weapons} · 團隊連攜 ${stats.coop}`;
    }

    const filtered = filterCompendiumItems(ITEM_DEFS, compendiumState);
    if (compendiumResultCountEl) {
      compendiumResultCountEl.textContent = `顯示 ${filtered.length} / ${poolSummary.overall.total} 件`;
    }

    compendiumGridEl.innerHTML = '';
    if (filtered.length === 0) {
      compendiumGridEl.innerHTML = '<div class="compendium-empty">找不到符合條件的裝備，試著放寬篩選或清除搜尋字詞。</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    for (const def of filtered) {
      const rDef = RARITY_DEFS[def.rarity] || RARITY_DEFS.common;
      const spriteUrl = getItemSpriteDataUrl(def.key);
      const card = document.createElement('div');
      card.className = `comp-card rarity-border-${def.rarity} ${def.coopSynergy ? 'has-coop' : ''}`;
      card.dataset.itemKey = def.key;

      const metaParts = [
        def.isShared ? '全職業共用' : (CLASSES[def.cls] ? CLASSES[def.cls].name : def.cls),
        `${def.typeIcon || ''} ${def.typeName || def.type}`,
        rDef.name,
        def.cooldown > 0 ? `CD ${def.cooldown}s` : '被動光環'
      ];
      if (def.staminaCost > 0) metaParts.push(`耗體 ${def.staminaCost}`);

      const coopHtml = def.coopSynergy
        ? `<div class="comp-card-coop"><strong>✨ ${escapeHtml(def.coopSynergy.label)}：</strong>${highlightKeywordsHtml(def.coopSynergy.summary)}</div>`
        : '';

      card.innerHTML = `
        <div class="comp-card-left">
          ${buildRpgIconFrameHtml(def, spriteUrl, 'comp-frame', null)}
          ${buildMiniShapeHtml(def)}
        </div>
        <div class="comp-card-body">
          <div class="comp-card-head">
            <div class="comp-card-title" style="color:${rDef.color}">
              <span>${escapeHtml(def.name)}</span>
              ${def.coopSynergy ? '<span class="coop-card-tag">[團隊連攜]</span>' : ''}
            </div>
            <span class="comp-card-cost">${def.cost}💰</span>
          </div>
          <div class="comp-card-meta">${metaParts.join(' · ')}</div>
          <div class="comp-card-desc">${highlightKeywordsHtml(def.desc)}</div>
          ${coopHtml}
        </div>
      `;
      attachSafeImgFallback(card.querySelector('.rpg-icon-img'), buildItemSvgDataUrl(def));
      frag.appendChild(card);
    }
    compendiumGridEl.appendChild(frag);
  }

  function openCompendium(defaultPool = null) {
    if (!compendiumModalEl) return;
    if (defaultPool) {
      compendiumState.pool = defaultPool;
      for (const el of compendiumPoolTabsEl.querySelectorAll('.pool-tab-btn')) {
        el.classList.toggle('active', el.dataset.pool === compendiumState.pool);
      }
    }
    compendiumState.open = true;
    compendiumModalEl.classList.remove('hidden');
    hideTooltip();
    renderCompendium();
  }

  function closeCompendium() {
    if (!compendiumModalEl) return;
    compendiumState.open = false;
    compendiumModalEl.classList.add('hidden');
  }

  initCompendiumTabs();
  for (const btn of compendiumTriggers) {
    btn.addEventListener('click', () => {
      const preferredPool = meState && meState.classId && gameState && gameState.status !== 'login'
        ? meState.classId
        : 'all';
      openCompendium(preferredPool);
    });
  }
  if (btnCloseCompendium) btnCloseCompendium.addEventListener('click', closeCompendium);
  if (compendiumBackdropEl) compendiumBackdropEl.addEventListener('click', closeCompendium);
  if (compendiumRarityTabsEl) {
    compendiumRarityTabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      compendiumState.rarity = btn.dataset.rarity;
      for (const el of compendiumRarityTabsEl.querySelectorAll('.seg-btn')) {
        el.classList.toggle('active', el.dataset.rarity === compendiumState.rarity);
      }
      renderCompendium();
    });
  }
  if (compendiumTypeSelectEl) {
    compendiumTypeSelectEl.addEventListener('change', () => {
      compendiumState.type = compendiumTypeSelectEl.value;
      renderCompendium();
    });
  }
  if (compendiumCoopToggleEl) {
    compendiumCoopToggleEl.addEventListener('click', () => {
      compendiumState.coopOnly = !compendiumState.coopOnly;
      compendiumCoopToggleEl.classList.toggle('active', compendiumState.coopOnly);
      renderCompendium();
    });
  }
  if (compendiumSearchEl) {
    compendiumSearchEl.addEventListener('input', () => {
      compendiumState.query = compendiumSearchEl.value;
      syncCompendiumTrioChips();
      renderCompendium();
    });
  }

  // === 人氣角色互動指引系統（初音 / 夢子 / 東方蕾米） ===
  // === 統合主戰角色動態舞台（60fps 獨立骨架動畫＋5 位角色戰術指引） ===
  let guideIdleTipIdx = 0;
  let recentCoopReactionUntil = 0;
  let lastBattleGuideSig = '';

  const mainFighterDockEl = document.getElementById('main-fighter-dock');
  const mainFighterStageEl = document.getElementById('main-fighter-stage');
  const mainFighterCanvasEl = document.getElementById('main-fighter-canvas');
  const mainFighterImgEl = document.getElementById('main-fighter-img');
  const mainFighterSpeechEl = document.getElementById('main-fighter-speech');
  const mainFighterNameEl = document.getElementById('main-fighter-name');
  const mainFighterRoleEl = document.getElementById('main-fighter-role');
  const mainFighterStateLabelEl = document.getElementById('main-fighter-state-label');
  const battleGuideTagEl = document.getElementById('battle-guide-tag');
  const battleGuideTextEl = document.getElementById('battle-guide-text');
  const btnToggleMainFighter = document.getElementById('btn-toggle-main-fighter');
  const btnGuideNextTip = document.getElementById('btn-guide-next-tip');
  const btnFighterDemoAction = document.getElementById('btn-fighter-demo-action');
  const btnFighterViewItems = document.getElementById('btn-fighter-view-items');
  const compendiumTrioRowEl = document.getElementById('compendium-trio-row');

  const fighterStageAnimator = window.FighterStageAnimator
    ? window.FighterStageAnimator.createFighterStageAnimator(mainFighterCanvasEl)
    : null;

  // 為頁面上剩餘角色立繪掛載防破圖備援
  for (const img of document.querySelectorAll('img[data-guide-img]')) {
    const gid = img.dataset.guideImg;
    if (GENERATED_ASSETS.guides && GENERATED_ASSETS.guides[gid]) {
      img.src = GENERATED_ASSETS.guides[gid];
    }
    attachSafeImgFallback(img, getGuideFallbackSvg(gid));
  }

  function syncCompendiumTrioChips() {
    if (!compendiumTrioRowEl) return;
    const curQ = String(compendiumState.query || '').trim();
    for (const btn of compendiumTrioRowEl.querySelectorAll('.trio-filter-chip')) {
      const fid = btn.dataset.trioFilter;
      const entry = MAIN_FIGHTERS[fid] || ANIME_TRIO_GUIDES[fid];
      btn.classList.toggle('active', Boolean(entry && curQ === entry.searchKeyword));
    }
  }

  function openCompendiumWithQuery(queryStr) {
    compendiumState.pool = 'all';
    compendiumState.rarity = 'all';
    compendiumState.type = 'all';
    compendiumState.coopOnly = false;
    compendiumState.query = queryStr || '';
    if (compendiumPoolTabsEl) {
      for (const el of compendiumPoolTabsEl.querySelectorAll('.pool-tab-btn')) {
        el.classList.toggle('active', el.dataset.pool === 'all');
      }
    }
    if (compendiumRarityTabsEl) {
      for (const el of compendiumRarityTabsEl.querySelectorAll('.seg-btn')) {
        el.classList.toggle('active', el.dataset.rarity === 'all');
      }
    }
    if (compendiumTypeSelectEl) compendiumTypeSelectEl.value = 'all';
    if (compendiumCoopToggleEl) compendiumCoopToggleEl.classList.remove('active');
    if (compendiumSearchEl) compendiumSearchEl.value = compendiumState.query;
    syncCompendiumTrioChips();
    openCompendium('all');
  }

  // 圖鑑內角色主題快捷按鈕（初音 / 夢子 / 蕾米 / 芙蘭 / 靈夢）
  if (compendiumTrioRowEl) {
    compendiumTrioRowEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-trio-filter]');
      if (!btn) return;
      const fid = btn.dataset.trioFilter;
      const entry = MAIN_FIGHTERS[fid] || ANIME_TRIO_GUIDES[fid];
      if (!entry) return;
      const nextQ = String(compendiumState.query || '').trim() === entry.searchKeyword ? '' : entry.searchKeyword;
      openCompendiumWithQuery(nextQ);
    });
  }

  const FIGHTER_ACTION_LABELS = {
    idle: '待機蓄勢',
    attack: '出招連擊',
    crit: '暴擊爆發',
    coop: '團隊連攜',
    heal: '治癒守護',
    hurt: '受擊格擋',
    victory: '勝利慶祝',
    poke: '互動應援'
  };
  const DEMO_ACTION_CYCLE = ['crit', 'coop', 'attack', 'heal', 'victory'];
  let demoActionIdx = 0;

  let selectedMainFighterId = 'miku';
  try {
    selectedMainFighterId = normalizeMainFighterId(localStorage.getItem('coop_main_fighter') || 'miku');
  } catch {}
  let mainFighterActionUntil = 0;
  let mainFighterCurrentPriority = 0;
  let mainFighterLastLowActionAt = 0;
  let mainFighterResetTimer = null;
  let mainFighterSpeechTimer = null;

  function updateBattleGuide(force = false) {
    if (!battleGuideTextEl && !battleGuideTagEl) return;
    const now = performance.now();
    const ctxData = {
      screen: 'battle',
      bossCharging: Boolean(gameState && gameState.boss && gameState.boss.charging),
      teamHpPct: gameState && gameState.team && gameState.team.maxHp > 0
        ? (gameState.team.hp / gameState.team.maxHp) * 100
        : 100,
      pantingCount: gameState && gameState.staminaProfile ? (gameState.staminaProfile.pantingCount || 0) : 0,
      bossHpPct: gameState && gameState.boss && gameState.boss.maxHp > 0
        ? (gameState.boss.hp / gameState.boss.maxHp) * 100
        : 100,
      recentCoop: now < recentCoopReactionUntil,
      paused: Boolean(gameState && gameState.paused),
      victory: Boolean(gameState && gameState.status === 'victory'),
      tipIndex: guideIdleTipIdx
    };
    const tip = pickCompanionTip(selectedMainFighterId, ctxData);
    const sig = `${selectedMainFighterId}|${tip.mood}|${tip.tag}|${tip.text}`;
    if (!force && sig === lastBattleGuideSig) return;
    lastBattleGuideSig = sig;
    if (mainFighterDockEl) mainFighterDockEl.dataset.mood = tip.mood || 'happy';
    if (battleGuideTagEl) battleGuideTagEl.textContent = tip.tag;
    if (battleGuideTextEl) battleGuideTextEl.innerHTML = highlightKeywordsHtml(tip.text);
  }

  function renderMainFighterDock() {
    if (!mainFighterDockEl) return;
    const fighter = MAIN_FIGHTERS[selectedMainFighterId] || MAIN_FIGHTERS.miku;
    mainFighterDockEl.dataset.fighter = fighter.id;
    mainFighterDockEl.classList.toggle('vfx-calm', vfxLevel === 0);
    if (mainFighterNameEl) mainFighterNameEl.textContent = fighter.name;
    if (mainFighterRoleEl) mainFighterRoleEl.textContent = fighter.title;
    if (mainFighterStateLabelEl) mainFighterStateLabelEl.textContent = FIGHTER_ACTION_LABELS.idle;
    if (mainFighterImgEl) {
      const fighterSrc = (GENERATED_ASSETS.fighters && GENERATED_ASSETS.fighters[fighter.id]) || '';
      mainFighterImgEl.dataset.fallbackApplied = '';
      mainFighterImgEl.alt = `主戰角色：${fighter.shortName}`;
      if (fighterSrc) mainFighterImgEl.src = fighterSrc;
      attachSafeImgFallback(mainFighterImgEl, getFighterFallbackSvg(fighter.id));
    }
    if (fighterStageAnimator) {
      fighterStageAnimator.setFighter(fighter.id);
      fighterStageAnimator.setCalmMode(vfxLevel === 0);
    }
    for (const btn of mainFighterDockEl.querySelectorAll('[data-fighter-select]')) {
      btn.classList.toggle('active', btn.dataset.fighterSelect === fighter.id);
    }
    updateBattleGuide(true);
  }

  function triggerMainFighterAction(eventKind, options = {}) {
    if (!mainFighterDockEl || mainFighterDockEl.classList.contains('collapsed') || workModeOpen) return;
    const now = performance.now();
    const res = resolveMainFighterAction(selectedMainFighterId, eventKind);
    const force = Boolean(options.force);

    if (!force && res.priority <= 1 && now - mainFighterLastLowActionAt < 650) {
      return;
    }
    if (!force && now < mainFighterActionUntil && res.priority < mainFighterCurrentPriority) {
      return;
    }

    if (res.priority <= 1) mainFighterLastLowActionAt = now;
    mainFighterCurrentPriority = res.priority;
    mainFighterActionUntil = now + res.durationMs;

    clearTimeout(mainFighterResetTimer);
    clearTimeout(mainFighterSpeechTimer);

    mainFighterDockEl.dataset.action = res.action;
    if (fighterStageAnimator) {
      fighterStageAnimator.triggerAction(res.action, res.durationMs);
    }
    if (mainFighterStateLabelEl) {
      mainFighterStateLabelEl.textContent = FIGHTER_ACTION_LABELS[res.action] || FIGHTER_ACTION_LABELS.attack;
    }

    const showSpeech = force || res.priority >= 2 || Math.random() < 0.38;
    if (mainFighterSpeechEl && showSpeech) {
      mainFighterSpeechEl.textContent = options.customLine || res.line;
      mainFighterSpeechEl.classList.remove('hidden');
      mainFighterSpeechTimer = setTimeout(() => {
        if (mainFighterSpeechEl) mainFighterSpeechEl.classList.add('hidden');
      }, Math.max(1350, res.durationMs + 550));
    }

    mainFighterResetTimer = setTimeout(() => {
      if (mainFighterDockEl) mainFighterDockEl.dataset.action = 'idle';
      if (mainFighterStateLabelEl) mainFighterStateLabelEl.textContent = FIGHTER_ACTION_LABELS.idle;
      mainFighterCurrentPriority = 0;
    }, res.durationMs);
  }

  function selectMainFighter(fighterId, triggerGreeting = true) {
    selectedMainFighterId = normalizeMainFighterId(fighterId);
    try { localStorage.setItem('coop_main_fighter', selectedMainFighterId); } catch {}
    renderMainFighterDock();
    if (triggerGreeting) {
      playSfx('ui_buy');
      triggerMainFighterAction('poke', { force: true });
    }
  }

  if (mainFighterDockEl) {
    for (const btn of mainFighterDockEl.querySelectorAll('[data-fighter-select]')) {
      btn.addEventListener('click', () => selectMainFighter(btn.dataset.fighterSelect, true));
    }
  }
  if (btnToggleMainFighter && mainFighterDockEl) {
    btnToggleMainFighter.addEventListener('click', () => {
      const isCollapsed = mainFighterDockEl.classList.toggle('collapsed');
      const stageRow = mainFighterDockEl.closest('.board-stage-row');
      if (stageRow) stageRow.classList.toggle('fighter-collapsed', isCollapsed);
      btnToggleMainFighter.textContent = isCollapsed ? '＋' : '−';
      btnToggleMainFighter.title = isCollapsed ? '展開主戰舞台' : '收合主戰舞台';
    });
  }
  if (mainFighterStageEl) {
    const handleStagePoke = () => {
      playSfx('chat_ping');
      triggerMainFighterAction('poke', { force: true });
    };
    mainFighterStageEl.addEventListener('click', handleStagePoke);
    mainFighterStageEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleStagePoke();
      }
    });
  }
  if (btnGuideNextTip) {
    btnGuideNextTip.addEventListener('click', () => {
      guideIdleTipIdx = (guideIdleTipIdx + 1) % 3;
      recentCoopReactionUntil = 0;
      updateBattleGuide(true);
      triggerMainFighterAction('poke', { force: true });
    });
  }
  if (btnFighterDemoAction) {
    btnFighterDemoAction.addEventListener('click', () => {
      const nextAct = DEMO_ACTION_CYCLE[demoActionIdx % DEMO_ACTION_CYCLE.length];
      demoActionIdx += 1;
      playSfx(nextAct === 'coop' ? 'coop' : nextAct === 'heal' ? 'heal_tick' : 'crit');
      triggerMainFighterAction(nextAct, { force: true });
    });
  }
  if (btnFighterViewItems) {
    btnFighterViewItems.addEventListener('click', () => {
      const fighter = MAIN_FIGHTERS[selectedMainFighterId] || MAIN_FIGHTERS.miku;
      openCompendiumWithQuery(fighter.searchKeyword);
    });
  }

  // 每 14 秒和平輪播下一則戰術小指引
  setInterval(() => {
    if (gameState && gameState.status === 'playing' && !gameState.paused) {
      guideIdleTipIdx = (guideIdleTipIdx + 1) % 3;
      updateBattleGuide(false);
    }
  }, 14000);

  mainFighterReady = true;
  renderMainFighterDock();

  // === 遊戲內改版紀錄彈窗（由新到舊條列歷史異動） ===
  const changelogModalEl = document.getElementById('changelog-modal');
  const changelogBackdropEl = document.getElementById('changelog-backdrop');
  const changelogListEl = document.getElementById('changelog-list');
  const btnCloseChangelog = document.getElementById('btn-close-changelog');

  function renderChangelogEntries() {
    if (!changelogListEl) return;
    const entries = (window.ChangelogData && window.ChangelogData.CHANGELOG_ENTRIES) || [];
    changelogListEl.innerHTML = entries
      .map((entry, idx) => `
        <article class="changelog-entry ${idx === 0 ? 'is-latest' : ''}">
          <div class="changelog-entry-head">
            <div class="changelog-ver-group">
              <span class="changelog-ver-pill">${escapeHtml(entry.version)}</span>
              <span class="changelog-tag-pill ${idx === 0 ? 'latest' : ''}">${escapeHtml(entry.tag || '更新')}</span>
              <strong class="changelog-entry-title">${escapeHtml(entry.title)}</strong>
            </div>
            <span class="changelog-date">${escapeHtml(entry.date)}</span>
          </div>
          <ul class="changelog-bullets">
            ${(entry.items || []).map((line) => `<li>${highlightKeywordsHtml(line)}</li>`).join('')}
          </ul>
        </article>
      `)
      .join('');
  }

  function openChangelogModal() {
    if (!changelogModalEl) return;
    renderChangelogEntries();
    changelogModalEl.classList.remove('hidden');
  }
  function closeChangelogModal() {
    if (!changelogModalEl) return;
    changelogModalEl.classList.add('hidden');
  }

  for (const btn of document.querySelectorAll('[data-open-changelog]')) {
    btn.addEventListener('click', openChangelogModal);
  }
  if (btnCloseChangelog) btnCloseChangelog.addEventListener('click', closeChangelogModal);
  if (changelogBackdropEl) changelogBackdropEl.addEventListener('click', closeChangelogModal);

  // === 一鍵工作偽裝模式（VB.NET 程式碼編輯器＋終端機文字戰鬥） ===
  const workModeOverlayEl = document.getElementById('work-mode-overlay');
  const ideEditorPaneEl = document.getElementById('ide-editor-pane');
  const ideTerminalLogEl = document.getElementById('ide-terminal-log');
  const ideTerminalSummaryEl = document.getElementById('ide-terminal-summary');
  const ideActiveFilenameEl = document.getElementById('ide-active-filename');
  const ideLiveStatusPillEl = document.getElementById('ide-live-status-pill');
  const btnWorkPauseEl = document.getElementById('btn-work-pause');
  const btnWorkNextStageEl = document.getElementById('btn-work-next-stage');
  const ideBtnRefreshEl = document.getElementById('ide-btn-refresh');
  const ideBtnShopUpEl = document.getElementById('ide-btn-shop-up');
  const ideBtnHpUpEl = document.getElementById('ide-btn-hp-up');
  const ideBtnGearUpEl = document.getElementById('ide-btn-gear-up');
  const ideBtnRouletteEl = document.getElementById('ide-btn-roulette');
  const ideBtnAutoNextEl = document.getElementById('ide-btn-auto-next');
  const ideBtnAutoRouletteEl = document.getElementById('ide-btn-auto-roulette');
  const ideBtnAutoArrangeEl = document.getElementById('ide-btn-auto-arrange');
  const ideBtnSavePresetEl = document.getElementById('ide-btn-save-preset');
  const idePresetBtns = Array.from(document.querySelectorAll('[data-ide-preset]'));

  function syncAutoAndPresetUI() {
    if (!gameState) return;
    const autoNext = Boolean(gameState.autoNextStage);
    const autoDust = Boolean(gameState.autoChaosRoulette);
    const activeSlot = Number(gameState.activePresetSlot || 1);
    const canArrange = gameState.status === 'playing' || gameState.status === 'victory';
    const presetMap = {};
    if (Array.isArray(gameState.boardPresets)) {
      for (const p of gameState.boardPresets) {
        if (p && p.slot) presetMap[p.slot] = p;
      }
    }

    if (btnAutoNext) {
      btnAutoNext.classList.toggle('active', autoNext);
      btnAutoNext.textContent = autoNext ? '⏩ 自動接關: 開' : '⏩ 自動接關: 關';
    }
    if (btnAutoRoulette) {
      btnAutoRoulette.classList.toggle('active', autoDust);
      btnAutoRoulette.textContent = autoDust ? '🤖 自動星塵: 開' : '🤖 自動星塵: 關';
    }
    if (btnSavePreset) btnSavePreset.disabled = !canArrange;
    if (btnAutoArrange) btnAutoArrange.disabled = !canArrange;
    for (const btn of boardPresetBtns) {
      const slot = Number(btn.dataset.boardPreset || 1);
      const info = presetMap[slot] || { saved: false, itemCount: 0 };
      btn.classList.toggle('active', slot === activeSlot);
      btn.classList.toggle('has-saved', Boolean(info.saved));
      btn.disabled = !canArrange;
      btn.textContent = info.saved ? `${slot}號·${info.itemCount}` : `${slot}號`;
    }

    if (ideBtnAutoNextEl) {
      ideBtnAutoNextEl.classList.toggle('active', autoNext);
      ideBtnAutoNextEl.textContent = autoNext ? '⏩ AutoNext: ON' : '⏩ AutoNext: OFF';
    }
    if (ideBtnAutoRouletteEl) {
      ideBtnAutoRouletteEl.classList.toggle('active', autoDust);
      ideBtnAutoRouletteEl.textContent = autoDust ? '🤖 AutoDust: ON' : '🤖 AutoDust: OFF';
    }
    if (ideBtnAutoArrangeEl) ideBtnAutoArrangeEl.disabled = !canArrange;
    if (ideBtnSavePresetEl) ideBtnSavePresetEl.disabled = !canArrange;
    for (const btn of idePresetBtns) {
      const slot = Number(btn.dataset.idePreset || 1);
      const info = presetMap[slot] || { saved: false, itemCount: 0 };
      btn.classList.toggle('active', slot === activeSlot);
      btn.classList.toggle('has-saved', Boolean(info.saved));
      btn.disabled = !canArrange;
      btn.textContent = info.saved ? `P${slot}(${info.itemCount})` : `P${slot}`;
    }
  }

  let workModeTab = 'combat';
  let workModeLogFilter = 'all';
  let workModeLastRenderAt = 0;
  let mutedBeforeWorkMode = false;

  const IDE_TAB_NAMES = {
    combat: 'BenchmarkRunner.vb',
    store: 'PackageStore.vb',
    matrix: 'MatrixLayout14x10.vb',
    changelog: 'CHANGELOG.md'
  };

  function makeAsciiBar(ratio, width = 16) {
    const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
    const filled = Math.round(clamped * width);
    return '[' + '#'.repeat(filled) + '-'.repeat(width - filled) + `] ${Math.round(clamped * 100)}%`;
  }

  function vbLine(num, htmlCode) {
    return `<div class="ide-code-line"><span class="ide-ln">${String(num).padStart(2, '0')}</span><span class="ide-src">${htmlCode}</span></div>`;
  }

  function renderWorkModeTerminal() {
    if (!ideTerminalLogEl) return;
    const filtered = combatLogEntries.filter((entry) => {
      if (workModeLogFilter === 'incoming') return entry.category === 'incoming' || entry.kind === 'boss_hit';
      if (workModeLogFilter === 'sustain') return entry.category === 'sustain' || entry.kind === 'sustain' || entry.kind === 'shield_decay';
      if (workModeLogFilter === 'damage') return entry.category === 'damage' || entry.kind === 'damage' || entry.kind === 'coop';
      return true;
    });
    const recent = filtered.slice(-36).reverse();
    if (recent.length === 0) {
      ideTerminalLogEl.innerHTML = '<div class="ide-term-line muted">[INFO] Awaiting runtime telemetry stream... Press Space to toggle execution.</div>';
      return;
    }
    ideTerminalLogEl.innerHTML = recent
      .map((e) => {
        const ts = typeof e.t === 'number' ? `${e.t.toFixed(1)}s` : '0.0s';
        const lvl = e.kind === 'boss_hit' ? 'WARN' : e.kind === 'sustain' ? 'MEM ' : e.kind === 'coop' ? 'SYNC' : 'EXEC';
        const cls = e.kind === 'boss_hit' ? 'warn' : e.kind === 'sustain' ? 'ok' : e.kind === 'coop' ? 'sync' : 'info';
        const rawTxt = String(e.summary || e.text || '').replace(/[\u{1F300}-\u{1FAFF}]/gu, '').trim();
        return `<div class="ide-term-line ${cls}"><span class="ide-term-ts">[${ts}]</span> <span class="ide-term-lvl">[${lvl}]</span> ${escapeHtml(rawTxt)}</div>`;
      })
      .join('');
  }

  function renderWorkModeEditor() {
    if (!ideEditorPaneEl) return;
    const lines = [];
    let ln = 1;
    const add = (html) => lines.push(vbLine(ln++, html));

    if (workModeTab === 'changelog') {
      const entries = (window.ChangelogData && window.ChangelogData.CHANGELOG_ENTRIES) || [];
      add(`<span class="vb-cmt">' ============================================================</span>`);
      add(`<span class="vb-cmt">'  CHANGELOG.md — Runtime Benchmark Revision History</span>`);
      add(`<span class="vb-cmt">' ============================================================</span>`);
      for (const e of entries) {
        add(`<span class="vb-kw">## ${escapeHtml(e.version)}</span> <span class="vb-str">(${escapeHtml(e.date)})</span> <span class="vb-fn">${escapeHtml(e.title)}</span>`);
        for (const item of (e.items || [])) {
          add(`  <span class="vb-cmt">- ${escapeHtml(item)}</span>`);
        }
        add('');
      }
      ideEditorPaneEl.innerHTML = lines.join('');
      return;
    }

    if (!gameState || gameState.status === 'lobby') {
      add(`<span class="vb-kw">Option Strict On</span>`);
      add(`<span class="vb-kw">Imports</span> System.Threading.Tasks`);
      add('');
      add(`<span class="vb-kw">Module</span> <span class="vb-type">BenchmarkRunner</span>`);
      add(`  <span class="vb-cmt">' Waiting for test room initialization (Group: ${escapeHtml((gameState && gameState.roomCode) || inputRoom.value || 'TEST01')})</span>`);
      add(`  <span class="vb-kw">Public Sub</span> <span class="vb-fn">Main</span>()`);
      add(`    <span class="vb-fn">Console.WriteLine</span>(<span class="vb-str">"RuntimeBenchmarkLab v2.7 ready. Press F2 to restore visual view."</span>)`);
      add(`  <span class="vb-kw">End Sub</span>`);
      add(`<span class="vb-kw">End Module</span>`);
      ideEditorPaneEl.innerHTML = lines.join('');
      return;
    }

    const boss = gameState.boss || {};
    const team = gameState.team || {};
    const m = gameState.metrics || { dps: 0, hps: 0, sps: 0, totalDamage: 0, byPlayer: [] };
    const tb = gameState.teamBuffs || {};
    const bd = gameState.bossDebuffs || {};
    const sp = gameState.staminaProfile || { weaponCount: 0, estimatedDrainPerSec: 0, estimatedSupplyPerSec: 3.6 };

    if (workModeTab === 'combat') {
      const bossPct = boss.maxHp > 0 ? boss.hp / boss.maxHp : 0;
      const hpPct = team.maxHp > 0 ? team.hp / team.maxHp : 0;
      const stamPct = team.maxStamina > 0 ? team.stamina / team.maxStamina : 0;

      add(`<span class="vb-kw">Option Strict On</span>`);
      add(`<span class="vb-kw">Module</span> <span class="vb-type">BenchmarkRunner</span> <span class="vb-cmt">' Stage ${boss.stage || 1} | ${gameState.paused ? 'PAUSED' : 'RUNNING'} | t=${Number(gameState.elapsedTime || 0).toFixed(1)}s</span>`);
      add('');
      add(`  <span class="vb-cmt">' --- 1. Target Stress Workload (Boss Telemetry) ---</span>`);
      add(`  <span class="vb-kw">Const</span> TARGET_NODE <span class="vb-kw">As String</span> = <span class="vb-str">"Stage_${boss.stage || 1}_${escapeHtml(boss.name || 'Node')} (Phase ${boss.phase || 1})"</span>`);
      add(`  <span class="vb-kw">Dim</span> remainingLoad <span class="vb-kw">As Integer</span> = <span class="vb-num">${Math.round(boss.hp || 0)}</span> <span class="vb-cmt">' / ${Math.round(boss.maxHp || 0)} ${makeAsciiBar(bossPct, 18)}</span>`);
      add(`  <span class="vb-kw">Dim</span> inboundSpike  <span class="vb-kw">As Integer</span> = <span class="vb-num">${boss.attackDamage || 0}</span> <span class="vb-cmt">' Cleanse in ${Math.max(0, Number(boss.cleanseTimer || 0)).toFixed(1)}s${boss.charging ? ` | [ALERT] CHARGE ${Math.round(boss.chargeDamageDone || 0)}/${boss.chargeDamageNeeded || 0}` : ''}</span>`);
      const debuffStr = Object.entries(bd).filter(([, v]) => v > 0).map(([k, v]) => `${k}=${v}`).join(', ') || 'None';
      add(`  <span class="vb-kw">Dim</span> targetFlags   <span class="vb-kw">As String</span>  = <span class="vb-str">"${escapeHtml(debuffStr)}"</span>`);
      add('');
      add(`  <span class="vb-cmt">' --- 2. Local Cluster Resources (Team HP / Shield / Stamina) ---</span>`);
      add(`  <span class="vb-kw">Dim</span> heapHealth    <span class="vb-kw">As Integer</span> = <span class="vb-num">${Math.round(team.hp || 0)}</span> <span class="vb-cmt">' / ${Math.round(team.maxHp || 320)} ${makeAsciiBar(hpPct, 18)} (15% leak)</span>`);
      add(`  <span class="vb-kw">Dim</span> shieldBuffer  <span class="vb-kw">As Integer</span> = <span class="vb-num">${Math.round(team.shield || 0)}</span> <span class="vb-cmt">' Uncapped buffer | ChaosDust=${gameState.chaosDust || 0}/${gameState.chaosDustMax || 10}</span>`);
      add(`  <span class="vb-kw">Dim</span> threadEnergy  <span class="vb-kw">As Double</span>  = <span class="vb-num">${Number(team.stamina || 0).toFixed(1)}</span> <span class="vb-cmt">' / ${team.maxStamina || 80} ${makeAsciiBar(stamPct, 14)} (Drain ${sp.estimatedDrainPerSec.toFixed(1)}/s | Supply ${sp.estimatedSupplyPerSec.toFixed(1)}/s)</span>`);
      const buffStr = Object.entries(tb).filter(([, v]) => v > 0).map(([k, v]) => `${k}=${v}`).join(', ') || 'None';
      add(`  <span class="vb-kw">Dim</span> clusterBuffs  <span class="vb-kw">As String</span>  = <span class="vb-str">"${escapeHtml(buffStr)}"</span>`);
      if (team.hasBloodmage) {
        add(`  <span class="vb-kw">Dim</span> failSafeGuard <span class="vb-kw">As String</span>  = <span class="vb-str">"UndyingCD=${Number(team.undyingCooldown || 0).toFixed(0)}s | MissingMult=x${Number(team.missingHpMult || 1).toFixed(2)}"</span>`);
      }
      if (Array.isArray(gameState.summons) && gameState.summons.length > 0) {
        const sStr = gameState.summons.map((u) => `${u.name}(Lv.${u.tier})`).join(', ');
        add(`  <span class="vb-kw">Dim</span> workerPool    <span class="vb-kw">As String</span>  = <span class="vb-str">"[${gameState.summons.length}/6] ${escapeHtml(sStr)}"</span>`);
      }
      add('');
      add(`  <span class="vb-cmt">' --- 3. Throughput Summary (Player DPS &amp; Personal Gold) ---</span>`);
      add(`  <span class="vb-kw">Dim</span> personalBudget <span class="vb-kw">As Integer</span> = <span class="vb-num">${meState ? Math.floor(meState.gold || 0) : 0}</span> <span class="vb-cmt">' ShopLv=${meState ? (meState.shopLevel || 0) : 0}/10 | GearLv=${meState ? (meState.upgradeLevel || 0) : 0} | HpLv=${meState ? (meState.hpUpgradeLevel || 0) : 0}</span>`);
      add(`  <span class="vb-kw">Dim</span> teamMetrics    <span class="vb-kw">As String</span>  = <span class="vb-str">"DPS=${Number(m.dps || 0).toFixed(1)} | HPS=${Number(m.hps || 0).toFixed(1)} | SPS=${Number(m.sps || 0).toFixed(1)} | Total=${Math.round(m.totalDamage || 0)}"</span>`);
      for (const p of (m.byPlayer || [])) {
        add(`  <span class="vb-cmt">'   Node[${escapeHtml(p.name)}] -> DPS=${Number(p.dps || 0).toFixed(1)} | Total=${Math.round(p.totalDamage || 0)} (${p.sharePct || 0}%)</span>`);
      }
      add(`<span class="vb-kw">End Module</span>`);
    } else if (workModeTab === 'store') {
      const gold = meState ? Math.floor(meState.gold || 0) : 0;
      const shop = (meState && Array.isArray(meState.shop)) ? meState.shop : [];
      const stash = (meState && Array.isArray(meState.stash)) ? meState.stash : [];
      add(`<span class="vb-kw">Module</span> <span class="vb-type">PackageStore</span> <span class="vb-cmt">' Budget=${gold}g | AutoReload=${Number(gameState.shopAutoRefreshIn || 0).toFixed(1)}s</span>`);
      add('');
      add(`  <span class="vb-cmt">' --- Available Packages (Click [Install] to buy to Stash) ---</span>`);
      shop.forEach((slot, idx) => {
        const def = slot && ITEM_DEFS[slot.key];
        if (!def) return;
        const canBuy = !slot.bought && gold >= def.cost;
        const status = slot.bought ? 'INSTALLED' : `${def.cost}g`;
        const buyBtn = !slot.bought
          ? `<button type="button" class="ide-inline-btn ${canBuy ? '' : 'disabled'}" data-ide-buy="${idx}">[Install ${def.cost}g]</button>`
          : `<span class="vb-cmt">[Installed]</span>`;
        const lockBtn = !slot.bought
          ? `<button type="button" class="ide-inline-btn" data-ide-lock-shop="${idx}">${slot.locked ? '[Unlock]' : '[Pin]'}</button>`
          : '';
        add(`  <span class="vb-kw">Dim</span> pkg_${idx} = <span class="vb-str">"${escapeHtml(def.name)} [${def.rarity.toUpperCase()}] (${status})"</span> ${buyBtn} ${lockBtn}`);
        add(`    <span class="vb-cmt">' ${escapeHtml(def.desc)}</span>`);
      });
      add('');
      add(`  <span class="vb-cmt">' --- Local Stash Queue (${stash.length}/12) ---</span>`);
      if (stash.length === 0) {
        add(`  <span class="vb-cmt">' (Empty — buy items above or switch back via F2 to drag onto 14x10 grid)</span>`);
      } else {
        stash.forEach((st) => {
          const def = ITEM_DEFS[st.key];
          if (!def) return;
          const sellBtn = `<button type="button" class="ide-inline-btn warn" data-ide-sell-stash="${escapeHtml(st.id)}">[Dispose +${Math.max(1, Math.floor(def.cost / 2))}g]</button>`;
          add(`  <span class="vb-kw">Queue.Push</span>(<span class="vb-str">"${escapeHtml(def.name)} [${def.rarity}]"</span>) ${sellBtn}`);
        });
      }
      add(`<span class="vb-kw">End Module</span>`);
    } else if (workModeTab === 'matrix') {
      const items = Array.isArray(gameState.boardItems) ? gameState.boardItems : [];
      add(`<span class="vb-kw">Module</span> <span class="vb-type">MatrixLayout14x10</span> <span class="vb-cmt">' Profile=P${gameState.activePresetSlot || 1} | Active Modules=${items.length}</span>`);
      add('');
      // 產生精簡 14x10 ASCII 矩陣
      const grid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill('.'));
      items.forEach((it, idx) => {
        const mark = it.ownerId === myPlayerId ? String((idx % 9) + 1) : '#';
        const geom = getRotatedGeometry(it.key, it.rotation || 0);
        for (const c of geom.cells) {
          const gx = it.gx + c.x;
          const gy = it.gy + c.y;
          if (gx >= 0 && gx < GRID_COLS && gy >= 0 && gy < GRID_ROWS) grid[gy][gx] = mark;
        }
      });
      add(`  <span class="vb-cmt">' Grid Map (1-9 = Local Player, # = Teammate, . = Free Cell):</span>`);
      grid.forEach((row, r) => {
        add(`  <span class="vb-cmt">' R${String(r).padStart(2, '0')}: ${row.join(' ')}</span>`);
      });
      add('');
      add(`  <span class="vb-cmt">' Deployed Modules:</span>`);
      for (const it of items) {
        const def = ITEM_DEFS[it.key];
        if (!def) continue;
        const cdPct = it.effectiveCooldown > 0 ? Math.min(1, (it.cdElapsed || 0) / it.effectiveCooldown) : 1;
        const lockTag = it.locked ? ' [LOCKED]' : '';
        const mineTag = it.ownerId === myPlayerId ? 'LOCAL' : 'ALLY ';
        add(`  <span class="vb-kw">${mineTag}</span> <span class="vb-fn">${escapeHtml(def.name)}</span>${lockTag} <span class="vb-cmt">' @(${it.gx},${it.gy}) ${def.cooldown > 0 ? makeAsciiBar(cdPct, 10) : '[PASSIVE]'}</span>`);
      }
      add(`<span class="vb-kw">End Module</span>`);
    }

    ideEditorPaneEl.innerHTML = lines.join('');
  }

  function renderWorkModeOverlay(force = false) {
    if (!workModeOpen || !workModeOverlayEl) return;
    const now = performance.now();
    if (!force && now - workModeLastRenderAt < 250) return;
    workModeLastRenderAt = now;

    if (ideActiveFilenameEl) ideActiveFilenameEl.textContent = IDE_TAB_NAMES[workModeTab] || 'BenchmarkRunner.vb';
    if (ideLiveStatusPillEl) {
      const st = !gameState ? 'Idle' : gameState.paused ? 'Paused' : gameState.status === 'victory' ? 'Passed' : 'Running';
      ideLiveStatusPillEl.textContent = `Status: ${st} | Elapsed: ${gameState ? Number(gameState.elapsedTime || 0).toFixed(1) : '0.0'}s`;
    }
    if (btnWorkPauseEl) {
      btnWorkPauseEl.textContent = (gameState && gameState.paused) ? '▶ Resume (Space)' : '⏸ Pause (Space)';
    }
    if (btnWorkNextStageEl) {
      const isVictory = Boolean(gameState && gameState.status === 'victory');
      btnWorkNextStageEl.classList.toggle('hidden', !isVictory);
      if (isVictory) {
        btnWorkNextStageEl.textContent = (gameState.autoNextStage && gameState.autoNextCountdown !== null && gameState.autoNextCountdown !== undefined)
          ? `⏭ Next (${Number(gameState.autoNextCountdown).toFixed(1)}s)`
          : '⏭ Next Bench';
      }
    }
    syncAutoAndPresetUI();
    if (ideTerminalSummaryEl && gameState && gameState.team && gameState.metrics) {
      ideTerminalSummaryEl.textContent = `DPS: ${Number(gameState.metrics.dps || 0).toFixed(1)} | Buffer: ${Math.round(gameState.team.shield || 0)} | Heap: ${Math.round(gameState.team.hp || 0)}/${Math.round(gameState.team.maxHp || 320)} | Gold: ${meState ? Math.floor(meState.gold || 0) : 0}`;
    }
    renderWorkModeEditor();
    renderWorkModeTerminal();
  }

  function setWorkModeOpen(nextOpen) {
    const flag = Boolean(nextOpen);
    if (workModeOpen === flag) return;
    workModeOpen = flag;
    document.body.classList.toggle('work-mode-active', workModeOpen);
    if (workModeOverlayEl) workModeOverlayEl.classList.toggle('hidden', !workModeOpen);
    if (fighterStageAnimator) fighterStageAnimator.setPaused(workModeOpen);

    // 進入偽裝模式自動靜音防止辦公室漏音，退出時還原先前靜音狀態
    if (workModeOpen) {
      mutedBeforeWorkMode = audioLimiter.muted;
      audioLimiter.setMuted(true);
      renderWorkModeOverlay(true);
      if (ideChatOpen) {
        ideChatUnread = 0;
        updateIdeChatToggleLabel();
        renderIdeChatMessages();
      }
    } else {
      audioLimiter.setMuted(mutedBeforeWorkMode);
      if (btnMute) {
        btnMute.classList.toggle('muted', audioLimiter.muted);
        btnMute.textContent = audioLimiter.muted ? '🔇 靜音' : '🔊 音效';
      }
    }
  }

  for (const btn of document.querySelectorAll('[data-toggle-work-mode]')) {
    btn.addEventListener('click', () => setWorkModeOpen(!workModeOpen));
  }
  for (const btn of document.querySelectorAll('[data-ide-tab]')) {
    btn.addEventListener('click', () => {
      workModeTab = btn.dataset.ideTab || 'combat';
      for (const el of document.querySelectorAll('[data-ide-tab]')) {
        el.classList.toggle('active', el.dataset.ideTab === workModeTab);
      }
      renderWorkModeOverlay(true);
    });
  }
  for (const btn of document.querySelectorAll('[data-ide-log]')) {
    btn.addEventListener('click', () => {
      workModeLogFilter = btn.dataset.ideLog || 'all';
      for (const el of document.querySelectorAll('[data-ide-log]')) {
        el.classList.toggle('active', el.dataset.ideLog === workModeLogFilter);
      }
      renderWorkModeTerminal();
    });
  }
  if (ideEditorPaneEl) {
    ideEditorPaneEl.addEventListener('click', (e) => {
      const buyBtn = e.target.closest('[data-ide-buy]');
      if (buyBtn) {
        sendMsg({ type: 'buy_item', slotIndex: Number(buyBtn.dataset.ideBuy) });
        setTimeout(() => renderWorkModeOverlay(true), 80);
        return;
      }
      const lockBtn = e.target.closest('[data-ide-lock-shop]');
      if (lockBtn) {
        sendMsg({ type: 'toggle_shop_lock', slotIndex: Number(lockBtn.dataset.ideLockShop) });
        setTimeout(() => renderWorkModeOverlay(true), 80);
        return;
      }
      const sellBtn = e.target.closest('[data-ide-sell-stash]');
      if (sellBtn) {
        sendMsg({ type: 'sell_stash_item', stashId: sellBtn.dataset.ideSellStash });
        setTimeout(() => renderWorkModeOverlay(true), 80);
      }
    });
  }
  if (btnWorkPauseEl) btnWorkPauseEl.addEventListener('click', () => sendMsg({ type: 'toggle_pause' }));
  if (btnWorkNextStageEl) btnWorkNextStageEl.addEventListener('click', () => sendMsg({ type: 'next_stage' }));
  if (ideBtnRefreshEl) ideBtnRefreshEl.addEventListener('click', () => sendMsg({ type: 'refresh_shop' }));
  if (ideBtnShopUpEl) ideBtnShopUpEl.addEventListener('click', () => sendMsg({ type: 'upgrade_shop' }));
  if (ideBtnHpUpEl) ideBtnHpUpEl.addEventListener('click', () => sendMsg({ type: 'upgrade_hp' }));
  if (ideBtnGearUpEl) ideBtnGearUpEl.addEventListener('click', () => sendMsg({ type: 'gold_upgrade' }));
  if (ideBtnRouletteEl) ideBtnRouletteEl.addEventListener('click', () => sendMsg({ type: 'chaos_roulette' }));
  if (ideBtnAutoNextEl) ideBtnAutoNextEl.addEventListener('click', () => sendMsg({ type: 'toggle_auto_next' }));
  if (ideBtnAutoRouletteEl) ideBtnAutoRouletteEl.addEventListener('click', () => sendMsg({ type: 'toggle_auto_roulette' }));
  if (ideBtnAutoArrangeEl) ideBtnAutoArrangeEl.addEventListener('click', () => {
    sendMsg({ type: 'auto_arrange_board' });
    setTimeout(() => renderWorkModeOverlay(true), 120);
  });
  if (ideBtnSavePresetEl) ideBtnSavePresetEl.addEventListener('click', () => {
    sendMsg({ type: 'save_board_preset', slot: (gameState && gameState.activePresetSlot) || 1 });
  });
  for (const btn of idePresetBtns) {
    btn.addEventListener('click', () => {
      const slot = Number(btn.dataset.idePreset || 1);
      sendMsg({ type: 'switch_board_preset', slot });
      setTimeout(() => renderWorkModeOverlay(true), 120);
    });
  }

  // === 房間即時聊天室與初音／夢子／蕾米表情貼圖系統 ===
  const chatDockEl = document.getElementById('chat-dock');
  const chatPanelEl = document.getElementById('chat-panel');
  const chatRoomTagEl = document.getElementById('chat-room-tag');
  const chatMessagesEl = document.getElementById('chat-messages');
  const chatStickerTrayEl = document.getElementById('chat-sticker-tray');
  const chatStickerTabsEl = document.getElementById('chat-sticker-tabs');
  const chatStickerGridEl = document.getElementById('chat-sticker-grid');
  const chatInputEl = document.getElementById('chat-input');
  const btnChatSend = document.getElementById('btn-chat-send');
  const btnToggleChat = document.getElementById('btn-toggle-chat');
  const btnCloseChat = document.getElementById('btn-close-chat');
  const btnToggleStickers = document.getElementById('btn-toggle-stickers');
  const chatUnreadBadgeEl = document.getElementById('chat-unread-badge');
  const chatLiveToastEl = document.getElementById('chat-live-toast');

  // F2 工作模式右側隱蔽 Live Share 聊天頻道元件
  const ideWorkspaceEl = document.getElementById('ide-workspace');
  const ideChatSidebarEl = document.getElementById('ide-chat-sidebar');
  const ideChatRoomEl = document.getElementById('ide-chat-room');
  const ideChatMessagesEl = document.getElementById('ide-chat-messages');
  const ideChatEmoteTrayEl = document.getElementById('ide-chat-emote-tray');
  const ideChatEmoteTabsEl = document.getElementById('ide-chat-emote-tabs');
  const ideChatEmoteGridEl = document.getElementById('ide-chat-emote-grid');
  const ideChatInputEl = document.getElementById('ide-chat-input');
  const btnIdeChatSendEl = document.getElementById('btn-ide-chat-send');
  const btnIdeToggleChatEl = document.getElementById('btn-ide-toggle-chat');
  const btnIdeStickerModeEl = document.getElementById('btn-ide-sticker-mode');
  const btnIdeToggleEmotesEl = document.getElementById('btn-ide-toggle-emotes');

  const chatState = {
    open: false,
    stickerTrayOpen: false,
    activeTab: 'miku',
    unread: 0
  };
  const seenChatIds = new Set();
  const chatHistoryCache = [];

  // F2 隱蔽聊天狀態：預設「純文字模式」（不顯示任何貼圖圖片），可隨時一鍵切換
  let ideChatOpen = true;
  let ideChatEmotesOpen = false;
  let ideChatActiveTab = 'quick';
  let ideChatUnread = 0;
  let ideChatShowStickerImgs = (() => {
    try { return localStorage.getItem('bpc_ide_chat_img_mode') === '1'; } catch { return false; }
  })();

  function updateIdeChatToggleLabel() {
    if (!btnIdeToggleChatEl) return;
    btnIdeToggleChatEl.classList.toggle('active', ideChatOpen);
    btnIdeToggleChatEl.textContent = ideChatUnread > 0 && !ideChatOpen
      ? `💬 Channel (+${ideChatUnread > 99 ? '99' : ideChatUnread})`
      : '💬 Channel';
  }

  function updateIdeStickerModeLabel() {
    if (!btnIdeStickerModeEl) return;
    btnIdeStickerModeEl.classList.toggle('is-img', ideChatShowStickerImgs);
    btnIdeStickerModeEl.textContent = ideChatShowStickerImgs
      ? 'Stickers: Mini-Img'
      : 'Stickers: Text-Only';
  }

  function renderIdeChatEmoteTabs() {
    if (!ideChatEmoteTabsEl) return;
    const tabs = [
      { id: 'quick', label: 'Quick' },
      { id: 'miku', label: 'Miku' },
      { id: 'yumeko', label: 'Yumeko' },
      { id: 'remilia', label: 'Remilia' }
    ];
    ideChatEmoteTabsEl.innerHTML = '';
    for (const tab of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ide-emote-tab ${ideChatActiveTab === tab.id ? 'active' : ''}`;
      btn.textContent = tab.label;
      btn.addEventListener('click', () => {
        ideChatActiveTab = tab.id;
        renderIdeChatEmoteTabs();
        renderIdeChatEmoteGrid();
      });
      ideChatEmoteTabsEl.appendChild(btn);
    }
  }

  function renderIdeChatEmoteGrid() {
    if (!ideChatEmoteGridEl) return;
    ideChatEmoteGridEl.innerHTML = '';

    if (ideChatActiveTab === 'quick') {
      for (const q of QUICK_EMOTES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ide-emote-btn text-only';
        btn.textContent = q.text;
        btn.addEventListener('click', () => {
          sendMsg({ type: 'chat_send', text: q.text });
          ideChatEmotesOpen = false;
          if (ideChatEmoteTrayEl) ideChatEmoteTrayEl.classList.add('hidden');
          if (btnIdeToggleEmotesEl) btnIdeToggleEmotesEl.classList.remove('active');
        });
        ideChatEmoteGridEl.appendChild(btn);
      }
      return;
    }

    const list = CHAT_STICKERS.filter((st) => st.charId === ideChatActiveTab);
    for (const st of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ide-emote-btn ${ideChatShowStickerImgs ? 'with-img' : 'text-only'}`;
      btn.title = ideChatShowStickerImgs
        ? `Send sticker: ${st.name}`
        : `Send sticker (text-only stealth view): ${st.name}`;
      if (ideChatShowStickerImgs) {
        btn.innerHTML = `
          <img class="ide-emote-thumb" src="${st.src}" alt="${escapeHtml(st.caption)}" decoding="async" referrerpolicy="no-referrer" />
          <span>${escapeHtml(st.caption)}</span>
        `;
        attachSafeImgFallback(btn.querySelector('img'), getGuideFallbackSvg(st.charId));
      } else {
        btn.textContent = `[${st.caption}]`;
      }
      btn.addEventListener('click', () => {
        sendMsg({ type: 'chat_send', stickerId: st.id });
        ideChatEmotesOpen = false;
        if (ideChatEmoteTrayEl) ideChatEmoteTrayEl.classList.add('hidden');
        if (btnIdeToggleEmotesEl) btnIdeToggleEmotesEl.classList.remove('active');
      });
      ideChatEmoteGridEl.appendChild(btn);
    }
  }

  function renderIdeChatMessages() {
    if (!ideChatMessagesEl) return;
    if (chatHistoryCache.length === 0) {
      ideChatMessagesEl.innerHTML = '<div class="ide-chat-line muted">[INFO] Team channel connected. Type below or click [+] for macros/emotes.</div>';
      return;
    }

    ideChatMessagesEl.innerHTML = '';
    for (const chatMsg of chatHistoryCache) {
      const line = document.createElement('div');
      const ts = formatChatTime(chatMsg.ts);

      if (chatMsg.system) {
        line.className = 'ide-chat-line sys';
        line.innerHTML = `<span class="ide-chat-ts">[${escapeHtml(ts)}]</span> <span class="ide-chat-sys-tag">[SYS]</span> ${escapeHtml(chatMsg.text || '')}`;
      } else {
        const isMe = chatMsg.playerId === myPlayerId;
        line.className = `ide-chat-line ${isMe ? 'is-me' : ''}`;
        const sender = escapeHtml(chatMsg.senderName || 'Dev');
        const sticker = chatMsg.stickerId ? CHAT_STICKER_MAP[chatMsg.stickerId] : null;
        let contentHtml = '';

        if (sticker) {
          if (ideChatShowStickerImgs) {
            contentHtml += `
              <span class="ide-chat-sticker-inline">
                <img class="ide-chat-sticker-thumb" src="${sticker.src}" alt="${escapeHtml(sticker.caption)}" decoding="async" referrerpolicy="no-referrer" />
                <span class="ide-chat-emote-tag">[${escapeHtml(sticker.badge)}: ${escapeHtml(sticker.caption)}]</span>
              </span>
            `;
          } else {
            contentHtml += `<span class="ide-chat-emote-tag">[Emote: ${escapeHtml(sticker.badge)} / ${escapeHtml(sticker.caption)}]</span>`;
          }
        }
        if (chatMsg.text) {
          contentHtml += `${sticker ? ' ' : ''}<span class="ide-chat-text">${escapeHtml(chatMsg.text)}</span>`;
        }

        line.innerHTML = `<span class="ide-chat-ts">[${escapeHtml(ts)}]</span> <span class="ide-chat-user ${isMe ? 'me' : ''}">&lt;${sender}&gt;</span> ${contentHtml}`;
        if (sticker && ideChatShowStickerImgs) {
          const img = line.querySelector('img');
          if (img) attachSafeImgFallback(img, getGuideFallbackSvg(sticker.charId));
        }
      }
      ideChatMessagesEl.appendChild(line);
    }
    ideChatMessagesEl.scrollTop = ideChatMessagesEl.scrollHeight;
  }

  function sendIdeChatInput() {
    if (!ideChatInputEl) return;
    const text = ideChatInputEl.value.trim();
    if (!text) return;
    sendMsg({ type: 'chat_send', text });
    ideChatInputEl.value = '';
  }

  function formatChatTime(ts) {
    try {
      const d = new Date(ts || Date.now());
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    } catch {
      return '';
    }
  }

  function updateChatUnreadUI() {
    if (!chatUnreadBadgeEl || !btnToggleChat) return;
    if (chatState.unread > 0) {
      chatUnreadBadgeEl.textContent = chatState.unread > 99 ? '99+' : String(chatState.unread);
      chatUnreadBadgeEl.classList.remove('hidden');
      btnToggleChat.classList.add('has-unread');
    } else {
      chatUnreadBadgeEl.textContent = '0';
      chatUnreadBadgeEl.classList.add('hidden');
      btnToggleChat.classList.remove('has-unread');
    }
  }

  function setChatOpen(nextOpen) {
    chatState.open = Boolean(nextOpen);
    if (chatPanelEl) chatPanelEl.classList.toggle('hidden', !chatState.open);
    if (btnToggleChat) btnToggleChat.setAttribute('aria-expanded', chatState.open ? 'true' : 'false');
    if (chatState.open) {
      chatState.unread = 0;
      updateChatUnreadUI();
      if (chatLiveToastEl) chatLiveToastEl.innerHTML = '';
      if (chatMessagesEl) chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
    } else {
      setStickerTrayOpen(false);
    }
  }

  function setStickerTrayOpen(nextOpen) {
    chatState.stickerTrayOpen = Boolean(nextOpen);
    if (chatStickerTrayEl) chatStickerTrayEl.classList.toggle('hidden', !chatState.stickerTrayOpen);
    if (btnToggleStickers) btnToggleStickers.classList.toggle('active', chatState.stickerTrayOpen);
    if (chatState.stickerTrayOpen && chatMessagesEl) {
      requestAnimationFrame(() => {
        chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
      });
    }
  }

  function renderChatStickerTabs() {
    if (!chatStickerTabsEl) return;
    chatStickerTabsEl.innerHTML = '';
    for (const tab of CHAT_STICKER_TABS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `chat-sticker-tab ${chatState.activeTab === tab.id ? 'active' : ''}`;
      btn.dataset.stickerTab = tab.id;
      btn.style.setProperty('--tab-accent', tab.accent);
      btn.textContent = `${tab.icon} ${tab.label}`;
      btn.addEventListener('click', () => {
        chatState.activeTab = tab.id;
        for (const el of chatStickerTabsEl.querySelectorAll('.chat-sticker-tab')) {
          el.classList.toggle('active', el.dataset.stickerTab === tab.id);
        }
        renderChatStickerGrid();
      });
      chatStickerTabsEl.appendChild(btn);
    }
  }

  function renderChatStickerGrid() {
    if (!chatStickerGridEl) return;
    chatStickerGridEl.innerHTML = '';
    if (chatState.activeTab === 'quick') {
      chatStickerGridEl.classList.add('is-quick');
      for (const q of QUICK_EMOTES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quick-emote-btn';
        btn.textContent = q.text;
        btn.addEventListener('click', () => {
          sendMsg({ type: 'chat_send', text: q.text });
          setStickerTrayOpen(false);
        });
        chatStickerGridEl.appendChild(btn);
      }
      return;
    }

    chatStickerGridEl.classList.remove('is-quick');
    const list = CHAT_STICKERS.filter((st) => st.charId === chatState.activeTab);
    for (const st of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sticker-pick-btn';
      btn.dataset.stickerId = st.id;
      btn.title = `發送貼圖：${st.name}`;
      btn.style.setProperty('--sticker-accent', st.accent);
      btn.innerHTML = `
        <img src="${st.src}" alt="${escapeHtml(st.name)}" decoding="async" referrerpolicy="no-referrer" />
        <span class="sticker-pick-caption">${escapeHtml(st.caption)}</span>
      `;
      attachSafeImgFallback(btn.querySelector('img'), getGuideFallbackSvg(st.charId));
      btn.addEventListener('click', () => {
        ensureAudioCtx();
        sendMsg({ type: 'chat_send', stickerId: st.id });
        setStickerTrayOpen(false);
      });
      chatStickerGridEl.appendChild(btn);
    }
  }

  function spawnChatLiveToast(chatMsg) {
    if (!chatLiveToastEl || chatState.open || chatMsg.system) return;
    const sticker = chatMsg.stickerId ? CHAT_STICKER_MAP[chatMsg.stickerId] : null;
    const item = document.createElement('div');
    item.className = 'chat-toast-item';
    if (sticker) item.style.setProperty('--sticker-accent', sticker.accent);

    if (sticker) {
      item.innerHTML = `
        <img class="chat-toast-sticker" src="${sticker.src}" alt="${escapeHtml(sticker.name)}" referrerpolicy="no-referrer" />
        <div class="chat-toast-body">
          <div class="chat-toast-sender">${escapeHtml(chatMsg.classIcon || '💬')} ${escapeHtml(chatMsg.senderName || '隊友')}</div>
          <div class="chat-toast-text">${escapeHtml(chatMsg.text || sticker.caption)}</div>
        </div>
      `;
      attachSafeImgFallback(item.querySelector('img'), getGuideFallbackSvg(sticker.charId));
    } else {
      item.innerHTML = `
        <div class="chat-toast-body">
          <div class="chat-toast-sender">${escapeHtml(chatMsg.classIcon || '💬')} ${escapeHtml(chatMsg.senderName || '隊友')}</div>
          <div class="chat-toast-text">${escapeHtml(chatMsg.text || '')}</div>
        </div>
      `;
    }

    item.addEventListener('click', () => setChatOpen(true));
    chatLiveToastEl.appendChild(item);

    // 最多同時顯示 3 則浮動彈幕提醒，避免畫面擁擠
    while (chatLiveToastEl.children.length > 3) {
      chatLiveToastEl.removeChild(chatLiveToastEl.firstChild);
    }

    setTimeout(() => {
      item.classList.add('fade-out');
      setTimeout(() => item.remove(), 300);
    }, 4200);
  }

  function appendChatMessage(chatMsg, options = {}) {
    if (!chatMessagesEl || !chatMsg || !chatMsg.id) return;
    if (seenChatIds.has(chatMsg.id)) return;
    seenChatIds.add(chatMsg.id);

    const emptyHint = chatMessagesEl.querySelector('.chat-empty-hint');
    if (emptyHint) emptyHint.remove();

    if (chatMsg.system) {
      const sysEl = document.createElement('div');
      sysEl.className = 'chat-msg-sys';
      sysEl.textContent = `${chatMsg.text} · ${formatChatTime(chatMsg.ts)}`;
      chatMessagesEl.appendChild(sysEl);
    } else {
      const isMe = chatMsg.playerId === myPlayerId;
      const row = document.createElement('div');
      row.className = `chat-msg-row ${isMe ? 'is-me' : ''}`;
      row.dataset.chatId = chatMsg.id;

      const meta = document.createElement('div');
      meta.className = 'chat-msg-meta';
      const senderColor = chatMsg.classColor || '#cbd5e1';
      meta.innerHTML = `
        <span class="chat-msg-sender" style="color:${senderColor}">${escapeHtml(chatMsg.classIcon || '💬')} ${escapeHtml(chatMsg.senderName || '隊友')}${isMe ? ' (你)' : ''}</span>
        <span class="chat-msg-time">${formatChatTime(chatMsg.ts)}</span>
      `;
      row.appendChild(meta);

      const sticker = chatMsg.stickerId ? CHAT_STICKER_MAP[chatMsg.stickerId] : null;
      if (sticker) {
        const card = document.createElement('div');
        card.className = 'chat-sticker-card';
        card.style.setProperty('--sticker-accent', sticker.accent);
        card.innerHTML = `
          <span class="chat-sticker-badge">${escapeHtml(sticker.badge)}</span>
          <img class="chat-sticker-img" src="${sticker.src}" alt="${escapeHtml(sticker.name)}" decoding="async" referrerpolicy="no-referrer" />
          <span class="chat-sticker-caption">${escapeHtml(sticker.caption)}</span>
        `;
        attachSafeImgFallback(card.querySelector('img'), getGuideFallbackSvg(sticker.charId));
        row.appendChild(card);
      }

      if (chatMsg.text) {
        const bubble = document.createElement('div');
        bubble.className = 'chat-bubble';
        bubble.textContent = chatMsg.text;
        row.appendChild(bubble);
      }

      chatMessagesEl.appendChild(row);
    }

    chatHistoryCache.push(chatMsg);
    while (chatHistoryCache.length > 80) chatHistoryCache.shift();

    if (!options.isHistory && !chatMsg.system) {
      const isMe = chatMsg.playerId === myPlayerId;
      if (workModeOpen) {
        if (!ideChatOpen && !isMe) {
          ideChatUnread += 1;
          updateIdeChatToggleLabel();
        }
        renderIdeChatMessages();
      } else if (!chatState.open && !isMe) {
        chatState.unread += 1;
        updateChatUnreadUI();
        spawnChatLiveToast(chatMsg);
        playSfx('chat_ping');
      }
    } else if (workModeOpen) {
      renderIdeChatMessages();
    }

    // 控制 DOM 節點上限維持輕量
    while (chatMessagesEl.children.length > 80) {
      chatMessagesEl.removeChild(chatMessagesEl.firstChild);
    }
    chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  }

  function initRoomChatSession(roomCode, history) {
    seenChatIds.clear();
    chatHistoryCache.length = 0;
    chatState.unread = 0;
    ideChatUnread = 0;
    updateChatUnreadUI();
    updateIdeChatToggleLabel();
    if (chatRoomTagEl) chatRoomTagEl.textContent = roomCode || 'TEST01';
    if (ideChatRoomEl) ideChatRoomEl.textContent = `#${roomCode || 'TEST01'}`;
    if (chatDockEl) chatDockEl.classList.remove('hidden');
    if (chatLiveToastEl) chatLiveToastEl.innerHTML = '';
    if (chatMessagesEl) {
      chatMessagesEl.innerHTML = '<div class="chat-empty-hint">房間即時聊天室已連線！點左下角「😊 貼圖」即可發送初音・夢子・蕾米專屬表情貼圖與戰鬥快捷語。</div>';
    }
    for (const item of history || []) {
      appendChatMessage(item, { isHistory: true });
    }
    renderIdeChatMessages();
  }

  function sendChatTextInput() {
    if (!chatInputEl) return;
    const text = chatInputEl.value.trim();
    if (!text) return;
    sendMsg({ type: 'chat_send', text });
    chatInputEl.value = '';
  }

  // 預載所有初音／夢子／蕾米貼圖，確保切換分頁零閃爍秒開
  for (const st of CHAT_STICKERS) {
    getManagedImage(st.src, getGuideFallbackSvg(st.charId));
  }
  renderChatStickerTabs();
  renderChatStickerGrid();

  if (btnToggleChat) {
    btnToggleChat.addEventListener('click', () => setChatOpen(!chatState.open));
  }
  if (btnCloseChat) {
    btnCloseChat.addEventListener('click', () => setChatOpen(false));
  }
  if (btnToggleStickers) {
    btnToggleStickers.addEventListener('click', () => {
      setStickerTrayOpen(!chatState.stickerTrayOpen);
    });
  }
  if (btnChatSend) {
    btnChatSend.addEventListener('click', sendChatTextInput);
  }
  if (chatInputEl) {
    chatInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        sendChatTextInput();
      }
    });
  }

  // F2 隱蔽聊天頻道事件綁定
  updateIdeChatToggleLabel();
  updateIdeStickerModeLabel();
  renderIdeChatEmoteTabs();
  renderIdeChatEmoteGrid();

  if (btnIdeToggleChatEl) {
    btnIdeToggleChatEl.addEventListener('click', () => {
      ideChatOpen = !ideChatOpen;
      if (ideWorkspaceEl) ideWorkspaceEl.classList.toggle('chat-collapsed', !ideChatOpen);
      if (ideChatSidebarEl) ideChatSidebarEl.classList.toggle('hidden', !ideChatOpen);
      if (ideChatOpen) {
        ideChatUnread = 0;
        renderIdeChatMessages();
      }
      updateIdeChatToggleLabel();
    });
  }
  if (btnIdeStickerModeEl) {
    btnIdeStickerModeEl.addEventListener('click', () => {
      ideChatShowStickerImgs = !ideChatShowStickerImgs;
      try { localStorage.setItem('bpc_ide_chat_img_mode', ideChatShowStickerImgs ? '1' : '0'); } catch {}
      updateIdeStickerModeLabel();
      renderIdeChatMessages();
      renderIdeChatEmoteGrid();
    });
  }
  if (btnIdeToggleEmotesEl) {
    btnIdeToggleEmotesEl.addEventListener('click', () => {
      ideChatEmotesOpen = !ideChatEmotesOpen;
      if (ideChatEmoteTrayEl) ideChatEmoteTrayEl.classList.toggle('hidden', !ideChatEmotesOpen);
      btnIdeToggleEmotesEl.classList.toggle('active', ideChatEmotesOpen);
      if (ideChatEmotesOpen) {
        renderIdeChatEmoteTabs();
        renderIdeChatEmoteGrid();
      }
    });
  }
  if (btnIdeChatSendEl) {
    btnIdeChatSendEl.addEventListener('click', sendIdeChatInput);
  }
  if (ideChatInputEl) {
    ideChatInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        sendIdeChatInput();
      }
    });
  }

  window.addEventListener('keydown', (e) => {
    const activeTag = document.activeElement ? document.activeElement.tagName : '';
    const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

    // F2 一鍵瞬切工作偽裝模式（即使正在輸入或開啟彈窗都能瞬間切換保平安）
    if (e.key === 'F2' || (!isTyping && e.shiftKey && (e.key === 'W' || e.key === 'w'))) {
      e.preventDefault();
      setWorkModeOpen(!workModeOpen);
      return;
    }
    if (e.key === 'Escape' && changelogModalEl && !changelogModalEl.classList.contains('hidden')) {
      e.preventDefault();
      closeChangelogModal();
      return;
    }
    if (e.key === 'Escape' && classPickerModalEl && !classPickerModalEl.classList.contains('hidden')) {
      e.preventDefault();
      closeClassPickerModal();
      return;
    }
    if (e.key === 'Escape' && chaosRouletteOverlayEl && !chaosRouletteOverlayEl.classList.contains('hidden')) {
      e.preventDefault();
      closeChaosRoulette();
      return;
    }
    if (e.key === 'Escape' && compendiumState.open) {
      e.preventDefault();
      closeCompendium();
      return;
    }
    if (e.key === 'Escape' && combatLogOpen) {
      e.preventDefault();
      setCombatLogOpen(false);
      return;
    }
    if (e.key === 'Escape' && chatState.stickerTrayOpen) {
      e.preventDefault();
      setStickerTrayOpen(false);
      return;
    }
    if (e.key === 'Escape' && chatState.open) {
      e.preventDefault();
      setChatOpen(false);
      return;
    }
    if (isTyping) return;

    if (drag && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      drag.rotation = (drag.rotation + 1) % 4;
    } else if (!drag && (e.key === 'l' || e.key === 'L') && hoveredBoardItemId && gameState && gameState.status === 'playing') {
      const hv = gameState.boardItems.find((b) => b.id === hoveredBoardItemId);
      if (hv && hv.ownerId === myPlayerId) {
        e.preventDefault();
        ensureAudioCtx();
        playSfx('lock_click');
        sendMsg({ type: 'toggle_item_lock', itemId: hv.id });
      }
    } else if (
      e.code === 'Space' &&
      !compendiumState.open &&
      gameState &&
      gameState.status === 'playing'
    ) {
      e.preventDefault();
      sendMsg({ type: 'toggle_pause' });
    }
  });
  window.addEventListener('contextmenu', (e) => {
    if (drag) {
      e.preventDefault();
      drag.rotation = (drag.rotation + 1) % 4;
      return;
    }
    if (e.target === canvas && gameState && gameState.status === 'playing') {
      const pos = getCanvasGridPos(e.clientX, e.clientY);
      if (pos.inside) {
        const it = findBoardItemAt(pos.gx, pos.gy);
        if (it) {
          e.preventDefault();
          ensureAudioCtx();
          playSfx('lock_click');
          sendMsg({ type: 'toggle_item_lock', itemId: it.id });
        }
      }
    }
  });

  btnJoin.addEventListener('click', connectAndJoin);
  inputRoom.addEventListener('keydown', (e) => { if (e.key === 'Enter') connectAndJoin(); });
  inputName.addEventListener('keydown', (e) => { if (e.key === 'Enter') connectAndJoin(); });
  btnStartGame.addEventListener('click', () => sendMsg({ type: 'start_game' }));
  btnNextStage.addEventListener('click', () => sendMsg({ type: 'next_stage' }));
  btnPause.addEventListener('click', () => sendMsg({ type: 'toggle_pause' }));
  if (btnMute) {
    btnMute.addEventListener('click', () => {
      audioLimiter.setMuted(!audioLimiter.muted);
      btnMute.classList.toggle('muted', audioLimiter.muted);
      btnMute.textContent = audioLimiter.muted ? '🔇 靜音' : '🔊 音效';
    });
  }
  if (btnShopUpgrade) {
    btnShopUpgrade.addEventListener('click', () => {
      ensureAudioCtx();
      sendMsg({ type: 'upgrade_shop' });
    });
  }
  if (btnHpUpgrade) {
    btnHpUpgrade.addEventListener('click', () => {
      ensureAudioCtx();
      sendMsg({ type: 'hp_upgrade' });
    });
  }
  if (btnGoldUpgrade) {
    btnGoldUpgrade.addEventListener('click', () => {
      ensureAudioCtx();
      sendMsg({ type: 'gold_upgrade' });
    });
  }
  btnRefresh.addEventListener('click', () => sendMsg({ type: 'refresh_shop' }));
  btnRestart.addEventListener('click', () => sendMsg({ type: 'restart' }));
  // 僅自己安全離開房間，絕不重開或中斷隊友正在進行的戰局
  btnBackLobby.addEventListener('click', () => sendMsg({ type: 'leave_room' }));

  if (btnChaosRoulette) {
    btnChaosRoulette.addEventListener('click', () => {
      ensureAudioCtx();
      sendMsg({ type: 'chaos_roulette' });
    });
  }
  if (btnAutoRoulette) {
    btnAutoRoulette.addEventListener('click', () => {
      ensureAudioCtx();
      sendMsg({ type: 'toggle_auto_roulette' });
    });
  }
  if (btnAutoNext) {
    btnAutoNext.addEventListener('click', () => {
      ensureAudioCtx();
      sendMsg({ type: 'toggle_auto_next' });
    });
  }
  if (btnAutoArrange) {
    btnAutoArrange.addEventListener('click', () => {
      ensureAudioCtx();
      sendMsg({ type: 'auto_arrange_board' });
    });
  }
  if (btnSavePreset) {
    btnSavePreset.addEventListener('click', () => {
      ensureAudioCtx();
      sendMsg({ type: 'save_board_preset', slot: (gameState && gameState.activePresetSlot) || 1 });
    });
  }
  for (const btn of boardPresetBtns) {
    btn.addEventListener('click', () => {
      ensureAudioCtx();
      const slot = Number(btn.dataset.boardPreset || 1);
      sendMsg({ type: 'switch_board_preset', slot });
    });
  }
  if (btnCloseRoulette) btnCloseRoulette.addEventListener('click', closeChaosRoulette);

  // === Canvas 60fps 渲染 ===
  let lastFrame = performance.now();
  function renderFrame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;

    if (bossShakeTimer > 0) bossShakeTimer = Math.max(0, bossShakeTimer - dt);
    if (bossHitFlash > 0) bossHitFlash = Math.max(0, bossHitFlash - dt);
    for (const [id, t] of itemTriggerAnim.entries()) {
      if (t - dt <= 0) itemTriggerAnim.delete(id);
      else itemTriggerAnim.set(id, t - dt);
    }
    for (const [id, t] of itemPantingAnim.entries()) {
      if (t - dt <= 0) itemPantingAnim.delete(id);
      else itemPantingAnim.set(id, t - dt);
    }
    for (const [id, t] of itemPlaceAnim.entries()) {
      if (t - dt <= 0) itemPlaceAnim.delete(id);
      else itemPlaceAnim.set(id, t - dt);
    }

    updateScreenEffects(dt);
    renderFxOverlay(dt);

    if (gameState && gameState.status !== 'lobby') {
      const portraitMinMs = 1000 / Math.max(4, vfxProfile.bossPortraitFps || 24);
      if (now - lastBossPortraitDraw >= portraitMinMs || bossHitFlash > 0) {
        lastBossPortraitDraw = now;
        drawBossPortrait(bossPortraitCtx, gameState.boss.baseStage || gameState.boss.stage || 1, 84, 84, {
          time: now,
          charging: Boolean(gameState.boss.charging),
          stunned: gameState.boss.stunTimer > 0,
          isEndless: Boolean(gameState.boss.isEndless),
          hitFlash: bossHitFlash,
          vfxLevel
        });
      }
      drawBoard(dt, now);
    }
    requestAnimationFrame(renderFrame);
  }

  function drawBoard(dt, now) {
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (bossShakeTimer > 0 && vfxProfile.enableShake) {
      const mag = bossShakeTimer * 14;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 使用離屏快取單次 drawImage 繪製 14×10 靜態棋盤底格（取代每幀 280 次繪製指令）
    rebuildGridBgCache();
    if (gridBgCanvas) {
      ctx.drawImage(gridBgCanvas, 0, 0);
    }

    const itemById = new Map();
    const itemCenters = new Map();
    for (const it of gameState.boardItems) {
      itemById.set(it.id, it);
      const center = getItemCenterPx(it);
      itemCenters.set(it.id, center);
      const isDragged = drag && drag.source === 'board' && drag.itemId === it.id;
      drawBoardItem(it, isDragged ? 0.3 : 1.0, now, center);
    }

    if (hoveredBoardItemId && !drag) {
      const hv = itemById.get(hoveredBoardItemId);
      if (hv) drawStars(hv.x, hv.y, getRotatedGeometry(hv.key, hv.rotation).stars, '#facc15');
    }

    // 鄰近星號連線（移除 shadowBlur，改用高效輕量雙層線條）
    const links = gameState.links || [];
    if (links.length > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const link of links) {
        const p1 = itemCenters.get(link.fromId);
        const p2 = itemCenters.get(link.toId);
        if (!p1 || !p2) continue;
        const col = link.kind === 'stamina' ? '#34d399' : link.kind === 'haste' ? '#38bdf8' : '#facc15';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.24;
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.fillText('★', (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5);
      }
      ctx.restore();
    }

    if (drag) {
      const pos = getCanvasGridPos(mouseClientX, mouseClientY);
      if (pos.inside) {
        const ignoreId = drag.source === 'board' ? drag.itemId : null;
        const valid = canPlaceClient(drag.key, pos.gx, pos.gy, drag.rotation, ignoreId);
        const { cells, stars } = getRotatedGeometry(drag.key, drag.rotation);
        drawStars(pos.gx, pos.gy, stars, valid ? '#fde047' : '#fca5a5');

        let sx = 0, sy = 0;
        const previewCellSet = new Set();
        const previewStarSet = new Set();
        for (const c of cells) {
          const tx = pos.gx + c.x;
          const ty = pos.gy + c.y;
          previewCellSet.add(`${tx},${ty}`);
          sx += (tx + 0.5) * CELL_SIZE;
          sy += (ty + 0.5) * CELL_SIZE;
          ctx.fillStyle = valid ? 'rgba(34, 197, 94, 0.45)' : 'rgba(239, 68, 68, 0.5)';
          ctx.fillRect(tx * CELL_SIZE + 2, ty * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4);
          ctx.strokeStyle = valid ? '#4ade80' : '#f87171';
          ctx.lineWidth = 2;
          ctx.strokeRect(tx * CELL_SIZE + 2, ty * CELL_SIZE + 2, CELL_SIZE - 4, CELL_SIZE - 4);
        }
        for (const s of stars) previewStarSet.add(`${pos.gx + s.x},${pos.gy + s.y}`);

        const pcx = sx / cells.length;
        const pcy = sy / cells.length;

        // 拖曳即時星號連結預覽：高亮受影響的裝備並繪製金色虛線
        if (valid) {
          let previewLinks = 0;
          ctx.save();
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.4;
          for (const it of gameState.boardItems) {
            if (it.id === ignoreId) continue;
            const g = getRotatedGeometry(it.key, it.rotation);
            let linked = false;
            for (const c of g.cells) {
              if (previewStarSet.has(`${it.x + c.x},${it.y + c.y}`)) { linked = true; break; }
            }
            if (!linked) {
              for (const s of g.stars) {
                if (previewCellSet.has(`${it.x + s.x},${it.y + s.y}`)) { linked = true; break; }
              }
            }
            if (linked) {
              previewLinks += 1;
              const targetCenter = itemCenters.get(it.id);
              if (targetCenter) {
                ctx.beginPath();
                ctx.moveTo(pcx, pcy);
                ctx.lineTo(targetCenter.x, targetCenter.y);
                ctx.stroke();
              }
            }
          }
          ctx.setLineDash([]);
          if (previewLinks > 0) {
            const lbl = `✨ 連結 ${previewLinks} 件`;
            ctx.font = 'bold 11px Microsoft JhengHei, sans-serif';
            const tw = ctx.measureText(lbl).width + 12;
            const bx = Math.max(4, Math.min(canvas.width - tw - 4, pcx - tw / 2));
            const by = Math.max(4, pcy - 34);
            ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(bx, by, tw, 18, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fef08a';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(lbl, bx + tw / 2, by + 9.5);
          }
          ctx.restore();
        }

        drawItemGraphic(ctx, ITEM_DEFS[drag.key], pcx, pcy, 0.95, 0);
      }
    }

    // 渲染高回饋【團隊連攜】衝擊波、粒子束與向 Boss 湧升的能量光柱
    for (let i = coopVfxList.length - 1; i >= 0; i--) {
      const fx = coopVfxList[i];
      fx.life -= dt;
      if (fx.life <= 0) {
        coopVfxList.splice(i, 1);
        continue;
      }
      const p = 1 - fx.life / fx.maxLife;
      const fade = Math.max(0, 1 - p * p);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 外圈與內圈雙層衝擊波（零 shadowBlur 高速繪製）
      const r1 = 18 + p * 175;
      const r2 = 10 + p * 115;
      ctx.strokeStyle = fx.palette.primary;
      ctx.lineWidth = 4.5 * fade;
      ctx.globalAlpha = fade * 0.85;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, r1, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = fx.palette.secondary;
      ctx.lineWidth = 3 * fade;
      ctx.globalAlpha = fade * 0.9;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, r2, 0, Math.PI * 2);
      ctx.stroke();

      // 向頂端 Boss 衝擊的雙螺旋能量光束
      const beamGrad = ctx.createLinearGradient(fx.x, fx.y, canvas.width * 0.5, 0);
      beamGrad.addColorStop(0, fx.palette.primary);
      beamGrad.addColorStop(0.5, fx.palette.secondary);
      beamGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = beamGrad;
      ctx.lineWidth = 9 * fade;
      ctx.globalAlpha = fade * 0.7;
      ctx.beginPath();
      ctx.moveTo(fx.x, fx.y);
      ctx.quadraticCurveTo(
        fx.x + Math.sin(p * Math.PI * 4) * 34,
        fx.y * 0.5,
        canvas.width * 0.5,
        0
      );
      ctx.stroke();

      // 爆散粒子
      for (const pt of fx.particles) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.96;
        pt.vy *= 0.96;
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = fade;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * fade, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 渲染武器揮砍軌跡與衝向 Boss 的發光打擊流光（零 shadowBlur 高速繪製）
    for (let i = slashVfxList.length - 1; i >= 0; i--) {
      const sv = slashVfxList[i];
      sv.life -= dt;
      if (sv.life <= 0) {
        slashVfxList.splice(i, 1);
        continue;
      }
      const p = 1 - sv.life / sv.maxLife;
      const fade = Math.max(0, 1 - p);
      ctx.save();

      // 局部彎月斬擊弧線
      ctx.save();
      ctx.translate(sv.x, sv.y);
      ctx.rotate(sv.angle + p * 0.45);
      ctx.strokeStyle = sv.color;
      ctx.lineWidth = (sv.isCrit ? 5.2 : 3.4) * fade;
      ctx.globalAlpha = fade * 0.88;
      ctx.beginPath();
      ctx.arc(0, 0, 20 + p * 18, -1.05, 0.95);
      ctx.stroke();
      ctx.restore();

      // 飛向 Boss 的能量斬光流星
      const headT = Math.min(1, p * 1.45);
      const tailT = Math.max(0, headT - 0.34);
      const hx = sv.x + (sv.targetX - sv.x) * headT;
      const hy = sv.y + (sv.targetY - sv.y) * headT;
      const tx = sv.x + (sv.targetX - sv.x) * tailT;
      const ty = sv.y + (sv.targetY - sv.y) * tailT;
      const g = ctx.createLinearGradient(tx, ty, hx, hy);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, sv.color);
      ctx.strokeStyle = g;
      ctx.lineWidth = (sv.isCrit ? 4.2 : 2.6) * fade;
      ctx.globalAlpha = fade * 0.85;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(hx, hy);
      ctx.stroke();

      if (sv.isLeek && p < 0.75) {
        ctx.fillStyle = '#99f6e4';
        ctx.globalAlpha = fade;
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText('♪', hx + 6, hy);
        ctx.fillStyle = '#bef264';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('♫', tx - 4, ty + 4);
      } else if (sv.isCard && p < 0.78) {
        ctx.fillStyle = '#fb7185';
        ctx.globalAlpha = fade;
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('♦', hx + 5, hy - 2);
        ctx.fillStyle = '#fde047';
        ctx.fillText('♥', tx - 3, ty + 3);
      } else if (sv.isGungnir && p < 0.85) {
        // 蕾米紅魔神槍・岡格尼爾緋紅貫穿能量矛頭
        const ang = Math.atan2(sv.targetY - sv.y, sv.targetX - sv.x);
        ctx.save();
        ctx.translate(hx, hy);
        ctx.rotate(ang);
        ctx.fillStyle = '#f43f5e';
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = fade;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-7, -5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-7, 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.life -= dt;
      ft.y -= 30 * dt;
      if (ft.life <= 0) { floatingTexts.splice(i, 1); continue; }
      const sc = ft.scale || 1.0;
      const fontPx = Math.round(14 * sc);
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.font = `900 ${fontPx}px Segoe UI, sans-serif`;
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = sc > 1.1 ? 3.6 : 2.8;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();
  }

  function drawStars(ox, oy, stars, color) {
    ctx.save();
    for (const s of stars) {
      const tx = ox + s.x;
      const ty = oy + s.y;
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

  function drawBoardItem(item, alpha, now = 0, precomputedCenter = null) {
    const def = ITEM_DEFS[item.key];
    if (!def) return;
    const rDef = RARITY_DEFS[def.rarity] || RARITY_DEFS.common;
    const { cells } = getRotatedGeometry(item.key, item.rotation);
    const anim = vfxProfile.enableTriggerAnim ? (itemTriggerAnim.get(item.id) || 0) : 0;
    const pantAnim = itemPantingAnim.get(item.id) || 0;
    const placeAnim = vfxProfile.enablePlacementJuice ? (itemPlaceAnim.get(item.id) || 0) : 0;
    const swingProgress = anim > 0 ? 1 - anim / 0.35 : 0;
    const center = precomputedCenter || getItemCenterPx(item);

    ctx.save();
    ctx.globalAlpha = alpha;

    if (placeAnim > 0) {
      const pop = 1 + Math.sin((placeAnim / 0.28) * Math.PI) * 0.14;
      ctx.translate(center.x, center.y);
      ctx.scale(pop, pop);
      ctx.translate(-center.x, -center.y);
    }

    if (anim > 0) {
      const progress = anim / 0.35;
      const shakeX = Math.sin(progress * Math.PI * 6) * 3.5 * progress;
      const shakeY = -Math.sin(progress * Math.PI) * 3.5;
      ctx.translate(shakeX, shakeY);
    } else if (pantAnim > 0) {
      const progress = pantAnim / 0.55;
      const tremble = Math.sin(progress * Math.PI * 10) * 2.5 * progress;
      ctx.translate(tremble, 0);
    }

    const effCd = item.effectiveCooldown || def.cooldown;
    const ratio = def.cooldown > 0 ? Math.min(1, item.cdElapsed / effCd) : 1;
    const ownerPlayerObj = gameState && Array.isArray(gameState.players)
      ? gameState.players.find((p) => p.id === item.ownerId)
      : null;
    const ownerColor = item.ownerColor || (ownerPlayerObj && ownerPlayerObj.color) || (PLAYER_COLORS && PLAYER_COLORS[0]) || '#38bdf8';
    const cellSet = new Set();
    let minPx = Infinity;
    let minPy = Infinity;
    for (const c of cells) {
      const gx = item.x + c.x;
      const gy = item.y + c.y;
      cellSet.add(`${gx},${gy}`);
      const px = gx * CELL_SIZE;
      const py = gy * CELL_SIZE;
      if (px < minPx) minPx = px;
      if (py < minPy) minPy = py;
      const innerX = px + 2, innerY = py + 2, size = CELL_SIZE - 4;

      if (def.cooldown > 0) {
        ctx.fillStyle = '#252f44';
        ctx.fillRect(innerX, innerY, size, size);

        const fillH = size * ratio;
        ctx.fillStyle = item.outOfStamina ? '#7f1d1d' : def.color;
        ctx.globalAlpha = alpha * (item.outOfStamina ? 0.62 : 0.52);
        ctx.fillRect(innerX, innerY + (size - fillH), size, fillH);
        ctx.globalAlpha = alpha;
      } else {
        ctx.fillStyle = def.color;
        ctx.globalAlpha = alpha * 0.42;
        ctx.fillRect(innerX, innerY, size, size);
        ctx.globalAlpha = alpha;
      }

      if (anim > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${(anim / 0.35) * 0.5})`;
        ctx.fillRect(innerX, innerY, size, size);
      }

      // 內部格線保持極淡，讓整體輪廓的「玩家代表色外框」一眼可辨
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.strokeRect(innerX + 0.5, innerY + 0.5, size - 1, size - 1);

      if (item.mutation) {
        ctx.strokeStyle = 'rgba(217, 70, 239, 0.48)';
        ctx.lineWidth = 3;
        ctx.strokeRect(innerX + 1.5, innerY + 1.5, size - 3, size - 3);
      }
      if (item.outOfStamina) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.strokeRect(innerX + 2, innerY + 2, size - 4, size - 4);
      }
    }

    // 主裝備輪廓外框：使用「擁有者玩家代表色」（取代原本品質框色）
    ctx.save();
    ctx.strokeStyle = ownerColor;
    ctx.lineWidth = anim > 0 ? 4.2 : 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const c of cells) {
      const gx = item.x + c.x;
      const gy = item.y + c.y;
      const x0 = gx * CELL_SIZE + 2;
      const y0 = gy * CELL_SIZE + 2;
      const x1 = (gx + 1) * CELL_SIZE - 2;
      const y1 = (gy + 1) * CELL_SIZE - 2;
      if (!cellSet.has(`${gx},${gy - 1}`)) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
      if (!cellSet.has(`${gx + 1},${gy}`)) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
      if (!cellSet.has(`${gx},${gy + 1}`)) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
      if (!cellSet.has(`${gx - 1},${gy}`)) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
    }
    ctx.stroke();
    ctx.restore();

    const spriteScale = cells.length >= 4 ? 1.18 : 0.96;
    drawItemGraphic(ctx, def, center.x, center.y - 3, spriteScale, swingProgress, {
      timeSec: now * 0.001,
      cdRatio: ratio,
      outOfStamina: Boolean(item.outOfStamina),
      phaseSeed: hashString(item.id || item.key),
      vfxLevel
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 10px Microsoft JhengHei, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(def.name, center.x + 1, center.y + 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(def.name, center.x, center.y + 15);

    if (item.mutation) {
      const mutLabel = `🌀${item.mutation.name}`;
      ctx.font = 'bold 8.5px Microsoft JhengHei, sans-serif';
      const tw = ctx.measureText(mutLabel).width + 7;
      const pillX = center.x - tw / 2;
      const pillY = center.y - 17;
      ctx.fillStyle = item.mutation.tier === 'cursed' ? 'rgba(30, 41, 59, 0.9)' : 'rgba(46, 16, 101, 0.9)';
      ctx.strokeStyle = item.mutation.tier === 'cursed' ? '#94a3b8' : '#e879f9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, tw, 12.5, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = item.mutation.tier === 'cursed' ? '#e2e8f0' : '#f5d0fe';
      ctx.fillText(mutLabel, center.x, pillY + 6.5);
    } else if (def.coopSynergy) {
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = '#f0abfc';
      ctx.fillText('✦連攜', center.x, center.y - 16);
    }

    if (item.outOfStamina) {
      ctx.font = 'bold 10px Microsoft JhengHei, sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.fillText('💦喘氣中', center.x + 1, center.y - 15);
      ctx.fillStyle = '#fca5a5';
      ctx.fillText('💦喘氣中', center.x, center.y - 16);
    } else if (item.removeLockRemaining > 0 && !def.coopSynergy && !item.mutation) {
      ctx.font = 'bold 9px sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`⏳${item.removeLockRemaining.toFixed(1)}s`, center.x, center.y - 16);
    }

    // 每一格右上角繪製清晰「品質徽章（普／稀／史／傳）」，與玩家外框色分工明確且永不被突變標籤遮擋
    const rarityShort = RARITY_SHORT_LABEL[def.rarity] || '普';
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 8.5px Microsoft JhengHei, sans-serif';
    for (const c of cells) {
      const px = (item.x + c.x) * CELL_SIZE;
      const py = (item.y + c.y) * CELL_SIZE;
      const bx = px + CELL_SIZE - 16;
      const by = py + 3;
      ctx.fillStyle = rDef.color;
      ctx.strokeStyle = '#0b1120';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(bx, by, 13, 13, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0b1120';
      ctx.fillText(rarityShort, bx + 6.5, by + 6.8);
    }
    ctx.restore();

    // 混沌星塵保護鎖徽章（左上角小金鎖，清楚標示不會被命運大輪盤轉化）
    if (item.chaosLocked && Number.isFinite(minPx)) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(minPx + 4, minPy + 4, 17, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.font = 'bold 10px sans-serif';
      ctx.fillStyle = '#fef08a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔒', minPx + 12.5, minPy + 12.2);
    }

    ctx.restore();
  }

  // 支援 ?autostart=1 快速進入對戰（方便測試與快速試玩）
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('autostart') === '1') {
    inputName.value = urlParams.get('name') || 'User01';
    inputRoom.value = (urlParams.get('room') || `AUTO${Math.floor(Math.random() * 900 + 100)}`).toUpperCase();
    connectAndJoin();
    const autoStartTimer = setInterval(() => {
      if (gameState && gameState.status === 'lobby') {
        sendMsg({ type: 'start_game' });
        clearInterval(autoStartTimer);
      } else if (gameState && gameState.status === 'playing') {
        clearInterval(autoStartTimer);
      }
    }, 120);
  }

  requestAnimationFrame(renderFrame);
})();
