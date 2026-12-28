import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { acceptMatches, createReviewDecisions, getReviewBlockers, makeReviewPayload } from './contracts';
import { ErrorNotice, locationLabel, mediaUrl, positionCode, scanUrl } from './shared';

const fields = [
  ['title', 'Kitap adı', 160],
  ['author', 'Yazar', 100],
  ['genre', 'Kitap türü', 80],
];

function Evidence({ observation, suggestion, canUse, useSuggestion }) {
  const [cropFailed, setCropFailed] = useState(false);
  const hasCrop = observation.cropMediaId && !cropFailed;
  const suggested = suggestion?.status === 'suggested' && suggestion.isDone;
  return (
    <VStack as="section" className="raf-evidence" gap={2}>
      <Heading level={4}>Kaynak</Heading>
      <HStack gap={2} vAlign="start" className="raf-evidence-source">
        {hasCrop && <img className="raf-observation-crop" src={mediaUrl(observation.cropMediaId)}
          alt="Tespit edilen kitap sırtı" onError={() => setCropFailed(true)} />}
        <VStack gap={1} className="raf-ocr">
          <Text type="supporting" color="secondary">
            {observation.source === 'import' ? 'Kaynak metin' : 'Fotoğraftan okunan metin'}
          </Text>
          <Text as="p" className="raf-ocr-text">{observation.ocrText || 'Okunabilir metin bulunamadı.'}</Text>
          {!hasCrop && <Text as="p" type="supporting" color="secondary">
            {cropFailed ? 'Kitap sırtı görseli açılamadı.' : 'Kitap sırtı görseli eklenmemiş.'}
          </Text>}
        </VStack>
      </HStack>
      {suggested ? (
        <VStack gap={1} hAlign="start">
          <Text as="p" type="supporting" color="secondary">Kitap bilgisi önerisi</Text>
          <Text as="p">{[suggestion.title, suggestion.author, suggestion.genre].filter(Boolean).join(' · ')}</Text>
          {canUse && <Button label="Öneriyi kullan" size="sm" onClick={useSuggestion} />}
        </VStack>
      ) : (
        <Text as="p" className="raf-evidence-warning" type="supporting">
          {suggestion?.status === 'suggested'
            ? 'Güvenilir bir öneri bulunamadı. Bilgileri elle kontrol et.'
            : 'Kitap bilgisi önerisi alınamadı. Bilgileri elle kontrol et.'}
        </Text>
      )}
    </VStack>
  );
}

