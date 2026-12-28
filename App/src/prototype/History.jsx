import React, { useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { formatDate, LoadState, locationLabel, PageHeading, scanUrl } from './shared';

export const scanLabels = {
  draft: 'Taslak', review: 'İnceleme bekliyor', applied: 'Uygulandı',
  cancelled: 'İptal edildi', applying: 'Kaydediliyor', comparing: 'Karşılaştırılıyor',
};
const changeLabels = { new: 'Yeni kitap', moved: 'Taşındı', missing: 'Bulunamadı', found: 'Yeniden bulundu', uncertain: 'Kontrol gerekli' };

function HistoryRows({ path, api, children }) {
  const [attempt, setAttempt] = useState(0);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api(path, { signal }).then(data => {
      if (!signal.aborted) setRows(data);
    }).catch(failure => {
      if (!signal.aborted) setError(failure);
    });
    return () => controller.abort();
  }, [api, path, attempt]);
  return rows ? children(rows) : <LoadState label="Geçmiş yükleniyor…" error={error}
    retry={() => { setError(null); setAttempt(value => value + 1); }} />;
}

export function Movements({ library, rows, compact = false }) {
  const place = location => locationLabel(library, location.shelfId, location.position);
  if (!rows?.length) return <Text as="p" color="secondary">Henüz kaydedilmiş hareket yok.</Text>;
  return (
    <VStack as="ul">
      {rows.map(change => (
        <VStack as="li" gap={1} className="raf-scan-job" key={change.id}>
          <HStack hAlign="between" wrap="wrap" gap={1}>
            <Text weight="semibold">{compact ? changeLabels[change.type] : change.title}</Text>
            {change.at && <Text type="supporting" color="secondary">{formatDate(change.at)}</Text>}
          </HStack>
          <Text as="p" type="supporting">
            {!compact && (changeLabels[change.type] || change.type) + ' · '}
            {!change.location && 'Son bilinen konum · '}
            {change.previous && place(change.previous)}
            {change.previous && change.location && ' → '}
            {change.location && place(change.location)}
          </Text>
        </VStack>
      ))}
    </VStack>
  );
}

export function BookHistory({ book, library, api }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="raf-history" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Hareket geçmişi</summary>
      {open && <HistoryRows key={library.revision} path={'/books/' + encodeURIComponent(book.id) + '/history'} api={api}>
        {rows => <Movements compact library={library} rows={rows} />}
      </HistoryRows>}
    </details>
  );
}

export function Changes({ library, api, navigate }) {
  return (
    <VStack className="raf-page" gap={4}>
      <PageHeading title="Değişiklikler" description="Son taramadaki hareketler ve önceki taramalar." />
      <VStack className="raf-changes" gap={4}>
        <VStack as="section" gap={3} className="raf-result">
          <Heading level={2}>Son değişiklikler</Heading>
          <Movements library={library} rows={library.changes} />
        </VStack>
        <VStack as="section" gap={3} className="raf-recent">
          <Heading level={2}>Tarama geçmişi</Heading>
          <HistoryRows path="/scans" api={api}>
            {rows => rows.length ? rows.map(row => (
              <HStack key={row.id} className="raf-scan-job" wrap="wrap" vAlign="center" hAlign="between" gap={2}>
                <VStack gap={0.5}>
                  <Text weight="semibold">{scanLabels[row.status] || row.status}</Text>
                  <Text type="supporting" color="secondary">{formatDate(row.createdAt)}</Text>
                </VStack>
                <Button label="Taramayı aç" size="sm" onClick={() => navigate(scanUrl(row.id))} />
              </HStack>
            )) : <Text as="p" color="secondary">Henüz tarama yok.</Text>}
          </HistoryRows>
        </VStack>
      </VStack>
    </VStack>
  );
}
