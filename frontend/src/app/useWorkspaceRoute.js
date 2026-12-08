import { useCallback, useEffect, useRef, useState } from 'react';
import { readWorkspaceRoute } from './workspaceRoutes';

export const workspaceHref = () => window.location.pathname + window.location.search;
const stateIndex = () => window.history.state?.bhiyuRouteIndex;

export function useWorkspaceRoute(editorState) {
  const [href, setHref] = useState(workspaceHref);
  const current = useRef({ href, index: stateIndex() ?? 0 });

  const canLeave = useCallback(() => {
    if (!readWorkspaceRoute(current.current.href).editor) return true;
    const { busy, dirty } = editorState.current;
    return !busy && (!dirty || window.confirm('Leave the editor and discard unsaved changes?'));
  }, [editorState]);

  const apply = useCallback((next, index) => {
    if (next !== current.current.href) editorState.current = { dirty: false, busy: false };
    current.current = { href: next, index };
    setHref(next);
  }, [editorState]);

  useEffect(() => {
    if (stateIndex() == null) window.history.replaceState({ ...window.history.state, bhiyuRouteIndex: current.current.index }, '');
    function onPop(event) {
      const next = workspaceHref();
      if (/^\/login\/?$/.test(window.location.pathname)) return;
      const previous = current.current;
      const index = event.state?.bhiyuRouteIndex;
      if (next !== previous.href && !canLeave()) {
        if (Number.isInteger(index) && previous.index !== index) window.history.go(previous.index - index);
        else window.history.pushState({ bhiyuRouteIndex: previous.index }, '', previous.href);
        return;
      }
      const resolved = index ?? 0;
      if (index == null) window.history.replaceState({ ...event.state, bhiyuRouteIndex: resolved }, '');
      apply(next, resolved);
    }
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [apply, canLeave]);

  function go(destination, { replace = false, skipGuard = false } = {}) {
    const next = typeof destination === 'function' ? destination(current.current.href) : destination;
    if (next === current.current.href) return true;
    if (!skipGuard && !canLeave()) return false;
    const index = current.current.index + (replace ? 0 : 1);
    window.history[replace ? 'replaceState' : 'pushState']({ bhiyuRouteIndex: index }, '', next);
    apply(next, index);
    return true;
  }

  return { route: readWorkspaceRoute(href), go };
}
