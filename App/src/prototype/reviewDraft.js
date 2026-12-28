/** @typedef {{userId:string, scanId:string, reviewId:string, baseRevision:number}} DraftKey */
/** @typedef {{decisions: Record<string,import('./contracts').Decision>, empty:string[]}} Draft */

// Only one review is editable at a time. The router requires discarding it before leaving.
export function createReviewBoundary() {
  /** @type {{key:DraftKey,draft:Draft}|null} */
  let entry = null;
  let deadline = 0;
  /** @type {number|undefined} */
  let timer;

  function clearAllDrafts() {
    window.clearTimeout(timer);
    deadline = 0;
    entry = null;
  }

  /** @param {DraftKey} key */
  function matches(key) {
    if (deadline && Date.now() >= deadline) clearAllDrafts();
    return entry?.key.userId === key.userId && entry.key.scanId === key.scanId &&
      entry.key.reviewId === key.reviewId && entry.key.baseRevision === key.baseRevision;
  }

  return {
    /** @param {DraftKey} key @param {Draft} draft */
    saveDraft(key, draft) {
      if (deadline) return;
      entry = { key, draft };
    },
    /** @param {DraftKey} key */
    getDraft(key) {
      return matches(key) ? entry?.draft : undefined;
    },
    /** @param {DraftKey} key */
    clearDraft(key) {
      if (matches(key)) clearAllDrafts();
    },
    clearAllDrafts,
    suspend() {
      if (!entry || deadline) return;
      const duration = 15 * 60 * 1000;
      deadline = Date.now() + duration;
      timer = window.setTimeout(clearAllDrafts, duration);
    },
    /** @param {string} userId */
    resume(userId) {
      if (!entry || userId !== entry.key.userId || Date.now() >= deadline) {
        clearAllDrafts();
        return null;
      }
      return entry.key.scanId;
    },
    /** @param {string} userId */
    awaitingRecovery(userId) {
      return Boolean(deadline && entry?.key.userId === userId);
    },
    /** A fresh verified review replaces a different or stale suspended review.
     * This also handles leaving a failed recovery read for a new review.
     * @param {DraftKey} key @param {boolean} current */
    activate(key, current) {
      if (!deadline) return;
      if (!current || !matches(key)) {
        clearAllDrafts();
        return;
      }
      window.clearTimeout(timer);
      deadline = 0;
    },
  };
}
