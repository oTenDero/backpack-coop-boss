const test = require('node:test');
const assert = require('node:assert/strict');
const {
  RARITY_ORDER,
  getShopRarityOdds,
  rollShopWithClassWeights,
  computeWeaponBaseStaminaCost,
  computeWeaponOverloadMultiplier,
  computeBloodErosionDamage,
  computeShieldDetonationDamage,
  computeLowHpVignetteParams
} = require('./gameRules');
const {
  STATUS_DEFS,
  CLASSES,
  ITEM_DEFS,
  CLASS_ITEMS,
  CLASS_ITEMS_BY_RARITY,
  SHARED_ITEMS,
  SHARED_ITEMS_BY_RARITY,
  COOP_ITEMS
} = require('./classesAndItems');

test('exact 315-item pool counts: 5 classes x (20C/15R/10E/10L) + shared (10C/10R/10E/10L)', () => {
  const classIds = Object.keys(CLASSES);
  assert.equal(classIds.length, 5);

  const expectedClassCounts = { common: 20, rare: 15, epic: 10, legendary: 10 };
  for (const cid of classIds) {
    assert.equal(CLASS_ITEMS[cid].length, 55, `${cid} should have 55 exclusive items`);
    for (const r of RARITY_ORDER) {
      assert.equal(
        CLASS_ITEMS_BY_RARITY[cid][r].length,
        expectedClassCounts[r],
        `${cid} ${r} should have exactly ${expectedClassCounts[r]} items`
      );
    }
  }

  assert.equal(SHARED_ITEMS.length, 40, 'shared pool should have 40 items');
  for (const r of RARITY_ORDER) {
    assert.equal(SHARED_ITEMS_BY_RARITY[r].length, 10, `shared ${r} should have exactly 10 items`);
  }

  assert.equal(Object.keys(ITEM_DEFS).length, 315, 'total distinct items must be 315');
});

test('strict weapon ratio: only 1-2 weapons per rarity in every class and shared pool', () => {
  const pools = [
    ...Object.keys(CLASSES).map((cid) => ({ name: cid, buckets: CLASS_ITEMS_BY_RARITY[cid] })),
    { name: 'shared', buckets: SHARED_ITEMS_BY_RARITY }
  ];

  for (const pool of pools) {
    for (const r of RARITY_ORDER) {
      const keys = pool.buckets[r];
      const weapons = keys.filter((k) => ITEM_DEFS[k].type === 'weapon');
      assert.ok(
        weapons.length >= 1 && weapons.length <= 2,
        `${pool.name} ${r} has ${weapons.length} weapons (must be 1-2)`
      );
    }
  }
});

test('monotonous shock/freeze mechanics are retired and every class has >= 3 Co-op Synergy items', () => {
  assert.equal(STATUS_DEFS.shock, undefined, 'shock status must be removed');
  assert.equal(STATUS_DEFS.freeze, undefined, 'freeze status must be removed');

  for (const def of Object.values(ITEM_DEFS)) {
    assert.ok(def.name && def.name.length > 0);
    assert.ok(def.desc && def.desc.length > 4);
    assert.ok(Array.isArray(def.shape) && def.shape.length > 0);
    assert.ok(!def.desc.includes('感電'), `${def.key} must not reference 感電`);
    assert.ok(!def.desc.includes('冰凍'), `${def.key} must not reference 冰凍`);
  }

  for (const cid of Object.keys(CLASSES)) {
    const coopCount = CLASS_ITEMS[cid].filter((k) => Boolean(ITEM_DEFS[k].coopSynergy)).length;
    assert.ok(coopCount >= 3, `${cid} must have at least 3 Co-op Synergy items (got ${coopCount})`);
  }
  assert.ok(COOP_ITEMS.length >= 17, 'expected >= 17 total Co-op Synergy items');
});

test('class-weighted shop roll favors own class core items while scaling rarity with Boss HP', () => {
  const fullOdds = getShopRarityOdds(100);
  const lowOdds = getShopRarityOdds(15);
  assert.equal(fullOdds.common + fullOdds.rare + fullOdds.epic + fullOdds.legendary, 100);
  assert.equal(lowOdds.common + lowOdds.rare + lowOdds.epic + lowOdds.legendary, 100);
  assert.ok(lowOdds.epic + lowOdds.legendary > fullOdds.epic + fullOdds.legendary + 35);

  let seed = 1337;
  const rng = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  let ownClassCount = 0;
  let sharedCount = 0;
  let rivalCoreCount = 0;
  const totalRolls = 400;

  for (let i = 0; i < totalRolls; i++) {
    const { shop } = rollShopWithClassWeights({
      classId: 'paladin',
      classBucketsByClass: CLASS_ITEMS_BY_RARITY,
      sharedBuckets: SHARED_ITEMS_BY_RARITY,
      itemDefs: ITEM_DEFS,
      slotsCount: 4,
      bossHpPercent: 40,
      rng
    });
    for (const slot of shop) {
      const def = ITEM_DEFS[slot.key];
      if (def.cls === 'paladin') ownClassCount += 1;
      else if (def.cls === 'shared') sharedCount += 1;
      else if (def.isClassCore) rivalCoreCount += 1;
    }
  }

  const totalSlots = totalRolls * 4;
  assert.ok(ownClassCount / totalSlots > 0.62, `own class share too low: ${ownClassCount / totalSlots}`);
  assert.ok(sharedCount / totalSlots > 0.14, `shared pool share too low: ${sharedCount / totalSlots}`);
  assert.ok(rivalCoreCount / totalSlots < 0.03, `rival class core items leaked too often: ${rivalCoreCount / totalSlots}`);
});

