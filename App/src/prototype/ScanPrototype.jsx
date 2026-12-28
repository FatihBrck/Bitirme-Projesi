import React, { useEffect, useRef, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Step, Stepper } from '@astryxdesign/core/Stepper';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Movements, scanLabels as labels } from './History';
import { usePhotoQueue } from './usePhotoQueue';
import { ScanDraft } from './ScanDraft';
import { ScanReview } from './ScanReview';
import { ErrorNotice, formatDate, LoadState, PageHeading, scanUrl } from './shared';

const settled = ['applied', 'cancelled'];
const activeJobs = ['staging', 'queued', 'processing'];
const scanPath = id => '/scans/' + encodeURIComponent(id);

function RecentScans({ rows, error, activeId, navigate }) {
  const reviews = rows?.filter(row => row.status === 'review') || [];
  const others = rows?.filter(row => row.status !== 'review') || [];
  return (
    <VStack as="aside" className="raf-recent" gap={2} aria-labelledby="raf-recent-title">
      <Heading level={2} id="raf-recent-title">Bekleyen incelemeler</Heading>
      <ErrorNotice error={error} />
      {!rows && !error && <Text as="p" role="status" color="secondary">Taramalar yükleniyor…</Text>}
      {rows && !reviews.length && <Text as="p" color="secondary">İncelemeye hazır tarama yok.</Text>}
      {reviews.map(row => (
        <Button key={row.id} label={formatDate(row.createdAt) + ' · İncele'} width="100%"
          isDisabled={row.id === activeId} onClick={() => navigate(scanUrl(row.id))} />
      ))}
      {others.length > 0 && (
        <details className="raf-history">
          <summary>Tarama geçmişi</summary>
          <VStack gap={1}>
            {others.map(row => <Button key={row.id} width="100%" variant="ghost"
              label={formatDate(row.createdAt) + ' · ' + (labels[row.status] || row.status)}
              isDisabled={row.id === activeId} onClick={() => navigate(scanUrl(row.id))} />)}
          </VStack>
        </details>
      )}
    </VStack>
  );
}

function ScanResult({ scan, library, navigate }) {
  return (
    <VStack as="section" gap={3} className="raf-result">
      <Heading level={2}>{scan.status === 'applied' ? 'Güncelleme kaydedildi' : 'Tarama iptal edildi'}</Heading>
      {scan.status === 'applied' && <>
        <Text as="p" type="supporting" role="status">{scan.resultChanges?.length || 0} değişiklik kaydedildi.</Text>
        {scan.resultChanges?.length > 0 && <Movements library={library} rows={scan.resultChanges} />}
      </>}
      <HStack gap={2} wrap="wrap">
        <Button label="Kitaplığıma dön" variant="primary" onClick={() => navigate('#/library')} />
        <Button label="Yeni tarama" onClick={() => navigate('#/scan')} />
      </HStack>
    </VStack>
  );
}

