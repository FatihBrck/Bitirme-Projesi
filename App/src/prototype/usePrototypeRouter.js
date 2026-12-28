import { useCallback, useEffect, useRef, useState } from 'react';

export function readRoute(hash) {
  const separator = hash.indexOf('?');
  const path = hash.slice(1, separator === -1 ? undefined : separator);
  const search = separator === -1 ? '' : hash.slice(separator + 1);
  const view = ['auth', 'library', 'scan', 'changes'].find(name => path === '/' + name);
  const candidate = view === 'scan' ? new URLSearchParams(search).get('scan') : null;
  const scanId = candidate && /^[a-zA-Z0-9_-]+$/.test(candidate) ? candidate : null;
  return { view, scanId };
}

function historyPosition() {
  const position = window.history.state?.rafPosition;
  return Number.isSafeInteger(position) ? position : null;
}

function markEntry(position) {
  window.history.replaceState({ ...window.history.state, rafPosition: position }, '');
}

export function usePrototypeRouter() {
  const initialHash = useRef(window.location.hash);
  const active = useRef({ hash: initialHash.current, position: historyPosition() ?? 0 });
  const returning = useRef(null);
  const dirty = useRef(false);
  const discard = useRef(null);
  const locked = useRef(false);
  const pending = useRef(null);
  const [route, setRoute] = useState(() => readRoute(initialHash.current));
  const [prompt, setPrompt] = useState(false);
  const [hasEdits, setHasEdits] = useState(false);

  const setDirty = useCallback((value, reset) => {
    dirty.current = value;
    discard.current = value ? reset : null;
    setHasEdits(value);
  }, []);
  const setLocked = useCallback(value => { locked.current = value; }, []);

  const writeRoute = useCallback((hash, replace) => {
    let { position } = active.current;
    if (window.location.hash !== hash) {
      if (replace) {
        window.history.replaceState({ ...window.history.state, rafPosition: position }, '', hash);
      } else {
        position++;
        window.history.pushState({ rafPosition: position }, '', hash);
      }
    }
    active.current = { hash, position };
    setRoute(readRoute(hash));
  }, []);

  const commit = useCallback((hash, replace = false) => {
    if (returning.current) {
      returning.current.commit = () => writeRoute(hash, replace);
      return;
    }
    writeRoute(hash, replace);
  }, [writeRoute]);

  const guard = useCallback(action => {
    if (locked.current || returning.current) return;
    if (!dirty.current) {
      action();
      return;
    }
    pending.current = action;
    setPrompt(true);
  }, []);

  const navigate = useCallback(hash => {
    if (hash !== active.current.hash) guard(() => commit(hash));
  }, [guard, commit]);

  useEffect(() => {
    if (historyPosition() === null) markEntry(active.current.position);

    function syncHash() {
      const hash = window.location.hash;
      let position = historyPosition();
      if (position === null) {
        // A browser fragment edit creates an entry outside pushState.
        position = active.current.position + 1;
        markEntry(position);
      }
      const delta = position - active.current.position;
      if (!delta && hash === active.current.hash) {
        const reversal = returning.current;
        if (!reversal) return;
        returning.current = null;
        if (reversal.commit) reversal.commit();
        else if (reversal.ask) guard(() => window.history.go(reversal.delta));
        return;
      }
      if (returning.current) return;
      if (delta && hash !== active.current.hash && (dirty.current || locked.current)) {
        // Return to the draft's entry before prompting. Discard can then
        // traverse the original entries, keeping the Forward path intact.
        returning.current = { delta, ask: !locked.current };
        window.history.go(-delta);
        return;
      }
      active.current = { hash, position };
      setRoute(readRoute(hash));
    }
    window.addEventListener('hashchange', syncHash);
    window.addEventListener('popstate', syncHash);
    return () => {
      window.removeEventListener('hashchange', syncHash);
      window.removeEventListener('popstate', syncHash);
    };
  }, [guard]);

  useEffect(() => {
    if (!hasEdits) return undefined;
    function onUnload(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [hasEdits]);

  const keep = useCallback(() => {
    pending.current = null;
    setPrompt(false);
  }, []);

  const reset = useCallback(() => {
    keep();
    if (returning.current) returning.current.ask = false;
    setDirty(false);
    setLocked(false);
  }, [keep, setDirty, setLocked]);

  function leave() {
    const action = pending.current;
    discard.current?.();
    setDirty(false);
    keep();
    action?.();
  }

  return { route, initialHash, commit, navigate, guard, setDirty, setLocked, prompt, keep, leave, reset };
}
