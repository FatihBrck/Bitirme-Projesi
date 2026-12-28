import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { BookInspector, bindingStyle } from './BookInspector';
import { LibraryDialog } from './LibraryDialog';
import { createdShelves, isLibrary } from './libraryCommands';
import { booksOnShelf } from './contracts';
import { ErrorNotice, locationLabel, PageHeading, positionCode } from './shared';

const compactLayout = () => window.matchMedia('(max-width: 64rem)').matches;

function Shelf({ library, shelf, selected, select, addBook, busy }) {
  const books = booksOnShelf(library, shelf.id);
  return (
    <VStack as="section" className="raf-shelf" gap={1.5}>
      <VStack gap={0.5} className="raf-shelf-label">
        <Heading level={3}>{shelf.name}</Heading>
        <Text as="p" type="supporting" color="secondary">{books.length} kitap</Text>
        {shelf.status === 'pending' && <Text as="p" type="supporting" className="raf-warning-ink">Henüz taranmadı</Text>}
        <HStack><Button size="sm" label="Kitap ekle" onClick={addBook} isDisabled={busy} /></HStack>
      </VStack>
      <HStack className="raf-shelf-line" vAlign="end" gap={0.5}>
        {books.length ? books.map((book, index) => (
          <button
            type="button" key={book.id} className="raf-spine" data-book-entry={book.id}
            data-binding-height={index % 4} style={bindingStyle(book)}
            onClick={() => select(book)} aria-pressed={selected === book.id}
            aria-label={book.title + ' · ' + locationLabel(library, shelf.id, book.location.position) +
              (book.isDone === false ? ' · Bilgiler kontrol bekliyor' : '')}
            title={book.title + ' · ' + locationLabel(library, shelf.id, book.location.position)}
          >
            <Text className="raf-spine-title" color="inherit">{book.title}</Text>
            <Text className="raf-spine-code" color="inherit">
              {positionCode(book.location.position)}{book.isDone === false && ' !'}
            </Text>
          </button>
        )) : <Text as="p" color="secondary" type="supporting" className="raf-empty-shelf">Rafta kayıtlı kitap yok.</Text>}
      </HStack>
    </VStack>
  );
}

