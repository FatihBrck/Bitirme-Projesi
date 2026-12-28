import { booksOnShelf } from './contracts';

/** @typedef {import('./contracts').Library} Library */
/** @typedef {import('./contracts').Book} Book */
/** @typedef {{key:number,name:string,file:File|null}} ShelfRow */

/** @param {Library} library @param {Book} book @param {number} delta */
export function reorder(library, book, delta) {
  const shelfId = book.location.shelfId;
  const ids = booksOnShelf(library, shelfId).map(item => item.id);
  const index = ids.indexOf(book.id);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= ids.length) return null;
  [ids[target], ids[index]] = [ids[index], ids[target]];
  return { type: 'reorderBooks', shelfId, ids };
}

/** @param {unknown} value @returns {value is Library} */
export function isLibrary(value) {
  const data = /** @type {Library|null} */ (value);
  if (!data || !Number.isSafeInteger(data.revision) || data.revision < 0) return false;
  for (const rows of [data.books, data.bookcases, data.shelves]) {
    if (!Array.isArray(rows) || rows.some(item => typeof item?.id !== 'string' || !item.id) ||
      new Set(rows.map(item => item.id)).size !== rows.length) return false;
  }
  return (data.changes === undefined || Array.isArray(data.changes)) &&
    data.books.every(book => typeof book.title === 'string' && typeof book.location?.shelfId === 'string') &&
    data.shelves.every(shelf => typeof shelf.name === 'string' && typeof shelf.bookcaseId === 'string') &&
    data.bookcases.every(bookcase => typeof bookcase.name === 'string');
}

/** A structure command adds one case with ordered shelves or appends one shelf.
 * After a lost response the user still has to confirm the destination.
 * @param {Library} before @param {Library} after @param {ShelfRow[]} rows
 * @param {{type:string,name:string,label?:string,bookcaseId?:string}} command */
export function createdShelves(before, after, rows, command) {
  if (!rows.length || after.revision !== before.revision + 1) return null;
  const creating = command.type === 'addBookcase';
  const previousCases = new Set(before.bookcases.map(item => item.id));
  const extra = after.bookcases.filter(item => !previousCases.has(item.id));
  if (extra.length !== Number(creating) || after.bookcases.length !== before.bookcases.length + extra.length) return null;
  const parent = creating ? extra[0] : after.bookcases.find(item => item.id === command.bookcaseId);
  if (!parent || (creating && (parent.name !== command.name || (parent.label ?? '') !== command.label))) return null;

  const previous = new Set(before.shelves.map(item => item.id));
  const added = after.shelves.filter(item => !previous.has(item.id))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const offset = before.shelves.filter(item => item.bookcaseId === parent.id).length;
  if (added.length !== rows.length || after.shelves.length !== previous.size + rows.length ||
    added.some((item, index) => item.bookcaseId !== parent.id || item.order !== offset + index + 1 ||
      item.name !== rows[index].name.trim())) return null;

  /** @type {Record<string,File>} */
  const photos = {};
  rows.forEach(({ file }, index) => {
    if (file) photos[added[index].id] = file;
  });
  return { parent, added, photos };
}
