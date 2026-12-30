import { tr } from './i18n';
import { useEffect, useState } from 'preact/hooks';
import { lazy } from './lazy';
import { Safe } from './Safe';
import { Chooser } from './map/Chooser';
import { Alerts } from './alerts/Alerts';
import { Fireworks } from './fireworks/Fireworks';
import { Settings } from './settings/Settings';
import { Guess } from './guess/Guess';
import { guessOnOpen } from './guess/session';
import { AutoNotice } from './trips/AutoNotice';
import { Nearby } from './nearby/Nearby';
import { StopScreen } from './nearby/StopScreen';
import { Planner } from './plan/Planner';
import { AddTrip } from './trips/AddTrip';
import { MyTrips } from './trips/MyTrips';
import { OnBoard } from './trips/OnBoard';
import { RideView } from './trips/RideView';
import { currentDevice, shouldShowInstallGuide } from './platform';
import { LongDistanceList, LongDistanceService, SERVICES } from './long/LongDistance';
import { isLongDistance, parentOf, parseHash, TABS, type Path } from './router';

function useRoute(): { path: Path; goBack: () => void } {
  const [path, setPath] = useState(() => parseHash(location.hash));
  const [moves, setMoves] = useState(0);

  useEffect(() => {
    const onChange = () => {
      setPath(parseHash(location.hash));
      setMoves((n) => n + 1);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  const goBack = () => {
    // opened straight onto an inner screen: there is no history to return to
    if (moves > 0) history.back();
    else location.replace(`#${parentOf(path) ?? '/'}`);
  };

  return { path, goBack };
}

function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** A newer version is ready: one tap, rather than closing and reopening twice. */
function UpdateNotice() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const show = () => setReady(true);
    window.addEventListener('boarded:updated', show);
    return () => window.removeEventListener('boarded:updated', show);
  }, []);
  if (!ready) return null;
  return (
    <button type="button" class="update" onClick={() => location.reload()}>
      {tr("A new version is ready. Tap to reload.")}
    </button>
  );
}

function InstallGuide() {
  const [open, setOpen] = useState(() => shouldShowInstallGuide(currentDevice()));
  if (!open) return null;
  return (
    <section class="panel install" aria-labelledby="install-title">
      <h2 id="install-title">{tr("Add Boarded to your Home Screen")}</h2>
      <ol>
        <li>{tr("Open this page in Safari.")}</li>
        <li>
          {tr("Tap ")} <strong>{tr("Share")}</strong>{tr(", then ")} <strong>{tr("Add to Home Screen")}</strong>.
        </li>
        <li>{tr("Open Boarded from its new icon before saving any trips.")}</li>
      </ol>
      <button type="button" onClick={() => setOpen(false)}>
        {tr("Not now")}
      </button>
    </section>
  );
}

// MapLibre is large, so it loads only when a map is opened
const TrainMap = lazy(() => import('./map/TrainMap'));
const BusMap = lazy(() => import('./map/BusMap'));
const FerryMap = lazy(() => import('./map/FerryMap'));
const TramMap = lazy(() => import('./map/TramMap'));
const TravelMap = lazy(() => import('./trips/TravelMap'));
const LIVE_MAPS = { '/map/trains': TrainMap, '/map/buses': BusMap, '/map/ferries': FerryMap, '/map/trams': TramMap };

function About() {
  return (
    <section class="panel">
      <p>{tr("Boarded is a free, open source public transport app for South East Queensland.")}</p>
      <p>
        {tr("Timetable and live data: TransLink, Department of Transport and Main Roads, Queensland, licensed CC BY.")}
      </p>
      <p class="secondary">
        {tr("Boarded is an independent project. It is not affiliated with or endorsed by TransLink, Queensland Rail or the Queensland Government.")}
      </p>
    </section>
  );
}