test('co-op reaction math: blood erosion (revive x corrupt) and shield detonation scale accurately', () => {
  const zeroErosion = computeBloodErosionDamage(20, 0, 0.5, 0);
  assert.equal(zeroErosion, 0);

  const baseErosion = computeBloodErosionDamage(20, 5, 0.5, 0);
  const boostedErosion = computeBloodErosionDamage(20, 5, 0.75, 0.25);
  assert.ok(baseErosion >= 10, `expected >= 50% conversion, got ${baseErosion}`);
  assert.ok(boostedErosion > baseErosion * 1.5);

  const shdDet = computeShieldDetonationDamage(40, 5, 1.5, 10, 0.25);
  assert.equal(shdDet, Math.round((40 * 1.5 + 5 * 10) * 1.25));
});

test('Phase 1 stamina overload and low-HP vignette guarantees remain intact', () => {
  assert.equal(computeWeaponOverloadMultiplier(3), 1.0);
  assert.equal(computeWeaponOverloadMultiplier(4), 1.28);
  assert.equal(computeWeaponOverloadMultiplier(5), 1.68);
  assert.ok(computeWeaponBaseStaminaCost(10, 'weapon', 'legendary') >= 18);
  assert.equal(computeWeaponBaseStaminaCost(0, 'armor', 'legendary'), 0);

  assert.equal(computeLowHpVignetteParams(96, 320).active, false);
  const low25 = computeLowHpVignetteParams(80, 320);
  const low5 = computeLowHpVignetteParams(16, 320);
  assert.equal(low25.active, true);
  assert.ok(low5.pulseHz > low25.pulseHz);
  assert.ok(low5.maxOpacity > low25.maxOpacity);
});

test('Phase 3 AudioMixLimiter throttles rapid weapon bursts, enforces voice cap, and lets critical SFX preempt ambient', () => {
  const { AudioMixLimiter } = require('./audioLimiter');
  const limiter = new AudioMixLimiter({ maxVoices: 3 });

  // 10 把大蔥同時在 10ms 內揮砍，只允許播放 1 次 weapon_slash，其餘被冷卻擋下避免爆音
  let playedSlashes = 0;
  for (let i = 0; i < 10; i++) {
    const res = limiter.requestPlay('weapon_slash', 1000 + i);
    if (res.play) playedSlashes += 1;
  }
  assert.equal(playedSlashes, 1, 'rapid weapon_slash burst must throttle to 1 voice');

  // 填滿 3 個語音槽（weapon_slash + heal_tick + panting）
  const r2 = limiter.requestPlay('heal_tick', 1015);
  const r3 = limiter.requestPlay('panting', 1020);
  assert.equal(r2.play, true);
  assert.equal(r3.play, true);
  assert.equal(limiter.getActiveCount(1020), 3);

  // 低優先度 ui_buy 在滿載時應被丟棄
  const blockedLow = limiter.requestPlay('ui_buy', 1025);
  assert.equal(blockedLow.play, false);
  assert.equal(blockedLow.reason, 'voice_cap');

  // 高優先度 coop 爆發音應能擠掉低優先度語音，確保關鍵回饋一定聽見
  const critCoop = limiter.requestPlay('coop', 1030);
  assert.equal(critCoop.play, true);
  assert.equal(critCoop.preempted, true);
  assert.equal(limiter.getActiveCount(1030), 3);

  // 靜音開關立即阻擋所有音效
  limiter.setMuted(true);
  assert.equal(limiter.requestPlay('boss_heavy', 2000).play, false);
});

test('Phase 3 computeChibiAnimPose transitions cleanly across idle, charge, attack swing, and panting states', () => {
  const { computeChibiAnimPose } = require('./audioLimiter');

  const idle = computeChibiAnimPose({ timeSec: 1.0, swingProgress: 0, cdRatio: 0.3, outOfStamina: false, phaseSeed: 0.2 });
  assert.equal(idle.expression, 'idle');
  assert.equal(idle.slashAlpha, 0);

  const charge = computeChibiAnimPose({ timeSec: 1.0, swingProgress: 0, cdRatio: 0.95, outOfStamina: false, phaseSeed: 0.2 });
  assert.equal(charge.expression, 'charge');
  assert.ok(charge.bodyOffsetX < 0, 'charge windup should lean back');

  const attack = computeChibiAnimPose({ timeSec: 1.0, swingProgress: 0.5, cdRatio: 0, outOfStamina: false, phaseSeed: 0.2 });
  assert.equal(attack.expression, 'attack');
  assert.ok(attack.bodyOffsetX > 4, 'attack swing should lunge forward');
  assert.ok(attack.slashAlpha > 0.9, 'attack mid-swing should have strong slash trail');

  const panting = computeChibiAnimPose({ timeSec: 1.0, swingProgress: 0, cdRatio: 1.0, outOfStamina: true, phaseSeed: 0.2 });
  assert.equal(panting.expression, 'panting');
  assert.ok(panting.bodyOffsetY > 2, 'panting chibi should visibly slump');
  assert.equal(panting.slashAlpha, 0);
});

