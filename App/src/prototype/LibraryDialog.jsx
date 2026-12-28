import React, { useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { createdShelves } from './libraryCommands';
import { PhotoField, validPhoto } from './PhotoField';
import { ErrorNotice, locationLabel } from './shared';

const labels = {
  addBookcase: ['Yeni kitaplık', 'Kitaplığı oluştur'],
  addShelf: ['Yeni raf', 'Rafı ekle'],
  renameBookcase: ['Kitaplığın adını değiştir', 'Kaydet'],
  addBook: ['Rafa kitap ekle', 'Kitabı ekle'],
  editBook: ['Kitap bilgilerini düzenle', 'Kaydet'],
  removeBook: ['Kitap silinsin mi?', 'Kitabı sil'],
  removeBookcase: ['Kitaplık silinsin mi?', 'Kitaplığı sil'],
};

function shelfRow(key, number) {
  return { key, name: 'Raf ' + number, file: null };
}

function formCommand(type, target, fields, rows) {
  switch (type) {
    case 'addBookcase':
      return { type, name: fields.name.trim(), label: fields.label, shelves: rows.map(row => ({ name: row.name.trim() })) };
    case 'renameBookcase':
      return { type, id: target.id, name: fields.name.trim() };
    case 'addShelf':
      return { type, bookcaseId: target.id, name: rows[0].name.trim() };
    case 'removeBook':
    case 'removeBookcase':
      return { type, id: target.id };
    default:
      return {
        type, ...(type === 'addBook' ? { shelfId: target.id } : { id: target.id }),
        title: fields.title.trim(), author: fields.author, genre: fields.genre,
      };
  }
}

function CheckSave({ uncertain, library, refreshLibrary, finishStructure, busy, dismiss }) {
  const { before, command, rows } = uncertain;
  const found = createdShelves(before, library, rows, command);
  return (
    <VStack className="raf-editor" gap={3}>
      <DialogHeader title="Kaydı kontrol et" />
      <Text as="p" role="alert">Kayıt yanıtı alınamadı. Aynı işlemi tekrar göndermeden kitaplığı kontrol et.</Text>
      {found ? <>
        <Text as="p">Yeni raflar bulundu. Konumlarını kontrol et.</Text>
        {found.added.map(shelf => <Text as="p" key={shelf.id}>
          {found.parent.name} / {shelf.order}. raf · {shelf.name}
          {found.photos[shelf.id] && ' · ' + found.photos[shelf.id].name}
        </Text>)}
        {Object.keys(found.photos).length > 0 && <Button label="Yalnızca fotoğrafları gönder" variant="primary"
          isDisabled={busy} onClick={() => finishStructure(found, library.revision)} />}
      </> : <Button label="Kaydı yeniden kontrol et" onClick={refreshLibrary} isLoading={busy} />}
      <Button label="Kitaplığı incele" isDisabled={busy} onClick={dismiss} />
    </VStack>
  );
}

export function LibraryDialog({ modal, library, finishStructure, suspended, setDirty, close, guard, confirmRevision, refreshLibrary, save, busy, error }) {
  const { type, target } = modal;
  const [title, submitLabel] = labels[type];
  const creatingCase = type === 'addBookcase';
  const structure = creatingCase || type === 'addShelf';
  const removingCase = type === 'removeBookcase';
  const removing = removingCase || type === 'removeBook';
  const shelvesToRemove = removingCase ? library.shelves.filter(shelf => shelf.bookcaseId === target.id) : [];
  const shelfIdsToRemove = new Set(shelvesToRemove.map(shelf => shelf.id));
  const booksToRemove = removingCase ? library.books.filter(book => shelfIdsToRemove.has(book.location.shelfId)).length : 0;
  const counter = useRef(1);
  const [fields, setFields] = useState(() => ({
    name: target?.name || 'Kitaplık ' + (library.bookcases.length + 1), label: '',
    title: target?.title || '', author: target?.author || '', genre: target?.genre || '',
  }));
  const [rows, setRows] = useState(() => structure ? [
    shelfRow(0, creatingCase ? 1 : 1 + library.shelves.filter(shelf => shelf.bookcaseId === target.id).length),
  ] : []);
  const hasPhotos = rows.some(row => row.file);
  const stale = modal.revision !== library.revision;
  const conflict = error?.code === 'STALE_REVISION';
  const current = target && (target.location ? library.books : type === 'addBook' ? library.shelves : library.bookcases)
    .find(item => item.id === target.id);
  const valid = !stale && !conflict && rows.every(row => row.name.trim()) &&
    (creatingCase || type === 'renameBookcase' ? fields.name.trim() : structure || removing || fields.title.trim());

  function changeRows(next) {
    setDirty(true, close);
    setRows(next);
  }

  function changeRow(key, updates) {
    changeRows(rows.map(row => row.key === key ? { ...row, ...updates } : row));
  }

  function field(key, label, maxLength, required = false) {
    return <TextInput htmlName={key} label={label} maxLength={maxLength} isDisabled={busy}
      isRequired={required} required={required} value={fields[key]} onChange={value => {
        setDirty(true, close);
        setFields(current => ({ ...current, [key]: value }));
      }} />;
  }

  function dismiss() {
    if (!busy && !suspended) guard(close);
  }

  // Opening an OS file picker can blur the window. Session verification then
  // unmounts the dialog before the native change event reaches React.
  function preserveFileSelection(event, row) {
    const input = event.target;
    if (input.type !== 'file') return;
    function finished() {
      input.removeEventListener('change', finished);
      input.removeEventListener('cancel', finished);
      const file = input.files?.[0];
      if (!input.isConnected && file && validPhoto(file)) changeRow(row.key, { file });
    }
    input.addEventListener('change', finished);
    input.addEventListener('cancel', finished);
  }

  function submit(event) {
    event.preventDefault();
    if (busy || !valid || suspended) return;
    void save(formCommand(type, target, fields, rows), rows);
  }

  if (suspended) return null;
  return (
    <Dialog isOpen purpose={busy ? 'required' : 'form'} width="30rem" maxHeight="88dvh"
      onOpenChange={open => { if (!open) dismiss(); }}>
      {modal.uncertain ? <CheckSave uncertain={modal.uncertain} library={library} refreshLibrary={refreshLibrary}
        finishStructure={finishStructure} busy={busy} dismiss={dismiss} /> :
      <VStack as="form" className="raf-editor" gap={3} onSubmit={submit}>
        <DialogHeader title={title} />
        {structure && <Text as="p" color="secondary">
          İstersen raf fotoğrafı ekle. Kaydettiğinde fotoğraflar taramaya gönderilir.
        </Text>}
        {(creatingCase || type === 'renameBookcase') && field('name', 'Kitaplık adı', 60, true)}
        {creatingCase && field('label', 'Bulunduğu yer', 120)}
        {type === 'addShelf' && <Text as="p" weight="semibold">{target.name}</Text>}
        {rows.map((row, index) => (
          <VStack key={row.key} gap={2} className="raf-scan-job" onClickCapture={event => preserveFileSelection(event, row)}>
            <TextInput label={creatingCase ? (index + 1) + '. rafın adı' : 'Raf adı'}
              htmlName={'shelf-' + row.key} maxLength={60} isDisabled={busy} required isRequired
              value={row.name} onChange={name => changeRow(row.key, { name })} />
            <PhotoField compact label={(index + 1) + '. raf fotoğrafı'} file={row.file} busy={busy}
              change={file => changeRow(row.key, { file })} />
            {rows.length > 1 && <HStack hAlign="end">
              <Button size="sm" isDisabled={busy} variant="ghost" label={(index + 1) + '. rafı çıkar'}
                onClick={() => changeRows(rows.filter(item => item.key !== row.key))} />
            </HStack>}
          </VStack>
        ))}
        {creatingCase && <Button label="Bir raf daha ekle" isDisabled={busy}
          onClick={() => changeRows([...rows, shelfRow(counter.current++, rows.length + 1)])} />}
        {type === 'addBook' && <Text as="p" color="secondary">{locationLabel(library, target.id)}</Text>}
        {target?.location && <Text as="p" color="secondary">
          {target.status === 'missing' && 'Son bilinen konum · '}
          {locationLabel(library, target.location.shelfId, target.location.position)}
        </Text>}
        {removingCase && <Text as="p">
          <strong>{target.name}</strong> kitaplığı, {shelvesToRemove.length} rafı ve bu raflara kayıtlı {booksToRemove} kitabıyla birlikte arşivinden silinecek.
        </Text>}
        {type === 'removeBook' && <Text as="p">
          <strong>{target.title}</strong> adlı kitabın bu kopyası arşivinden silinecek.
        </Text>}
        {(type === 'addBook' || type === 'editBook') && <>
          {field('title', 'Kitap adı', 160, true)}
          {field('author', 'Yazar', 100)}
          {field('genre', 'Kitap türü', 80)}
          <Text as="p" type="supporting" color="secondary">Kaydettiğinde kitap bilgileri doğrulanmış sayılır.</Text>
        </>}
        {stale && <VStack gap={2} className="raf-review-confirm">
          <Text as="p" role="alert">Kitaplık değişti. Girdilerin korunuyor.</Text>
          {current?.location && <Text as="p">
            Güncel bilgiler · {[current.title, current.author, current.genre,
              locationLabel(library, current.location.shelfId, current.location.position)].filter(Boolean).join(' · ')}
          </Text>}
          {current?.name && <Text as="p">Güncel adı · {current.name}</Text>}
          {!target || current ? <Button label="Güncel sürümle devam et" isDisabled={busy}
            onClick={() => confirmRevision(current)} /> : <Text as="p">Bu kayıt artık arşivde yok.</Text>}
        </VStack>}
        {conflict && !stale && !busy && <Button label="Kitaplığı yenile" onClick={refreshLibrary} />}
        <ErrorNotice error={stale ? null : error} focus />
        <HStack hAlign="end" gap={2} wrap="wrap">
          <Button label="Vazgeç" onClick={dismiss} isDisabled={busy} />
          <Button type="submit" label={hasPhotos ? 'Kaydet ve tara' : submitLabel}
            variant={removing ? 'destructive' : 'primary'} isDisabled={!valid} isLoading={busy} />
        </HStack>
      </VStack>}
    </Dialog>
  );
}