export function App() {
  const { path, goBack } = useRoute();
  const online = useOnline();
  // opened straight to Guess my ride, the screen starts it itself
  useEffect(() => guessOnOpen(), []);
  const inner = path === '/about';
  const tabPath = path.startsWith('/map') ? '/map' : path.startsWith('/trips') ? '/trips' : path;
  const tripsInner = path === '/trips/onboard' || path === '/trips/add' || path === '/trips/map';
  const long = isLongDistance(path) ? path.split('/')[3] ?? '' : null;
  const title =
    long !== null
      ? (SERVICES.find((s) => s.id === long)?.name ?? tr("Long distance trains"))
      : path === '/map'
      ? tr("What do you want to see?")
      : path === '/search'
        ? tr('Plan a trip')
      : path === '/settings'
        ? tr('Settings')
      : path === '/fireworks'
        ? tr("New Year’s Eve fireworks")
      : path === '/trips'
        ? tr("My trips")
        : path === '/guess'
        ? tr("Guess my ride")
        : path.startsWith('/stop/')
        ? tr("Departures")
        : path === '/trips/onboard'
          ? tr("On board")
          : path === '/trips/map'
            ? tr('My travel map')
            : path === '/trips/add'
            ? tr("Add a trip")
            : (TABS.find((t) => t.path === path)?.label ?? tr("About"));

  if (path === '/trips/ride') {
    return (
      <>
        <RideView onBack={goBack} />
        <AutoNotice />
      </>
    );
  }

  if (path in LIVE_MAPS) {
    const Live = LIVE_MAPS[path as keyof typeof LIVE_MAPS];
    return (
      <>
        <Live key={path} fallback={<p class="offline">{tr("Loading the map…")}</p>} />
        {!online && (
          <p class="offline floating" role="status">
            <strong>{tr("No connection.")}</strong> {tr(" Live positions are unavailable.")}
          </p>
        )}
        <Tabs current={tabPath} />
        <AutoNotice />
        <UpdateNotice />
      </>
    );
  }

  return (
    <>
      <header class="bar">
        {(inner || long !== null || tripsInner || path === '/guess' || path === '/fireworks' || path === '/settings' || path === '/search' || path.startsWith('/stop/')) && (
          <button type="button" class="back" onClick={goBack}>
            <span aria-hidden="true">‹</span> {tr(" Back")}
          </button>
        )}
        <h1>{title}</h1>
        {path === '/' && (
          <a class="chip settings-link" href="#/settings">
            ⚙ {tr('Settings')}
          </a>
        )}
      </header>

      <main>
        <Safe key={path}>
        {!online && (
          <p class="offline" role="status">
            <strong>{tr("No connection.")}</strong> {tr(" Saved and timetable information may still show.")}
          </p>
        )}
        {path === '/about' ? (
          <About />
        ) : long !== null ? (
          long ? <LongDistanceService id={long} /> : <LongDistanceList />
        ) : path === '/map' ? (
          <Chooser />
        ) : path === '/alerts' ? (
          <Alerts />
        ) : path === '/trips' ? (
          <MyTrips />
        ) : path === '/trips/onboard' ? (
          <OnBoard />
        ) : path === '/trips/map' ? (
          <TravelMap fallback={<p class="secondary">{tr('Loading the map…')}</p>} />
        ) : path === '/trips/add' ? (
          <AddTrip />
        ) : path === '/search' ? (
          <Planner />
        ) : path === '/guess' ? (
          <Guess />
        ) : path === '/settings' ? (
          <Settings />
        ) : path === '/fireworks' ? (
          <Fireworks />
        ) : path.startsWith('/stop/') ? (
          <StopScreen key={path} id={path.slice('/stop/'.length)} />
        ) : (
          <>
            <InstallGuide />
            <Nearby>
              <a class="row plan-button" href="#/search">
                <strong>{tr('Plan a trip')}</strong>
                <span aria-hidden="true">›</span>
              </a>
              {Date.now() < Date.parse('2027-01-01T03:00:00+10:00') && (
                <a class="ride-prompt" href="#/fireworks">
                  <strong>{tr('New Year’s Eve fireworks')}</strong>
                  <span>{tr('Times and how to get there ›')}</span>
                </a>
              )}
            </Nearby>
            <a class="row" href="#/about">
              {tr("About and data credits ")} <span aria-hidden="true">›</span>
            </a>
          </>
        )}
        </Safe>
      </main>

      {!inner && <Tabs current={tabPath} />}
      <AutoNotice />
      <UpdateNotice />
    </>
  );
}

function Tabs({ current }: { current: Path }) {
  return (
    <nav class="tabs" aria-label={tr("Main")}>
      {TABS.map((tab) => (
        <a href={`#${tab.path}`} aria-current={tab.path === current ? 'page' : undefined}>
          {tab.label}
        </a>
      ))}
    </nav>
  );
}