export function CollectionPrototype({ library, api, navigate, refreshLibrary, updateLibrary,
  guard, setLocked, setDirty, suspended, startPhotos, searchHit, consumeSearchHit }) {
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const saving = useRef(false);
  const [caseFilter, setCaseFilter] = useState('all');
  const [shelfFilter, setShelfFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(() =>
    compactLayout() ? '' : library.books.find(book => book.status === 'present')?.id || '');
  const [searchSelection, setSearchSelection] = useState(null);
  const detailRef = useRef(null);
  const selectedInLibrary = library.books.find(book => book.id === selectedId);
  const selected = selectedInLibrary ||
    (searchSelection?.book.id === selectedId && searchSelection.revision === library.revision ? searchSelection.book : null);
  const caseId = library.bookcases.some(bookcase => bookcase.id === caseFilter) ? caseFilter : 'all';
  const cases = library.bookcases.filter(bookcase => caseId === 'all' || bookcase.id === caseId);
  const shelves = library.shelves.filter(shelf => caseId === 'all' || shelf.bookcaseId === caseId);
  const shelfId = shelves.some(shelf => shelf.id === shelfFilter) ? shelfFilter : 'all';
  const visibleShelves = shelves.filter(shelf => shelfId === 'all' || shelf.id === shelfId);
  const hasVisibleSpine = selectedInLibrary?.status === 'present' &&
    visibleShelves.some(shelf => shelf.id === selectedInLibrary.location.shelfId);
  const totals = library.books.filter(book => book.status === 'present').length;

  useEffect(() => {
    if (!searchHit) return;
    const member = library.books.find(book => book.id === searchHit.book.id);
    const book = member || searchHit.book;
    setSelectedId(book.id);
    setSearchSelection(member ? null : { book, revision: library.revision });
    setCaseFilter(book.location.bookcaseId);
    setShelfFilter(book.location.shelfId);
    if (!member) void refreshLibrary();
    consumeSearchHit(searchHit);
    focusDetail(detailRef);
  }, [consumeSearchHit, library, refreshLibrary, searchHit]);

  function open(type, target) {
    if (saving.current) return;
    setError(null);
    setModal({ type, target, revision: library.revision });
  }

  function close() {
    setDirty(false);
    setError(null);
    setModal(null);
  }

  function confirmRevision(target) {
    setModal(current => ({ ...current, target, revision: library.revision }));
    setError(null);
  }

  function finishStructure({ parent, photos }, revision) {
    close();
    chooseCase(parent.id);
    if (Object.keys(photos).length) startPhotos(photos, revision);
  }

  async function save(command, rows = []) {
    if (!command || saving.current || modal?.uncertain || (modal && modal.revision !== library.revision)) return;
    saving.current = true;
    setLocked(true);
    setBusy(true);
    setError(null);
    try {
      const next = await api('/library/commands', {
        method: 'POST', body: { baseRevision: modal?.revision ?? library.revision, command },
      });
      if (!isLibrary(next) || next.revision !== library.revision + 1) throw new Error('Kayıt yanıtı eksik.');
      const structure = rows.length ? createdShelves(library, next, rows, command) : null;
      if (rows.length && !structure) throw new Error('Yeni raflar doğrulanamadı.');
      updateLibrary(next);
      if (structure) {
        finishStructure(structure, next.revision);
        return;
      }
      close();
      if (command.type === 'removeBook') {
        setSelectedId('');
        setSearchSelection(null);
      }
      if (command.type === 'addBook') {
        const book = next.books.find(item => !library.books.some(old => item.id === old.id));
        if (book) selectBook(book);
      }
    } catch (failure) {
      if (failure.name === 'AbortError' || failure.status === 401) return;
      if (failure.status >= 400 && failure.status < 500 && failure.status !== 408) {
        setError(failure);
        if (failure.code === 'STALE_REVISION') await refreshLibrary();
      } else {
        // A network failure does not establish whether the server committed.
        // Keep this form out of the ordinary stale-write resubmission path.
        if (modal) setModal({ ...modal, uncertain: { before: library, command, rows } });
        else setError(new Error('Sıralama doğrulanamadı. Rafın güncel durumunu kontrol et.'));
        await refreshLibrary();
      }
    } finally {
      saving.current = false;
      setLocked(false);
      setBusy(false);
    }
  }

  function selectBook(book) {
    setSelectedId(book.id);
    if (compactLayout()) focusDetail(detailRef);
  }

  function chooseCase(value) {
    setSelectedId('');
    setSearchSelection(null);
    setCaseFilter(value);
    setShelfFilter('all');
  }

  function returnToBook() {
    const entry = [...document.querySelectorAll('[data-book-entry]')]
      .find(element => element.dataset.bookEntry === selectedId);
    entry?.focus({ preventScroll: true });
    entry?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }

  return (
    <>
      {modal && <LibraryDialog modal={modal} library={library} suspended={suspended}
        finishStructure={finishStructure} setDirty={setDirty} confirmRevision={confirmRevision} refreshLibrary={refreshLibrary} guard={guard} close={close} save={save} busy={busy} error={error} />}
      <VStack className="raf-page raf-collection" gap={4}>
        <PageHeading title="Kitaplığın, bir bakışta.">
          {library.bookcases.length > 0 && <HStack gap={2} wrap="wrap">
            <Button label="Kitaplık ekle" isDisabled={busy} onClick={() => open('addBookcase')} />
            <Button label="Rafı tara" variant="primary" icon={<Icon icon="upload" />} isDisabled={busy} onClick={() => navigate('#/scan')} />
          </HStack>}
        </PageHeading>
        <HStack className="raf-ledger" gap={2} vAlign="center" wrap="wrap">
          <Text><strong>{totals}</strong> kitap</Text>
          <Text aria-hidden="true">·</Text>
          <Text><strong>{library.bookcases.length}</strong> kitaplık</Text>
          <Text aria-hidden="true">·</Text>
          <Text><strong>{library.shelves.length}</strong> raf</Text>
        </HStack>
        {!library.bookcases.length ? (
          <VStack gap={2} hAlign="start">
            <Heading level={2}>İlk kitaplığını ekle</Heading>
            <Text as="p" color="secondary">Raflarını oluşturarak kitaplarını kaydetmeye başlayabilirsin.</Text>
            <Button label="Kitaplık ekle" variant="primary" onClick={() => open('addBookcase')} />
          </VStack>
        ) : (
          <VStack className="raf-catalog" gap={4}>
            <HStack key={String(suspended)} className="raf-filters" gap={2} vAlign="end" wrap="wrap">
              <Selector label="Kitaplık" size="md" value={caseId} onChange={chooseCase}
                options={[{ value: 'all', label: 'Tüm kitaplıklar' }, ...library.bookcases.map(item => ({ value: item.id, label: item.name }))]} />
              <Selector label="Raf" size="md" value={shelfId} onChange={value => { setShelfFilter(value); setSelectedId(''); }}
                options={[{ value: 'all', label: 'Tüm raflar' }, ...shelves.map(item => ({
                  value: item.id, label: caseId === 'all' ? locationLabel(library, item.id) : item.name,
                }))]} />
            </HStack>
            {!modal && <ErrorNotice error={error} focus />}
            <BookInspector api={api} member={selectedInLibrary} busy={busy} open={open} save={save} library={library} book={selected} detailRef={detailRef}
              returnToBook={hasVisibleSpine ? returnToBook : undefined} />
            <VStack className="raf-case-list" gap={4}>
              {cases.map(bookcase => {
                const caseShelves = visibleShelves.filter(shelf => shelf.bookcaseId === bookcase.id);
                if (shelfId !== 'all' && !caseShelves.length) return null;
                return (
                  <VStack as="section" className="raf-case" key={bookcase.id}>
                    <HStack as="header" className="raf-case-heading" hAlign="between" vAlign="end" wrap="wrap" gap={2}>
                      <VStack gap={0.5}>
                        <Heading level={2}>{bookcase.name}</Heading>
                        {bookcase.label && <Text as="p" type="supporting" color="secondary">{bookcase.label}</Text>}
                      </VStack>
                      <HStack gap={1} wrap="wrap" vAlign="center">
                        <Text type="supporting" className="raf-index">{library.shelves.filter(shelf => shelf.bookcaseId === bookcase.id).length} raf</Text>
                        <Button label="Adını değiştir" variant="ghost" size="sm" isDisabled={busy} onClick={() => open('renameBookcase', bookcase)} />
                        <Button label="Raf ekle" size="sm" isDisabled={busy} onClick={() => open('addShelf', bookcase)} />
                        <Button label="Kitaplığı sil" variant="ghost" size="sm" isDisabled={busy} onClick={() => open('removeBookcase', bookcase)} />
                      </HStack>
                    </HStack>
                    {caseShelves.map(shelf => (
                      <Shelf key={shelf.id} library={library} shelf={shelf} selected={selectedId} select={selectBook}
                        addBook={() => open('addBook', shelf)} busy={busy} />
                    ))}
                    {!caseShelves.length && <Text as="p" color="secondary" className="raf-empty-case">Bu kitaplığa raf eklenmemiş.</Text>}
                  </VStack>
                );
              })}
            </VStack>
          </VStack>
        )}
      </VStack>
    </>
  );
}

function focusDetail(detailRef) {
  window.requestAnimationFrame(() => {
    detailRef.current?.focus({ preventScroll: true });
    detailRef.current?.scrollIntoView({ block: 'start' });
  });
}
