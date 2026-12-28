import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Link } from '@astryxdesign/core/Link';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { request, setCsrf } from '../api/client';
import { ArchiveSearch } from './ArchiveSearch';
import { AuthPrototype } from './AuthPrototype';
import { isLibrary } from './libraryCommands';
import { createReviewBoundary } from './reviewDraft';
import { ErrorNotice, LoadState, scanUrl } from './shared';
import { readRoute, usePrototypeRouter } from './usePrototypeRouter';
import { useSessionActivity } from './useSessionActivity';

const CollectionPrototype = React.lazy(() => import('./CollectionPrototype').then(module => ({ default: module.CollectionPrototype })));
const ScanPrototype = React.lazy(() => import('./ScanPrototype').then(module => ({ default: module.ScanPrototype })));

const Changes = React.lazy(() => import('./History').then(module => ({ default: module.Changes })));

const navItems = [
  ['library', 'Kitaplığım'],
  ['scan', 'Tarama ve inceleme'],
  ['changes', 'Değişiklikler'],
];

export function Prototype() {
  const router = usePrototypeRouter();
  const { route, commit, initialHash, setDirty, setLocked, reset } = router;
  const [drafts] = useState(createReviewBoundary);
  const [batch, setBatch] = useState(null);
  const [searchHit, setSearchHit] = useState(null);
  const [session, setSession] = useState({ loading: true });
  const [sessionLoad, setSessionLoad] = useState(0);
  const [library, setLibrary] = useState(null);
  const [libraryError, setLibraryError] = useState(null);
  const [logoutError, setLogoutError] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const accountEpoch = useRef(0);
  const identity = useRef(null);
  const bootstrap = useRef(null);
  const logoutInFlight = useRef(false);
  const resume = useRef('');
  const previousView = useRef();
  const user = session.user;
  const view = !user ? 'auth' : route.view && route.view !== 'auth' ? route.view : 'library';
  const pageTitle = navItems.find(([name]) => name === view)?.[1];
  const epoch = session.epoch;

  const replaceSession = useCallback((data, feedback) => {
    accountEpoch.current++;
    identity.current = data || null;
    setCsrf(data?.csrfToken);
    reset();
    setBatch(null);
    setSearchHit(null);
    setLibrary(null);
    setLibraryError(null);
    setLogoutError(null);
    setLoggingOut(false);
    setSession({ user: data?.user, epoch: accountEpoch.current, ...feedback });
  }, [reset]);

  const revalidated = useCallback(data => {
    if (data && data.user.id === identity.current?.user.id) {
      identity.current = data;
      setCsrf(data.csrfToken);
      return;
    }
    resume.current = '';
    if (data) drafts.clearAllDrafts();
    else drafts.suspend();
    replaceSession(data, data ? undefined : { expired: true, error: new Error('Oturumun sona erdi. Yeniden giriş yap.') });
    commit(data ? '#/library' : '#/auth', true);
  }, [commit, drafts, replaceSession]);
  const { checking, verificationError, retryVerification, release, wait } = useSessionActivity(identity, revalidated);

  useEffect(() => {
    let live = true;
    if (bootstrap.current?.attempt !== sessionLoad) {
      bootstrap.current = { attempt: sessionLoad, promise: request('/auth/me') };
    }
    bootstrap.current.promise.then(data => {
      if (!live) return;
      replaceSession(data);
      if (resume.current) {
        commit(resume.current, true);
        resume.current = '';
      } else if (!readRoute(window.location.hash).view || readRoute(window.location.hash).view === 'auth') {
        commit('#/library', true);
      }
    }).catch(error => {
      if (!live) return;
      const requested = readRoute(window.location.hash || initialHash.current).view;
      if (requested && requested !== 'auth') resume.current = window.location.hash || initialHash.current;
      commit('#/auth', true);
      replaceSession(null, error.status === 401 ? undefined : { error, canRetry: true });
    });
    return () => { live = false; };
  }, [commit, initialHash, replaceSession, sessionLoad]);

  const api = useCallback(async (path, options) => {
    async function confirmScope() {
      await wait();
      options?.signal?.throwIfAborted();
      if (epoch !== accountEpoch.current || !identity.current) {
        throw new DOMException('Oturum değişti.', 'AbortError');
      }
    }

    await confirmScope();
    let result;
    try {
      result = await request(path, options);
    } catch (error) {
      await confirmScope();
      if (error.status === 401) {
        resume.current = '';
        revalidated(null);
      }
      throw error;
    }
    await confirmScope();
    return result;
  }, [epoch, revalidated, wait]);

  const updateLibrary = useCallback(data => {
    if (!isLibrary(data)) throw new Error('Kitaplık bilgileri alınamadı. Yeniden dene.');
    if (epoch === accountEpoch.current) {
      setLibrary(current => current && current.revision > data.revision ? current : data);
    }
  }, [epoch]);

  function startPhotos(photos, baseRevision) {
    if (epoch !== accountEpoch.current) return;
    // Keep the batch guarded while the scan chunk is still loading.
    setDirty(true, () => setBatch(null));
    setBatch({ photos, baseRevision });
    commit('#/scan');
  }

  const takeBatch = useCallback(() => {
    if (epoch === accountEpoch.current) setBatch(null);
  }, [epoch]);

  const refreshLibrary = useCallback(async () => {
    setLibraryError(null);
    try {
      const data = await api('/library');
      updateLibrary(data);
      return data;
    } catch (error) {
      if (epoch === accountEpoch.current) setLibraryError(error);
      return null;
    }
  }, [api, epoch, updateLibrary]);

  const updateDraftGuard = useCallback((dirty, discard) => {
    if (epoch === accountEpoch.current) setDirty(dirty, discard);
  }, [epoch, setDirty]);

  const updateNavigationLock = useCallback(locked => {
    if (epoch === accountEpoch.current) setLocked(locked);
  }, [epoch, setLocked]);

  const consumeSearchHit = useCallback(hit => {
    setSearchHit(current => current === hit ? null : current);
  }, []);

  function openSearchHit(book) {
    setSearchHit({ book });
    if (view !== 'library') commit('#/library');
  }

  useEffect(() => {
    if (user && view !== 'auth') void refreshLibrary();
  }, [user, view, refreshLibrary]);

  useEffect(() => {
    if (session.loading) return;
    const old = previousView.current;
    previousView.current = view;
    if (!old || old === view) return;
    if (view !== 'library') setSearchHit(null);
    window.scrollTo(0, 0);
    const heading = document.querySelector('.raf-prototype h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
  }, [session.loading, view]);

  async function signIn(mode, body) {
    const data = await request('/auth/' + mode, { method: 'POST', body });
    const recovery = drafts.resume(data.user.id);
    replaceSession(data);
    release();
    commit(recovery ? scanUrl(recovery) : resume.current || '#/library', true);
    resume.current = '';
  }

  function logout() {
    router.guard(async () => {
      if (logoutInFlight.current) return;
      logoutInFlight.current = true;
      setLocked(true);
      setLoggingOut(true);
      setLogoutError(null);
      try {
        await api('/auth/logout', { method: 'POST' });
        drafts.clearAllDrafts();
        replaceSession(null);
        release();
        commit('#/auth', true);
      } catch (error) {
        if (epoch === accountEpoch.current) setLogoutError(error);
      } finally {
        logoutInFlight.current = false;
        if (epoch === accountEpoch.current) {
          setLocked(false);
          setLoggingOut(false);
        }
      }
    });
  }

  function follow(event, href) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    event.preventDefault();
    router.navigate(href);
  }

  function retrySession() {
    setSession({ loading: true });
    setSessionLoad(value => value + 1);
  }

  if (session.loading) return (
    <main className="raf-prototype raf-loading">
      <Heading level={1}>raf.</Heading>
      <LoadState label="Oturum açılıyor…" />
    </main>
  );

  const content = (
    <VStack key={epoch} className="raf-prototype" hidden={checking}>
      {view === 'auth' ? (
        <AuthPrototype user={user} signIn={signIn} sessionError={session.error}
          expired={session.expired}
          retrySession={session.canRetry ? retrySession : undefined} />
      ) : (
        <HStack className="raf-shell">
          <VStack as="aside" className="raf-rail" gap={4}>
            <VStack className="raf-rail-brand" gap={0.5}>
              <Text as="p" className="raf-wordmark">raf.</Text>
              <Text as="p" type="supporting" color="secondary">Kişisel kitap arşivi</Text>
            </VStack>
            <VStack as="nav" className="raf-nav" aria-label="Arşiv" gap={0.5}>
              {navItems.map(([name, label]) => (
                <Link key={name} href={'#/' + name} aria-current={view === name ? 'page' : undefined}
                  color="inherit" onClick={event => follow(event, '#/' + name)}>
                  {label}
                </Link>
              ))}
            </VStack>
            <VStack className="raf-rail-account" gap={1}>
              <Text as="p" type="supporting" weight="semibold">{user.name}</Text>
              <Button label="Çıkış yap" size="sm" variant="ghost" onClick={logout} isLoading={loggingOut} />
            </VStack>
          </VStack>
          <VStack as="main" className="raf-main" id="raf-main">
            <ErrorNotice error={logoutError} focus />
            {libraryError && library && <ErrorNotice error={libraryError} />}
            {library && <HStack as="header" className="raf-toolbar" gap={3} hAlign="between" vAlign="center" wrap="wrap">
              <ArchiveSearch key={view + (route.scanId || '')} api={api} library={library}
                onBook={openSearchHit} guard={router.guard} />
              <Text as="p" type="supporting" color="secondary" className="raf-personal">{user.name} / Kişisel arşiv</Text>
            </HStack>}
            <React.Suspense fallback={<VStack gap={4} className="raf-page">
              <Heading level={1}>{pageTitle}</Heading>
              <LoadState label="Arşiv açılıyor…" />
            </VStack>}>
              {library ? view === 'library' ? (
                <CollectionPrototype library={library} api={api} searchHit={searchHit} consumeSearchHit={consumeSearchHit}
                  navigate={router.navigate} refreshLibrary={refreshLibrary} updateLibrary={updateLibrary}
                  setDirty={updateDraftGuard} setLocked={updateNavigationLock} suspended={checking || router.prompt}
                  guard={router.guard} startPhotos={startPhotos} />
              ) : view === 'changes' ? (
                <Changes library={library} api={api} navigate={router.navigate} />
              ) : (
                <ScanPrototype library={library} api={api} scanId={route.scanId}
                  navigate={router.navigate} setRoute={commit} setDirty={updateDraftGuard} setLocked={updateNavigationLock}
                  refreshLibrary={refreshLibrary} updateLibrary={updateLibrary} batch={route.scanId ? null : batch} takeBatch={takeBatch}
                  userId={user.id} drafts={drafts} suspended={checking || router.prompt} />
              ) : <VStack gap={4} className="raf-page">
                <Heading level={1}>{pageTitle}</Heading>
                <LoadState label="Kitaplığın açılıyor…" error={libraryError} retry={refreshLibrary} />
              </VStack>}
            </React.Suspense>
          </VStack>
        </HStack>
      )}
      <Dialog isOpen={router.prompt && !checking}
        onOpenChange={isOpen => { if (!isOpen && !checking) router.keep(); }} purpose="form">
        <VStack gap={4} className="raf-confirm">
          <DialogHeader title={view === 'scan' && route.scanId ? 'İncelemeden ayrıl?' : 'Değişikliklerden vazgeç?'} />
          <Text as="p">Kaydedilmemiş bilgiler ve gönderilmemiş fotoğraflar silinecek.</Text>
          <HStack gap={2} hAlign="end" wrap="wrap">
            <Button label="Kal" onClick={router.keep} />
            <Button label="Bırak" variant="primary" onClick={router.leave} />
          </HStack>
        </VStack>
      </Dialog>
    </VStack>
  );
  return (
    <>
      {checking && <VStack as="main" className="raf-prototype raf-loading" gap={3} hAlign="start">
        <Heading level={1}>raf.</Heading>
        {verificationError ? (
          <>
            <ErrorNotice error={verificationError} title="Oturum doğrulanamadı" focus />
            <Button label="Oturumu yeniden denetle" onClick={retryVerification} />
          </>
        ) : <LoadState label="Oturum doğrulanıyor…" />}
      </VStack>}
      {content}
    </>
  );
}
