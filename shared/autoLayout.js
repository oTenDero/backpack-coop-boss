(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AutoLayout = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const RARITY_SCORE = {
    legendary: 105,
    epic: 74,
    rare: 44,
    common: 18
  };

  function matchesStarTarget(target, nbDef) {
    if (!nbDef) return false;
    if (target === 'all') return true;
    if (target === 'shield') return nbDef.type === 'armor';
    return nbDef.type === target;
  }

  function scoreItemPriority(item, def, staminaWeaponsSelected, cellsCount) {
    if (!def) return -999;
    let score = RARITY_SCORE[def.rarity] || 18;
    if (def.coopSynergy) score += 32;
    if (def.combo) score += 20;
    if (def.star) score += 16;
    if (item.chaosLocked) score += 14;
    if (item.mutation) {
      if (item.mutation.tier === 'blessed') score += 22;
      else if (item.mutation.tier === 'cursed') score -= 12;
      else score += 6;
    }
    // 體力負荷紀律：全隊已有 3 把耗體武器後，優先放防具/飾品/魔導器/食物避免體力崩潰
    if (def.type === 'weapon' && (def.staminaCost || 0) > 0) {
      if (staminaWeaponsSelected >= 3) score -= 58;
      else score += 14;
    }
    // 核心大件先佔位再以小件塞星號縫隙，拼圖填充率更高
    const cCount = Number(cellsCount) || 1;
    score += Math.min(6, cCount) * 2.5 + (def.cost || 0) * 0.4;
    return score;
  }

  function makeGrid(cols, rows) {
    return Array.from({ length: rows }, () => Array(cols).fill(null));
  }

  function canFitOnGrid(grid, cols, rows, cells, x, y) {
    for (let i = 0; i < cells.length; i++) {
      const gx = x + cells[i].x;
      const gy = y + cells[i].y;
      if (gx < 0 || gx >= cols || gy < 0 || gy >= rows) return false;
      if (grid[gy][gx] !== null) return false;
    }
    return true;
  }

  function placeOnGrid(grid, entry, cells) {
    for (let i = 0; i < cells.length; i++) {
      grid[entry.y + cells[i].y][entry.x + cells[i].x] = entry;
    }
  }

  function countTotalLinks(placed, cols, rows, ITEM_DEFS, getRotatedGeometry) {
    const grid = makeGrid(cols, rows);
    for (const p of placed) {
      const geom = getRotatedGeometry(p.key, p.rotation);
      placeOnGrid(grid, p, geom.cells);
    }
    let links = 0;
    for (const p of placed) {
      const def = ITEM_DEFS[p.key];
      if (!def || !def.star) continue;
      const geom = getRotatedGeometry(p.key, p.rotation);
      const matched = new Set();
      for (const s of geom.stars) {
        const sx = p.x + s.x;
        const sy = p.y + s.y;
        if (sx < 0 || sx >= cols || sy < 0 || sy >= rows) continue;
        const nb = grid[sy][sx];
        if (!nb || nb.id === p.id) continue;
        if (matchesStarTarget(def.star.target, ITEM_DEFS[nb.key])) {
          matched.add(nb.id);
        }
      }
      links += matched.size;
    }
    return links;
  }

  /**
   * 公平最佳化自動排版演算法：
   * - 統整所有玩家「場上 + 暫存區」全部持有裝備（零遺失）
   * - 採用「最少佔格玩家優先輪巡 (min-occupied-cells round-robin)」，確保雙方佔格數相當，
   *   若其中一方裝備較少也能讓另一方繼續填滿剩餘空位不浪費空間
   * - 每個物件窮舉 4 個旋轉方向與所有合法座標，最大化：
   *   1) 雙向星號連攜數（含跨玩家連攜加分）
   *   2) 緊密貼合鄰邊與牆面（避免零碎空洞）
   *   3) 玩家柔和分區傾向（減少跨場混亂但不犧牲星號連攜）
   */
  function solveAutoBoardLayout({
    cols = 14,
    rows = 10,
    itemsByPlayer = [],
    ITEM_DEFS = {},
    getRotatedGeometry
  }) {
    const grid = makeGrid(cols, rows);
    const placed = [];
    const occupiedCellsByPlayer = new Map();
    const unplacedByPlayer = new Map();
    const playerIndexMap = new Map();

    // 預先準備每位玩家的未擺放池與星號索引
    const pools = itemsByPlayer.map((group, idx) => {
      playerIndexMap.set(group.playerId, idx);
      occupiedCellsByPlayer.set(group.playerId, 0);
      unplacedByPlayer.set(group.playerId, []);
      return {
        playerId: group.playerId,
        items: (group.items || []).filter((it) => it && ITEM_DEFS[it.key]).slice()
      };
    });

    const playerCount = Math.max(1, pools.length);

    // 追蹤已經放置在棋盤上、且擁有星號格的座標 -> [{ entry, def }]，讓反向星號評分達到 O(1)
    const starWatchers = new Map();
    const addStarWatchers = (entry, def, stars) => {
      if (!def || !def.star || !stars || stars.length === 0) return;
      for (const s of stars) {
        const sx = entry.x + s.x;
        const sy = entry.y + s.y;
        if (sx < 0 || sx >= cols || sy < 0 || sy >= rows) continue;
        const k = `${sx},${sy}`;
        let arr = starWatchers.get(k);
        if (!arr) {
          arr = [];
          starWatchers.set(k, arr);
        }
        arr.push({ entry, def });
      }
    };

    // 幾何快取：避免重複旋轉計算，並自動計算 w/h 邊界
    const geomCache = new Map();
    const getGeomCached = (key, rot) => {
      const ck = `${key}:${rot}`;
      let g = geomCache.get(ck);
      if (!g) {
        const raw = getRotatedGeometry(key, rot) || { cells: [], stars: [] };
        const cells = raw.cells || [];
        let maxCx = 0;
        let maxCy = 0;
        for (let i = 0; i < cells.length; i++) {
          if (cells[i].x > maxCx) maxCx = cells[i].x;
          if (cells[i].y > maxCy) maxCy = cells[i].y;
        }
        g = {
          cells,
          stars: raw.stars || [],
          w: typeof raw.w === 'number' ? raw.w : (maxCx + 1),
          h: typeof raw.h === 'number' ? raw.h : (maxCy + 1)
        };
        geomCache.set(ck, g);
      }
      return g;
    };

    let staminaWeaponsSelected = 0;

    function findBestPlacement(item, def, pIdx) {
      let best = null;
      const targetNormX = playerCount <= 1 ? 0.5 : pIdx / (playerCount - 1);

      for (let rot = 0; rot < 4; rot++) {
        const geom = getGeomCached(item.key, rot);
        const cells = geom.cells;
        const stars = geom.stars;
        const maxX = cols - geom.w;
        const maxY = rows - geom.h;

        for (let y = 0; y <= maxY; y++) {
          for (let x = 0; x <= maxX; x++) {
            if (!canFitOnGrid(grid, cols, rows, cells, x, y)) continue;

            let score = 0;

            // 1. 正向星號：本裝備的星號點亮已放裝備
            if (def.star && stars.length > 0) {
              const hitIds = new Set();
              for (let i = 0; i < stars.length; i++) {
                const sx = x + stars[i].x;
                const sy = y + stars[i].y;
                if (sx < 0 || sx >= cols || sy < 0 || sy >= rows) continue;
                const nb = grid[sy][sx];
                if (!nb || hitIds.has(nb.id)) continue;
                if (matchesStarTarget(def.star.target, ITEM_DEFS[nb.key])) {
                  hitIds.add(nb.id);
                  score += 28;
                  if (nb.ownerId !== item.ownerId) score += 12; // 跨玩家連攜加權
                }
              }
              // 星號落在棋盤內也有未來潛力加分（避免把星號浪費在棋盤邊界外）
              for (let i = 0; i < stars.length; i++) {
                const sx = x + stars[i].x;
                const sy = y + stars[i].y;
                if (sx >= 0 && sx < cols && sy >= 0 && sy < rows) score += 2.2;
              }
            }

            // 2. 反向星號：本裝備的格子剛好填進既有裝備的星號位
            const triggeredBy = new Set();
            let touchingNeighbors = 0;
            let touchingBorders = 0;

            for (let i = 0; i < cells.length; i++) {
              const gx = x + cells[i].x;
              const gy = y + cells[i].y;

              const watchers = starWatchers.get(`${gx},${gy}`);
              if (watchers) {
                for (let w = 0; w < watchers.length; w++) {
                  const wt = watchers[w];
                  if (triggeredBy.has(wt.entry.id)) continue;
                  if (matchesStarTarget(wt.def.star.target, def)) {
                    triggeredBy.add(wt.entry.id);
                    score += 32;
                    if (wt.entry.ownerId !== item.ownerId) score += 12;
                  }
                }
              }

              // 3. 緊密貼合評分（減少零碎孔洞）
              if (gx === 0 || gx === cols - 1) touchingBorders += 1;
              if (gy === 0 || gy === rows - 1) touchingBorders += 1;

              if (gx > 0 && grid[gy][gx - 1] !== null) touchingNeighbors += 1;
              if (gx + 1 < cols && grid[gy][gx + 1] !== null) touchingNeighbors += 1;
              if (gy > 0 && grid[gy - 1][gx] !== null) touchingNeighbors += 1;
              if (gy + 1 < rows && grid[gy + 1][gx] !== null) touchingNeighbors += 1;
            }

            score += touchingNeighbors * 3.6 + touchingBorders * 2.2;

            // 4. 柔和分區傾向：2 人時微幅引導左/右靠攏，中線仍方便跨玩家星號互連
            const centerNormX = (x + geom.w * 0.5) / cols;
            score += (1 - Math.abs(centerNormX - targetNormX)) * 1.4;
            // 輕微偏向靠上排列，視覺整齊
            score += (1 - y / rows) * 0.4;

            if (!best || score > best.score) {
              best = { x, y, rotation: rot, score, geom };
            }
          }
        }
      }

      return best;
    }

    // 主迴圈：每輪挑選目前佔格數最少、且仍有候選裝備的玩家，放置其最高價值可放入裝備
    while (true) {
      let chosenPool = null;
      let minCells = Infinity;

      for (const pool of pools) {
        if (pool.items.length === 0) continue;
        const occ = occupiedCellsByPlayer.get(pool.playerId) || 0;
        if (occ < minCells) {
          minCells = occ;
          chosenPool = pool;
        }
      }

      if (!chosenPool) break;

      // 依當前體力武器數動態排序該玩家剩餘候選裝備
      chosenPool.items.sort((a, b) => {
        const sa = scoreItemPriority(a, ITEM_DEFS[a.key], staminaWeaponsSelected, getGeomCached(a.key, 0).cells.length);
        const sb = scoreItemPriority(b, ITEM_DEFS[b.key], staminaWeaponsSelected, getGeomCached(b.key, 0).cells.length);
        return sb - sa;
      });

      const pIdx = playerIndexMap.get(chosenPool.playerId) || 0;
      let placedOne = false;

      // 依序嘗試從最高優先級裝備往下找第一件放得下的（大件塞不下時，小件仍能補滿空隙）
      while (chosenPool.items.length > 0) {
        const candidate = chosenPool.items.shift();
        const def = ITEM_DEFS[candidate.key];
        const placement = findBestPlacement(candidate, def, pIdx);
        if (placement) {
          const placedEntry = {
            ...candidate,
            x: placement.x,
            y: placement.y,
            rotation: placement.rotation
          };
          placeOnGrid(grid, placedEntry, placement.geom.cells);
          addStarWatchers(placedEntry, def, placement.geom.stars);
          placed.push(placedEntry);
          occupiedCellsByPlayer.set(
            chosenPool.playerId,
            (occupiedCellsByPlayer.get(chosenPool.playerId) || 0) + placement.geom.cells.length
          );
          if (def.type === 'weapon' && (def.staminaCost || 0) > 0) {
            staminaWeaponsSelected += 1;
          }
          placedOne = true;
          break;
        } else {
          unplacedByPlayer.get(chosenPool.playerId).push(candidate);
        }
      }

      if (!placedOne && chosenPool.items.length === 0) {
        continue;
      }
    }

    const cellsByPlayer = {};
    for (const [pid, cnt] of occupiedCellsByPlayer.entries()) {
      cellsByPlayer[pid] = cnt;
    }

    return {
      placed,
      unplacedByPlayer,
      stats: {
        totalPlaced: placed.length,
        totalUnplaced: Array.from(unplacedByPlayer.values()).reduce((sum, arr) => sum + arr.length, 0),
        totalLinks: countTotalLinks(placed, cols, rows, ITEM_DEFS, getRotatedGeometry),
        cellsByPlayer
      }
    };
  }

  /**
   * 擷取當前 14x10 棋盤陣型藍圖（供 1/2/3 號配置存檔與切換套用）
   */
  function buildBoardPresetSnapshot(boardItems = []) {
    return (boardItems || []).map((it) => ({
      id: it.id,
      key: it.key,
      ownerId: it.ownerId,
      x: it.x,
      y: it.y,
      rotation: ((Number(it.rotation) || 0) % 4 + 4) % 4
    }));
  }

  /**
   * 將指定 1/2/3 號藍圖安全套用到當前實戰持有池（零複製、零遺失）：
   * - 優先以精準 item.id 配對，若找不到再以同擁有者＋同 key 配對
   * - 確認座標不越界、不重疊才上陣
   * - 未出戰的其餘持有裝備全數安全歸還各玩家暫存區
   */
  function applyBoardPreset({
    cols = 14,
    rows = 10,
    presetEntries = [],
    ownedItems = [],
    ITEM_DEFS = {},
    getRotatedGeometry
  }) {
    const grid = makeGrid(cols, rows);
    const available = (ownedItems || []).filter((it) => it && ITEM_DEFS[it.key]).slice();
    const usedIds = new Set();
    const placed = [];

    const takeMatching = (bp) => {
      // 1. 精準 ID 配對
      let idx = available.findIndex((it) => !usedIds.has(it.id) && it.id === bp.id && it.key === bp.key);
      // 2. 同擁有者＋同裝備代碼配對
      if (idx === -1) {
        idx = available.findIndex((it) => !usedIds.has(it.id) && it.ownerId === bp.ownerId && it.key === bp.key);
      }
      if (idx === -1) return null;
      const found = available[idx];
      usedIds.add(found.id);
      return found;
    };

    for (const bp of presetEntries || []) {
      if (!bp || !ITEM_DEFS[bp.key]) continue;
      const rot = ((Number(bp.rotation) || 0) % 4 + 4) % 4;
      const geom = getRotatedGeometry(bp.key, rot);
      if (!canFitOnGrid(grid, cols, rows, geom.cells, bp.x, bp.y)) continue;

      const matched = takeMatching(bp);
      if (!matched) continue;

      const placedEntry = {
        ...matched,
        x: bp.x,
        y: bp.y,
        rotation: rot
      };
      placeOnGrid(grid, placedEntry, geom.cells);
      placed.push(placedEntry);
    }

    const stashByPlayer = new Map();
    for (const it of available) {
      if (usedIds.has(it.id)) continue;
      let arr = stashByPlayer.get(it.ownerId);
      if (!arr) {
        arr = [];
        stashByPlayer.set(it.ownerId, arr);
      }
      arr.push(it);
    }

    return {
      placed,
      stashByPlayer,
      stats: {
        totalPlaced: placed.length,
        totalLinks: countTotalLinks(placed, cols, rows, ITEM_DEFS, getRotatedGeometry)
      }
    };
  }

  return {
    solveAutoBoardLayout,
    buildBoardPresetSnapshot,
    applyBoardPreset
  };
});
