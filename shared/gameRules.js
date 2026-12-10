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

  // Boss 剩餘血量百分比 -> 商店四稀有度動態機率節點（線性插值，總和必為 100）
  const ODDS_ANCHORS = [
    { hpPct: 100, common: 65, rare: 25, epic: 8, legendary: 2 },
    { hpPct: 75, common: 50, rare: 30, epic: 15, legendary: 5 },
    { hpPct: 50, common: 32, rare: 33, epic: 24, legendary: 11 },
    { hpPct: 25, common: 16, rare: 29, epic: 33, legendary: 22 },
    { hpPct: 0, common: 8, rare: 22, epic: 38, legendary: 32 }
  ];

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
    '熾灼':     { color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.20)', border: '#d97706' },
    '獵印':     { color: '#fde047', bg: 'rgba(250, 204, 21, 0.20)', border: '#ca8a04' },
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
    '鄰近星號': { color: '#fef08a', bg: 'rgba(250, 204, 21, 0.18)', border: '#eab308' }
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

  /**
   * 根據 Boss 當前剩餘血量百分比（0~100）計算商店各稀有度整數百分比機率（保證總和 = 100）
   */
  function getShopRarityOdds(bossHpPercent) {
    const pct = clamp(Number.isFinite(bossHpPercent) ? bossHpPercent : 100, 0, 100);

    let hi = ODDS_ANCHORS[0];
    let lo = ODDS_ANCHORS[ODDS_ANCHORS.length - 1];
    for (let i = 0; i < ODDS_ANCHORS.length - 1; i++) {
      const a = ODDS_ANCHORS[i];
      const b = ODDS_ANCHORS[i + 1];
      if (pct <= a.hpPct && pct >= b.hpPct) {
        hi = a;
        lo = b;
        break;
      }
    }

    const span = hi.hpPct - lo.hpPct || 1;
    const t = clamp((hi.hpPct - pct) / span, 0, 1);

    const floored = {};
    const remainders = [];
    let sum = 0;

    for (const r of RARITY_ORDER) {
      const val = hi[r] + (lo[r] - hi[r]) * t;
      floored[r] = Math.floor(val);
      sum += floored[r];
      remainders.push({ r, frac: val - floored[r] });
    }

    remainders.sort((a, b) => b.frac - a.frac);
    let diff = 100 - sum;
    for (let i = 0; i < remainders.length && diff > 0; i++) {
      floored[remainders[i].r] += 1;
      diff -= 1;
    }

    return {
      bossHpPct: Number(pct.toFixed(1)),
      common: floored.common,
      rare: floored.rare,
      epic: floored.epic,
      legendary: floored.legendary
    };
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
   * 依 Boss 剩餘血量百分比 + 職業專屬權重抽選商店欄位：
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
    bossHpPercent = 100,
    rng = Math.random
  }) {
    const odds = getShopRarityOdds(bossHpPercent);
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
  function rollShopWithOdds(classBuckets, fullPool, slotsCount, bossHpPercent, rng = Math.random) {
    const odds = getShopRarityOdds(bossHpPercent);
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

  /**
   * 團隊連攜計算：回生 × 腐化 -> 【血蝕反應】
   * 將全隊回生/治療量的 convertRatio（預設 50%，可被團隊連攜道具增幅）轉化為無視護甲的血蝕傷害
   */
  function computeBloodErosionDamage(healAmount, corruptStacks, convertRatio = 0.5, allyClassBonus = 0) {
    const heal = Math.max(0, Number(healAmount) || 0);
    const corr = Math.max(0, Number(corruptStacks) || 0);
    if (heal <= 0 || corr <= 0) return 0;
    const ratio = clamp(Number(convertRatio) || 0.5, 0.25, 1.25);
    const corrScale = 1 + Math.min(1.5, corr * 0.08);
    const allyScale = 1 + Math.max(0, allyClassBonus);
    return Math.max(1, Math.round(heal * ratio * corrScale * allyScale));
  }

  /**
   * 團隊連攜計算：聖騎士【護盾引爆】
   */
  function computeShieldDetonationDamage(shieldConsumed, thornsStacks = 0, shieldMult = 1.4, thornsMult = 6, allyBonus = 0) {
    const shd = Math.max(0, Number(shieldConsumed) || 0);
    const th = Math.max(0, Number(thornsStacks) || 0);
    if (shd <= 0 && th <= 0) return 0;
    const raw = shd * shieldMult + th * thornsMult;
    return Math.max(1, Math.round(raw * (1 + Math.max(0, allyBonus))));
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

  return {
    RARITY_ORDER,
    RARITY_DEFS,
    ITEM_TYPE_DEFS,
    ODDS_ANCHORS,
    SHOP_SOURCE_WEIGHTS,
    STAMINA_CONFIG,
    KEYWORD_STYLES,
    classifyItemRarity,
    getShopRarityOdds,
    pickRarityByOdds,
    rollShopWithClassWeights,
    rollShopWithOdds,
    computeWeaponBaseStaminaCost,
    computeWeaponOverloadMultiplier,
    evaluateBoardStaminaProfile,
    computeBloodErosionDamage,
    computeShieldDetonationDamage,
    computeLowHpVignetteParams,
    summarizeItemPool,
    filterCompendiumItems
  };
});