function Observation({ suspended, observation, decision, choices, match, library, scope, busy, readOnly, update, select }) {
  const source = library.books.find(book => book.id === decision.bookId);
  const needsSource = source && source.status !== 'missing' && !scope.includes(source.location.shelfId);
  const candidate = decision.bookId === '?' && match && library.books.find(book => book.id === match.bookId);
  const candidateMoves = candidate && candidate.status !== 'missing' && !scope.includes(candidate.location.shelfId);
  const suggestion = observation.metadataSuggestion;
  const id = observation.id;
  return (
    <VStack as="article" className="raf-observation" gap={3} aria-labelledby={'observation-' + id}>
      <HStack as="header" className="raf-observation-heading" gap={2} vAlign="center" wrap="wrap">
        <Text className="raf-observation-number" aria-hidden="true">{positionCode(observation.position)}</Text>
        <Heading level={3} id={'observation-' + id}>{locationLabel(library, observation.shelfId, observation.position)}</Heading>
      </HStack>
      <HStack className="raf-comparison" gap={3} vAlign="start">
        <Evidence observation={observation} suggestion={suggestion} canUse={!readOnly && !busy}
          useSuggestion={() => update(id, {
            ...Object.fromEntries(fields.map(([key]) => [key, suggestion[key] ?? ''])),
            isDone: false,
          })} />
        <VStack as="section" className="raf-review-decision" gap={2}>
          <Heading level={4}>Kitap ve konum kararı</Heading>
          <VStack id={'book-' + id} gap={2}>
            {candidate && !readOnly && <VStack gap={1} className="raf-review-confirm">
              <Text as="p" weight="semibold">Bu kitap “{candidate.title}” mi?</Text>
              <Text as="p" type="supporting">
                {(candidate.status === 'missing' ? 'Son bilinen konum · ' : 'Kayıtlı konum · ') +
                  locationLabel(library, candidate.location.shelfId, candidate.location.position)}
              </Text>
              <HStack gap={1} wrap="wrap">
                <Button size="sm" label={candidateMoves ? 'Evet, buraya taşındı' : 'Evet, bu kitap'} isDisabled={busy}
                  onClick={() => update(id, { bookId: candidate.id, confirmUnscanned: Boolean(candidateMoves) })} />
                <Button size="sm" label="Hayır, yeni kitap" isDisabled={busy} onClick={() => select(observation, 'new')} />
              </HStack>
            </VStack>}
            <Selector key={String(suspended)} label="Hangi fiziksel kitap?" value={decision.bookId} options={choices}
              description={candidate ? 'Başka bir kitapsa listeden seç.' : undefined}
              isDisabled={busy} isReadOnly={readOnly} onChange={value => select(observation, value)}
              hasSearch searchPlaceholder="Kitap veya konum ara…" emptySearchText="Eşleşme yok." />
          </VStack>
          <VStack className="raf-metadata-fields" gap={2}>
            {fields.map(([key, label, limit]) => (
              <VStack key={key} id={key + '-' + id}>
                <TextInput label={label} htmlName={key} value={decision[key]} maxLength={limit}
                  isReadOnly={readOnly} isDisabled={busy} containerClassName="raf-field"
                  onChange={value => update(id, { [key]: value, isDone: false })} />
              </VStack>
            ))}
          </VStack>
          <CheckboxInput label="Kitap adı, yazarı ve türünü kontrol ettim" value={decision.isDone}
            isReadOnly={readOnly} isDisabled={busy} onChange={value => update(id, { isDone: value })} />
          {needsSource && (
            <VStack id={'source-' + id} className="raf-review-confirm">
              <CheckboxInput
                label="Kaynak raf taranmadı. Bu kitabın taşındığını doğruluyorum."
                description={locationLabel(library, source.location.shelfId, source.location.position)}
                value={decision.confirmUnscanned} isReadOnly={readOnly} isDisabled={busy}
                onChange={value => update(id, { confirmUnscanned: value })} />
            </VStack>
          )}
        </VStack>
      </HStack>
    </VStack>
  );
}

function blockerField(blocker, decisions) {
  const id = blocker.observationId;
  if (blocker.shelfId) return 'empty-' + blocker.shelfId;
  if (!id) return '';
  if (blocker.code === 'unscanned-source') return 'source-' + id;
  if (blocker.code === 'empty-title') return 'title-' + id;
  if (blocker.code === 'metadata-length') {
    const field = fields.find(([key, , limit]) => decisions[id]?.[key].length > limit);
    return (field?.[0] || 'title') + '-' + id;
  }
  return 'book-' + id;
}

function focusBlocker(blocker, decisions) {
  const wrapper = document.getElementById(blockerField(blocker, decisions));
  const input = wrapper?.querySelector('input:not([type=hidden]), button');
  input?.focus({ preventScroll: true });
  wrapper?.scrollIntoView({ block: 'center' });
}

