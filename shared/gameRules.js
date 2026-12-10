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
      weaponStamMin: 4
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
      weaponStamMin: 12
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

  // Boss 剩餘血量百分比 -> 商店四稀有度動態機率節點（線性插值，總和必為 100）
  const ODDS_ANCHORS = [
    { hpPct: 100, common: 65, rare: 25, epic: 8, legendary: 2 },
    { hpPct: 75, common: 50, rare: 30, epic: 15, legendary: 5 },
    { hpPct: 50, common: 32, rare: 33, epic: 24, legendary: 11 },
    { hpPct: 25, common: 16, rare: 29, epic: 33, legendary: 22 },
    { hpPct: 0, common: 8, rare: 22, epic: 38, legendary: 32 }
  ];

  // 嚴格體力控管與武器上限參數
  const STAMINA_CONFIG = {
    baseMaxStamina: 80,
    startStamina: 60,
    baseRegenPerSec: 3.6,
    weaponSoftCap: 3,
    pantingDuration: 1.15,
    minCostMultiplier: 0.35
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /**
   * 依道具費用（或顯式指定）歸類四個稀有度
   */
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

    const raw = {};
    const floored = {};
    const remainders = [];
    let sum = 0;

    for (const r of RARITY_ORDER) {
      const val = hi[r] + (lo[r] - hi[r]) * t;
      raw[r] = val;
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

  /**
   * 依機率表抽取單一稀有度
   */
  function pickRarityByOdds(odds, rng = Math.random) {
    const roll = rng() * 100;
    let acc = 0;
    for (const r of RARITY_ORDER) {
      acc += odds[r] || 0;
      if (roll < acc) return r;
    }
    return 'common';
  }

  /**
   * 依 Boss 剩餘血量百分比為指定職業抽取商店欄位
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

  /**
   * 計算武器調整後的基礎體力消耗（高階武器消耗顯著提升）
   * 非武器或 0 體力陷阱類道具維持原值
   */
  function computeWeaponBaseStaminaCost(rawStam, type, rarity) {
    const base = Number(rawStam) || 0;
    if (base <= 0 || type !== 'weapon') return base;
    const rDef = RARITY_DEFS[rarity] || RARITY_DEFS.common;
    const scaled = Math.max(rDef.weaponStamMin, base * rDef.weaponStamMult);
    return Math.round(scaled * 2) / 2;
  }

  /**
   * 多武器負荷懲罰倍率：
   * 1~3 把主力武器：1.00x（健康核心配置）
   * 4 把主力武器：1.28x（警戒負荷，需搭配回體/減耗輔助）
   * 5 把主力武器：1.68x（嚴重過載，未配輔助會頻繁喘氣）
   * 6+ 把主力武器：每多 1 把再 +0.48x
   */
  function computeWeaponOverloadMultiplier(activeWeaponCount) {
    const count = Math.max(0, Math.floor(Number(activeWeaponCount) || 0));
    if (count <= STAMINA_CONFIG.weaponSoftCap) return 1.0;
    if (count === 4) return 1.28;
    if (count === 5) return 1.68;
    return Number((1.68 + (count - 5) * 0.48).toFixed(2));
  }

  /**
   * 評估目前背包上的主力武器數、負荷倍率與體力收支
   */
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

  return {
    RARITY_ORDER,
    RARITY_DEFS,
    ODDS_ANCHORS,
    STAMINA_CONFIG,
    classifyItemRarity,
    getShopRarityOdds,
    pickRarityByOdds,
    rollShopWithOdds,
    computeWeaponBaseStaminaCost,
    computeWeaponOverloadMultiplier,
    evaluateBoardStaminaProfile,
    computeLowHpVignetteParams
  };
});
