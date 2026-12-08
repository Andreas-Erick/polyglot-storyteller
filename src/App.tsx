import { useEffect, useLayoutEffect } from 'react';
import { AppShell } from './components/AppShell';
import { useStore } from './lib/store';
import { useRoute } from './router';
import { Home } from './screens/Home';
import { Onboarding } from './screens/Onboarding';
import { Reader } from './screens/Reader';
import { SettingsScreen } from './screens/SettingsScreen';
import { ShelfScreen } from './screens/ShelfScreen';

export function App() {
  const ready = useStore((s) => s.ready);
  const onboarded = useStore((s) => s.settings.onboarded);
  const init = useStore((s) => s.init);
  const route = useRoute();

  useEffect(() => {
    void init();
  }, [init]);

  // Before paint, so the new screen never shows for a frame at the old screen's scroll position.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [route.name, 'id' in route ? route.id : '']);

  if (!ready) return null;
  if (!onboarded) return <Onboarding />;
  // The reader gets the whole screen.
  if (route.name === 'read') return <Reader storyId={route.id} />;

  return (
    <AppShell route={route}>
      {route.name === 'shelf' ? (
        <ShelfScreen key={route.id} shelfId={route.id} />
      ) : route.name === 'settings' ? (
        <SettingsScreen />
      ) : (
        <Home />
      )}
    </AppShell>
  );
}