test('Compendium summarizeItemPool and filterCompendiumItems accurately count and filter all 315 items', () => {
  const { summarizeItemPool, filterCompendiumItems } = require('./gameRules');
  const summary = summarizeItemPool(ITEM_DEFS);

  assert.equal(summary.overall.total, 315);
  assert.equal(summary.overall.common, 110);
  assert.equal(summary.overall.rare, 85);
  assert.equal(summary.overall.epic, 60);
  assert.equal(summary.overall.legendary, 60);
  assert.equal(summary.overall.coop, 17);
  assert.equal(summary.byPool.shared.total, 40);
  assert.equal(summary.byPool.alchemist.total, 55);

  assert.equal(filterCompendiumItems(ITEM_DEFS, { pool: 'all' }).length, 315);
  assert.equal(filterCompendiumItems(ITEM_DEFS, { pool: 'shared', rarity: 'legendary' }).length, 10);
  assert.equal(filterCompendiumItems(ITEM_DEFS, { pool: 'berserker', type: 'weapon' }).length, 8);
  assert.equal(filterCompendiumItems(ITEM_DEFS, { coopOnly: true }).length, 17);
  const leekMatches = filterCompendiumItems(ITEM_DEFS, { query: '大蔥' });
  assert.ok(leekMatches.some((it) => it.key === 'sh_c01' && it.name === '蒼音大蔥'));
});

test('Anime Trio Guides (Miku, Yumeko, Remilia) map to valid signature items and context-aware tips', () => {
  const { ANIME_TRIO_GUIDES, pickCompanionTip, filterCompendiumItems } = require('./gameRules');

  for (const id of ['miku', 'yumeko', 'remilia']) {
    const g = ANIME_TRIO_GUIDES[id];
    assert.ok(g, `guide ${id} must exist`);
    assert.ok(g.signatureItemKeys.length >= 3, `${id} should have >= 3 signature items`);
    for (const key of g.signatureItemKeys) {
      assert.ok(ITEM_DEFS[key], `${id} signature item ${key} must exist in 315 pool`);
    }
    const matches = filterCompendiumItems(ITEM_DEFS, { query: g.searchKeyword });
    assert.ok(matches.length >= 3, `${id} keyword "${g.searchKeyword}" should match >= 3 items`);
  }

  assert.equal(pickCompanionTip('remilia', { screen: 'battle', teamHpPct: 22 }).mood, 'alert');
  assert.equal(pickCompanionTip('yumeko', { screen: 'battle', bossHpPct: 30 }).mood, 'hype');
  assert.equal(pickCompanionTip('miku', { screen: 'battle', pantingCount: 2 }).mood, 'alert');
  assert.equal(pickCompanionTip('remilia', { screen: 'lobby' }).mood, 'happy');
});

test('react-icons/gi maps all 315 items to real installed Game Icons with GiCube fallback', () => {
  const gi = require('react-icons/gi');
  const { FALLBACK_GI_ICON, REGISTERED_GI_ICONS, resolveGiIconName } = require('./giIconMapper');

  assert.equal(FALLBACK_GI_ICON, 'GiCube');
  assert.equal(typeof gi[FALLBACK_GI_ICON], 'function', 'GiCube must exist in react-icons/gi');

  for (const name of REGISTERED_GI_ICONS) {
    assert.equal(typeof gi[name], 'function', `Registered icon ${name} must exist in react-icons/gi`);
  }

  const usedIcons = new Set();
  for (const item of Object.values(ITEM_DEFS)) {
    const iconName = resolveGiIconName(item, gi);
    assert.equal(typeof gi[iconName], 'function', `Item ${item.key} (${item.name}) resolved to missing icon ${iconName}`);
    usedIcons.add(iconName);
  }
  assert.ok(usedIcons.size >= 35, `Expected wide icon variety across 315 items, got ${usedIcons.size}`);

  // Missing/unknown icon map must gracefully fall back to GiCube
  assert.equal(resolveGiIconName({ key: 'broken', name: '未知測試物' }, { GiCube: true }), 'GiCube');
  assert.equal(resolveGiIconName(null, gi), 'GiCube');
});

