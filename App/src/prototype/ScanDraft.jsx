import React, { useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { PhotoField, Preview } from './PhotoField';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { ErrorNotice, locationLabel } from './shared';

const jobStates = {
  staging: 'Fotoğraf hazırlanıyor',
  queued: 'İşleme sırası bekleniyor',
  processing: 'Fotoğraf işleniyor',
  done: 'Fotoğraf işleme tamamlandı',
  failed: 'Fotoğraf işlenemedi',
};

function jobError(error) {
  if (/fetch failed|econnrefused|timeout|network/i.test(error)) {
    return 'Fotoğraf analizi servisine ulaşılamıyor. İncelemeye geçmek için fotoğrafın işlenmesi gerekiyor.';
  }
  return 'Fotoğraf işlenemedi. Yeniden dene veya bu fotoğrafı çıkar.';
}

export function ScanDraft({ library, scan, busy, error, upload, compare, refresh, retry, remove, navigate, photos, choose, suspended }) {
  const [caseId, setCaseId] = useState(() =>
    library.shelves.find(item => photos[item.id])?.bookcaseId || library.bookcases[0]?.id || null);
  const shelves = library.shelves.filter(shelf => shelf.bookcaseId === caseId);
  const [choice, setChoice] = useState(() => Object.keys(photos)[0]);
  const shelfId = shelves.some(shelf => shelf.id === choice) ? choice : shelves[0]?.id || null;
  const entries = Object.entries(photos);
  const jobs = scan?.jobs || [];
  const stale = scan && (error?.code === 'STALE_REVISION' || scan.baseRevision !== library.revision);
  const conflict = id => jobs.some(job => job.shelfId === id);
  const hasConflict = entries.some(([id]) => conflict(id));
  const alreadyAdded = jobs.some(job => job.shelfId === shelfId);
  const canCompare = jobs.length > 0 && jobs.every(job => job.status === 'done');

  function submit(event) {
    event.preventDefault();
    if (entries.length && !busy && !stale && !hasConflict) void upload();
  }

  return (
    <VStack as="section" gap={3} className="raf-scan-draft" aria-labelledby="raf-draft-heading">
      <VStack gap={0.5}>
        <Heading level={2} id="raf-draft-heading">{scan ? 'Tarama fotoğrafları' : 'Bir raf seç'}</Heading>
        <Text as="p" color="secondary">Fotoğrafı bütün rafı ve kitap sırtlarını gösterecek şekilde çek.</Text>
      </VStack>
      <ErrorNotice error={stale ? null : error} focus />
      {stale ? (
        <VStack gap={2} hAlign="start">
          <Banner title="Envanter değişti" status="warning" description="Yüklediğin fotoğraflar duruyor. Güncel kitaplıkla devam edebilirsin." />
          <HStack gap={2} wrap="wrap">
            <Button label="Güncel kitaplıkla devam et" variant="primary" isLoading={busy} onClick={refresh} />
            <Button label="Yeni tarama başlat" isDisabled={busy} onClick={() => navigate('#/scan')} />
          </HStack>
        </VStack>
      ) : library.shelves.length ? (
        <VStack as="form" gap={3} onSubmit={submit}>
          <HStack key={String(suspended)} className="raf-scope-pickers" gap={2}>
            <Selector label="Kitaplık" value={caseId} onChange={value => { setCaseId(value); setChoice(null); }}
              isDisabled={busy} options={library.bookcases.map(item => ({ value: item.id, label: item.name }))} />
            <Selector label="Raf" value={shelfId} onChange={setChoice}
              isDisabled={busy || !shelves.length} emptyText="Bu kitaplıkta raf yok." placeholder="Raf seç"
              options={shelves.map(item => ({ value: item.id, label: item.name }))} />
          </HStack>
          {alreadyAdded ? (
            <Text as="p" color="secondary">Bu rafın fotoğrafı eklendi. Yeni bir fotoğraf için önce mevcut fotoğrafı çıkar.</Text>
          ) : (
            <PhotoField key={shelfId} label="Raf fotoğrafı yükle" file={photos[shelfId] || null}
              busy={busy || !shelfId} change={file => choose(shelfId, file)} />
          )}
          {entries.length > 0 && <VStack gap={2}>
            <Text as="p" color="secondary">Başka bir raf seçerek bu taramaya fotoğraf ekleyebilirsin.</Text>
            {entries.map(([id, file]) => (
              <HStack key={id} gap={2} vAlign="center" wrap="wrap" className="raf-scan-job">
                <Preview file={file} />
                <VStack gap={0.5} className="raf-photo-caption">
                  <Text weight="semibold">{locationLabel(library, id)}</Text>
                  <Text type="supporting">{file.name}</Text>
                </VStack>
                {conflict(id) && <Text as="p" className="raf-warning-ink" role="alert">
                  Bu rafta kayıtlı bir fotoğraf var. Seçtiğin dosya gönderilmedi. Yeni dosyayı göndermek için
                  işleme durumundan kayıtlı fotoğrafı çıkar.
                </Text>}
                <Button label={conflict(id) ? 'Kayıtlı fotoğrafı kullan' : 'Seçimi kaldır'}
                  variant="ghost" size="sm" isDisabled={busy} onClick={() => choose(id, null)} />
              </HStack>
            ))}
          </VStack>}
          <HStack gap={2} wrap="wrap">
            <Button type="submit" variant="primary" isLoading={busy}
              label={error && entries.length ? 'Kalanları yeniden gönder' : entries.length > 1
                ? entries.length + ' fotoğrafı gönder' : 'Fotoğrafı işleme gönder'}
              isDisabled={!entries.length || hasConflict} />
          </HStack>
        </VStack>
      ) : (
        <VStack gap={2} hAlign="start">
          <Text as="p" color="secondary">Tarama için önce bir kitaplık ve raf oluştur.</Text>
          <Button label="Kitaplığıma git" onClick={() => navigate('#/library')} />
        </VStack>
      )}
      {jobs.length > 0 && (
        <VStack gap={2} className="raf-scan-jobs">
          <Heading level={3}>İşleme durumu</Heading>
          {jobs.map(job => (
            <VStack key={job.id} gap={1} className="raf-scan-job">
              <Text as="p" weight="semibold">{locationLabel(library, job.shelfId)}</Text>
              <Text as="p" type="supporting" role="status">{jobStates[job.status] || job.status}</Text>
              {job.error && <Text as="p" type="supporting" className="raf-warning-ink">{jobError(job.error)}</Text>}
              {job.status === 'queued' && !job.error && <Text as="p" type="supporting" color="secondary">
                Analiz servisi fotoğrafı işleyene kadar inceleme açılamaz.
              </Text>}
              <HStack gap={1} wrap="wrap">
                {job.status === 'failed' && <Button label="Yeniden dene" size="sm" isDisabled={busy || stale} onClick={() => retry(job)} />}
                {job.status !== 'processing' && <Button label="Fotoğrafı çıkar" size="sm" variant="ghost"
                  isDisabled={busy || stale} onClick={() => remove(job)} />}
              </HStack>
            </VStack>
          ))}
          <HStack gap={2}>
            <Button label="Değişiklikleri incele" variant={canCompare ? 'primary' : 'secondary'}
              isDisabled={!canCompare || busy || stale || entries.length > 0} onClick={compare} />
          </HStack>
        </VStack>
      )}
    </VStack>
  );
}