export function ScanReview({ scan, library, error, busy, onApply, refresh, navigate, setDirty, drafts, userId, suspended }) {
  const [key] = useState(() => ({ userId, scanId: scan.id, reviewId: scan.review.id, baseRevision: scan.baseRevision }));
  const [current] = useState(scan.baseRevision === library.revision);
  const [restored] = useState(() => current ? drafts?.getDraft(key) : null);
  const [withheld] = useState(() => !restored && drafts?.awaitingRecovery(userId));
  const [initial] = useState(() => createReviewDecisions(scan, library));
  const [decisions, setDecisions] = useState(restored?.decisions || initial);
  const [empty, setEmpty] = useState(restored?.empty || []);
  useLayoutEffect(() => {
    drafts?.activate(key, current);
    if (!restored) return;
    setDirty(true, () => {
      drafts.clearDraft(key);
      setDecisions(initial);
      setEmpty([]);
    });
  }, [current, drafts, initial, key, restored, setDirty]);

  const staleRef = useRef(null);
  const missingRef = useRef(null);
  const summaryRef = useRef(null);
  const { observations, shelfIds, matches } = scan.review;
  const unscannedMatches = matches.filter(match => match.unscannedSource).length;
  const stale = error?.code === 'STALE_REVISION' || scan.baseRevision !== library.revision;
  useEffect(() => {
    if (stale) staleRef.current?.focus();
  }, [stale]);
  const blockers = getReviewBlockers(scan, library, decisions, empty);
  const first = blockers.find(blocker => blocker.observationId || blocker.shelfId);
  const emptyShelves = shelfIds.filter(id => !observations.some(observation => observation.shelfId === id));
  const assigned = new Set(Object.values(decisions).map(decision => decision.bookId));
  const absent = library.books.filter(book => book.status === 'present' && shelfIds.includes(book.location.shelfId) && !assigned.has(book.id));
  const pending = observations.filter(observation => decisions[observation.id]?.bookId === '?');
  const accepted = acceptMatches(scan, library, decisions);
  const acceptable = pending.filter(observation => accepted[observation.id].bookId !== '?').length;
  const metadataRemaining = Object.values(decisions).filter(decision => !decision.isDone).length;
  const choices = [
    { value: '?', label: 'Eşleşmeyi seç' },
    { value: 'new', label: 'Yeni kitap / ayrı kopya' },
    ...library.books.map(book => ({
      value: book.id,
      label: book.title,
      description: locationLabel(library, book.location.shelfId, book.location.position) + (book.status === 'missing' ? ' · Son bilinen konum' : ''),
    })),
  ];

  function track(nextDecisions, nextEmpty) {
    const changed = JSON.stringify(nextDecisions) !== JSON.stringify(initial) || nextEmpty.length > 0;
    if (changed) drafts?.saveDraft(key, { decisions: nextDecisions, empty: nextEmpty });
    else drafts?.clearDraft(key);
    setDirty(changed, () => {
      drafts?.clearDraft(key);
      setDecisions(initial);
      setEmpty([]);
    });
  }

  function update(id, patch) {
    const next = { ...decisions, [id]: { ...decisions[id], ...patch } };
    setDecisions(next);
    track(next, empty);
  }

  function decide(observation, bookId) {
    // A pending decision keeps showing its suggested book's metadata.
    const source = bookId === '?' ? matches.find(match => match.observationId === observation.id)?.bookId : bookId;
    const decision = createReviewDecisions({
      ...scan,
      review: { ...scan.review, observations: [observation], matches: [{ observationId: observation.id, bookId: source }] },
    }, library)[observation.id];
    return { ...decision, bookId };
  }

  function select(observation, bookId) {
    update(observation.id, decide(observation, bookId));
  }

  function replaceDecisions(next) {
    setDecisions(next);
    track(next, empty);
  }

  function markPendingNew() {
    replaceDecisions({ ...decisions, ...Object.fromEntries(pending.map(item => [item.id, decide(item, 'new')])) });
  }

  function confirmEmpty(id, checked) {
    const next = checked ? [...empty, id] : empty.filter(shelfId => shelfId !== id);
    setEmpty(next);
    track(decisions, next);
  }

  return (
    <VStack as="section" className="raf-review" gap={4} aria-labelledby="raf-review-title">
      <VStack gap={2} className="raf-review-summary">
        {withheld && <Text as="p" role="status" className="raf-warning-ink">
          Önceki taslak bu incelemeyle veya kitaplığın güncel sürümüyle eşleşmediği için yüklenmedi.
        </Text>}
        {restored && <Text role="status">Kaydedilmemiş inceleme kararların geri yüklendi.</Text>}
        <HStack hAlign="between" vAlign="center" wrap="wrap" gap={3}>
          <VStack gap={0.5}>
            <Heading level={2} id="raf-review-title" ref={summaryRef} tabIndex={-1}>Değişiklikleri incele</Heading>
            <Text as="p" className="raf-index">{shelfIds.length} raf · {observations.length} tespit</Text>
          </VStack>
          {!stale && (
            <Button label="Güncellemeyi uygula" variant="primary" isLoading={busy}
              isDisabled={blockers.length > 0}
              onClick={() => onApply(makeReviewPayload(scan, library, decisions, empty))} />
          )}
        </HStack>
        <Text as="p" color="secondary">{shelfIds.map(id => locationLabel(library, id)).join(' · ')}</Text>
        {stale ? (
          <>
            <VStack ref={staleRef} tabIndex={-1} role="status">
              <Banner title="Envanter değişti" status="warning"
                description="Fotoğrafların duruyor. Güncel kitaplıkla yeniden karşılaştırıp kararlarını tekrar ver." />
            </VStack>
            <HStack gap={2} wrap="wrap">
              <Button label="Güncel kitaplıkla devam et" variant="primary" isLoading={busy} onClick={refresh} />
              <Button label="Yeni tarama başlat" isDisabled={busy} onClick={() => navigate(scanUrl())} />
            </HStack>
          </>
        ) : (
          <VStack gap={1} hAlign="start">
            {unscannedMatches > 0 && <Banner status="warning"
              title={`${unscannedMatches} kitap tarama dışındaki raflarla eşleşti`}
              description="Kitaplar taşındıysa ilgili onay kutularını işaretle. Fotoğraf yanlış rafa yüklendiyse taramayı iptal edip doğru rafı seç." />}
            <Text as="p" role="status" weight="semibold" className={blockers.length ? 'raf-warning-ink' : 'raf-success-ink'}>
              {blockers.length ? 'Kayıttan önce ' + blockers.length + ' karar gerekli' : 'Kayda hazır'}
            </Text>
            {blockers.length > 0 && <Text as="p" type="supporting">{first?.message || blockers[0].message}</Text>}
            {first && <Button label="İlk bekleyen karara git" size="sm" variant="ghost"
              onClick={() => focusBlocker(first, decisions)} />}
            {pending.length > 0 && <HStack gap={1} wrap="wrap">
              {acceptable > 0 && <Button label={`Aynı raftaki ${acceptable} eşleşme önerisini onayla`} size="sm" isDisabled={busy}
                onClick={() => replaceDecisions(accepted)} />}
              <Button label={`Bekleyen ${pending.length} tespiti yeni kitap say`} size="sm" variant="ghost" isDisabled={busy}
                onClick={markPendingNew} />
            </HStack>}
            {metadataRemaining > 0 && <Text as="p" type="supporting" color="secondary">
              {metadataRemaining} kitabın bilgileri kontrol bekliyor. Bunları daha sonra doğrulayabilirsin.
            </Text>}
            {absent.length > 0 && <HStack gap={1} vAlign="center" wrap="wrap">
              <Text as="p" type="supporting" className="raf-warning-ink">
                Eşleşmeyen {absent.length} kitap bulunamadı olarak işaretlenecek.
              </Text>
              <Button label="Eşleşmeyen kitapları gör" size="sm" variant="ghost"
                onClick={() => missingRef.current?.focus()} />
            </HStack>}
          </VStack>
        )}
        <ErrorNotice error={error?.code === 'STALE_REVISION' ? null : error} focus />
      </VStack>
      {observations.map(observation => (
        <Observation suspended={suspended} key={observation.id} observation={observation} decision={decisions[observation.id]}
          choices={choices} match={matches.find(match => match.observationId === observation.id)}
          library={library} scope={shelfIds} busy={busy} readOnly={stale} update={update} select={select} />
      ))}
      {emptyShelves.map(id => (
        <VStack key={id} id={'empty-' + id} className="raf-review-confirm">
          <CheckboxInput value={empty.includes(id)} isDisabled={busy} isReadOnly={stale}
            label={locationLabel(library, id) + ' fotoğrafında kitap bulunmadı. Rafın boş olduğunu doğruluyorum.'}
            onChange={checked => confirmEmpty(id, checked)} />
        </VStack>
      ))}
      {absent.length > 0 && (
        <VStack as="section" gap={2} className="raf-review-confirm">
          <Heading level={3} ref={missingRef} tabIndex={-1}>Fotoğrafta eşleşmeyen kitaplar</Heading>
          <Text as="p" color="secondary">Bu kitaplar bulunamadı olarak işaretlenir. Son bilinen konumları korunur.</Text>
          <VStack as="ul" gap={1}>
            {absent.map(book => <li key={book.id}>{book.title} · {locationLabel(library, book.location.shelfId, book.location.position)}</li>)}
          </VStack>
        </VStack>
      )}
      <HStack hAlign="end">
        <Button label="İnceleme özetine dön" variant="ghost" onClick={() => summaryRef.current?.focus()} />
      </HStack>
    </VStack>
  );
}
