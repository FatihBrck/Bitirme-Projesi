/** @typedef {{bookcaseId:string,shelfId:string,position:number}} Location */
/** @typedef {{id:string,title:string,author?:string,genre?:string,ocrText?:string,isDone?:boolean,status:string,source?:string,cropMediaId?:string,lastSeenAt?:string|null,location:Location}} Book */
/** @typedef {{id:string,name:string,label?:string}} Bookcase */
/** @typedef {{id:string,bookcaseId:string,name:string,status:string,order?:number,lastSeenAt?:string|null}} Shelf */
/** @typedef {{revision:number,bookcases:Bookcase[],shelves:Shelf[],books:Book[],changes:object[]}} Library */
/** @typedef {{status:string,isDone?:boolean,title?:string|null,author?:string|null,genre?:string|null}} Suggestion */
/** @typedef {{id:string,shelfId:string,position:number,ocrText:string,ocrConfidence?:number,cropMediaId?:string,metadataSuggestion?:Suggestion}} Observation */
/** @typedef {{observationId:string,bookId:string,ambiguous?:boolean,unscannedSource?:boolean}} Match */
/** @typedef {{id:string,baseRevision:number,status:string,review?:{id:string,shelfIds:string[],observations:Observation[],matches:Match[]}}} Scan */
/** @typedef {{bookId:string,title:string,author:string,genre:string,isDone:boolean,confirmUnscanned:boolean}} Decision */
/** @typedef {{code:string,message:string,observationId?:string,shelfId?:string}} Blocker */

/** Controlled validation is required because TextInput.isRequired is an ARIA indicator.
 * Passwords are never trimmed, logged, or persisted in browser storage.
 * @param {'login'|'register'} mode
 * @param {{name?:string,email:string,password:string}} fields
 * @returns {{name?:string,email?:string,password?:string}}
 */
export function validateAuth(mode, fields) {
  /** @type {{name?:string,email?:string,password?:string}} */
  const errors = {};
  const normalizedEmail = fields.email.trim().toLowerCase();
  if (mode === 'register' && !fields.name?.trim()) errors.name = 'Adını yaz.';
  else if (mode === 'register' && (fields.name?.length ?? 0) > 80) errors.name = 'Adın en fazla 80 karakter olabilir.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) errors.email = 'Geçerli bir e-posta adresi yaz.';
  if (!fields.password) errors.password = 'Parolanı yaz.';
  else if (mode === 'register' && fields.password.length < 10) errors.password = 'Parolan en az 10 karakter olmalı.';
  else if (mode === 'register' && new TextEncoder().encode(fields.password).length > 72) errors.password = 'Parolan UTF-8 olarak en fazla 72 bayt olabilir.';
  return errors;
}

/** A pending photo analysis never hides known present inventory.
 * @param {Library} library @param {string} shelfId @returns {Book[]}
 */
export function booksOnShelf(library, shelfId) {
  return library.books.filter(book => book.status === 'present' && book.location.shelfId === shelfId).sort((a, b) => a.location.position - b.location.position);
}

/** @param {Scan} scan @param {Library} library @returns {Record<string,Decision>} */
export function createReviewDecisions(scan, library) {
  /** @type {Record<string,Decision>} */
  const decisions = {};
  if (!scan.review) return decisions;
  for (const observation of scan.review.observations) {
    const match = scan.review.matches.find(item => item.observationId === observation.id);
    const book = match ? library.books.find(item => item.id === match.bookId) : undefined;
    const suggestion = observation.metadataSuggestion;
    const confirmed = suggestion?.status === 'suggested' && suggestion.isDone === true ? suggestion : undefined;
    const preserveBookMetadata = book && (book.isDone === true || (book.source === 'manual' && book.isDone !== false));
    const values = {
      title: preserveBookMetadata ? book.title : book?.title || confirmed?.title || observation.ocrText || 'Adı okunamadı',
      author: preserveBookMetadata ? book.author || '' : book?.author || confirmed?.author || '',
      genre: preserveBookMetadata ? book.genre || '' : book?.genre || confirmed?.genre || '',
    };
    const unchanged = preserveBookMetadata &&
      values.title === book.title && values.author === (book.author || '') && values.genre === (book.genre || '');
    const sameAsSuggestion = confirmed && values.title === confirmed.title && values.author === confirmed.author && values.genre === confirmed.genre;
    decisions[observation.id] = {
      bookId: match ? (match.ambiguous ? '?' : match.bookId) : 'new',
      ...values, isDone: Boolean(unchanged || sameAsSuggestion), confirmUnscanned: false,
    };
  }
  return decisions;
}

