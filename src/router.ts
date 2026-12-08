import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'shelf'; id: string; compose?: boolean }
  | { name: 'read'; id: string }
  | { name: 'settings' };

function parse(hash: string): Route {
  const [, name, id, extra] = hash.replace(/^#/, '').split('/');
  if (name === 'shelf' && id) return extra === 'new' ? { name: 'shelf', id, compose: true } : { name: 'shelf', id };
  if (name === 'read' && id) return { name: 'read', id };
  if (name === 'settings') return { name: 'settings' };
  return { name: 'home' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'settings':
      return '#/settings';
    case 'shelf':
      return `#/shelf/${route.id}${route.compose ? '/new' : ''}`;
    default:
      return `#/${route.name}/${route.id}`;
  }
}

export function go(route: Route): void {
  window.location.hash = href(route);
}

function subscribe(callback: () => void): () => void {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

/** The current screen, kept in the URL hash so the browser's back button works. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parse(hash);
}