export function ScanPrototype({ library, api, scanId, navigate, setRoute, setDirty, setLocked, refreshLibrary, updateLibrary,
  userId, drafts, batch, takeBatch, suspended }) {
  const [cancelling, setCancelling] = useState(null);
  const [snapshot, setSnapshot] = useState(null);
  const [readError, setReadError] = useState(null);
  const [list, setList] = useState(null);
  const [listError, setListError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [scope, setScope] = useState(scanId);
  const [savedId, setSavedId] = useState(null);
  const operation = useRef(false);
  const generation = useRef(0);
  if (scope !== scanId) {
    setScope(scanId);
    if (snapshot?.id !== scanId) setSnapshot(null);
    if (readError?.id !== scanId) setReadError(null);
    if (error?.id !== scanId) setError(null);
    if (savedId !== scanId) setSavedId(null);
  }
  const scan = snapshot?.id === scanId ? snapshot : null;
  const visibleError = error?.id === scanId ? error.failure : null;
  const savedAwaitingResult = Boolean(scanId && savedId === scanId && scan?.status !== 'applied');
  const step = savedAwaitingResult || ['applied', 'applying'].includes(scan?.status) ? 2 : scan?.status === 'review' ? 1 : 0;

  useEffect(() => {
    let live = true;
    api('/scans').then(rows => {
      if (live) { setList(rows); setListError(null); }
    }).catch(failure => { if (live) setListError(failure); });
    return () => { live = false; };
  }, [api, scanId, reload]);

  useEffect(() => {
    if (!scanId) return undefined;
    let live = true;
    let timer;
    async function read() {
      if (operation.current) {
        timer = window.setTimeout(read, 1500);
        return;
      }
      const ticket = generation.current;
      try {
        const data = await api(scanPath(scanId));
        if (!live) return;
        if (ticket === generation.current) {
          if (data?.id !== scanId) throw new Error('Tarama bilgisi alınamadı.');
          if (savedId === scanId && data.status !== 'applied') throw new Error('Kayıt ayrıntıları henüz hazır değil.');
          setSnapshot(data);
          setReadError(null);
        }
        const pending = !settled.includes(data.status) && ( ['comparing', 'applying'].includes(data.status) ||
          data.jobs?.some(job => activeJobs.includes(job.status)));
        if (pending || ticket !== generation.current) timer = window.setTimeout(read, 1500);
      } catch (failure) {
        if (live && ticket === generation.current) setReadError({ id: scanId, failure });
      }
    }
    void read();
    return () => { live = false; window.clearTimeout(timer); };
  }, [api, scanId, reload, savedId]);

  async function perform(action) {
    if (operation.current) return;
    operation.current = true;
    setLocked(true);
    generation.current++;
    setBusy(true);
    setError(null);
    let activeId = scanId;
    try {
      await action((id, data) => {
        activeId = id;
        setSnapshot(data);
        if (id !== scanId) setRoute(scanUrl(id), true);
      });
    } catch (failure) {
      setError({ id: activeId, failure });
      if (failure.code === 'STALE_REVISION') void refreshLibrary();
    } finally {
      generation.current++;
      operation.current = false;
      setLocked(false);
      setBusy(false);
      setReload(value => value + 1);
    }
  }

  const queue = usePhotoQueue({ scan, api, library, perform, batch, takeBatch, setDirty, suspended });

  function cancel() {
    setCancelling(null);
    return perform(async setActive => {
      await api(scanPath(scanId) + '/cancel', { method: 'POST' });
      drafts?.clearAllDrafts();
      setDirty(false);
      queue.clear();
      setActive(scanId, { ...scan, status: 'cancelled' });
    });
  }

  useEffect(() => {
    if (settled.includes(scan?.status)) {
      drafts?.clearAllDrafts();
      setDirty?.(false);
    }
  }, [scan?.status, drafts, setDirty]);

  function compare() {
    return perform(async setActive => {
      const next = await api(scanPath(scanId) + '/compare', { method: 'POST' });
      setActive(scanId, next);
    });
  }

  function refresh() {
    return perform(async setActive => {
      const wasReview = scan?.status !== 'draft';
      const next = await api(scanPath(scanId) + '/refresh', { method: 'POST' });
      drafts?.clearAllDrafts();
      if (wasReview) setDirty(false);
      await refreshLibrary();
      setActive(scanId, next);
      if (wasReview && next.status === 'draft' && next.jobs.length && next.jobs.every(job => job.status === 'done')) {
        setActive(scanId, await api(scanPath(scanId) + '/compare', { method: 'POST' }));
      }
    });
  }

  function apply(body) {
    return perform(async () => {
      const saved = await api(scanPath(scanId) + '/apply', { method: 'POST', body });
      setDirty(false);
      drafts?.clearAllDrafts();
      updateLibrary(saved);
      setSavedId(scanId);
    });
  }

  function mutateJob(job, remove) {
    return perform(async setActive => {
      const path = remove ? scanPath(scanId) + '/photos/' + encodeURIComponent(job.id) : '/jobs/' + encodeURIComponent(job.id) + '/retry';
      await api(path, { method: remove ? 'DELETE' : 'POST' });
      setActive(scanId, await api(scanPath(scanId)));
    });
  }

  let stage;
  if (savedAwaitingResult) {
    stage = <VStack as="section" gap={3} className="raf-result">
      <Heading level={2}>Güncelleme kaydedildi</Heading>
      <LoadState label="Değişiklik listesi yükleniyor…" error={readError?.id === scanId ? readError.failure : null}
        retry={() => setReload(value => value + 1)} />
    </VStack>;
  } else if (scanId && !scan) {
    stage = <LoadState label="Tarama yükleniyor…" error={readError?.id === scanId ? readError.failure : null}
      retry={() => setReload(value => value + 1)} />;
  } else if (scan?.status === 'review' && scan.review) {
    stage = <ScanReview key={scan.review.id || scan.id} scan={scan} library={library} error={visibleError}
      userId={userId} drafts={drafts} suspended={suspended}
      busy={busy} setDirty={setDirty} navigate={navigate} onApply={apply} refresh={refresh} />;
  } else if (settled.includes(scan?.status)) {
    stage = <ScanResult scan={scan} library={library} navigate={navigate} />;
  } else if (['comparing', 'applying'].includes(scan?.status)) {
    const applying = scan.status === 'applying';
    const expired = new Date(applying ? scan.applyUntil : scan.compareUntil).getTime() <= Date.now();
    stage = <VStack gap={2} hAlign="start">
      <Banner status="info" title={labels[scan.status]} description="Sunucu işlemi sürdürüyor. Sonuç hazır olduğunda burada görünecek." />
      {expired && <Button label={applying ? 'Kaydı sürdür' : 'Karşılaştırmayı sürdür'} isLoading={busy}
        onClick={applying ? () => apply({}) : compare} />}
      {expired && applying && scan.baseRevision !== library.revision &&
        <Button label="Güncel kitaplıkla devam et" isDisabled={busy} onClick={refresh} />}
      <ErrorNotice error={visibleError} focus />
    </VStack>;
  } else {
    stage = <ScanDraft library={library} scan={scan} error={visibleError}
      busy={busy} {...queue} compare={compare} refresh={refresh} suspended={suspended}
      retry={job => mutateJob(job, false)} remove={job => mutateJob(job, true)} navigate={navigate} />;
  }

  return (
    <VStack className="raf-page raf-scan" gap={4}>
      <PageHeading title="Rafını tara." description="Değişimi birlikte doğrulayalım.">
        <HStack gap={2} wrap="wrap">
          {scan && ['draft', 'review'].includes(scan.status) &&
            <Button label="Taramayı iptal et" variant="ghost" isDisabled={busy} onClick={() => setCancelling(scanId)} />}
          {scanId && !settled.includes(scan?.status) && <Button label="Yeni tarama" isDisabled={busy} onClick={() => navigate('#/scan')} />}
        </HStack>
      </PageHeading>
      {scan && cancelling === scanId && !suspended && <Dialog isOpen purpose="form"
        onOpenChange={open => { if (!open) setCancelling(null); }}>
        <VStack gap={3}>
          <DialogHeader title="Taramayı iptal et?" />
          <Text as="p">Bu tarama sunucuda iptal edilecek. Kaydedilmemiş kararlar ve fotoğraf seçimleri silinecek.</Text>
          <HStack hAlign="end" wrap="wrap" gap={2}>
            <Button label="Vazgeç" onClick={() => setCancelling(null)} />
            <Button label="İptali onayla" variant="destructive" onClick={cancel} />
          </HStack>
        </VStack>
      </Dialog>}
      <VStack className="raf-steps">
        <Stepper activeStep={step} label="Tarama adımları" density="compact"
          horizontalOptions={{ minimumStepWidth: 82, collapsedVariant: 'withLabel' }}>
          <Step step={0} label="Fotoğraf" />
          <Step step={1} label="İnceleme" />
          <Step step={2} label="Kayıt" />
        </Stepper>
      </VStack>
      {scan && !savedAwaitingResult && readError?.id === scanId && <VStack gap={1} hAlign="start">
        <ErrorNotice error={readError.failure} />
        <Button label="Tarama durumunu yenile" size="sm" onClick={() => setReload(value => value + 1)} />
      </VStack>}
      <VStack className={'raf-scan-grid' + (scan?.status === 'review' ? ' raf-scan-review-grid' : '')} gap={4}>
        {stage}
        {(!scan || scan.status === 'draft') &&
          <RecentScans rows={list} error={listError} activeId={scanId} navigate={navigate} />}
      </VStack>
    </VStack>
  );
}
