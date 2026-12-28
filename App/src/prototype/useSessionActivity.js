import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../api/client';

// Requests wait while the window is away and its session is rechecked. The page itself
// stays visible, keeping its scroll position, unless the session cannot be verified.
export function useSessionActivity(identity, revalidated) {
  const gate = useRef(null);
  const [checking, setChecking] = useState(false);
  const [verificationError, setVerificationError] = useState(null);

  const release = useCallback(() => {
    const current = gate.current;
    if (!current) return;
    gate.current = null;
    current.finish();
    setChecking(false);
    setVerificationError(null);
  }, []);

  const wait = useCallback(async () => {
    while (gate.current) await gate.current.ready;
  }, []);

  const pause = useCallback(() => {
    if (!identity.current) return null;
    if (!gate.current) {
      let finish;
      const ready = new Promise(resolve => { finish = resolve; });
      gate.current = { ready, finish, probe: null, failed: false };
    }
    return gate.current;
  }, [identity]);

  const verify = useCallback(async () => {
    if (document.visibilityState === 'hidden') return;
    const pending = pause();
    if (!pending || pending.probe) return;
    pending.failed = false;
    setVerificationError(null);
    const probe = request('/auth/me');
    pending.probe = probe;
    let data;
    let error;
    try {
      data = await probe;
    } catch (failure) {
      error = failure;
    }
    if (gate.current !== pending || pending.probe !== probe) return;
    const userId = data?.user?.id;
    if (error?.status !== 401 && (typeof userId !== 'string' || !userId)) {
      pending.probe = null;
      pending.failed = true;
      setChecking(true);
      setVerificationError(error ?? new Error('Sunucudan oturum bilgisi alınamadı. Yeniden dene.'));
      return;
    }
    revalidated(data);
    release();
  }, [pause, release, revalidated]);

  useEffect(() => {
    function suspend() {
      const pending = pause();
      if (pending) pending.probe = null;
    }

    function verifyOnReturn() {
      if (!gate.current?.failed) void verify();
    }

    function visibilityChanged() {
      if (document.visibilityState === 'hidden') suspend();
      else verifyOnReturn();
    }

    function restored(event) {
      if (event.persisted) verifyOnReturn();
    }

    window.addEventListener('blur', suspend);
    window.addEventListener('focus', verifyOnReturn);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', restored);
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      window.removeEventListener('blur', suspend);
      window.removeEventListener('focus', verifyOnReturn);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', restored);
      document.removeEventListener('visibilitychange', visibilityChanged);
      gate.current?.finish();
      gate.current = null;
    };
  }, [pause, verify]);

  return { checking, verificationError, retryVerification: verify, release, wait };
}
