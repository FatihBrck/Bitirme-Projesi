import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export function usePhotoQueue({ scan, api, library, perform, batch, takeBatch, setDirty, suspended }) {
  const [photos, setPhotos] = useState(() => batch?.photos || {});
  const started = useRef(false);
  const uncertain = useRef(new Map());
  const count = Object.keys(photos).length;

  // A lost response can hide a successful POST. Never infer that a different
  // local file (or a file in another tab) was accepted from the shelf ID.
  useEffect(() => {
    if (!count) {
      uncertain.current.clear();
      return;
    }
    if (!scan) return;
    if (scan.status !== 'draft') {
      setPhotos({});
      return;
    }
    setPhotos(current => {
      const next = { ...current };
      for (const { shelfId } of scan.jobs || []) {
        const sent = uncertain.current.get(shelfId);
        if (sent?.scanId === scan.id && sent.file === current[shelfId]) delete next[shelfId];
      }
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });
  }, [count, scan]);

  useLayoutEffect(() => {
    if (!count || batch) return undefined;
    setDirty?.(true, () => setPhotos({}));
    return () => setDirty?.(false);
  }, [batch, count, setDirty]);

  function choose(shelfId, file) {
    uncertain.current.delete(shelfId);
    setPhotos(current => {
      const next = { ...current };
      if (file) next[shelfId] = file;
      else delete next[shelfId];
      return next;
    });
  }

  const upload = useCallback(() => {
    return perform(async setActive => {
      const baseRevision = batch?.baseRevision ?? library.revision;
      let draft = scan || await api('/scans', { method: 'POST', body: { baseRevision } });
      const path = '/scans/' + encodeURIComponent(draft.id);
      if (scan) draft = await api(path);
      setActive(draft.id, draft);
      if (draft.status !== 'draft' || draft.baseRevision !== baseRevision) {
        throw new Error('Tarama değişti. Güncel durumu kontrol et.');
      }
      for (const [shelfId, file] of Object.entries(photos)) {
        if (draft.jobs?.some(job => job.shelfId === shelfId)) {
          const sent = uncertain.current.get(shelfId);
          if (sent?.scanId !== draft.id || sent.file !== file) continue;
        } else {
          const body = new FormData();
          body.append('shelfId', shelfId);
          body.append('image', file);
          uncertain.current.set(shelfId, { scanId: draft.id, file });
          try {
            const job = await api(path + '/photos', { method: 'POST', body });
            if (!job?.id || job.shelfId !== shelfId) throw new Error('Fotoğraf kaydı doğrulanamadı.');
            draft = { ...draft, jobs: [...(draft.jobs || []), job] };
          } catch (failure) {
            if (failure.status >= 400 && failure.status < 500) uncertain.current.delete(shelfId);
            throw failure;
          }
          setActive(draft.id, draft);
        }
        choose(shelfId, null);
      }
    });
  }, [api, batch, library.revision, perform, photos, scan]);

  useLayoutEffect(() => {
    if (!batch || suspended || started.current) return;
    started.current = true;
    takeBatch();
    void upload();
  }, [batch, suspended, takeBatch, upload]);

  return { photos, choose, upload, clear: () => setPhotos({}) };
}