test('Personal gold economy scales fairly across stages and player counts; Chaos Dust & Mutations stay bounded', () => {
  const {
    CHAOS_DUST_CONFIG,
    getPersonalStartGold,
    computeDamagePerPersonalGold,
    getBossMilestonePersonalGold,
    clampChaosDust,
    rollChaosMutation
  } = require('./gameRules');

  assert.equal(getPersonalStartGold(1), 11);
  assert.ok(getPersonalStartGold(4) > getPersonalStartGold(1));
  assert.ok(computeDamagePerPersonalGold(95000, 1) > computeDamagePerPersonalGold(6500, 1));
  assert.ok(getBossMilestonePersonalGold(4) > getBossMilestonePersonalGold(1));

  assert.equal(CHAOS_DUST_CONFIG.initial, 3);
  assert.equal(CHAOS_DUST_CONFIG.max, 10);
  assert.equal(CHAOS_DUST_CONFIG.rouletteCost, 2);
  assert.equal(clampChaosDust(15), 10);
  assert.equal(clampChaosDust(-3), 0);

  const sampleWeapon = ITEM_DEFS.sh_c01;
  const seenTiers = new Set();
  for (let i = 0; i < 120; i++) {
    const m = rollChaosMutation(sampleWeapon, () => (i * 0.0793) % 1);
    assert.ok(m.powerMult >= 0.80 && m.powerMult <= 1.35, `powerMult out of bounds: ${m.powerMult}`);
    assert.ok(m.hasteBonus >= -0.22 && m.hasteBonus <= 0.28, `hasteBonus out of bounds: ${m.hasteBonus}`);
    assert.ok(m.staminaMult >= 0.70 && m.staminaMult <= 1.30, `staminaMult out of bounds: ${m.staminaMult}`);
    seenTiers.add(m.tier);
  }
  assert.ok(seenTiers.has('blessed') && seenTiers.has('volatile') && seenTiers.has('cursed'), 'Chaos Roulette should include blessed, volatile, and cursed outcomes');
});

test('Mobile TouchGesture: hold-and-drag + second-finger tap-to-rotate + scaled canvas mapping', () => {
  const {
    mapClientToGrid,
    computeDragPointer,
    createTouchDragController
  } = require('./touchGesture');

  const desk = mapClientToGrid(100 + 48 * 3 + 10, 50 + 48 * 2 + 10, { left: 100, top: 50, width: 672, height: 480 }, 14, 10, 672, 480);
  assert.equal(desk.inside, true);
  assert.equal(desk.gx, 3);
  assert.equal(desk.gy, 2);

  const mob = mapClientToGrid(20 + 25 * 7 + 5, 100 + 25 * 4 + 5, { left: 20, top: 100, width: 350, height: 250 }, 14, 10, 672, 480);
  assert.equal(mob.inside, true);
  assert.equal(mob.gx, 7);
  assert.equal(mob.gy, 4);

  assert.deepEqual(computeDragPointer(150, 400, true, false, 36), { x: 150, y: 400 });
  assert.deepEqual(computeDragPointer(150, 400, true, true, 36), { x: 150, y: 364 });

  const ctrl = createTouchDragController({ moveThreshold: 7, liftOffsetY: 36 });
  const s0 = ctrl.start(1, 100, 600, { source: 'shop', shopIndex: 0, key: 'b_c01', rotation: 0 });
  assert.equal(s0.rotation, 0);
  assert.equal(s0.moved, false);

  const m1 = ctrl.onTouchMove([{ identifier: 1, clientX: 180, clientY: 320 }]);
  assert.equal(m1.updated, true);
  assert.equal(m1.session.moved, true);
  assert.equal(m1.session.targetY, 320 - 36);

  // Tap finger #2 while holding finger #1 -> rotates to 1 (90 deg)
  const r1 = ctrl.onTouchStart([{ identifier: 2, clientX: 310, clientY: 500 }]);
  assert.equal(r1.rotated, true);
  assert.equal(r1.rotation, 1);

  // Release finger #2 -> primary drag must stay active
  const e2 = ctrl.onTouchEnd([{ identifier: 2, clientX: 310, clientY: 500 }]);
  assert.equal(e2.finished, false);
  assert.equal(ctrl.getSnapshot().rotation, 1);

  // Tap again while still holding -> rotates to 2 (180 deg)
  const r2 = ctrl.onTouchStart([{ identifier: 3, clientX: 320, clientY: 510 }]);
  assert.equal(r2.rotated, true);
  assert.equal(r2.rotation, 2);
  ctrl.onTouchEnd([{ identifier: 3, clientX: 320, clientY: 510 }]);

  // Release primary finger #1 -> finishes drop with rotation === 2
  const drop = ctrl.onTouchEnd([{ identifier: 1, clientX: 190, clientY: 300 }]);
  assert.equal(drop.finished, true);
  assert.equal(drop.cancelled, false);
  assert.equal(drop.payload.rotation, 2);
  assert.equal(drop.payload.moved, true);
  assert.equal(drop.payload.targetY, 300 - 36);
  assert.equal(ctrl.getSnapshot(), null);
});

