(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GameRules = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];

  const RARITY_DEFS = {
    common: {
      id: 'common',
      name: '普通',
      shortName: '普',
      color: '#cbd5e1',
      border: '#64748b',
      bg: 'rgba(100, 116, 139, 0.14)',
      badgeBg: '#334155',
      weaponStamMult: 1.15,
      weaponStamMin: 4.5
    },
    rare: {
      id: 'rare',
      name: '稀有',
      shortName: '稀',
      color: '#38bdf8',
      border: '#0284c7',
      bg: 'rgba(56, 189, 248, 0.14)',
      badgeBg: '#0c4a6e',
      weaponStamMult: 1.45,
      weaponStamMin: 8
    },
    epic: {
      id: 'epic',
      name: '史詩',
      shortName: '史',
      color: '#c084fc',
      border: '#9333ea',
      bg: 'rgba(192, 132, 252, 0.16)',
      badgeBg: '#581c87',
      weaponStamMult: 1.8,
      weaponStamMin: 12.5
    },
    legendary: {
      id: 'legendary',
      name: '傳說',
      shortName: '傳',
      color: '#fbbf24',
      border: '#d97706',
      bg: 'rgba(251, 191, 36, 0.18)',
      badgeBg: '#78350f',
      weaponStamMult: 2.2,
      weaponStamMin: 18
    }
  };

  // 道具定位類型
  const ITEM_TYPE_DEFS = {
    weapon:    { id: 'weapon',    name: '武器',   icon: '⚔️', color: '#f87171' },
    armor:     { id: 'armor',     name: '防具',   icon: '🛡️', color: '#60a5fa' },
    accessory: { id: 'accessory', name: '飾品',   icon: '💍', color: '#facc15' },
    potion:    { id: 'potion',    name: '藥水',   icon: '🧪', color: '#4ade80' },
    relic:     { id: 'relic',     name: '魔導器', icon: '🔮', color: '#c084fc' },
    food:      { id: 'food',      name: '食物',   icon: '🍖', color: '#fb923c' }
  };

  // 固定商店稀有度機率表（商店等級 Lv.0 → Lv.10，最多升級 10 等，每等總和嚴格 = 100）
  // Lv.0 基礎：普通 50% / 稀有 35% / 史詩 10% / 傳說 5%
  // Lv.10 滿級：普通 10% / 稀有 40% / 史詩 30% / 傳說 20%
  const SHOP_UPGRADE_CONFIG = {
    maxLevel: 10,
    baseCost: 8,
    costStep: 4, // Lv.1=8g, Lv.2=12g, Lv.3=16g ... Lv.10=44g
    baseOdds: { common: 50, rare: 35, epic: 10, legendary: 5 },
    maxOdds:  { common: 10, rare: 40, epic: 30, legendary: 20 }
  };

  const SHOP_ODDS_BY_LEVEL = [
    { level: 0,  common: 50, rare: 35, epic: 10, legendary: 5  },
    { level: 1,  common: 46, rare: 36, epic: 12, legendary: 6  },
    { level: 2,  common: 42, rare: 36, epic: 14, legendary: 8  },
    { level: 3,  common: 38, rare: 37, epic: 16, legendary: 9  },
    { level: 4,  common: 34, rare: 37, epic: 18, legendary: 11 },
    { level: 5,  common: 30, rare: 38, epic: 20, legendary: 12 },
    { level: 6,  common: 26, rare: 38, epic: 22, legendary: 14 },
    { level: 7,  common: 22, rare: 39, epic: 24, legendary: 15 },
    { level: 8,  common: 18, rare: 39, epic: 26, legendary: 17 },
    { level: 9,  common: 14, rare: 40, epic: 28, legendary: 18 },
    { level: 10, common: 10, rare: 40, epic: 30, legendary: 20 }
  ];

  // 向下相容別名
  const ODDS_ANCHORS = SHOP_ODDS_BY_LEVEL;

  // 8 位玩家高辨識度專屬框色（主棋盤裝備外框以玩家色區分歸屬，每格徽章顯示品質）
  const PLAYER_COLORS = [
    '#38bdf8', // 天藍
    '#f43f5e', // 緋紅
    '#4ade80', // 翠綠
    '#facc15', // 金黃
    '#c084fc', // 紫羅蘭
    '#fb923c', // 烈橘
    '#2dd4bf', // 碧青
    '#f472b6'  // 櫻粉
  ];

  // 玩家／團隊血量上限提升機制（強體升級 + 關卡基礎成長 + 棋盤防具/食物體質加成 + 狂戰士肉搏血量光環）
  const HP_UPGRADE_CONFIG = {
    baseMaxHp: 320,
    maxHpPerStage: 35,          // 每推進 1 關自動提高基礎血量上限 +35
    hpPerUpgrade: 50,           // 每次個人花費金幣「強體」永久提升 +50 血量上限並立即回復 +50 HP
    maxLevelPerPlayer: 20,      // 每位玩家最多升級 20 次（+1000 Max HP）
    baseCost: 10,
    costStep: 5,                // Lv.1=10g, Lv.2=15g, Lv.3=20g...
    armorBoardBonus: 18,        // 棋盤上每件防具提供 +18 血量上限
    foodBoardBonus: 12,         // 棋盤上每件食物提供 +12 血量上限
    berserkerClassBonus: 60     // 每位狂戰士隊友額外提供 +60 團隊血量上限（強化肉搏戰士定位）
  };

  // 跨職業商店抽選權重設定：專屬職業核心詞條大幅提高出現率
  const SHOP_SOURCE_WEIGHTS = {
    ownClass: 72,       // 本職業專屬池 72%
    shared: 22,         // 全職業共用池 22%
    crossClass: 6,      // 跨職業池 6%（但他職核心詞條權重極低）
    ownCoreBoost: 1.65, // 本職核心詞條內部權重加成
    otherCorePenalty: 0.12 // 跨職業抽到他職核心詞條的極低權重
  };

  // 嚴格體力控管與武器上限參數
  const STAMINA_CONFIG = {
    baseMaxStamina: 80,
    startStamina: 60,
    baseRegenPerSec: 3.6,
    weaponSoftCap: 3,
    pantingDuration: 1.15,
    minCostMultiplier: 0.35
  };

  // 關鍵詞條高亮色彩表（供 Tooltip 與提示系統共用）
  const KEYWORD_STYLES = {
    '護盾引爆': { color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.18)', border: '#0284c7' },
    '護盾穿透': { color: '#fda4af', bg: 'rgba(244, 63, 94, 0.18)', border: '#e11d48' },
    '尖刺':     { color: '#fb923c', bg: 'rgba(251, 146, 60, 0.18)', border: '#ea580c' },
    '尖刺反傷': { color: '#fb923c', bg: 'rgba(251, 146, 60, 0.20)', border: '#ea580c' },
    '堅壁':     { color: '#60a5fa', bg: 'rgba(96, 165, 250, 0.18)', border: '#2563eb' },
    '流血':     { color: '#fb7185', bg: 'rgba(244, 63, 94, 0.20)',  border: '#e11d48' },
    '暴擊連擊': { color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.22)',  border: '#e11d48' },
    '嗜血連擊': { color: '#f43f5e', bg: 'rgba(244, 63, 94, 0.22)',  border: '#e11d48' },
    '血蝕':     { color: '#e879f9', bg: 'rgba(217, 70, 239, 0.24)', border: '#c026d3' },
    '血蝕反應': { color: '#f0abfc', bg: 'rgba(192, 38, 211, 0.26)', border: '#d946ef' },
    '戰意':     { color: '#f97316', bg: 'rgba(249, 115, 22, 0.18)', border: '#c2410c' },
    '破甲':     { color: '#fca5a5', bg: 'rgba(239, 68, 68, 0.18)',  border: '#dc2626' },
    '武器賦能': { color: '#c084fc', bg: 'rgba(192, 132, 252, 0.20)', border: '#9333ea' },
    '賦能':     { color: '#c084fc', bg: 'rgba(192, 132, 252, 0.20)', border: '#9333ea' },
    '魔力共鳴': { color: '#a78bfa', bg: 'rgba(167, 139, 250, 0.20)', border: '#7c3aed' },
    '魔印銘刻': { color: '#d8b4fe', bg: 'rgba(168, 85, 247, 0.22)', border: '#9333ea' },
    '淨化反噬': { color: '#f0abfc', bg: 'rgba(192, 38, 211, 0.24)', border: '#a21caf' },
    '熾灼':     { color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.20)', border: '#d97706' },
    '獵印':     { color: '#fde047', bg: 'rgba(250, 204, 21, 0.20)', border: '#ca8a04' },
    '壓制射擊': { color: '#86efac', bg: 'rgba(34, 197, 94, 0.20)', border: '#16a34a' },
    '專注':     { color: '#facc15', bg: 'rgba(250, 204, 21, 0.18)', border: '#ca8a04' },
    '迅捷':     { color: '#34d399', bg: 'rgba(52, 211, 153, 0.18)', border: '#059669' },
    '回生':     { color: '#4ade80', bg: 'rgba(74, 222, 128, 0.20)', border: '#16a34a' },
    '生命連結': { color: '#86efac', bg: 'rgba(74, 222, 128, 0.22)', border: '#15803d' },
    '腐化':     { color: '#a3e635', bg: 'rgba(132, 204, 22, 0.20)', border: '#65a30d' },
    '虛弱':     { color: '#d8b4fe', bg: 'rgba(168, 85, 247, 0.18)', border: '#7e22ce' },
    '體力回復': { color: '#2dd4bf', bg: 'rgba(45, 212, 191, 0.20)', border: '#0d9488' },
    '體力灌注': { color: '#2dd4bf', bg: 'rgba(45, 212, 191, 0.22)', border: '#0d9488' },
    '減耗':     { color: '#5eead4', bg: 'rgba(45, 212, 191, 0.18)', border: '#0f766e' },
    '引爆':     { color: '#fb7185', bg: 'rgba(244, 63, 94, 0.22)',  border: '#be123c' },
    '鄰近星號': { color: '#fef08a', bg: 'rgba(250, 204, 21, 0.18)', border: '#eab308' },
    '靈能連結': { color: '#67e8f9', bg: 'rgba(6, 182, 212, 0.22)', border: '#0891b2' },
    '召喚編隊': { color: '#38bdf8', bg: 'rgba(14, 165, 233, 0.22)', border: '#0284c7' },
    '合體升階': { color: '#a5f3fc', bg: 'rgba(6, 182, 212, 0.24)', border: '#06b6d4' },
    '猩紅血契': { color: '#fb7185', bg: 'rgba(225, 29, 72, 0.24)', border: '#be123c' },
    '獻祭':     { color: '#f43f5e', bg: 'rgba(190, 18, 60, 0.26)', border: '#e11d48' },
    '背水增傷': { color: '#fda4af', bg: 'rgba(225, 29, 72, 0.26)', border: '#f43f5e' },
    '不屈契約': { color: '#fde047', bg: 'rgba(225, 29, 72, 0.24)', border: '#fbbf24' }
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function classifyItemRarity(rawItem) {
    if (rawItem.rarity && RARITY_DEFS[rawItem.rarity]) return rawItem.rarity;
    const cost = Number(rawItem.cost) || 5;
    if (cost >= 14) return 'legendary';
    if (cost >= 12) return 'epic';
    if (cost >= 9) return 'rare';
    return 'common';
  }

  function getShopUpgradeCost(currentLevel = 0) {
    const lvl = clamp(Math.floor(Number(currentLevel) || 0), 0, SHOP_UPGRADE_CONFIG.maxLevel);
    return SHOP_UPGRADE_CONFIG.baseCost + lvl * SHOP_UPGRADE_CONFIG.costStep;
  }

  function getShopUpgradeInfo(currentLevel = 0) {
    const level = clamp(Math.floor(Number(currentLevel) || 0), 0, SHOP_UPGRADE_CONFIG.maxLevel);
    const isMax = level >= SHOP_UPGRADE_CONFIG.maxLevel;
    return {
      level,
      maxLevel: SHOP_UPGRADE_CONFIG.maxLevel,
      isMax,
      nextCost: isMax ? 0 : getShopUpgradeCost(level),
      odds: getShopRarityOdds(level),
      nextOdds: isMax ? null : getShopRarityOdds(level + 1)
    };
  }

  /**
   * 根據個人商店等級（0~10）取得固定稀有度機率（保證總和 = 100）
   * Lv.0 = 50/35/10/5，Lv.10 = 10/40/30/20
   */
  function getShopRarityOdds(shopLevel = 0) {
    const lvl = clamp(Math.floor(Number.isFinite(Number(shopLevel)) ? Number(shopLevel) : 0), 0, SHOP_UPGRADE_CONFIG.maxLevel);
    const row = SHOP_ODDS_BY_LEVEL[lvl] || SHOP_ODDS_BY_LEVEL[0];
    return {
      shopLevel: lvl,
      maxLevel: SHOP_UPGRADE_CONFIG.maxLevel,
      common: row.common,
      rare: row.rare,
      epic: row.epic,
      legendary: row.legendary
    };
  }

  function getHpUpgradeCost(currentLevel = 0) {
    const lvl = clamp(Math.floor(Number(currentLevel) || 0), 0, HP_UPGRADE_CONFIG.maxLevelPerPlayer);
    return HP_UPGRADE_CONFIG.baseCost + lvl * HP_UPGRADE_CONFIG.costStep;
  }

  function getHpUpgradeInfo(currentLevel = 0) {
    const level = clamp(Math.floor(Number(currentLevel) || 0), 0, HP_UPGRADE_CONFIG.maxLevelPerPlayer);
    const isMax = level >= HP_UPGRADE_CONFIG.maxLevelPerPlayer;
    return {
      level,
      maxLevel: HP_UPGRADE_CONFIG.maxLevelPerPlayer,
      isMax,
      bonusHp: level * HP_UPGRADE_CONFIG.hpPerUpgrade,
      gainPerLevel: HP_UPGRADE_CONFIG.hpPerUpgrade,
      nextCost: isMax ? 0 : getHpUpgradeCost(level)
    };
  }

  /**
   * 計算團隊即時最大血量上限（基礎 + 關卡成長 + 全體強體升級 + 棋盤防具/食物體質加成 + 狂戰士肉搏血量光環）
   */
  function computeTeamMaxHp({ stageNum = 1, totalHpUpgradeLevels = 0, boardItems = [], itemDefs = {}, berserkerCount = 0 } = {}) {
    const st = Math.max(1, Math.floor(Number(stageNum) || 1));
    const base = HP_UPGRADE_CONFIG.baseMaxHp;
    const stageBonus = (st - 1) * HP_UPGRADE_CONFIG.maxHpPerStage;
    const upgradeBonus = Math.max(0, Math.floor(Number(totalHpUpgradeLevels) || 0)) * HP_UPGRADE_CONFIG.hpPerUpgrade;
    const classBonus = Math.max(0, Math.floor(Number(berserkerCount) || 0)) * HP_UPGRADE_CONFIG.berserkerClassBonus;
    let boardBonus = 0;
    let armorCount = 0;
    let foodCount = 0;
    if (Array.isArray(boardItems)) {
      for (const it of boardItems) {
        const def = it && itemDefs ? itemDefs[it.key] : null;
        if (!def) continue;
        if (def.type === 'armor') {
          boardBonus += HP_UPGRADE_CONFIG.armorBoardBonus;
          armorCount += 1;
        } else if (def.type === 'food') {
          boardBonus += HP_UPGRADE_CONFIG.foodBoardBonus;
          foodCount += 1;
        }
      }
    }
    return {
      maxHp: base + stageBonus + upgradeBonus + boardBonus + classBonus,
      base,
      stageBonus,
      upgradeBonus,
      boardBonus,
      classBonus,
      armorCount,
      foodCount
    };
  }

  function getPlayerColorByIndex(index = 0) {
    const idx = Math.abs(Math.floor(Number(index) || 0)) % PLAYER_COLORS.length;
    return PLAYER_COLORS[idx];
  }

  /**
   * 彙整各傷害來源（每把獨立裝備 + 流血/腐化/熾灼/血蝕/尖刺）的即時 DPS、平均 DPS 與佔比
   */
  function summarizeDamageSources(sources = [], elapsedTime = 0, windowSec = 5.0) {
    const safeElapsed = Math.max(1.0, Number(elapsedTime) || 0);
    const safeWin = Math.max(1.0, Math.min(Number(windowSec) || 5.0, safeElapsed));
    const list = Array.isArray(sources) ? sources : [];
    let grandTotal = 0;
    for (const s of list) grandTotal += Math.max(0, Number(s && s.totalDamage) || 0);
    const denom = Math.max(1, grandTotal);

    const rows = list
      .filter((s) => s && (Number(s.totalDamage) || 0) > 0)
      .map((s) => {
        const total = Math.round(Number(s.totalDamage) || 0);
        const recent = Math.max(0, Number(s.recentDamage) || 0);
        const activeSec = Math.max(1.0, safeElapsed - Math.max(0, Number(s.firstSeenAt) || 0));
        const hits = Math.max(0, Math.floor(Number(s.hits) || 0));
        const crits = Math.max(0, Math.floor(Number(s.crits) || 0));
        return {
          sourceKey: s.sourceKey,
          sourceType: s.sourceType || 'item',
          itemId: s.itemId || null,
          itemKey: s.itemKey || null,
          name: s.name || '未知來源',
          slotLabel: s.slotLabel || '',
          rarity: s.rarity || 'common',
          playerId: s.playerId || null,
          playerName: s.playerName || '團隊',
          playerColor: s.playerColor || '#94a3b8',
          totalDamage: total,
          liveDps: Number((recent / safeWin).toFixed(1)),
          avgDps: Number((total / activeSec).toFixed(1)),
          sharePct: Math.min(100, Number(((total / denom) * 100).toFixed(1))),
          hits,
          crits,
          critRate: hits > 0 ? Math.round((crits / hits) * 100) : 0,
          maxHit: Math.round(Number(s.maxHit) || 0)
        };
      });

    rows.sort((a, b) => (b.totalDamage - a.totalDamage) || (b.liveDps - a.liveDps));
    return rows;
  }

  function pickRarityByOdds(odds, rng = Math.random) {
    const roll = rng() * 100;
    let acc = 0;
    for (const r of RARITY_ORDER) {
      acc += odds[r] || 0;
      if (roll < acc) return r;
    }
    return 'common';
  }

  function pickWeightedKey(keys, itemDefs, weightFn, rng = Math.random) {
    if (!keys || keys.length === 0) return null;
    let total = 0;
    const weights = new Array(keys.length);
    for (let i = 0; i < keys.length; i++) {
      const w = Math.max(0.01, weightFn(itemDefs ? itemDefs[keys[i]] : null));
      weights[i] = w;
      total += w;
    }
    let roll = rng() * total;
    for (let i = 0; i < keys.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return keys[i];
    }
    return keys[keys.length - 1];
  }

  /**
   * 依個人商店等級（0~10 固定機率）+ 職業專屬權重抽選商店欄位：
   * - 本職業專屬池佔 72%（核心詞條道具權重 ×1.65）
   * - 全職業共用池佔 22%
   * - 跨職業池佔 6%（他職核心詞條權重降至 ×0.12，保持職業不可替代性）
   */
  function rollShopWithClassWeights({
    classId,
    classBucketsByClass,
    sharedBuckets,
    itemDefs,
    slotsCount = 4,
    shopLevel = 0,
    rng = Math.random
  }) {
    const odds = getShopRarityOdds(shopLevel);
    const shop = [];
    const picked = new Set();
    const allClassIds = Object.keys(classBucketsByClass || {});
    const otherClassIds = allClassIds.filter((c) => c !== classId);

    const ownPoolBuckets = (classBucketsByClass && classBucketsByClass[classId]) || {};

    for (let i = 0; i < slotsCount; i++) {
      let chosenKey = null;

      for (let attempt = 0; attempt < 8; attempt++) {
        const rarity = pickRarityByOdds(odds, rng);
        const srcRoll = rng() * 100;
        let candidate = null;

        if (srcRoll < SHOP_SOURCE_WEIGHTS.ownClass) {
          const bucket = ownPoolBuckets[rarity] || [];
          candidate = pickWeightedKey(
            bucket,
            itemDefs,
            (def) => (def && def.isClassCore ? SHOP_SOURCE_WEIGHTS.ownCoreBoost : 1.0),
            rng
          );
        } else if (srcRoll < SHOP_SOURCE_WEIGHTS.ownClass + SHOP_SOURCE_WEIGHTS.shared) {
          const bucket = (sharedBuckets && sharedBuckets[rarity]) || [];
          candidate = pickWeightedKey(bucket, itemDefs, () => 1.0, rng);
        } else if (otherClassIds.length > 0) {
          const crossKeys = [];
          for (const oc of otherClassIds) {
            const b = (classBucketsByClass[oc] && classBucketsByClass[oc][rarity]) || [];
            for (const k of b) crossKeys.push(k);
          }
          candidate = pickWeightedKey(
            crossKeys,
            itemDefs,
            (def) => (def && def.isClassCore ? SHOP_SOURCE_WEIGHTS.otherCorePenalty : 1.0),
            rng
          );
        }

        if (!candidate) {
          const fallbackBucket = ownPoolBuckets[rarity] || (sharedBuckets && sharedBuckets[rarity]) || [];
          candidate = pickWeightedKey(fallbackBucket, itemDefs, () => 1.0, rng);
        }

        if (candidate) {
          chosenKey = candidate;
          if (!picked.has(candidate)) break;
        }
      }

      if (chosenKey) {
        picked.add(chosenKey);
        shop.push({ key: chosenKey, bought: false });
      }
    }

    return { shop, odds };
  }

  /**
   * 向下相容舊版簡易商店抽選 API
   */
  function rollShopWithOdds(classBuckets, fullPool, slotsCount, shopLevel = 0, rng = Math.random) {
    const odds = getShopRarityOdds(shopLevel);
    const shop = [];
    const picked = new Set();

    for (let i = 0; i < slotsCount; i++) {
      let key = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const rarity = pickRarityByOdds(odds, rng);
        const bucket = (classBuckets && classBuckets[rarity] && classBuckets[rarity].length > 0)
          ? classBuckets[rarity]
          : fullPool;
        if (!bucket || bucket.length === 0) break;
        const candidate = bucket[Math.floor(rng() * bucket.length)];
        key = candidate;
        if (!picked.has(candidate)) break;
      }
      if (!key && fullPool && fullPool.length > 0) {
        key = fullPool[Math.floor(rng() * fullPool.length)];
      }
      if (key) {
        picked.add(key);
        shop.push({ key, bought: false });
      }
    }

    return { shop, odds };
  }

  function computeWeaponBaseStaminaCost(rawStam, type, rarity) {
    const base = Number(rawStam) || 0;
    if (base <= 0 || type !== 'weapon') return base;
    const rDef = RARITY_DEFS[rarity] || RARITY_DEFS.common;
    const scaled = Math.max(rDef.weaponStamMin, base * rDef.weaponStamMult);
    return Math.round(scaled * 2) / 2;
  }

  function computeWeaponOverloadMultiplier(activeWeaponCount) {
    const count = Math.max(0, Math.floor(Number(activeWeaponCount) || 0));
    if (count <= STAMINA_CONFIG.weaponSoftCap) return 1.0;
    if (count === 4) return 1.28;
    if (count === 5) return 1.68;
    return Number((1.68 + (count - 5) * 0.48).toFixed(2));
  }

  function evaluateBoardStaminaProfile(boardItems, itemDefs, evaluateItemFn) {
    let activeWeaponCount = 0;
    let passiveRegenBonus = 0;
    let estimatedDrainPerSec = 0;
    let estimatedActiveGainPerSec = 0;
    let pantingCount = 0;

    for (const item of boardItems) {
      const def = itemDefs[item.key];
      if (!def) continue;
      if (def.type === 'weapon' && def.cooldown > 0 && def.staminaCost > 0) {
        activeWeaponCount += 1;
      }
      if (def.staminaRegenBonus > 0) {
        passiveRegenBonus += def.staminaRegenBonus;
      }
      if (item.outOfStamina) {
        pantingCount += 1;
      }
    }

    const overloadMultiplier = computeWeaponOverloadMultiplier(activeWeaponCount);
    const totalRegenPerSec = Number((STAMINA_CONFIG.baseRegenPerSec + passiveRegenBonus).toFixed(2));

    if (typeof evaluateItemFn === 'function') {
      for (const item of boardItems) {
        const def = itemDefs[item.key];
        if (!def || def.cooldown <= 0) continue;
        const evalRes = evaluateItemFn(item, def, overloadMultiplier);
        const effCd = Math.max(0.25, evalRes.effectiveCooldown || def.cooldown);
        if (evalRes.staminaCost > 0) {
          estimatedDrainPerSec += evalRes.staminaCost / effCd;
        }
        if (evalRes.staminaGain > 0) {
          estimatedActiveGainPerSec += evalRes.staminaGain / effCd;
        }
      }
    }

    const totalSupplyPerSec = Number((totalRegenPerSec + estimatedActiveGainPerSec).toFixed(1));
    const drainRounded = Number(estimatedDrainPerSec.toFixed(1));
    const netPerSec = Number((totalSupplyPerSec - drainRounded).toFixed(1));

    let loadStatus = 'optimal';
    if (activeWeaponCount >= 5 || netPerSec < -2.0) loadStatus = 'overload';
    else if (activeWeaponCount === 4 || netPerSec < -0.2) loadStatus = 'strained';

    return {
      activeWeaponCount,
      weaponSoftCap: STAMINA_CONFIG.weaponSoftCap,
      overloadMultiplier,
      overloadPct: Math.round((overloadMultiplier - 1) * 100),
      passiveRegenBonus: Number(passiveRegenBonus.toFixed(2)),
      totalRegenPerSec,
      estimatedDrainPerSec: drainRounded,
      estimatedSupplyPerSec: totalSupplyPerSec,
      netPerSec,
      pantingCount,
      loadStatus
    };
  }

  // ==================== 正負面狀態層數上限配置 ====================
  // 原則：僅鎖定會破壞冷卻/暴擊/攻擊歸零等底層機制的狀態；
  // 純數值成長、持續傷害（DoT）與團隊連攜燃料（如回生/腐化/戰意/流血/破甲等）全面解除上限（null = 無上限）。
  const STATUS_STACK_CAPS = {
    // 團隊正面 (Buff)
    haste: 50,       // +2%/層冷卻加速，鎖 50 層 (+100%) 避免整版無 CD 卡頓
    focus: 35,       // +3%/層暴擊率（85% 暴擊上限），鎖 35 層留衰減緩衝
    might: null,     // 無上限
    thorns: null,    // 無上限
    fortify: null,   // 無上限
    empower: null,   // 無上限
    resonance: null, // 無上限
    revive: null,    // 無上限（解放【回生】與【血蝕反應】輸出上限）
    spirit: null,    // 無上限（召靈師核心：每層使全體召喚獸效能 +6%）
    bloodpact: null, // 無上限（猩紅契約師核心：每層強化獻祭與血爆傷害 +4）
    // Boss 負面 (Debuff)
    weaken: 40,      // -1.5%/層 Boss 攻擊力（最多降攻 55%），鎖 40 層避免 Boss 變 0 傷
    bleed: null,     // 無上限
    corrupt: null,   // 無上限（解放毒傷與【血蝕反應】成長）
    scorch: null,    // 無上限
    mark: null,      // 無上限
    vulnerable: null // 無上限（Boss 具週期性覇體淨化反制，秘術師可銘刻抗淨化並觸發淨化反噬）
  };

  function getStatusStackCap(statusId) {
    if (!statusId || !Object.prototype.hasOwnProperty.call(STATUS_STACK_CAPS, statusId)) {
      return null;
    }
    return STATUS_STACK_CAPS[statusId];
  }

  function applyStatusStackDelta(statusId, currentStacks = 0, deltaStacks = 0) {
    const cur = Math.max(0, Math.floor(Number(currentStacks) || 0));
    const delta = Math.floor(Number(deltaStacks) || 0);
    const next = Math.max(0, cur + delta);
    const cap = getStatusStackCap(statusId);
    return cap !== null ? Math.min(cap, next) : next;
  }

  /**
   * 計算【腐化】層數對【血蝕反應】的增幅倍率（6-7 件成形平衡版：穩健副C曲線、不無限平方膨脹）：
   * - 前 20 層：每層 +6%（最高 +120%）
   * - 21~50 層：每層 +2.5%
   * - 51 層以上：每層 +1.2% 持續成長無上限
   */
  function computeBloodErosionCorruptScale(corruptStacks) {
    const corr = Math.max(0, Number(corruptStacks) || 0);
    if (corr <= 0) return 1;
    const t1 = Math.min(20, corr) * 0.06;
    const t2 = Math.min(30, Math.max(0, corr - 20)) * 0.025;
    const t3 = Math.max(0, corr - 50) * 0.012;
    return Number((1 + t1 + t2 + t3).toFixed(4));
  }

  /**
   * 團隊連攜計算：回生 × 腐化 -> 【血蝕反應】
   * 草藥師定位：最穩健的團隊續航核心，中後期可將治療穩定轉化為副C輸出（受控倍率避免壓過純輸出與自殘流）
   */
  function computeBloodErosionDamage(healAmount, corruptStacks, convertRatio = 0.45, allyClassBonus = 0) {
    const heal = Math.max(0, Number(healAmount) || 0);
    const corr = Math.max(0, Number(corruptStacks) || 0);
    if (heal <= 0 || corr <= 0) return 0;
    const ratio = clamp(Number(convertRatio) || 0.45, 0.25, 0.85);
    const corrScale = computeBloodErosionCorruptScale(corr);
    const allyScale = 1 + Math.max(0, allyClassBonus) * 0.85;
    return Math.max(1, Math.round(heal * ratio * corrScale * allyScale));
  }

  /**
   * 團隊連攜計算：聖騎士【護盾引爆】（穩健副C，略增風險、不當全遊戲最高天花板）
   */
  function computeShieldDetonationDamage(shieldConsumed, thornsStacks = 0, shieldMult = 1.35, thornsMult = 6, allyBonus = 0) {
    const shd = Math.max(0, Number(shieldConsumed) || 0);
    const th = Math.max(0, Number(thornsStacks) || 0);
    if (shd <= 0 && th <= 0) return 0;
    const raw = shd * shieldMult + th * thornsMult;
    return Math.max(1, Math.round(raw * (1 + Math.max(0, allyBonus) * 0.85)));
  }

  /**
   * 瀕死壓迫感濾鏡參數：
   * HP >= 30%：關閉
   * 0 < HP < 30%：暗紅血絲暗角持續脈動，血量越低頻率越快、越深
   */
  function computeLowHpVignetteParams(hp, maxHp) {
    const safeMax = Math.max(1, Number(maxHp) || 1);
    const safeHp = Math.max(0, Number(hp) || 0);
    const ratio = clamp(safeHp / safeMax, 0, 1);

    if (safeHp <= 0 || ratio >= 0.3) {
      return {
        active: false,
        hpRatio: ratio,
        severity: 0,
        pulseHz: 0,
        minOpacity: 0,
        maxOpacity: 0,
        veinOpacity: 0,
        spreadPx: 0
      };
    }

    const severity = clamp((0.3 - ratio) / 0.3, 0, 1);
    return {
      active: true,
      hpRatio: Number(ratio.toFixed(4)),
      severity: Number(severity.toFixed(3)),
      pulseHz: Number((0.85 + severity * 2.05).toFixed(2)),
      minOpacity: Number((0.20 + severity * 0.34).toFixed(3)),
      maxOpacity: Number((0.48 + severity * 0.48).toFixed(3)),
      veinOpacity: Number((0.24 + severity * 0.68).toFixed(3)),
      spreadPx: Math.round(70 + severity * 110)
    };
  }

  /**
   * 統計全道具池與各職業／通用池的即時各稀有度、武器與團隊連攜件數
   */
  function summarizeItemPool(itemDefs) {
    const allItems = Object.values(itemDefs || {});
    const makeBucket = () => ({
      total: 0,
      common: 0,
      rare: 0,
      epic: 0,
      legendary: 0,
      weapons: 0,
      coop: 0
    });

    const overall = makeBucket();
    const byPool = {};

    for (const item of allItems) {
      if (!item) continue;
      const poolKey = item.cls || 'shared';
      if (!byPool[poolKey]) byPool[poolKey] = makeBucket();
      const target = byPool[poolKey];

      overall.total += 1;
      target.total += 1;
      if (RARITY_ORDER.includes(item.rarity)) {
        overall[item.rarity] += 1;
        target[item.rarity] += 1;
      }
      if (item.type === 'weapon') {
        overall.weapons += 1;
        target.weapons += 1;
      }
      if (item.coopSynergy) {
        overall.coop += 1;
        target.coop += 1;
      }
    }

    return { overall, byPool };
  }

  /**
   * 圖鑑多條件篩選與排序（依職業/通用、稀有度、道具類型、團隊連攜、關鍵字搜尋）
   */
  function filterCompendiumItems(itemDefs, filters = {}) {
    const {
      pool = 'all',
      rarity = 'all',
      type = 'all',
      coopOnly = false,
      query = ''
    } = filters;

    const q = String(query || '').trim().toLowerCase();
    const rarityRank = { common: 0, rare: 1, epic: 2, legendary: 3 };
    const typeRank = { weapon: 0, armor: 1, accessory: 2, relic: 3, potion: 4, food: 5 };

    const list = Object.values(itemDefs || []).filter((item) => {
      if (!item) return false;
      if (pool !== 'all' && item.cls !== pool) return false;
      if (rarity !== 'all' && item.rarity !== rarity) return false;
      if (type !== 'all' && item.type !== type) return false;
      if (coopOnly && !item.coopSynergy) return false;
      if (q) {
        const haystack = [
          item.name,
          item.desc,
          item.typeName,
          item.coopSynergy ? item.coopSynergy.label : '',
          item.coopSynergy ? item.coopSynergy.summary : ''
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const rDiff = (rarityRank[a.rarity] ?? 9) - (rarityRank[b.rarity] ?? 9);
      if (rDiff !== 0) return rDiff;
      const tDiff = (typeRank[a.type] ?? 9) - (typeRank[b.type] ?? 9);
      if (tDiff !== 0) return tDiff;
      return String(a.key).localeCompare(String(b.key));
    });

    return list;
  }

  // 人氣指引夥伴（初音 / 夢子 / 東方蕾米）設定與情境提示
  const ANIME_TRIO_GUIDES = {
    miku: {
      id: 'miku',
      name: '初音・蒼音歌姬',
      shortName: '初音',
      badge: '🎵 音律應援',
      accent: '#2dd4bf',
      glow: 'rgba(45, 212, 191, 0.42)',
      particles: ['♪', '♫', '✦'],
      searchKeyword: '蒼音',
      signatureItemKeys: ['sh_c01', 'sh_r01', 'sh_e10'],
      lobbyTip: '先把 3 把核心武器配好「體力藥水 / 減耗飾品」，棋盤放滿大蔥合奏也超可愛喔♪ 記得按 Space 可隨時暫停調陣！',
      idleTips: [
        '提示♪ 按下 Space 可以暫停時間，慢慢把【鄰近星號】對齊主力武器喔！',
        '小秘密♪ 同時在棋盤擺多把【蒼音大蔥】，會看到好多個我一起同步揮蔥喔～',
        '節奏攻略♪ 搭配【蒼音蔥律湧泉】補回體力，就能維持高攻速不喘氣！'
      ],
      reactions: {
        boss_charging: { mood: 'alert', tag: '⚠️ 蓄力打斷', text: 'Boss 在蓄力大招啦！快把輸出全開打斷進度條，或補上防具護盾硬扛喔♪' },
        low_hp:        { mood: 'alert', tag: '💗 緊急治療', text: '血量低於 30% 啦！快補防具與回生藥水，撐住就能反敗為勝♪' },
        stamina_panting: { mood: 'alert', tag: '💦 體力喘氣', text: '武器太多在喘氣啦♪ 快擺【減耗飾品／體力藥水】救場，或精簡主力武器！' },
        boss_low_hp:   { mood: 'hype', tag: '✨ 機率大漲', text: 'Boss 殘血了♪ 商店史詩與傳說機率正在飆升，趁現在補齊終極連攜裝備！' },
        coop_triggered: { mood: 'hype', tag: '🌟 連攜合奏', text: '太棒啦♪ 剛剛的【團隊連攜】完美共鳴，繼續保持這個節奏！' },
        paused:        { mood: 'calm', tag: '⏸️ 調陣時間', text: '暫停中♪ 右鍵或按 R 可旋轉 90°，把星號格子都貼滿核心武器吧！' },
        victory:       { mood: 'hype', tag: '🎉 完美謝幕', text: '大勝利♪ 辛苦大家了，按下「挑戰下一關」迎戰更強的對手吧！' }
      }
    },
    yumeko: {
      id: 'yumeko',
      name: '夢子・緋瞳賭姬',
      shortName: '夢子',
      badge: '🃏 命運豪賭',
      accent: '#f43f5e',
      glow: 'rgba(244, 63, 94, 0.45)',
      particles: ['♥', '♦', '✦'],
      searchKeyword: '緋瞳',
      signatureItemKeys: ['sh_c02', 'sh_r10', 'sh_e01'],
      lobbyTip: 'Boss 血量越低，商店傳說機率越高喔～前期先存點金幣，等殘血一口氣刷牌翻盤才夠刺激呢♥',
      idleTips: [
        '呵呵～把【緋瞳狂賭籌碼】塞在武器正中央，上下左右四格都會同步強化喔♦',
        '【緋瞳同花順王牌】每貼住 1 件道具就加速 14%，塞滿周圍的攻速簡直令人顫慄♥',
        '商店刷新只要 2 金幣，但存錢等到 Boss 低血量再梭哈刷傳說可是必勝技巧喔～'
      ],
      reactions: {
        boss_charging: { mood: 'alert', tag: '🔥 高風險時刻', text: '多麼美妙的危機感！快全火力擊碎蓄力條，或者補好護盾接下這一賭局♥' },
        low_hp:        { mood: 'alert', tag: '🩸 背水一戰', text: '瀕死邊緣才最讓人心跳加速呢～不過可別真的輸掉囉，快補護盾與回血！' },
        stamina_panting: { mood: 'alert', tag: '😮‍💨 籌碼透支', text: '擺超過 4 把武器讓體力透支了呢～賣掉冗餘武器或補【減耗飾品】吧♦' },
        boss_low_hp:   { mood: 'hype', tag: '🎰 傳說梭哈', text: 'Boss 血量見底、傳說機率大漲了呢♥ 快按「刷新商店」，來場瘋狂的豪賭吧！' },
        coop_triggered: { mood: 'hype', tag: '💥 完美翻盤', text: '太精彩了♥ 這種壓倒性的【團隊連攜】爆發，真是讓人欲罷不能呢！' },
        paused:        { mood: 'calm', tag: '🃏 佈局計算', text: '趁暫停精算星號加成吧♦ 拖回暫存區右鍵可以半價賣出換現金喔～' },
        victory:       { mood: 'hype', tag: '👑 贏家通吃', text: '這場賭局是我們完勝呢♥ 下一關的籌碼可會更刺激喔！' }
      }
    },
    remilia: {
      id: 'remilia',
      name: '蕾米・紅魔大小姐',
      shortName: '蕾米',
      badge: '🦇 紅月命運',
      accent: '#e11d48',
      glow: 'rgba(225, 29, 72, 0.48)',
      particles: ['✦', '🌙', '♦'],
      searchKeyword: '紅魔',
      signatureItemKeys: ['sh_r08', 'sh_e02', 'sh_l02', 'sh_l08'],
      lobbyTip: '命運早已掌握在吾等手中。先疊高【破甲】再投擲【紅魔神槍・岡格尼爾】，任何強敵都將貫穿！',
      idleTips: [
        '哼哼，先幫 Boss 疊滿【破甲】，【紅魔真槍・緋紅岡格尼爾】的貫穿傷害就會倍增！',
        '【紅魔館紅月紅茶】賦予【回生】，若隊友同時施加【腐化】，就能喚醒毀滅性的【血蝕反應】！',
        '集齊多樣正面增益再啟動【紅魔命運懷錶・紅月】，見證命運紅線的光束審判吧！'
      ],
      reactions: {
        boss_charging: { mood: 'alert', tag: '🌙 紅月警戒', text: '區區這點威壓也敢放肆？立刻集中火力打斷蓄力，或補滿護盾正面迎擊！' },
        low_hp:        { mood: 'alert', tag: '🩸 猩紅危機', text: '別露出難看的姿態！快喝下【紅魔館紅月紅茶】與護盾防具穩住陣腳！' },
        stamina_panting: { mood: 'alert', tag: '⚡ 魔力枯竭', text: '貪心裝備過多武器會讓體力喘氣。快補【減耗飾品／回體藥水】重整態勢！' },
        boss_low_hp:   { mood: 'hype', tag: '🔱 命運終局', text: '終局已定！商店傳說神兵機率正高，快去尋找【紅魔真槍・緋紅岡格尼爾】收尾！' },
        coop_triggered: { mood: 'hype', tag: '🦇 紅月共鳴', text: '漂亮！這就是操縱命運之線的【團隊連攜】之力，繼續壓制對手！' },
        paused:        { mood: 'calm', tag: '⏳ 命運暫止', text: '時間暫停了……好好調整 14×10 棋盤陣型，讓每道星號都發揮極致！' },
        victory:       { mood: 'hype', tag: '🍷 紅魔凱旋', text: '理所當然的勝利呢。休息片刻，準備迎接下一輪挑戰吧！' }
      }
    }
  };

  // 擴充芙蘭與靈夢的情境指引，讓統合後的 5 位主戰角色全員具備完整戰術台詞
  const EXTRA_FIGHTER_GUIDES = {
    flandre: {
      id: 'flandre',
      name: '芙蘭・紅魔二小姐',
      shortName: '芙蘭',
      badge: '💎 七彩晶翼',
      lobbyTip: '一起來把 Boss 捏碎吧♪ 多擺幾件暴擊與爆發核心，等【禁忌・四重存在】全開超壯觀的喔！',
      idleTips: [
        '芙蘭悄悄告訴你♪ 商店升等越高，史詩跟傳說裝備的出現率就越亮晶晶喔💎',
        '右鍵或按 L 可以把心愛的神裝鎖起來，就不會被混沌星塵不小心轉掉啦🔥',
        '記得升級【血量上限 +50】喔～有了足夠血池，15% 穿盾傷害才不會把我們嚇到！'
      ],
      reactions: {
        boss_charging: { mood: 'alert', tag: '🔥 大招來了', text: '哇！Boss 在蓄力超大煙火！快全火力捏碎蓄力條，不然會很痛喔！' },
        low_hp:        { mood: 'alert', tag: '💗 血線危險', text: '快沒血啦！快補護盾跟回血藥水，不要讓芙蘭輸掉嘛～' },
        stamina_panting: { mood: 'alert', tag: '💦 喘不過氣', text: '武器太重喘氣啦！放點【減耗飾品／體力藥水】就能繼續狂砍喔♪' },
        boss_low_hp:   { mood: 'hype', tag: '💎 終結收尾', text: 'Boss 快撐不住啦♪ 全力轟炸、順便把傳說神裝都捏出來吧！' },
        coop_triggered: { mood: 'hype', tag: '🌈 七彩連攜', text: '砰的一聲超漂亮♪ 剛剛的【團隊連攜】煙火好棒喔！' },
        paused:        { mood: 'calm', tag: '⏸️ 慢慢擺陣', text: '暫停中♪ 按 R 或右鍵旋轉裝備，把星號通通貼在一起吧！' },
        victory:       { mood: 'hype', tag: '🎉 大獲全勝', text: '耶～全部捏碎囉♪ 快點下一關找更耐打的玩具吧！' }
      }
    },
    reimu: {
      id: 'reimu',
      name: '靈夢・樂園紅白巫女',
      shortName: '靈夢',
      badge: '☯ 夢想封印',
      lobbyTip: '呼…又是異變嗎？先把防禦與回體配穩，再靠【團隊連攜】一口氣解決收工吧。',
      idleTips: [
        '提醒一下，護盾最多抵擋 85% 傷害，記得備點治療或【回生】抵銷剩下 15% 漏傷喔。',
        '點開右上角「📜 戰報」可以分頁看每把武器的個別 DPS 與受擊紀錄，調陣最準確！',
        '記得按 F2 或點「💻 工作偽裝」就能瞬間切換成程式測試文字介面喔。'
      ],
      reactions: {
        boss_charging: { mood: 'alert', tag: '☯ 結界警戒', text: 'Boss 蓄力中！集中火力打斷它，順便賺一點賞金香油錢吧！' },
        low_hp:        { mood: 'alert', tag: '🩸 血量危急', text: '血量見底了！快開【回生】或補護盾穩住，別在這裡倒下！' },
        stamina_panting: { mood: 'alert', tag: '😮‍💨 靈力不足', text: '武器擺太多會體力透支喘氣，快補【體力藥水】或【減耗飾品】！' },
        boss_low_hp:   { mood: 'hype', tag: '🎴 異變尾聲', text: '快解決了！趁現在把核心裝備淬鍊起來，一口氣收尾喝茶去～' },
        coop_triggered: { mood: 'hype', tag: '🌸 大結界共鳴', text: '漂亮！【團隊連攜】完美展開，這波異變差不多結束了！' },
        paused:        { mood: 'calm', tag: '⏸️ 整理陣型', text: '暫停中。慢慢把武器與輔助星號對齊，按 Space 就能繼續戰鬥。' },
        victory:       { mood: 'hype', tag: '🍵 異變解決', text: '辛苦了～記得投點香油錢，準備好就前往下一關吧！' }
      }
    }
  };

  /**
   * 依據當下戰況／畫面狀態，為選定的主戰／指引角色回傳最貼切的即時提示與情緒標籤
   */
  function pickCompanionTip(guideId, context = {}) {
    const guide = ANIME_TRIO_GUIDES[guideId] || EXTRA_FIGHTER_GUIDES[guideId] || ANIME_TRIO_GUIDES.miku;
    const {
      screen = 'battle',
      bossCharging = false,
      teamHpPct = 100,
      pantingCount = 0,
      bossHpPct = 100,
      recentCoop = false,
      paused = false,
      victory = false,
      tipIndex = 0
    } = context || {};

    if (screen === 'lobby' || screen === 'login') {
      return {
        guideId: guide.id,
        mood: 'happy',
        tag: guide.badge,
        text: guide.lobbyTip
      };
    }

    if (victory) {
      return { guideId: guide.id, ...guide.reactions.victory };
    }
    if (paused) {
      return { guideId: guide.id, ...guide.reactions.paused };
    }
    if (teamHpPct < 32) {
      return { guideId: guide.id, ...guide.reactions.low_hp };
    }
    if (bossCharging) {
      return { guideId: guide.id, ...guide.reactions.boss_charging };
    }
    if (pantingCount > 0) {
      return { guideId: guide.id, ...guide.reactions.stamina_panting };
    }
    if (recentCoop) {
      return { guideId: guide.id, ...guide.reactions.coop_triggered };
    }
    if (bossHpPct <= 45) {
      return { guideId: guide.id, ...guide.reactions.boss_low_hp };
    }

    const idx = Math.abs(Math.floor(Number(tipIndex) || 0)) % guide.idleTips.length;
    return {
      guideId: guide.id,
      mood: 'happy',
      tag: guide.badge,
      text: guide.idleTips[idx]
    };
  }

  // ==================== 玩家獨立金幣經濟（約原數值 30%，強化前期佈局策略） ====================
  const PERSONAL_GOLD_CONFIG = {
    baseStartGold: 10,
    startGoldPerStage: 1,          // 第1關 11g、第2關 12g、...、第8關 18g（每人獨立，約原 30%）
    basePassivePerSec: 0.35,       // 每位玩家基礎低保每秒 +0.35g（防坦克/奶媽沒錢）
    milestoneStepPct: 10,          // Boss 每掉 10% 血量全體各自發放賞金
    chargeInterruptBonus: 2,       // 打斷 Boss 蓄力每位玩家 +2g
    stageClearBase: 6,             // 過關每人基礎賞金
    stageClearPerStage: 2          // 過關賞金隨關卡遞增（8/10/12/14... 上限 30g）
  };

  function getPersonalStartGold(stageNum = 1) {
    const st = Math.max(1, Math.floor(Number(stageNum) || 1));
    return Math.min(32, PERSONAL_GOLD_CONFIG.baseStartGold + st * PERSONAL_GOLD_CONFIG.startGoldPerStage);
  }

  /**
   * 依據 Boss 最大血量與房內人數計算「每 1 個人金幣所需傷害量」，
   * 讓每場戰鬥傷害折算約 28 金幣（約原 95 金幣之 30%），避免前期過早滿版
   */
  function computeDamagePerPersonalGold(bossMaxHp, playerCount = 1) {
    const hp = Math.max(1000, Number(bossMaxHp) || 6500);
    const players = Math.max(1, Math.min(8, Number(playerCount) || 1));
    return Math.max(80, Math.round((hp / 28) * Math.pow(players, 0.25)));
  }

  function getBossMilestonePersonalGold(stageNum = 1) {
    const st = Math.max(1, Math.floor(Number(stageNum) || 1));
    return Math.min(10, 2 + Math.floor((st - 1) / 2)); // 第1~2關 2g、3~4關 3g、5~6關 4g、7~8關 5g，上限 10g
  }

  function getStageClearPersonalGold(stageNum = 1) {
    const st = Math.max(1, Math.floor(Number(stageNum) || 1));
    return Math.min(30, PERSONAL_GOLD_CONFIG.stageClearBase + st * PERSONAL_GOLD_CONFIG.stageClearPerStage);
  }

  // ==================== 商店免費自動刷新週期 ====================
  const SHOP_AUTO_REFRESH_SEC = 15;

  // ==================== 後期滿版金幣消耗：個人裝備淬鍊（純效能遞減微增幅，無冷卻加速防卡頓） ====================
  const GOLD_UPGRADE_CONFIG = {
    baseCost: 12,
    costStep: 6,                   // Lv.1=12g, Lv.2=18g, Lv.3=24g, Lv.4=30g...
    maxPowerBonus: 0.35,           // 最高 +35% 個人裝備效能（傷害/護盾/治療），不加速冷卻避免卡頓與失衡
    teamShieldPerUpgrade: 10       // 每次淬鍊額外為全隊補充 +10 即時護盾
  };

  function getGoldUpgradeCost(currentLevel = 0) {
    const lvl = Math.max(0, Math.floor(Number(currentLevel) || 0));
    return GOLD_UPGRADE_CONFIG.baseCost + lvl * GOLD_UPGRADE_CONFIG.costStep;
  }

  /**
   * 個人裝備淬鍊收益採三段遞減，純強化「效能（傷/盾/療）」，不影響冷卻速度：
   * - Lv.1~5：每級 +3% 效能
   * - Lv.6~10：每級 +2% 效能
   * - Lv.11+：每級 +1% 效能（硬上限 +35% 效能）
   */
  function getGoldUpgradeBonus(level = 0) {
    const lvl = Math.max(0, Math.floor(Number(level) || 0));
    const t1 = Math.min(lvl, 5);
    const t2 = Math.min(Math.max(0, lvl - 5), 5);
    const t3 = Math.max(0, lvl - 10);

    const rawPower = t1 * 0.03 + t2 * 0.02 + t3 * 0.01;
    const powerBonus = Number(Math.min(GOLD_UPGRADE_CONFIG.maxPowerBonus, rawPower).toFixed(4));
    const isCapped = powerBonus >= GOLD_UPGRADE_CONFIG.maxPowerBonus;

    return {
      level: lvl,
      powerBonus,
      hasteBonus: 0,
      powerPct: Math.round(powerBonus * 100),
      hastePct: 0,
      nextCost: getGoldUpgradeCost(lvl),
      isCapped
    };
  }

  // ==================== 戰鬥攻防平衡（85% 護盾抵擋＋15% 穿盾扣血＋護盾無上限＋80% 爆盾消耗＋時間狂暴） ====================
  const COMBAT_BALANCE_CONFIG = {
    shieldGainMultiplier: 0.82,       // 裝備產盾係數
    shieldAbsorbRatio: 0.85,          // 護盾最多抵擋 85% 傷害，剩餘 15% 必扣本體 HP（凸顯回血與血量上限價值）
    maxShieldHpMultiplier: null,      // 護盾不設上限
    shieldDetonateConsumeRatio: 0.80, // 觸發【護盾引爆】時消耗現有護盾的 80%（不再降產盾效率）
    detonateOverheatSec: 0,           // 已取消爆盾過熱懲罰
    detonateOverheatShieldMult: 1.0,  // 爆盾後維持 100% 正常產盾
    shieldDecayIntervalSec: 2.0,      // 每 2 秒自然衰減部分護盾（開局 2 秒保護期不衰減）
    shieldDecayRatio: 0.08,           // 每次衰減目前護盾 8%
    shieldDecayMinFlat: 3,            // 至少衰減 3 點
    bossPhaseShieldShredStep: 0.16,   // Boss 第 2 階段起每升 1 階對護盾額外 +16% 破盾傷害
    bossEnrageExpStep: 0.16           // 第 3 階段起每升 1 階額外乘算 ×1.16 狂暴增傷，迫使玩家兼顧輸出與生存
  };

  function computeMaxTeamShield() {
    return null; // 護盾不設上限
  }

  /**
   * 計算 Boss 受擊後的護盾抵擋與 15% 穿盾實扣血（讓護盾、回血、血量上限各自具備不可替代性）
   */
  function resolveIncomingDamageWithShieldLeak(afterWeakenDamage, currentShield, shredMult = 1.0, absorbRatio = COMBAT_BALANCE_CONFIG.shieldAbsorbRatio) {
    const raw = Math.max(1, Math.round(Number(afterWeakenDamage) || 1));
    const sh = Math.max(0, Math.floor(Number(currentShield) || 0));
    const shred = Math.max(1, Number(shredMult) || 1);
    const ratio = clamp(Number(absorbRatio) || 0.85, 0.5, 1.0);

    if (sh <= 0) {
      return { blocked: 0, hpLost: raw, shieldRemaining: 0, leakedHp: 0 };
    }

    const shieldable = Math.floor(raw * ratio);
    const mandatoryLeak = Math.max(1, raw - shieldable);
    const shieldCostForMaxBlock = Math.round(shieldable * shred);

    if (sh >= shieldCostForMaxBlock) {
      return {
        blocked: shieldCostForMaxBlock,
        hpLost: mandatoryLeak,
        shieldRemaining: sh - shieldCostForMaxBlock,
        leakedHp: mandatoryLeak
      };
    }

    const absorbedRaw = Math.floor(sh / shred);
    const overflowRaw = Math.max(0, shieldable - absorbedRaw);
    return {
      blocked: sh,
      hpLost: Math.max(1, mandatoryLeak + overflowRaw),
      shieldRemaining: 0,
      leakedHp: mandatoryLeak
    };
  }

  /**
   * 計算 Boss 隨時間進入狂暴階段的攻擊力與攻速（第 3 階段起進入時間加速狂暴，杜絕純龜拖台錢）
   */
  function computeBossPhaseAttack(baseAtk, phaseAtkStep, phase = 1) {
    const ph = Math.max(1, Math.floor(Number(phase) || 1));
    const linear = (Number(baseAtk) || 30) + (ph - 1) * (Number(phaseAtkStep) || 18);
    if (ph <= 2) return Math.round(linear);
    const enrageMult = Math.pow(1 + COMBAT_BALANCE_CONFIG.bossEnrageExpStep, ph - 2);
    return Math.round(linear * enrageMult);
  }

  function computeShieldDecay(currentShield, elapsedTimeSec = 0) {
    const sh = Math.max(0, Number(currentShield) || 0);
    if (sh <= 0 || elapsedTimeSec < 2.0) return 0;
    const decay = Math.max(COMBAT_BALANCE_CONFIG.shieldDecayMinFlat, Math.round(sh * COMBAT_BALANCE_CONFIG.shieldDecayRatio));
    return Math.min(sh, decay);
  }

  function computeBossShieldShredMultiplier(bossPhase = 1) {
    const ph = Math.max(1, Math.floor(Number(bossPhase) || 1));
    const extra = ph >= 3 ? (ph - 2) * 0.08 : 0;
    return Number((1 + Math.max(0, ph - 1) * COMBAT_BALANCE_CONFIG.bossPhaseShieldShredStep + extra).toFixed(2));
  }

  // ==================== 秘術師【魔印銘刻＋淨化反噬】（解決後期 Boss 高頻淨化讓純負面流無用的痛點） ====================
  function computeArcanistCleanseDefense({ baseCleanseRatio = 0.70, arcanistCount = 0, resonanceStacks = 0, totalCleansedStacks = 0, allyBonus = 0 } = {}) {
    const cnt = Math.max(0, Math.floor(Number(arcanistCount) || 0));
    const resistFactor = cnt > 0 ? Math.min(0.60, 0.42 + (cnt - 1) * 0.10) : 0;
    const effectiveCleanseRatio = Number(clamp((Number(baseCleanseRatio) || 0.7) * (1 - resistFactor), 0.15, 0.90).toFixed(3));
    const cleansed = Math.max(0, Math.floor(Number(totalCleansedStacks) || 0));
    const res = Math.max(0, Number(resonanceStacks) || 0);
    const backlashDamage = cnt > 0 && cleansed > 0
      ? Math.round(cleansed * (16 + Math.min(16, (cnt - 1) * 4)) * (1 + res * 0.025 + Math.max(0, allyBonus) * 0.6))
      : 0;
    return {
      effectiveCleanseRatio,
      resistPct: Math.round(resistFactor * 100),
      backlashDamage
    };
  }

  // ==================== 新職業 1：召靈師【召喚編隊（上限 6 隻、滿編合體升階至 Lv.5，效能 O(6) 零卡頓）】 ====================
  const SUMMON_FLEET_CONFIG = {
    maxActiveSummons: 6,
    maxTier: 5,
    tierPowerStep: 0.28,    // 每次合體升階威力 +28%（Lv.5 = ×2.12）
    spiritPowerPerStack: 0.06 // 每層【靈能連結】讓所有召喚獸效能 +6%
  };

  const SUMMON_ARCHETYPES = {
    spirit_blade: { id: 'spirit_blade', name: '靈劍傀儡', icon: '⚔️', color: '#38bdf8', role: 'dps',     baseInterval: 1.9, baseDmg: 15, baseShield: 0,  baseHeal: 0,  duration: 16, addDebuff: null },
    stone_golem:  { id: 'stone_golem',  name: '岩靈守衛', icon: '🪨', color: '#60a5fa', role: 'tank',    baseInterval: 2.4, baseDmg: 8,  baseShield: 12, baseHeal: 0,  duration: 18, addBuff: { id: 'thorns', stacks: 1 } },
    sylph_wisp:   { id: 'sylph_wisp',   name: '翠風精靈', icon: '🧚', color: '#34d399', role: 'support', baseInterval: 2.3, baseDmg: 6,  baseShield: 0,  baseHeal: 9,  duration: 18, stamGain: 5 },
    ember_chick:  { id: 'ember_chick',  name: '炎鳳幼雛', icon: '🐤', color: '#fb923c', role: 'dot',     baseInterval: 2.0, baseDmg: 12, baseShield: 0,  baseHeal: 0,  duration: 17, addDebuff: { id: 'scorch', stacks: 2 } },
    volt_drone:   { id: 'volt_drone',   name: '星雷機蜂', icon: '🐝', color: '#facc15', role: 'dps',     baseInterval: 1.5, baseDmg: 13, baseShield: 0,  baseHeal: 0,  duration: 15, addDebuff: { id: 'mark', stacks: 1 } },
    astral_dragon:{ id: 'astral_dragon',name: '終焉星靈龍', icon: '🐉', color: '#c084fc', role: 'boss',  baseInterval: 2.1, baseDmg: 28, baseShield: 10, baseHeal: 8,  duration: 22, addDebuff: { id: 'vulnerable', stacks: 2 } }
  };

  /**
   * 召喚編隊新增／合體升階（嚴格上限 6 隻：已有同類型或達 6 隻上限時直接合體升階並刷新時間，確保效能永不爆炸）
   */
  function upsertSummonUnit(fleet, { typeId = 'spirit_blade', ownerId = null, ownerName = '召靈師', ownerColor = '#06b6d4', powerBonus = 0, durationBonus = 0 } = {}, nowSec = 0) {
    const list = Array.isArray(fleet) ? fleet : [];
    const arch = SUMMON_ARCHETYPES[typeId] || SUMMON_ARCHETYPES.spirit_blade;
    const duration = Math.max(8, arch.duration + (Number(durationBonus) || 0));

    // 1. 若已有同類型召喚獸（同玩家優先，否則全隊同類型），直接合體升階
    let existing = list.find((u) => u.typeId === arch.id && u.ownerId === ownerId);
    if (!existing && list.length >= SUMMON_FLEET_CONFIG.maxActiveSummons) {
      existing = list.find((u) => u.typeId === arch.id)
        || [...list].sort((a, b) => (a.tier - b.tier) || (a.expiresAt - b.expiresAt))[0];
    }

    if (existing) {
      const prevTier = existing.tier || 1;
      existing.tier = Math.min(SUMMON_FLEET_CONFIG.maxTier, prevTier + 1);
      existing.expiresAt = Math.max(existing.expiresAt || 0, nowSec + duration);
      existing.maxDuration = Math.max(existing.maxDuration || duration, duration);
      existing.powerBonus = Math.max(existing.powerBonus || 0, Number(powerBonus) || 0);
      return { action: existing.tier > prevTier ? 'upgraded' : 'refreshed', unit: existing };
    }

    const unit = {
      id: `sum_${arch.id}_${Math.floor(nowSec * 1000)}_${list.length}`,
      typeId: arch.id,
      name: arch.name,
      icon: arch.icon,
      color: arch.color,
      role: arch.role,
      ownerId,
      ownerName,
      ownerColor,
      tier: 1,
      powerBonus: Number(powerBonus) || 0,
      interval: arch.baseInterval,
      cdElapsed: arch.baseInterval * 0.45,
      createdAt: nowSec,
      expiresAt: nowSec + duration,
      maxDuration: duration
    };
    list.push(unit);
    return { action: 'spawned', unit };
  }

  function computeSummonOutput(unit, spiritStacks = 0, hasteStacks = 0, mightStacks = 0) {
    const arch = SUMMON_ARCHETYPES[unit && unit.typeId] || SUMMON_ARCHETYPES.spirit_blade;
    const tier = clamp(Math.floor(Number(unit && unit.tier) || 1), 1, SUMMON_FLEET_CONFIG.maxTier);
    const tierMult = 1 + (tier - 1) * SUMMON_FLEET_CONFIG.tierPowerStep;
    const spiritMult = 1 + Math.max(0, Number(spiritStacks) || 0) * SUMMON_FLEET_CONFIG.spiritPowerPerStack;
    const ownerMult = 1 + Math.max(0, Number(unit && unit.powerBonus) || 0);
    const totalMult = tierMult * spiritMult * ownerMult;
    const effectiveInterval = Number(Math.max(0.75, arch.baseInterval / (1 + Math.min(50, Math.max(0, Number(hasteStacks) || 0)) * 0.012)).toFixed(2));
    return {
      dmg: arch.baseDmg > 0 ? Math.round((arch.baseDmg + Math.max(0, Number(mightStacks) || 0) * 0.8) * totalMult) : 0,
      shield: arch.baseShield > 0 ? Math.round(arch.baseShield * totalMult * COMBAT_BALANCE_CONFIG.shieldGainMultiplier) : 0,
      heal: arch.baseHeal > 0 ? Math.round(arch.baseHeal * totalMult) : 0,
      stamGain: arch.stamGain ? Math.round(arch.stamGain * (1 + (tier - 1) * 0.15)) : 0,
      effectiveInterval,
      arch
    };
  }

  // ==================== 新職業 2：猩紅契約師【自殘獻祭＋背水高上限＋血盾反哺＋25s 不屈免死容錯】 ====================
  const BLOODMAGE_CONFIG = {
    minRemainHpRatio: 0.08,     // 自殘永遠至少保留 8% Max HP，絕不會自己把自己扣死
    bloodShieldConvert: 0.65,   // 獻祭扣掉的 HP 有 65% 立即轉為臨時護盾（讓你穩穩待在危險高傷血線）
    maxMissingBoostPct: 0.85,   // 最多計算 85% 已損失血量
    missingDmgScale: 1.15,      // 最高近 ×1.98 背水傷害倍率（全遊戲 6-7 件成形最高上限）
    undyingCooldownSec: 25,     // 不屈契約防秒殺冷卻 25 秒
    undyingLockHpRatio: 0.15,   // 觸發不屈時鎖血 15% Max HP
    undyingShieldRatio: 0.28    // 並立刻賦予 28% Max HP 緊急血盾
  };

  function computeBloodmageMissingHpMultiplier(currentHp, maxHp) {
    const maxH = Math.max(1, Number(maxHp) || 320);
    const curH = clamp(Number(currentHp) || 0, 0, maxH);
    const missingPct = clamp(1 - curH / maxH, 0, BLOODMAGE_CONFIG.maxMissingBoostPct);
    return Number((1 + missingPct * BLOODMAGE_CONFIG.missingDmgScale).toFixed(3));
  }

  function computeSelfSacrificeOutcome(currentHp, maxHp, sacrificePct = 0.06, shieldConvertRatio = BLOODMAGE_CONFIG.bloodShieldConvert) {
    const maxH = Math.max(1, Number(maxHp) || 320);
    const curH = clamp(Number(currentHp) || 0, 0, maxH);
    const minRemain = Math.max(1, Math.round(maxH * BLOODMAGE_CONFIG.minRemainHpRatio));
    const desired = Math.max(1, Math.round(maxH * clamp(Number(sacrificePct) || 0.06, 0.01, 0.25)));
    const actualLost = Math.max(0, Math.min(desired, Math.max(0, curH - minRemain)));
    const nextHp = Math.max(minRemain, curH - actualLost);
    const shieldGained = actualLost > 0 ? Math.max(1, Math.round(actualLost * clamp(Number(shieldConvertRatio) || 0.65, 0, 1))) : 0;
    const pactStacks = actualLost > 0 ? Math.max(1, Math.round(actualLost / Math.max(10, maxH * 0.03))) : 0;
    return {
      actualLost,
      nextHp,
      shieldGained,
      pactStacks,
      missingHpMult: computeBloodmageMissingHpMultiplier(nextHp, maxH)
    };
  }

  // ==================== 關卡開局／換關防護護盾（防高攻 Boss 開局秒殺，同時不過度寬鬆） ====================
  const STAGE_TRANSITION_CONFIG = {
    entryShieldAtkMult: 1.25,      // 進關獲得約 Boss 攻擊力 1.25 倍的開局防護盾（保住首擊不秒殺）
    minEntryShield: 36,            // 最低開局護盾保底
    carryShieldRatio: 0.40,        // 換關時最多繼承上關剩餘護盾的 40%（取較高值）
    maxCarryAtkMult: 1.85,         // 繼承護盾上限為新 Boss 攻擊力的 1.85 倍
    openingGraceSec: 1.8,          // Boss 首擊延遲 1.8 秒，讓防具/奶裝先啟動
    nextStageCdPrecharge: 0.35     // 換關時棋盤道具預充 35% 冷卻進度
  };

  function computeStageEntryProtection(bossAttackDamage, previousShield = 0) {
    const atk = Math.max(10, Number(bossAttackDamage) || 24);
    const baseEntryShield = Math.max(
      STAGE_TRANSITION_CONFIG.minEntryShield,
      Math.round(atk * STAGE_TRANSITION_CONFIG.entryShieldAtkMult)
    );
    const prev = Math.max(0, Number(previousShield) || 0);
    const carriedShield = Math.min(
      Math.round(atk * STAGE_TRANSITION_CONFIG.maxCarryAtkMult),
      Math.round(prev * STAGE_TRANSITION_CONFIG.carryShieldRatio)
    );
    return {
      shield: Math.max(baseEntryShield, carriedShield),
      baseEntryShield,
      carriedShield,
      graceSec: STAGE_TRANSITION_CONFIG.openingGraceSec,
      cdPrecharge: STAGE_TRANSITION_CONFIG.nextStageCdPrecharge
    };
  }

  // ==================== 瀏覽器端特效強度分級（100% / 70% / 50% / 30% / 0%） ====================
  const VFX_LEVELS = [100, 70, 50, 30, 0];

  function normalizeVfxLevel(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 100;
    let best = 100;
    let bestDist = Infinity;
    for (const lv of VFX_LEVELS) {
      const d = Math.abs(lv - n);
      if (d < bestDist) {
        bestDist = d;
        best = lv;
      }
    }
    return best;
  }

  function getVfxProfile(rawLevel = 100) {
    const level = normalizeVfxLevel(rawLevel);
    const ratio = level / 100;
    return {
      level,
      ratio,
      maxFloatingTexts: level === 0 ? 0 : Math.max(8, Math.round(40 * ratio)),
      maxSlashVfx: level === 0 ? 0 : Math.max(4, Math.round(24 * ratio)),
      maxCoopVfx: level === 0 ? 0 : Math.max(2, Math.round(10 * ratio)),
      coopParticleCount: level === 0 ? 0 : Math.max(4, Math.round(18 * ratio)),
      slashSpawnChance: ratio,
      floatTextSampleRate: level === 0 ? 0 : Math.min(1, ratio + 0.15),
      enableShake: level >= 50,
      enableHitFlash: level >= 30,
      enableBoardStickers: level >= 30,
      enableDomPops: level >= 50,
      enableTriggerAnim: level >= 30,
      enableCallouts: level >= 30,
      enablePlacementJuice: level >= 30,
      maxProjectiles: level === 0 ? 0 : Math.max(3, Math.round(14 * ratio)),
      maxCoins: level === 0 ? 0 : Math.max(4, Math.round(12 * ratio)),
      bossPortraitFps: level === 0 ? 6 : level <= 30 ? 12 : 24
    };
  }

  /**
   * 產生精簡且可讀的傷害計算公式字串（供戰報滑鼠懸停 Tooltip 顯示）
   */
  function buildDamageFormulaBreakdown(p = {}) {
    const parts = [];
    const base = Math.round(Number(p.baseDamage) || 0);
    if (base > 0) parts.push(`基礎 ${base}`);
    if (p.adjDamage > 0) parts.push(`鄰近星號 +${Math.round(p.adjDamage)}`);
    if (p.mightBonus > 0) parts.push(`戰意 +${Math.round(p.mightBonus)}`);
    if (p.resonanceBonus > 0) parts.push(`魔力共鳴 +${Math.round(p.resonanceBonus)}`);
    if (p.comboScaleBonus > 0) parts.push(`道具聯動 +${Math.round(p.comboScaleBonus)}`);

    const mults = [];
    if (p.classPct > 0) mults.push(`職業 +${p.classPct}%`);
    if (p.upgradePct > 0) mults.push(`淬鍊 +${p.upgradePct}%`);
    if (p.empowerPct > 0) mults.push(`賦能 +${p.empowerPct}%`);
    if (p.vulnerablePct > 0) mults.push(`破甲 +${p.vulnerablePct}%`);
    if (p.mutationMult && p.mutationMult !== 1) mults.push(`突變 ×${Number(p.mutationMult).toFixed(2)}`);

    let expr = parts.length ? `(${parts.join(' + ')})` : '特效傷害';
    if (mults.length) expr += ` × [${mults.join(' · ')}]`;
    if (p.comboBurst > 0) expr += ` + 引爆 ${Math.round(p.comboBurst)}`;
    if (p.isCrit) expr += ' × 暴擊 1.65';
    if (p.isComboStrike) expr += ' × 連擊追加';
    if (p.armorFlat > 0 && base > 0) expr += ` − 頭目減傷 ${p.armorFlat}`;
    if (p.markBonus > 0) expr += ` + 獵印穿透 ${p.markBonus}`;
    if (p.coopBonus > 0) expr += ` + 團隊連攜 ${Math.round(p.coopBonus)}`;
    expr += ` ＝ ${Math.round(Number(p.finalDamage) || 0)}`;
    return expr;
  }

  // ==================== 團隊共用資源【混沌星塵 (Chaos Dust)】與【命運大輪盤】 ====================
  const CHAOS_DUST_CONFIG = {
    initial: 3,
    max: 10,
    rouletteCost: 2,
    gainOnPhaseBreak: 1,
    gainOnCoopReaction: 1,
    coopGainCooldownSec: 2.5
  };

  function clampChaosDust(val) {
    return Math.max(0, Math.min(CHAOS_DUST_CONFIG.max, Math.floor(Number(val) || 0)));
  }

  // 12 種合乎邏輯、上下限嚴格受控的混沌突變詞條（5 正向 / 4 雙刃劍 / 3 負向翻車）
  const CHAOS_MUTATIONS = [
    // 正向增幅 (blessed)
    {
      id: 'chaos_sharpen',
      name: '混沌銳化',
      icon: '🔥',
      tier: 'blessed',
      color: '#f59e0b',
      powerMult: 1.22,
      hasteBonus: 0,
      staminaMult: 1.0,
      summary: '效能（傷/盾/療）+22%'
    },
    {
      id: 'chaos_efficient',
      name: '節能結晶',
      icon: '💎',
      tier: 'blessed',
      color: '#38bdf8',
      requiresStamina: true,
      powerMult: 1.0,
      hasteBonus: 0.08,
      staminaMult: 0.72,
      summary: '體力消耗 -28%，冷卻 +8%'
    },
    {
      id: 'chaos_star_resonance',
      name: '星辰共鳴',
      icon: '✨',
      tier: 'blessed',
      color: '#c084fc',
      powerMult: 1.08,
      hasteBonus: 0.08,
      staminaMult: 1.0,
      extraBuff: { id: 'haste', stacks: 1 },
      summary: '效能 +8%、冷卻 +8%，觸發附帶 +1【迅捷】'
    },
    {
      id: 'chaos_crimson_edge',
      name: '猩紅異變',
      icon: '🩸',
      tier: 'blessed',
      color: '#fb7185',
      powerMult: 1.12,
      hasteBonus: 0,
      staminaMult: 1.0,
      extraDebuff: { id: 'bleed', stacks: 2 },
      summary: '效能 +12%，觸發額外施加 2 層【流血】'
    },
    {
      id: 'chaos_void_mending',
      name: '虛空生機',
      icon: '🌿',
      tier: 'blessed',
      color: '#4ade80',
      powerMult: 1.06,
      hasteBonus: 0.06,
      staminaMult: 1.0,
      extraHeal: 6,
      summary: '效能 +6%、冷卻 +6%，觸發額外治療 6 HP'
    },

    // 高風險雙刃劍 (volatile)
    {
      id: 'chaos_overclock',
      name: '過載加速',
      icon: '⚡',
      tier: 'volatile',
      color: '#e879f9',
      powerMult: 1.0,
      hasteBonus: 0.22,
      staminaMult: 1.18,
      summary: '冷卻速度 +22%，但體力消耗 +18%'
    },
    {
      id: 'chaos_heavy_glass',
      name: '狂暴重鑄',
      icon: '🌀',
      tier: 'volatile',
      color: '#a855f7',
      powerMult: 1.32,
      hasteBonus: -0.16,
      staminaMult: 1.05,
      summary: '單次效能 +32%，但冷卻變慢 -16%'
    },
    {
      id: 'chaos_rapid_light',
      name: '急速輕量化',
      icon: '⚙️',
      tier: 'volatile',
      color: '#2dd4bf',
      powerMult: 0.84,
      hasteBonus: 0.26,
      staminaMult: 0.88,
      summary: '冷卻 +26%、減耗 12%，但單次效能 -16%'
    },
    {
      id: 'chaos_gambler_skew',
      name: '命運偏斜',
      icon: '🎲',
      tier: 'volatile',
      color: '#f43f5e',
      powerMult: 1.26,
      hasteBonus: 0,
      staminaMult: 1.25,
      extraDebuff: { id: 'vulnerable', stacks: 1 },
      summary: '效能 +26% 並附帶 +1【破甲】，但耗體 +25%'
    },

    // 負向衰變／翻車 (cursed)
    {
      id: 'chaos_dull',
      name: '混沌鈍化',
      icon: '🪨',
      tier: 'cursed',
      color: '#94a3b8',
      powerMult: 0.82,
      hasteBonus: 0,
      staminaMult: 1.0,
      summary: '突變翻車！效能下降 -18%（可再骰重洗）'
    },
    {
      id: 'chaos_sluggish',
      name: '時空滯緩',
      icon: '🐌',
      tier: 'cursed',
      color: '#64748b',
      powerMult: 1.0,
      hasteBonus: -0.20,
      staminaMult: 1.0,
      summary: '突變翻車！冷卻速度減慢 -20%'
    },
    {
      id: 'chaos_leak',
      name: '魔力滲漏',
      icon: '💧',
      tier: 'cursed',
      color: '#60a5fa',
      powerMult: 0.90,
      hasteBonus: -0.08,
      staminaMult: 1.24,
      summary: '突變翻車！效能 -10%、冷卻 -8%、耗體 +24%'
    }
  ];

  function rollChaosMutation(itemDef, rng = Math.random, prevMutationId = null) {
    const hasStamina = Boolean(itemDef && itemDef.staminaCost > 0);
    const hasCooldown = Boolean(itemDef && itemDef.cooldown > 0);
    let pool = CHAOS_MUTATIONS.filter((m) => {
      if (m.requiresStamina && !hasStamina) return false;
      if (!hasCooldown && m.powerMult === 1.0 && m.hasteBonus !== 0 && !m.extraBuff && !m.extraDebuff) return false;
      if (prevMutationId && m.id === prevMutationId) return false;
      return true;
    });
    if (pool.length === 0) pool = CHAOS_MUTATIONS;
    const picked = pool[Math.floor(rng() * pool.length)] || CHAOS_MUTATIONS[0];
    return {
      ...picked,
      powerMult: Math.max(0.80, Math.min(1.35, picked.powerMult)),
      hasteBonus: Math.max(-0.22, Math.min(0.28, picked.hasteBonus)),
      staminaMult: Math.max(0.70, Math.min(1.30, picked.staminaMult))
    };
  }

  /**
   * 命運大輪盤目標篩選：排除已鎖定保護（chaosLocked === true）的裝備
   */
  function pickChaosRouletteTarget(boardItems, rng = Math.random) {
    const list = Array.isArray(boardItems) ? boardItems : [];
    const eligible = list.filter((it) => it && !it.chaosLocked);
    const lockedCount = list.length - eligible.length;
    if (eligible.length === 0) {
      return { target: null, eligibleCount: 0, lockedCount };
    }
    const idx = Math.floor(rng() * eligible.length);
    return {
      target: eligible[Math.min(eligible.length - 1, Math.max(0, idx))],
      eligibleCount: eligible.length,
      lockedCount
    };
  }

  /**
   * 商店刷新合併：保留尚未購買且玩家已凍結（locked: true）的商品格
   */
  function mergeShopWithFrozenSlots(currentShop, freshShop) {
    const cur = Array.isArray(currentShop) ? currentShop : [];
    const fresh = Array.isArray(freshShop) ? freshShop : [];
    return fresh.map((slot, idx) => {
      const prev = cur[idx];
      if (prev && prev.locked && !prev.bought) {
        return { ...prev, locked: true };
      }
      return { ...slot, locked: false };
    });
  }

  // 隊友一鍵應援／吹捧反應白名單（輕量回饋、不洗聊天室）
  const CHEER_REACTIONS = {
    '666':   { id: '666',   icon: '👏', label: '666',     color: '#fde047' },
    fire:    { id: 'fire',  icon: '🔥', label: '太神啦',  color: '#fb923c' },
    heart:   { id: 'heart', icon: '💖', label: '感謝Carry', color: '#f472b6' },
    lul:     { id: 'lul',   icon: '😂', label: '笑死',    color: '#38bdf8' }
  };

  /**
   * 產生過關／團滅時的趣味 MVP 稱號列表（最多 3 個不重複焦點）
   */
  function buildStageMvpAwards(playerStatsList) {
    const list = Array.isArray(playerStatsList) ? playerStatsList.filter(Boolean) : [];
    if (list.length === 0) return [];
    const awards = [];

    const byDmg = [...list].sort((a, b) => (b.totalDamage || 0) - (a.totalDamage || 0));
    if (byDmg[0] && (byDmg[0].totalDamage || 0) > 0) {
      awards.push({
        badge: '👑 輸出王',
        playerName: byDmg[0].name,
        detail: `${Math.round(byDmg[0].totalDamage).toLocaleString()} 傷害${byDmg[0].sharePct ? ` (${byDmg[0].sharePct}%)` : ''}`,
        color: '#fb923c'
      });
    }

    const byShield = [...list].sort((a, b) => (b.totalShield || 0) - (a.totalShield || 0));
    if (byShield[0] && (byShield[0].totalShield || 0) >= 30) {
      awards.push({
        badge: '🛡️ 移動長城',
        playerName: byShield[0].name,
        detail: `提供 ${Math.round(byShield[0].totalShield).toLocaleString()} 護盾`,
        color: '#60a5fa'
      });
    }

    const byHeal = [...list].sort((a, b) => (b.totalHeal || 0) - (a.totalHeal || 0));
    if (byHeal[0] && (byHeal[0].totalHeal || 0) >= 30) {
      awards.push({
        badge: '💚 救命恩人',
        playerName: byHeal[0].name,
        detail: `治療 ${Math.round(byHeal[0].totalHeal).toLocaleString()} HP`,
        color: '#4ade80'
      });
    }

    return awards.slice(0, 3);
  }

  // 棋盤左側「主戰角色」動態舞台名單與動作回饋規則（初音／夢子／蕾米／芙蘭／靈夢）
  const MAIN_FIGHTER_IDS = ['miku', 'yumeko', 'remilia', 'flandre', 'reimu'];
  const MAIN_FIGHTERS = {
    miku: {
      id: 'miku',
      shortName: '初音',
      name: '初音・蒼音歌姬',
      title: '音律連奏主戰',
      accent: '#2dd4bf',
      accent2: '#38bdf8',
      glow: 'rgba(45, 212, 191, 0.48)',
      weaponLabel: '蒼音大蔥麥克風',
      searchKeyword: '蒼音',
      particles: ['♪', '♫', '✦', '🎵'],
      lines: {
        attack: ['蒼音連奏♪', '雙馬尾全開！', '節拍加速♪'],
        crit:   ['未來安可爆發♪', '滿格音浪全開！'],
        coop:   ['全場大合唱安可♪', '音律共鳴最大出力！'],
        heal:   ['治癒旋律♪', '補滿元氣吧！'],
        hurt:   ['嗚哇！撐住！', '別打斷節奏啦！'],
        victory:['LIVE 大成功♪', '完美謝幕！'],
        poke:   ['要開始合奏了嗎♪', '再多放幾把大蔥吧♪', '節拍準備就緒！']
      }
    },
    yumeko: {
      id: 'yumeko',
      shortName: '夢子',
      name: '夢子・緋瞳賭后',
      title: '狂賭王牌主戰',
      accent: '#f43f5e',
      accent2: '#fbbf24',
      glow: 'rgba(244, 63, 94, 0.50)',
      weaponLabel: '緋紅同花順王牌',
      searchKeyword: '緋瞳',
      particles: ['♠', '♥', '♦', '🎲'],
      lines: {
        attack: ['來豪賭一場吧♥', '同花順出擊！', '再加注一點♪'],
        crit:   ['全押大獲全勝♥', '這就是狂賭的快感！'],
        coop:   ['狂宴全押連攜♥', '命運籌碼翻倍！'],
        heal:   ['籌碼回補囉♥', '賭局才剛開始呢'],
        hurt:   ['呼呼…好刺激呢♥', '越危險越興奮♪'],
        victory:['完美的勝局呢♥', '通殺全場！'],
        poke:   ['今晚要下多少注呢♥', '命運輪盤轉起來！', '讓我看看你的底牌♪']
      }
    },
    remilia: {
      id: 'remilia',
      shortName: '蕾米',
      name: '蕾米・紅魔大小姐',
      title: '緋紅神槍主戰',
      accent: '#e11d48',
      accent2: '#c084fc',
      glow: 'rgba(225, 29, 72, 0.52)',
      weaponLabel: '神槍・岡格尼爾',
      searchKeyword: '紅魔',
      particles: ['🦇', '✦', '🌙', '🩸'],
      lines: {
        attack: ['岡格尼爾貫穿！', '命運由我改寫！', '紅月降臨！'],
        crit:   ['神槍・命運終結！', '臣服於紅魔吧！'],
        coop:   ['紅月命運共鳴！', '夜之女王的審判！'],
        heal:   ['優雅紅茶時間♪', '血月賜福'],
        hurt:   ['區區凡人竟敢…！', '弄皺我的洋裝了！'],
        victory:['理所當然的勝利♪', '命運早已注定'],
        poke:   ['我的命運可不會輸喔', '這場戰鬥挺有趣的嘛', '紅魔館的威嚴！']
      }
    },
    flandre: {
      id: 'flandre',
      shortName: '芙蘭',
      name: '芙蘭・紅魔二小姐',
      title: '七彩晶翼主戰',
      accent: '#f59e0b',
      accent2: '#ec4899',
      glow: 'rgba(245, 158, 11, 0.52)',
      weaponLabel: '魔劍・萊瓦汀',
      searchKeyword: '芙蘭',
      particles: ['💎', '✦', '🔥', '🌈'],
      lines: {
        attack: ['一起來玩嘛♪', '萊瓦汀揮斬！', '砰的一聲喔！'],
        crit:   ['禁忌・四重存在！', '全部捏碎囉♪'],
        coop:   ['七彩晶翼全開！', '煙火超漂亮的對吧♪'],
        heal:   ['果醬塔好好吃♪', '體力恢復滿檔！'],
        hurt:   ['好痛！我要生氣囉！', '不准欺負芙蘭！'],
        victory:['玩得超開心♪', '下次再來玩喔！'],
        poke:   ['陪芙蘭玩一下嘛♪', '七彩翅膀亮晶晶！', '準備好爆破了嗎？']
      }
    },
    reimu: {
      id: 'reimu',
      shortName: '靈夢',
      name: '靈夢・樂園紅白巫女',
      title: '夢想封印主戰',
      accent: '#ef4444',
      accent2: '#f8fafc',
      glow: 'rgba(239, 68, 68, 0.48)',
      weaponLabel: '博麗御幣・陰陽玉',
      searchKeyword: '靈夢',
      particles: ['☯', '🎴', '✦', '🌸'],
      lines: {
        attack: ['靈符・退散！', '陰陽玉突擊！', '快點解決收工！'],
        crit:   ['夢想封印・全開！', '異變解決完畢！'],
        coop:   ['博麗大結界展開！', '七色光玉齊射！'],
        heal:   ['博麗結界守護！', '淨化恢復！'],
        hurt:   ['嘖、這傢伙好煩！', '別弄壞神社啊！'],
        victory:['記得投香油錢喔♪', '異變解決，喝茶去～'],
        poke:   ['賽錢箱還空著呢…', '今天也要努力除靈', '有香油錢就全力上！']
      }
    }
  };

  function normalizeMainFighterId(id) {
    const key = String(id || '').trim().toLowerCase();
    return MAIN_FIGHTERS[key] ? key : 'miku';
  }

  const FIGHTER_ACTION_SPECS = {
    attack:  { action: 'attack',  durationMs: 420,  priority: 1 },
    heal:    { action: 'heal',    durationMs: 520,  priority: 1 },
    poke:    { action: 'poke',    durationMs: 650,  priority: 2 },
    hurt:    { action: 'hurt',    durationMs: 480,  priority: 3 },
    crit:    { action: 'crit',    durationMs: 780,  priority: 4 },
    coop:    { action: 'coop',    durationMs: 920,  priority: 5 },
    victory: { action: 'victory', durationMs: 2400, priority: 6 }
  };

  function resolveMainFighterAction(fighterId, eventKind, rng = Math.random) {
    const f = MAIN_FIGHTERS[normalizeMainFighterId(fighterId)];
    const spec = FIGHTER_ACTION_SPECS[eventKind] || FIGHTER_ACTION_SPECS.attack;
    const pool = (f.lines && f.lines[spec.action]) || f.lines.attack;
    const idx = Math.floor(rng() * pool.length);
    return {
      fighterId: f.id,
      action: spec.action,
      durationMs: spec.durationMs,
      priority: spec.priority,
      accent: f.accent,
      accent2: f.accent2,
      line: pool[Math.min(pool.length - 1, Math.max(0, idx))]
    };
  }

  return {
    RARITY_ORDER,
    RARITY_DEFS,
    ITEM_TYPE_DEFS,
    ODDS_ANCHORS,
    SHOP_UPGRADE_CONFIG,
    SHOP_ODDS_BY_LEVEL,
    PLAYER_COLORS,
    HP_UPGRADE_CONFIG,
    SHOP_SOURCE_WEIGHTS,
    STAMINA_CONFIG,
    KEYWORD_STYLES,
    ANIME_TRIO_GUIDES,
    MAIN_FIGHTER_IDS,
    MAIN_FIGHTERS,
    PERSONAL_GOLD_CONFIG,
    SHOP_AUTO_REFRESH_SEC,
    GOLD_UPGRADE_CONFIG,
    COMBAT_BALANCE_CONFIG,
    SUMMON_FLEET_CONFIG,
    SUMMON_ARCHETYPES,
    BLOODMAGE_CONFIG,
    STAGE_TRANSITION_CONFIG,
    VFX_LEVELS,
    STATUS_STACK_CAPS,
    CHAOS_DUST_CONFIG,
    CHAOS_MUTATIONS,
    CHEER_REACTIONS,
    classifyItemRarity,
    getShopUpgradeCost,
    getShopUpgradeInfo,
    getShopRarityOdds,
    getHpUpgradeCost,
    getHpUpgradeInfo,
    computeTeamMaxHp,
    getPlayerColorByIndex,
    summarizeDamageSources,
    pickRarityByOdds,
    rollShopWithClassWeights,
    rollShopWithOdds,
    computeWeaponBaseStaminaCost,
    computeWeaponOverloadMultiplier,
    evaluateBoardStaminaProfile,
    getStatusStackCap,
    applyStatusStackDelta,
    computeBloodErosionCorruptScale,
    computeBloodErosionDamage,
    computeShieldDetonationDamage,
    computeLowHpVignetteParams,
    summarizeItemPool,
    filterCompendiumItems,
    pickCompanionTip,
    getPersonalStartGold,
    computeDamagePerPersonalGold,
    getBossMilestonePersonalGold,
    getStageClearPersonalGold,
    getGoldUpgradeCost,
    getGoldUpgradeBonus,
    computeMaxTeamShield,
    resolveIncomingDamageWithShieldLeak,
    computeBossPhaseAttack,
    computeShieldDecay,
    computeBossShieldShredMultiplier,
    computeArcanistCleanseDefense,
    upsertSummonUnit,
    computeSummonOutput,
    computeBloodmageMissingHpMultiplier,
    computeSelfSacrificeOutcome,
    computeStageEntryProtection,
    normalizeVfxLevel,
    getVfxProfile,
    buildDamageFormulaBreakdown,
    clampChaosDust,
    rollChaosMutation,
    pickChaosRouletteTarget,
    mergeShopWithFrozenSlots,
    buildStageMvpAwards,
    normalizeMainFighterId,
    resolveMainFighterAction
  };
});
