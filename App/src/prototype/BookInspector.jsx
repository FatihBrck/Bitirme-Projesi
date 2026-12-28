import React, { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { BookHistory } from './History';
import { reorder } from './libraryCommands';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { locationLabel, mediaUrl, positionCode } from './shared';

const palette = ['forest', 'linen', 'petrol', 'clay', 'ochre', 'plum'];

export function bindingStyle(book) {
  const index = Math.abs(book.location.position - 1);
  const color = palette[index % palette.length];
  return { '--binding': 'var(--archive-book-' + color + ')', '--on-binding': 'var(--archive-on-book-' + color + ')' };
}

export function metadataLabel(book) {
  if (book.isDone === false) return 'Bilgiler kontrol bekliyor';
  if (book.isDone || book.source === 'manual') return 'Bilgiler doğrulandı';
  return 'Doğrulama bilgisi yok';
}

function BookCover({ book }) {
  const [failed, setFailed] = useState(false);
  const crop = book.cropMediaId && !failed;
  return (
    <VStack as="figure" gap={1} className="raf-cover-area" hAlign="center">
      {crop ? (
        <img className="raf-cover-crop" src={mediaUrl(book.cropMediaId)}
          alt={book.title + ' kitap sırtı'} onError={() => setFailed(true)} />
      ) : (
        <VStack gap={1} className="raf-cover" style={bindingStyle(book)} aria-hidden="true">
          {book.author && <Text type="supporting" color="inherit">{book.author}</Text>}
          <Text className="raf-cover-title" color="inherit">{book.title}</Text>
          <Text className="raf-cover-code" color="inherit">{positionCode(book.location.position)}</Text>
        </VStack>
      )}
      <figcaption>{crop ? 'Taramadan kitap sırtı' : failed ? 'Görsel açılamadı · Temsili kapak' : 'Temsili kapak'}</figcaption>
    </VStack>
  );
}

export function BookInspector({ library, book, detailRef, returnToBook, member, open, save, busy, api }) {
  if (!book) return null;
  const left = reorder(library, book, -1);
  const right = reorder(library, book, 1);
  const lastSeen = book.lastSeenAt ? new Date(book.lastSeenAt) : null;
  return (
    <VStack as="aside" gap={3} className="raf-inspector" aria-labelledby="raf-inspector-title">
      <Text as="p" className="raf-index">Seçili kitap / {positionCode(book.location.position)}</Text>
      <VStack gap={0.5} className="raf-inspector-heading" tabIndex={-1} ref={detailRef}>
        <Heading level={2} id="raf-inspector-title" className="raf-inspector-title">{book.title}</Heading>
        <Text as="p" color="secondary">{book.author || 'Yazar belirtilmedi'}</Text>
      </VStack>
      <BookCover key={book.id + (book.cropMediaId || '')} book={book} />
      <dl className="raf-book-facts">
        <dt>{book.status === 'missing' ? 'Son bilinen konum' : 'Raftaki konumu'}</dt>
        <dd>{locationLabel(library, book.location.shelfId, book.location.position)}</dd>
        <dt>Kitap türü</dt>
        <dd>{book.genre || 'Belirtilmedi'}</dd>
        <dt>Son görülme</dt>
        <dd>{lastSeen ? lastSeen.toLocaleDateString('tr-TR') : 'Tarih kaydedilmedi'}</dd>
        <dt>Kitap bilgileri</dt>
        <dd className={book.isDone === false ? 'raf-warning-ink' : ''}>{metadataLabel(book)}</dd>
      </dl>
      {member && <>
        <Button label="Kitap bilgilerini düzenle" isDisabled={busy} onClick={() => open('editBook', book)} />
        {book.status === 'present' && <VStack gap={1}>
          <HStack gap={1} wrap="wrap">
            <Button label="Sola taşı" size="sm" isDisabled={busy || !left} onClick={() => save(left)} />
            <Button label="Sağa taşı" size="sm" isDisabled={busy || !right} onClick={() => save(right)} />
          </HStack>
          {(!left || !right) && <Text as="p" type="supporting" color="secondary">
            {!left && !right ? 'Raftaki tek kitap.' : !left ? 'Raftaki ilk kitap.' : 'Raftaki son kitap.'}
          </Text>}
        </VStack>}
        {book.ocrText && <details className="raf-history"><summary>Okunan metin</summary><Text as="p">{book.ocrText}</Text></details>}
        <BookHistory key={book.id} book={book} library={library} api={api} />
        <Button label="Kitabı sil" size="sm" variant="ghost" isDisabled={busy} onClick={() => open('removeBook', book)} />
      </>}
      {returnToBook && <Button className="raf-return-book" label="Seçili kitaba dön" variant="ghost" onClick={returnToBook} />}
    </VStack>
  );
}