test('Room Chat & Anime Stickers (Miku, Yumeko, Remilia): catalog integrity, sanitization, and rate limiting', () => {
  const {
    CHAT_CONFIG,
    CHAT_STICKERS,
    CHAT_STICKER_MAP,
    QUICK_EMOTES,
    validateChatPayload,
    createChatRateLimiter
  } = require('./chatStickers');

  const chars = new Set(CHAT_STICKERS.map((s) => s.charId));
  assert.ok(chars.has('miku') && chars.has('yumeko') && chars.has('remilia'), 'must include Miku, Yumeko, and Remilia stickers');
  assert.ok(CHAT_STICKERS.length >= 9, 'expected at least 9 character stickers');
  assert.ok(QUICK_EMOTES.length >= 6, 'expected quick battle emotes');
  for (const st of CHAT_STICKERS) {
    assert.ok(st.src.startsWith('/src/assets/images/'), `sticker ${st.id} must point to local image asset`);
    assert.equal(CHAT_STICKER_MAP[st.id], st);
  }

  assert.equal(validateChatPayload({ text: '   \n\t  ' }).ok, false);
  assert.equal(validateChatPayload({ stickerId: 'does_not_exist' }).ok, false);

  const clean = validateChatPayload({ text: '  哈囉\u0007\n 隊友  ' + 'x'.repeat(200) });
  assert.equal(clean.ok, true);
  assert.equal(clean.text.length, CHAT_CONFIG.maxTextLength);
  assert.ok(!clean.text.includes('\u0007'));
  assert.equal(clean.stickerId, null);

  const stickerOnly = validateChatPayload({ stickerId: 'miku_cheer' });
  assert.equal(stickerOnly.ok, true);
  assert.equal(stickerOnly.text, '');
  assert.equal(stickerOnly.stickerId, 'miku_cheer');

  const limiter = createChatRateLimiter({ rateLimitMs: 400, burstLimit: 3, burstWindowMs: 3000 });
  assert.equal(limiter.allow('p1', 1000).ok, true);
  assert.equal(limiter.allow('p1', 1100).ok, false, 'too fast within rateLimitMs');
  assert.equal(limiter.allow('p1', 1500).ok, true);
  assert.equal(limiter.allow('p1', 2000).ok, true);
  assert.equal(limiter.allow('p1', 2500).ok, false, 'exceeds burstLimit within burstWindowMs');
  assert.equal(limiter.allow('p2', 2500).ok, true, 'rate limits are isolated per player');
  assert.equal(limiter.allow('p1', 4200).ok, true, 'recovers after burst window passes');
});

test('8 unique escalating Boss stages + infinite endless loop (+10% stronger every stage)', () => {
  const { BASE_STAGE_COUNT, ENDLESS_STAGE_GROWTH, STAGES, resolveStageConfig } = require('./classesAndItems');
  const { getPersonalStartGold, getBossMilestonePersonalGold, getStageClearPersonalGold } = require('./gameRules');

  assert.equal(BASE_STAGE_COUNT, 8);
  assert.equal(ENDLESS_STAGE_GROWTH, 0.10);
  assert.equal(Object.keys(STAGES).length, 8);

  // Stages 1..8 must strictly get stronger every stage
  for (let s = 2; s <= 8; s++) {
    const prev = resolveStageConfig(s - 1);
    const cur = resolveStageConfig(s);
    assert.equal(cur.isEndless, false);
    assert.equal(cur.baseStage, s);
    assert.ok(cur.hp > prev.hp, `Stage ${s} HP (${cur.hp}) must exceed Stage ${s - 1} (${prev.hp})`);
    assert.ok(cur.attackDamage > prev.attackDamage, `Stage ${s} ATK must exceed Stage ${s - 1}`);
  }

  // Stage 9+ cycles Bosses 1..8 while scaling strictly +10% stronger than the previous stage
  for (let s = 9; s <= 25; s++) {
    const prev = resolveStageConfig(s - 1);
    const cur = resolveStageConfig(s);
    const expectedBase = ((s - 1) % 8) + 1;
    const expectedCycle = Math.floor((s - 1) / 8);
    assert.equal(cur.isEndless, true);
    assert.equal(cur.baseStage, expectedBase);
    assert.equal(cur.loopCycle, expectedCycle);
    assert.equal(cur.endlessStep, s - 8);

    const hpRatio = cur.hp / prev.hp;
    const atkRatio = cur.attackDamage / prev.attackDamage;
    assert.ok(hpRatio >= 1.095 && hpRatio <= 1.105, `Stage ${s} HP ratio should be ~1.10x, got ${hpRatio}`);
    assert.ok(atkRatio >= 1.09 && atkRatio <= 1.11, `Stage ${s} ATK ratio should be ~1.10x, got ${atkRatio}`);
  }

  // Personal gold scaling works cleanly past Stage 4 into Stage 8 & Endless
  assert.ok(getPersonalStartGold(8) > getPersonalStartGold(4));
  assert.ok(getBossMilestonePersonalGold(8) > getBossMilestonePersonalGold(4));
  assert.ok(getStageClearPersonalGold(10) > getStageClearPersonalGold(8));
});