/** Accepts every pending suggestion whose book was last seen on a scanned shelf.
 * Pending decisions already carry that book's metadata, so edits made meanwhile are kept.
 * Matches from other shelves always need their own confirmation.
 * @param {Scan} scan @param {Library} library @param {Record<string,Decision>} decisions
 * @returns {Record<string,Decision>}
 */
export function acceptMatches(scan, library, decisions) {
  const next = {...decisions};
  const used = new Set(Object.values(decisions).map(decision => decision.bookId));
  for (const {observationId, bookId} of scan.review?.matches || []) {
    const book = library.books.find(item => item.id === bookId);
    if (!book || used.has(bookId) || next[observationId]?.bookId !== '?') continue;
    if (!scan.review?.shelfIds.includes(book.location.shelfId)) continue;
    next[observationId] = {...next[observationId], bookId};
    used.add(bookId);
  }
  return next;
}

/** Read-only derived UI feedback; the backend remains the final authority.
 * @param {Scan} scan @param {Library} library
 * @param {Record<string,Decision>} decisions @param {string[]} confirmedEmptyShelfIds
 * @returns {Blocker[]}
 */
export function getReviewBlockers(scan, library, decisions, confirmedEmptyShelfIds) {
  /** @type {Blocker[]} */
  const blockers = [];
  if (scan.baseRevision !== library.revision) blockers.push({code:'stale-revision', message:'Envanter değişti. Bu inceleme salt okunur; güncel bir tarama gerekli.'});
  if (scan.status !== 'review' || !scan.review) return [...blockers, {code:'not-review', message:'Bu tarama henüz incelemeye hazır değil.'}];
  const {observations, shelfIds} = scan.review;
  const used = new Set();
  for (const observation of observations) {
    const decision = decisions[observation.id];
    const context = {observationId:observation.id};
    if (!decision) { blockers.push({code:'incomplete-decision',message:'Her tespit için bir karar gerekli.',...context}); continue; }
    if (decision.bookId === '?') blockers.push({code:'unresolved-book',message:'Bu tespitin hangi fiziksel kitap olduğunu seç.',...context});
    if (!decision.title.trim()) blockers.push({code:'empty-title',message:'Kitap adını yaz.',...context});
    if (decision.title.length > 160 || decision.author.length > 100 || decision.genre.length > 80) blockers.push({code:'metadata-length',message:'Kitap bilgileri izin verilen uzunluğu aşıyor.',...context});
    if (decision.bookId !== 'new' && decision.bookId !== '?') {
      const book = library.books.find(item => item.id === decision.bookId);
      if (!book) blockers.push({code:'unknown-book',message:'Seçilen kitap güncel envanterde bulunamadı.',...context});
      if (used.has(decision.bookId)) blockers.push({code:'duplicate-book',message:'Aynı fiziksel kitap iki tespitle eşleşemez.',...context});
      used.add(decision.bookId);
      if (book && book.status !== 'missing' && !shelfIds.includes(book.location.shelfId) && !decision.confirmUnscanned) blockers.push({code:'unscanned-source',message:'Kaynak raf taranmadı; taşınmayı ayrıca doğrula.',...context});
    }
  }
  for (const shelfId of shelfIds) {
    if (!observations.some(item => item.shelfId === shelfId) && !confirmedEmptyShelfIds.includes(shelfId)) blockers.push({code:'empty-shelf',message:'Kitap bulunmayan rafın boş olduğunu ayrıca doğrula.',shelfId});
  }
  return blockers;
}

/** @param {Scan} scan @param {Library} library
 * @param {Record<string,Decision>} decisions @param {string[]} confirmedEmptyShelfIds
 */
export function makeReviewPayload(scan, library, decisions, confirmedEmptyShelfIds) {
  const blockers = getReviewBlockers(scan, library, decisions, confirmedEmptyShelfIds);
  if (blockers.length || !scan.review) throw new Error(blockers[0]?.message || 'İnceleme hazır değil.');
  return {
    baseRevision: scan.baseRevision,
    decisions: scan.review.observations.map(observation => {
      const decision = decisions[observation.id];
      return {observationId:observation.id, bookId:decision.bookId === 'new' ? null : decision.bookId,
        title:decision.title,author:decision.author,genre:decision.genre,isDone:decision.isDone,confirmUnscanned:decision.confirmUnscanned};
    }),
    confirmedEmptyShelfIds: confirmedEmptyShelfIds.filter(id => scan.review?.shelfIds.includes(id)),
  };
}
