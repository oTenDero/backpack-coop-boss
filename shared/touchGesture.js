// 純邏輯多指觸控拖曳與「按著再點一下旋轉」手勢狀態機（前後端/單元測試共用）
(function (globalScope) {
  const DEFAULT_MOVE_THRESHOLD = 7;
  const DEFAULT_TOUCH_LIFT_Y = 36;

  /**
   * 將螢幕座標 (clientX, clientY) 精準換算為棋盤格座標，支援桌機原尺寸與手機縮放後畫布。
   */
  function mapClientToGrid(clientX, clientY, rect, cols, rows, canvasWidth, canvasHeight) {
    const r = rect || { left: 0, top: 0, width: 0, height: 0 };
    if (r.width <= 0 || r.height <= 0 || cols <= 0 || rows <= 0) {
      return { inside: false, px: -1, py: -1, gx: -1, gy: -1 };
    }
    const relX = clientX - r.left;
    const relY = clientY - r.top;
    const inside = relX >= 0 && relY >= 0 && relX < r.width && relY < r.height;
    const scaleX = canvasWidth > 0 ? canvasWidth / r.width : 1;
    const scaleY = canvasHeight > 0 ? canvasHeight / r.height : 1;
    const px = relX * scaleX;
    const py = relY * scaleY;
    const cellW = r.width / cols;
    const cellH = r.height / rows;
    return {
      inside,
      px,
      py,
      gx: Math.floor(relX / cellW),
      gy: Math.floor(relY / cellH)
    };
  }

  /**
   * 觸控拖曳時將落點略微上移，避免手指遮住裝備與星號格；一旦有移動才啟用平滑上抬。
   */
  function computeDragPointer(clientX, clientY, isTouch, moved, liftOffsetY = DEFAULT_TOUCH_LIFT_Y) {
    if (!isTouch || !moved) {
      return { x: clientX, y: clientY };
    }
    return {
      x: clientX,
      y: clientY - liftOffsetY
    };
  }

  /**
   * 建立多指觸控拖曳＋副指輕點旋轉管理器：
   * - 主指按住裝備卡片或棋盤裝備進入拖曳。
   * - 主指按住期間，任何其他手指（identifier !== primaryId）點一下即立刻順時針旋轉 90°。
   * - 副指放開不會中斷主指拖曳；主指放開才結算放置／拔出／點擊購買。
   */
  function createTouchDragController(options = {}) {
    const moveThreshold = options.moveThreshold ?? DEFAULT_MOVE_THRESHOLD;
    const liftOffsetY = options.liftOffsetY ?? DEFAULT_TOUCH_LIFT_Y;

    let session = null;

    function start(primaryId, clientX, clientY, payload = {}) {
      session = {
        ...payload,
        isTouch: true,
        primaryId,
        secondaryIds: new Set(),
        rotation: ((payload.rotation || 0) % 4 + 4) % 4,
        startX: clientX,
        startY: clientY,
        clientX,
        clientY,
        moved: false,
        rotatedCount: 0
      };
      return getSnapshot();
    }

    function onTouchStart(changedTouches) {
      if (!session || !Array.isArray(changedTouches)) {
        return { rotated: false, session: getSnapshot() };
      }
      let rotated = false;
      for (const t of changedTouches) {
        if (t.identifier === session.primaryId) continue;
        if (!session.secondaryIds.has(t.identifier)) {
          session.secondaryIds.add(t.identifier);
          session.rotation = (session.rotation + 1) % 4;
          session.rotatedCount += 1;
          rotated = true;
        }
      }
      return { rotated, rotation: session.rotation, session: getSnapshot() };
    }

    function onTouchMove(changedTouches) {
      if (!session || !Array.isArray(changedTouches)) {
        return { updated: false, session: getSnapshot() };
      }
      let updated = false;
      for (const t of changedTouches) {
        if (t.identifier === session.primaryId) {
          session.clientX = t.clientX;
          session.clientY = t.clientY;
          if (!session.moved && Math.hypot(t.clientX - session.startX, t.clientY - session.startY) > moveThreshold) {
            session.moved = true;
          }
          updated = true;
          break;
        }
      }
      return { updated, session: getSnapshot() };
    }

    function onTouchEnd(changedTouches) {
      if (!session || !Array.isArray(changedTouches)) {
        return { finished: false, cancelled: false, payload: null, session: null };
      }
      let primaryEnded = false;
      let endX = session.clientX;
      let endY = session.clientY;

      for (const t of changedTouches) {
        if (t.identifier === session.primaryId) {
          primaryEnded = true;
          endX = t.clientX;
          endY = t.clientY;
        } else {
          session.secondaryIds.delete(t.identifier);
        }
      }

      if (!primaryEnded) {
        return { finished: false, cancelled: false, payload: null, session: getSnapshot() };
      }

      session.clientX = endX;
      session.clientY = endY;
      const finalSnapshot = getSnapshot();
      session = null;
      return { finished: true, cancelled: false, payload: finalSnapshot, session: null };
    }

    function onTouchCancel(changedTouches) {
      if (!session) return { finished: false, cancelled: false, payload: null };
      if (!Array.isArray(changedTouches) || changedTouches.some((t) => t.identifier === session.primaryId)) {
        const prev = getSnapshot();
        session = null;
        return { finished: true, cancelled: true, payload: prev };
      }
      for (const t of changedTouches) {
        session.secondaryIds.delete(t.identifier);
      }
      return { finished: false, cancelled: false, payload: null };
    }

    function rotateNow() {
      if (!session) return null;
      session.rotation = (session.rotation + 1) % 4;
      session.rotatedCount += 1;
      return getSnapshot();
    }

    function clear() {
      session = null;
    }

    function getSnapshot() {
      if (!session) return null;
      const target = computeDragPointer(session.clientX, session.clientY, true, session.moved, liftOffsetY);
      return {
        ...session,
        secondaryCount: session.secondaryIds.size,
        targetX: target.x,
        targetY: target.y
      };
    }

    return {
      start,
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
      rotateNow,
      clear,
      getSnapshot
    };
  }

  const exported = {
    DEFAULT_MOVE_THRESHOLD,
    DEFAULT_TOUCH_LIFT_Y,
    mapClientToGrid,
    computeDragPointer,
    createTouchDragController
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    globalScope.TouchGesture = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