test('Reduced ~30% gold economy, diminishing gold upgrade sink, and stage entry shield protection', () => {
  const {
    PERSONAL_GOLD_CONFIG,
    GOLD_UPGRADE_CONFIG,
    getPersonalStartGold,
    computeDamagePerPersonalGold,
    getBossMilestonePersonalGold,
    getStageClearPersonalGold,
    getGoldUpgradeCost,
    getGoldUpgradeBonus,
    computeStageEntryProtection
  } = require('./gameRules');

  // ~30% gold economy checks
  assert.equal(getPersonalStartGold(1), 11);
  assert.ok(PERSONAL_GOLD_CONFIG.basePassivePerSec <= 0.4, 'passive gold/s reduced to ~30%');
  assert.ok(computeDamagePerPersonalGold(6500, 1) >= 200, 'damage required per gold increased ~3x');
  assert.equal(getBossMilestonePersonalGold(1), 2);
  assert.equal(getStageClearPersonalGold(1), 8);

  // Gold upgrade sink: escalating cost, diminishing returns, bounded caps
  assert.equal(getGoldUpgradeCost(0), 12);
  assert.equal(getGoldUpgradeCost(1), 18);
  assert.equal(getGoldUpgradeCost(2), 24);

  const b1 = getGoldUpgradeBonus(1);
  const b5 = getGoldUpgradeBonus(5);
  const b10 = getGoldUpgradeBonus(10);
  const bMax = getGoldUpgradeBonus(40);
  assert.equal(b1.powerPct, 3);
  assert.equal(b5.powerPct, 15);
  assert.equal(b10.powerPct, 25); // Lv6-10 slowed to +2%/lvl
  assert.equal(bMax.powerBonus, GOLD_UPGRADE_CONFIG.maxPowerBonus);
  assert.equal(b1.hasteBonus, 0, 'gold upgrade must not grant cooldown haste');
  assert.equal(bMax.hasteBonus, 0, 'gold upgrade hasteBonus must stay 0 at cap');
  assert.equal(bMax.isCapped, true);

  // Stage transition shield protects against high-ATK Boss opening hit without over-shielding
  const p1 = computeStageEntryProtection(28, 0);
  assert.equal(p1.shield, 36);
  assert.ok(p1.graceSec >= 1.5);
  assert.ok(p1.cdPrecharge > 0);

  const p8 = computeStageEntryProtection(210, 0);
  assert.ok(p8.shield >= Math.round(210 * 1.25), `Stage 8 entry shield (${p8.shield}) must survive first Boss hit`);

  // Leftover shield carry-over (40%, capped at 1.85x new Boss ATK)
  const pCarry = computeStageEntryProtection(100, 420);
  assert.equal(pCarry.shield, 168);
  const pCarryCap = computeStageEntryProtection(100, 9999);
  assert.equal(pCarryCap.shield, 185);
});

test('15s free shop refresh, VFX intensity tiers (100/70/50/30/0), shield balance, and damage formula breakdown', () => {
  const {
    SHOP_AUTO_REFRESH_SEC,
    COMBAT_BALANCE_CONFIG,
    VFX_LEVELS,
    normalizeVfxLevel,
    getVfxProfile,
    computeShieldDecay,
    computeBossShieldShredMultiplier,
    buildDamageFormulaBreakdown
  } = require('./gameRules');

  assert.equal(SHOP_AUTO_REFRESH_SEC, 15);
  assert.deepEqual(VFX_LEVELS, [100, 70, 50, 30, 0]);
  assert.equal(normalizeVfxLevel(100), 100);
  assert.equal(normalizeVfxLevel(68), 70);
  assert.equal(normalizeVfxLevel(0), 0);
  assert.equal(normalizeVfxLevel('invalid'), 100);

  const v100 = getVfxProfile(100);
  const v70 = getVfxProfile(70);
  const v50 = getVfxProfile(50);
  const v30 = getVfxProfile(30);
  const v0 = getVfxProfile(0);

  assert.ok(v100.maxFloatingTexts > v70.maxFloatingTexts);
  assert.ok(v70.maxFloatingTexts > v50.maxFloatingTexts);
  assert.ok(v50.maxFloatingTexts > v30.maxFloatingTexts);
  assert.equal(v0.maxFloatingTexts, 0);
  assert.equal(v0.maxSlashVfx, 0);
  assert.equal(v0.enableShake, false);
  assert.equal(v0.enableBoardStickers, false);
  assert.equal(v100.enableShake, true);
  assert.equal(v30.enableShake, false);

  // Shield decay & Boss phase shred
  assert.ok(COMBAT_BALANCE_CONFIG.shieldGainMultiplier < 1.0);
  assert.equal(computeShieldDecay(100, 1.0), 0, 'no decay during opening 2s grace');
  assert.equal(computeShieldDecay(100, 3.0), 8);
  assert.equal(computeShieldDecay(10, 3.0), 3);
  assert.equal(computeBossShieldShredMultiplier(1), 1);
  assert.equal(computeBossShieldShredMultiplier(3), 1.3);

  // Damage formula breakdown string
  const formula = buildDamageFormulaBreakdown({
    baseDamage: 40,
    adjDamage: 12,
    mightBonus: 6,
    classPct: 12,
    upgradePct: 9,
    vulnerablePct: 20,
    isCrit: true,
    armorFlat: 4,
    markBonus: 5,
    finalDamage: 138
  });
  assert.ok(formula.includes('基礎 40'));
  assert.ok(formula.includes('鄰近星號 +12'));
  assert.ok(formula.includes('暴擊 1.65'));
  assert.ok(formula.includes('＝ 138'));
});

