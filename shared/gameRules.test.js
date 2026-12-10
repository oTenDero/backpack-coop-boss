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
