import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { ErrorNotice, locationLabel } from './shared';

export function ArchiveSearch({ api, library, onBook, guard = action => action() }) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState({ term: '', books: [] });
  const [retry, setRetry] = useState(0);
  const input = useRef(null);
  const term = query.trim();
  const revision = library.revision;
  const current = search.term === term && search.retry === retry && search.revision === revision;
  const books = current ? search.books : [];

  useEffect(() => {
    if (!term) return undefined;
    const controller = new AbortController();
    let live = true;
    const timer = window.setTimeout(() => {
      api('/search?q=' + encodeURIComponent(term), { signal: controller.signal }).then(results => {
        if (live) setSearch({ term, retry, revision, books: results });
      }).catch(error => {
        if (live && error.name !== 'AbortError') setSearch({ term, retry, revision, books: [], error });
      });
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, term, retry, revision]);

  function choose(book) {
    guard(() => {
      setQuery('');
      setSearch({ term: '', books: [] });
      onBook(book);
    });
  }

  function clear() {
    setQuery('');
    setSearch({ term: '', books: [] });
    input.current?.focus();
  }

  return (
    <VStack gap={2} className="raf-search">
      <TextInput
        ref={input} type="search" label="Kitap veya yazar ara" isLabelHidden
        startIcon="search" placeholder="Kitap veya yazar ara…" value={query}
        containerClassName="raf-field" onChange={value => {
          setQuery(value);
          if (value.trim() !== term) setSearch({ term: '', books: [] });
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && query) {
            event.preventDefault();
            clear();
          }
          if (event.key === 'Enter' && books.length) {
            event.preventDefault();
            choose(books[0]);
          }
        }}
      />
      {term && (
        <VStack className="raf-search-results" gap={1}>
          <Text as="p" role="status" type="supporting" color="secondary">
            {!current ? 'Aranıyor…' : search.error ? 'Arama tamamlanamadı.' : books.length ? books.length + ' eşleşme' : 'Eşleşen kitap bulunamadı.'}
          </Text>
          {current && search.error && <>
            <ErrorNotice error={search.error} />
            <Button label="Aramayı yeniden dene" size="sm" onClick={() => setRetry(value => value + 1)} />
          </>}
          {books.length > 0 && (
            <VStack as="ul" gap={0.5} aria-label="Arama sonuçları">
              {books.map(book => {
                const place = locationLabel(library, book.location.shelfId, book.location.position);
                const status = book.status === 'missing' ? ' · Son bilinen konum' : '';
                const pending = book.isDone === false;
                return (
                  <li key={book.id}>
                    <Button variant="ghost" className="raf-search-result" width="100%"
                      label={book.title + ' · ' + place + status + (pending ? ' · Kontrol gerekli' : '')}
                      onClick={() => choose(book)}>
                      <VStack gap={0} hAlign="start">
                        <Text weight="semibold">{book.title}</Text>
                        <Text type="supporting" color="secondary">{place}{status}</Text>
                        {pending && <Text type="supporting" className="raf-warning-ink">Kontrol gerekli</Text>}
                      </VStack>
                    </Button>
                  </li>
                );
              })}
            </VStack>
          )}
          <Button variant="ghost" size="sm" label="Aramayı temizle" onClick={clear} />
        </VStack>
      )}
    </VStack>
  );
}