test('Expanded 19-sticker pack & Auto Board Sticker Director (<= 3 per 10s, min 3.1s interval)', () => {
  const {
    CHAT_STICKERS,
    CHAT_STICKER_TABS,
    QUICK_EMOTES,
    BOARD_STICKER_CONFIG,
    createBoardStickerDirector
  } = require('./chatStickers');

  assert.ok(CHAT_STICKERS.length >= 19, `expected >= 19 stickers, got ${CHAT_STICKERS.length}`);
  assert.equal(CHAT_STICKER_TABS.length, 5);
  assert.ok(QUICK_EMOTES.length >= 12);

  const byChar = {};
  for (const st of CHAT_STICKERS) byChar[st.charId] = (byChar[st.charId] || 0) + 1;
  assert.ok(byChar.miku >= 5 && byChar.yumeko >= 5 && byChar.remilia >= 5 && byChar.boss >= 4);

  const dir = createBoardStickerDirector();
  // First trigger succeeds
  const t1 = dir.tryTrigger('big_damage', 1000, () => 0.2);
  assert.equal(t1.ok, true);
  assert.ok(t1.sticker && t1.sticker.src.startsWith('/src/assets/images/'));

  // Too soon (< 3100ms) must be suppressed
  assert.equal(dir.tryTrigger('boss_hit', 2500, () => 0.5).ok, false);

  // 2nd and 3rd triggers spaced by >= 3.1s within 10s window succeed
  const t2 = dir.tryTrigger('boss_hit', 4200, () => 0.4);
  assert.equal(t2.ok, true);
  assert.notEqual(t2.zone.id, t1.zone.id);

  const t3 = dir.tryTrigger('low_stamina', 7400, () => 0.6);
  assert.equal(t3.ok, true);

  // 4th trigger inside the same 10s window (even after 3.1s cooldown -> 10600ms is < 11000ms) is blocked by window_cap
  const t4Blocked = dir.tryTrigger('big_damage', 10600, () => 0.3);
  assert.equal(t4Blocked.ok, false);
  assert.equal(t4Blocked.reason, 'window_cap');

  // After the 10s sliding window clears (t1 @ 1000ms expires at 11000ms), triggers resume smoothly
  const t5 = dir.tryTrigger('shield_save', 11200, () => 0.1);
  assert.equal(t5.ok, true);
  assert.equal(BOARD_STICKER_CONFIG.maxPerWindow, 3);
});

test('Selective status stack caps: haste/focus/weaken capped; revive/corrupt/DoT/damage statuses uncapped + Blood Erosion scales past 50', () => {
  const {
    STATUS_STACK_CAPS,
    getStatusStackCap,
    applyStatusStackDelta,
    computeBloodErosionCorruptScale,
    computeBloodErosionDamage
  } = require('./gameRules');

  // Mechanically sensitive statuses stay capped
  assert.equal(getStatusStackCap('haste'), 50);
  assert.equal(getStatusStackCap('focus'), 35);
  assert.equal(getStatusStackCap('weaken'), 40);
  assert.equal(applyStatusStackDelta('haste', 48, 10), 50);
  assert.equal(applyStatusStackDelta('focus', 30, 10), 35);
  assert.equal(applyStatusStackDelta('weaken', 35, 10), 40);

  // Scaling / DoT / fuel buffs & debuffs are uncapped (null) and stack cleanly past 50 and 99
  for (const id of ['revive', 'might', 'thorns', 'fortify', 'empower', 'resonance', 'bleed', 'corrupt', 'scorch', 'mark', 'vulnerable']) {
    assert.equal(STATUS_STACK_CAPS[id], null, `${id} should be uncapped`);
    assert.equal(applyStatusStackDelta(id, 48, 80), 128, `${id} must stack past 50 and 99`);
    assert.equal(applyStatusStackDelta(id, 128, 172), 300, `${id} must scale freely`);
  }

  // Blood Erosion corrupt scale continues growing past 19 and 50 stacks instead of freezing at 2.5x
  const s20 = computeBloodErosionCorruptScale(20);
  const s50 = computeBloodErosionCorruptScale(50);
  const s100 = computeBloodErosionCorruptScale(100);
  assert.ok(s50 > s20, `50 corrupt scale (${s50}) must exceed 20 corrupt scale (${s20})`);
  assert.ok(s100 > s50, `100 corrupt scale (${s100}) must exceed 50 corrupt scale (${s50})`);

  // High-stack Revive + Corrupt produces strong Blood Erosion damage (not choked by 50 cap or 2.5x ceiling)
  const oldCappedDmg = computeBloodErosionDamage(50 * 3, 20, 0.5, 0);
  const highStackDmg = computeBloodErosionDamage(120 * 3, 80, 0.5, 0);
  assert.ok(highStackDmg > oldCappedDmg * 4, `high-stack Blood Erosion (${highStackDmg}) should scale far beyond old cap (${oldCappedDmg})`);
});

test('Chaos Roulette lock protection, shop slot freeze merge, Stage MVP awards, cheer reactions, and VFX budgets', () => {
  const {
    getVfxProfile,
    pickChaosRouletteTarget,
    mergeShopWithFrozenSlots,
    CHEER_REACTIONS,
    buildStageMvpAwards
  } = require('./gameRules');

  // 1. VFX budgets for projectiles, coins, callouts, and placement juice
  const v100 = getVfxProfile(100);
  const v50 = getVfxProfile(50);
  const v30 = getVfxProfile(30);
  const v0 = getVfxProfile(0);
  assert.ok(v100.maxProjectiles > v50.maxProjectiles && v50.maxProjectiles > v30.maxProjectiles);
  assert.equal(v0.maxProjectiles, 0);
  assert.ok(v100.maxCoins > v50.maxCoins);
  assert.equal(v0.maxCoins, 0);
  assert.equal(v100.enableCallouts, true);
  assert.equal(v30.enableCallouts, true);
  assert.equal(v0.enableCallouts, false);
  assert.equal(v100.enablePlacementJuice, true);
  assert.equal(v0.enablePlacementJuice, false);

  // 2. Chaos Roulette must skip locked items and return null target when all items are locked
  const emptyRes = pickChaosRouletteTarget([]);
  assert.equal(emptyRes.target, null);
  assert.equal(emptyRes.eligibleCount, 0);
  assert.equal(emptyRes.lockedCount, 0);

  const allLockedRes = pickChaosRouletteTarget([
    { uid: 'a', chaosLocked: true },
    { uid: 'b', chaosLocked: true }
  ]);
  assert.equal(allLockedRes.target, null, 'all-locked board must yield null target so server rejects without spending Chaos Dust');
  assert.equal(allLockedRes.eligibleCount, 0);
  assert.equal(allLockedRes.lockedCount, 2);

  const mixedBoard = [
    { uid: 'locked1', chaosLocked: true },
    { uid: 'free1', chaosLocked: false },
    { uid: 'locked2', chaosLocked: true }
  ];
  for (let i = 0; i < 20; i++) {
    const picked = pickChaosRouletteTarget(mixedBoard, () => i / 20);
    assert.equal(picked.target.uid, 'free1', 'Chaos Roulette must never pick a chaosLocked item');
    assert.equal(picked.eligibleCount, 1);
    assert.equal(picked.lockedCount, 2);
  }

  // 3. Shop slot freeze preserves unbought locked slots across refresh while replacing unlocked/bought slots
  const currentShop = [
    { key: 'sh_c01', bought: false, locked: true },
    { key: 'sh_c02', bought: false, locked: false },
    { key: 'sh_c03', bought: true, locked: true },
    { key: 'sh_c04', bought: false, locked: true }
  ];
  const freshShop = [
    { key: 'b_r01', bought: false },
    { key: 'b_r02', bought: false },
    { key: 'b_r03', bought: false },
    { key: 'b_r04', bought: false }
  ];
  const merged = mergeShopWithFrozenSlots(currentShop, freshShop);
  assert.equal(merged.length, 4);
  assert.equal(merged[0].key, 'sh_c01');
  assert.equal(merged[0].locked, true);
  assert.equal(merged[1].key, 'b_r02');
  assert.equal(merged[1].locked, false);
  assert.equal(merged[2].key, 'b_r03', 'bought slot must not stay frozen after refresh');
  assert.equal(merged[2].locked, false);
  assert.equal(merged[3].key, 'sh_c04');
  assert.equal(merged[3].locked, true);

  // 4. Cheer reactions map integrity
  const cheerList = Object.values(CHEER_REACTIONS);
  assert.ok(cheerList.length >= 4);
  for (const r of cheerList) {
    assert.ok(r.id && r.icon && r.label && r.color);
  }

  // 5. Stage MVP awards computation
  const awards = buildStageMvpAwards([
    { id: 'p1', name: 'Alice', totalDamage: 5200, sharePct: 59, totalShield: 300, totalHeal: 120 },
    { id: 'p2', name: 'Bob', totalDamage: 2100, sharePct: 24, totalShield: 1400, totalHeal: 40 },
    { id: 'p3', name: 'Cara', totalDamage: 1500, sharePct: 17, totalShield: 200, totalHeal: 980 }
  ]);
  assert.equal(awards.length, 3);
  assert.equal(awards[0].badge, '👑 輸出王');
  assert.equal(awards[0].playerName, 'Alice');
  assert.equal(awards[1].badge, '🛡️ 移動長城');
  assert.equal(awards[1].playerName, 'Bob');
  assert.equal(awards[2].badge, '💚 救命恩人');
  assert.equal(awards[2].playerName, 'Cara');
  assert.deepEqual(buildStageMvpAwards([]), []);
});




