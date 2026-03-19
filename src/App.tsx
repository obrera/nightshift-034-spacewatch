import { useEffect, useMemo, useState } from 'react';

type NasaApod = {
  date: string;
  explanation: string;
  hdurl?: string;
  media_type: 'image' | 'video' | string;
  service_version: string;
  title: string;
  url: string;
  copyright?: string;
};

type NeoObject = {
  id: string;
  name: string;
  is_potentially_hazardous_asteroid: boolean;
  estimated_diameter: {
    kilometers: {
      estimated_diameter_min: number;
      estimated_diameter_max: number;
    };
  };
  close_approach_data: Array<{
    close_approach_date_full?: string;
    miss_distance: {
      kilometers: string;
      lunar: string;
    };
    relative_velocity: {
      kilometers_per_hour: string;
    };
    orbiting_body: string;
  }>;
};

type NeoFeedResponse = {
  near_earth_objects: Record<string, NeoObject[]>;
};

type LaunchItem = {
  id: string;
  name: string;
  net: string;
  status: { name: string };
  image?: string | null;
  mission?: { description?: string | null; type?: string | null } | null;
  launch_service_provider?: { name: string } | null;
  pad?: { name?: string | null; location?: { name?: string | null } | null } | null;
};

type LaunchResponse = {
  results: LaunchItem[];
};

type PlannerEntry = {
  notes: string;
  checklist: Array<{ id: string; text: string; done: boolean }>;
};

type PlannerStore = Record<string, PlannerEntry>;

const NASA_API_KEY = 'DEMO_KEY';
const MAX_RANGE_DAYS = 10;
const TODAY = new Date().toISOString().slice(0, 10);
const APOD_STORAGE_KEY = 'spacewatch-apod-favorites';
const PLANNER_STORAGE_KEY = 'spacewatch-mission-planner';
const launchStatusOptions = ['All', 'Go', 'TBD', 'Success', 'Failure', 'Hold'];

function formatDateLabel(value: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(`${value}T00:00:00Z`));
}

function addDays(dateString: string, delta: number) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function diffDays(start: string, end: string) {
  const startDate = new Date(`${start}T00:00:00Z`).getTime();
  const endDate = new Date(`${end}T00:00:00Z`).getTime();
  return Math.floor((endDate - startDate) / 86400000);
}

function clampEndDate(start: string, end: string) {
  if (end < start) {
    return start;
  }

  const dayDiff = diffDays(start, end);
  if (dayDiff > MAX_RANGE_DAYS - 1) {
    return addDays(start, MAX_RANGE_DAYS - 1);
  }

  return end;
}

function readLocalStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalStorage<T>(key: string, value: T) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

function countdownLabel(target: string, nowMs: number) {
  const delta = new Date(target).getTime() - nowMs;
  if (delta <= 0) {
    return 'Liftoff window reached';
  }

  const totalMinutes = Math.floor(delta / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return `T-${days}d ${hours}h ${minutes}m`;
}

function App() {
  const [apodStart, setApodStart] = useState(addDays(TODAY, -4));
  const [apodEnd, setApodEnd] = useState(TODAY);
  const [apodItems, setApodItems] = useState<NasaApod[]>([]);
  const [apodLoading, setApodLoading] = useState(false);
  const [apodError, setApodError] = useState('');
  const [apodFavorites, setApodFavorites] = useState<string[]>(() =>
    typeof window === 'undefined' ? [] : readLocalStorage(APOD_STORAGE_KEY, []),
  );

  const [neoStart, setNeoStart] = useState(TODAY);
  const [neoEnd, setNeoEnd] = useState(addDays(TODAY, 2));
  const [neoItems, setNeoItems] = useState<NeoObject[]>([]);
  const [neoLoading, setNeoLoading] = useState(false);
  const [neoError, setNeoError] = useState('');
  const [hazardOnly, setHazardOnly] = useState(false);
  const [neoSort, setNeoSort] = useState<'date' | 'diameter' | 'distance'>('date');

  const [launches, setLaunches] = useState<LaunchItem[]>([]);
  const [launchLoading, setLaunchLoading] = useState(false);
  const [launchError, setLaunchError] = useState('');
  const [launchStatus, setLaunchStatus] = useState('All');
  const [launchNow, setLaunchNow] = useState(Date.now());

  const [plannerDate, setPlannerDate] = useState(TODAY);
  const [plannerStore, setPlannerStore] = useState<PlannerStore>(() =>
    typeof window === 'undefined' ? {} : readLocalStorage(PLANNER_STORAGE_KEY, {}),
  );
  const [taskDraft, setTaskDraft] = useState('');
  const [importError, setImportError] = useState('');

  useEffect(() => {
    writeLocalStorage(APOD_STORAGE_KEY, apodFavorites);
  }, [apodFavorites]);

  useEffect(() => {
    writeLocalStorage(PLANNER_STORAGE_KEY, plannerStore);
  }, [plannerStore]);

  useEffect(() => {
    const end = clampEndDate(apodStart, apodEnd);
    if (end !== apodEnd) {
      setApodEnd(end);
      return;
    }

    const controller = new AbortController();
    async function loadApod() {
      setApodLoading(true);
      setApodError('');
      try {
        const params = new URLSearchParams({
          api_key: NASA_API_KEY,
          start_date: apodStart,
          end_date: apodEnd,
        });
        const response = await fetch(`https://api.nasa.gov/planetary/apod?${params}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`APOD request failed with ${response.status}`);
        }
        const data = (await response.json()) as NasaApod[];
        const normalized = [...data].sort((a, b) => b.date.localeCompare(a.date));
        setApodItems(normalized);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          setApodError('Unable to load APOD entries right now.');
        }
      } finally {
        setApodLoading(false);
      }
    }
    loadApod();
    return () => controller.abort();
  }, [apodStart, apodEnd]);

  useEffect(() => {
    const end = clampEndDate(neoStart, neoEnd);
    if (end !== neoEnd) {
      setNeoEnd(end);
      return;
    }

    const controller = new AbortController();
    async function loadNeos() {
      setNeoLoading(true);
      setNeoError('');
      try {
        const params = new URLSearchParams({
          api_key: NASA_API_KEY,
          start_date: neoStart,
          end_date: neoEnd,
        });
        const response = await fetch(`https://api.nasa.gov/neo/rest/v1/feed?${params}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`NEO request failed with ${response.status}`);
        }
        const data = (await response.json()) as NeoFeedResponse;
        const flattened = Object.entries(data.near_earth_objects)
          .flatMap(([, items]) => items)
          .sort((a, b) => {
            const aDate = a.close_approach_data[0]?.close_approach_date_full ?? '';
            const bDate = b.close_approach_data[0]?.close_approach_date_full ?? '';
            return aDate.localeCompare(bDate);
          });
        setNeoItems(flattened);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          setNeoError('Unable to load near-earth object data right now.');
        }
      } finally {
        setNeoLoading(false);
      }
    }
    loadNeos();
    return () => controller.abort();
  }, [neoStart, neoEnd]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadLaunches() {
      setLaunchLoading(true);
      setLaunchError('');
      try {
        const response = await fetch(
          'https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=12&mode=detailed',
          { signal: controller.signal },
        );
        if (!response.ok) {
          throw new Error(`Launch request failed with ${response.status}`);
        }
        const data = (await response.json()) as LaunchResponse;
        setLaunches(data.results);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') {
          setLaunchError('Unable to load launch schedule right now.');
        }
      } finally {
        setLaunchLoading(false);
      }
    }
    loadLaunches();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const intervalId = window.setInterval(() => setLaunchNow(Date.now()), 60000);
    return () => window.clearInterval(intervalId);
  }, []);

  const visibleNeoItems = useMemo(() => {
    const filtered = neoItems.filter((item) =>
      hazardOnly ? item.is_potentially_hazardous_asteroid : true,
    );
    return [...filtered].sort((a, b) => {
      const aApproach = a.close_approach_data[0];
      const bApproach = b.close_approach_data[0];
      if (neoSort === 'diameter') {
        const aDiameter = a.estimated_diameter.kilometers.estimated_diameter_max;
        const bDiameter = b.estimated_diameter.kilometers.estimated_diameter_max;
        return bDiameter - aDiameter;
      }
      if (neoSort === 'distance') {
        return (
          Number(aApproach?.miss_distance.kilometers ?? Number.POSITIVE_INFINITY) -
          Number(bApproach?.miss_distance.kilometers ?? Number.POSITIVE_INFINITY)
        );
      }
      return (
        new Date(aApproach?.close_approach_date_full ?? '').getTime() -
        new Date(bApproach?.close_approach_date_full ?? '').getTime()
      );
    });
  }, [hazardOnly, neoItems, neoSort]);

  const neoInsights = useMemo(() => {
    if (visibleNeoItems.length === 0) {
      return { largest: null, closest: null, hazardousCount: 0 };
    }

    let largest = visibleNeoItems[0];
    let closest = visibleNeoItems[0];
    let hazardousCount = 0;

    for (const item of visibleNeoItems) {
      if (item.is_potentially_hazardous_asteroid) {
        hazardousCount += 1;
      }
      if (
        item.estimated_diameter.kilometers.estimated_diameter_max >
        largest.estimated_diameter.kilometers.estimated_diameter_max
      ) {
        largest = item;
      }
      if (
        Number(item.close_approach_data[0]?.miss_distance.kilometers ?? Number.POSITIVE_INFINITY) <
        Number(closest.close_approach_data[0]?.miss_distance.kilometers ?? Number.POSITIVE_INFINITY)
      ) {
        closest = item;
      }
    }

    return { largest, closest, hazardousCount };
  }, [visibleNeoItems]);

  const filteredLaunches = useMemo(
    () =>
      launches.filter((launch) =>
        launchStatus === 'All' ? true : launch.status.name.toLowerCase().includes(launchStatus.toLowerCase()),
      ),
    [launchStatus, launches],
  );

  const plannerEntry = plannerStore[plannerDate] ?? { notes: '', checklist: [] };
  const apodMaxEnd =
    addDays(apodStart, MAX_RANGE_DAYS - 1) < TODAY
      ? addDays(apodStart, MAX_RANGE_DAYS - 1)
      : TODAY;

  function toggleFavorite(date: string) {
    setApodFavorites((current) =>
      current.includes(date) ? current.filter((item) => item !== date) : [...current, date],
    );
  }

  function updatePlannerEntry(nextEntry: PlannerEntry) {
    setPlannerStore((current) => ({ ...current, [plannerDate]: nextEntry }));
  }

  function addChecklistItem() {
    const value = taskDraft.trim();
    if (!value) {
      return;
    }
    updatePlannerEntry({
      ...plannerEntry,
      checklist: [
        ...plannerEntry.checklist,
        { id: crypto.randomUUID(), text: value, done: false },
      ],
    });
    setTaskDraft('');
  }

  function exportPlanner() {
    const blob = new Blob([JSON.stringify(plannerStore, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `spacewatch-mission-planner-${TODAY}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importPlanner(file: File) {
    setImportError('');
    try {
      const parsed = JSON.parse(await file.text()) as PlannerStore;
      setPlannerStore(parsed);
    } catch {
      setImportError('Import failed. Use a valid SpaceWatch mission planner JSON export.');
    }
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Nightshift Build 034</p>
          <h1>SpaceWatch</h1>
          <p className="hero-copy">
            A mission-control dashboard for NASA imagery, asteroid risk checks, launch
            timing, and daily planning.
          </p>
        </div>
        <div className="hero-panel" aria-label="Mission overview">
          <div>
            <span className="panel-label">Favorites</span>
            <strong>{apodFavorites.length}</strong>
          </div>
          <div>
            <span className="panel-label">Hazards in view</span>
            <strong>{neoInsights.hazardousCount}</strong>
          </div>
          <div>
            <span className="panel-label">Upcoming launches</span>
            <strong>{filteredLaunches.length}</strong>
          </div>
        </div>
      </header>

      <main className="dashboard">
        <section className="panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Capability 1</p>
              <h2>APOD Explorer</h2>
            </div>
            <p className="section-copy">Browse up to 10 days of Astronomy Picture of the Day entries.</p>
          </div>
          <div className="filters">
            <label>
              Start date
              <input
                type="date"
                value={apodStart}
                max={TODAY}
                onChange={(event) => setApodStart(event.target.value)}
              />
            </label>
            <label>
              End date
              <input
                type="date"
                value={apodEnd}
                min={apodStart}
                max={apodMaxEnd}
                onChange={(event) => setApodEnd(event.target.value)}
              />
            </label>
          </div>
          {apodLoading && <p className="status">Loading APOD entries…</p>}
          {apodError && <p className="status error">{apodError}</p>}
          <div className="card-grid">
            {apodItems.map((item) => {
              const favorite = apodFavorites.includes(item.date);
              return (
                <article className="media-card" key={item.date}>
                  <div className="media-frame">
                    {item.media_type === 'image' ? (
                      <img src={item.url} alt={item.title} loading="lazy" />
                    ) : (
                      <iframe
                        src={item.url}
                        title={item.title}
                        loading="lazy"
                        allowFullScreen
                      />
                    )}
                  </div>
                  <div className="card-body">
                    <div className="card-heading">
                      <div>
                        <p className="card-date">{formatDateLabel(item.date)}</p>
                        <h3>{item.title}</h3>
                      </div>
                      <button
                        type="button"
                        className={favorite ? 'favorite active' : 'favorite'}
                        aria-pressed={favorite}
                        aria-label={`${favorite ? 'Remove' : 'Add'} ${item.title} ${item.date} favorite`}
                        onClick={() => toggleFavorite(item.date)}
                      >
                        {favorite ? 'Favorited' : 'Favorite'}
                      </button>
                    </div>
                    <p>{item.explanation}</p>
                  </div>
                </article>
              );
            })}
          </div>
          {!apodLoading && !apodError && apodItems.length === 0 && (
            <p className="status">No APOD entries found in this date range.</p>
          )}
        </section>

        <section className="panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Capability 2</p>
              <h2>NEO Risk Board</h2>
            </div>
            <p className="section-copy">Inspect asteroid approach windows with size and distance sorting.</p>
          </div>
          <div className="filters">
            <label>
              Start date
              <input type="date" value={neoStart} onChange={(event) => setNeoStart(event.target.value)} />
            </label>
            <label>
              End date
              <input type="date" value={neoEnd} onChange={(event) => setNeoEnd(event.target.value)} />
            </label>
            <label>
              Sort by
              <select value={neoSort} onChange={(event) => setNeoSort(event.target.value as typeof neoSort)}>
                <option value="date">Approach date</option>
                <option value="diameter">Max diameter</option>
                <option value="distance">Miss distance</option>
              </select>
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={hazardOnly}
                onChange={(event) => setHazardOnly(event.target.checked)}
              />
              Hazardous only
            </label>
          </div>
          <div className="insight-row">
            <article className="insight-card">
              <span className="panel-label">Largest object</span>
              <strong>{neoInsights.largest?.name ?? 'No data'}</strong>
              <p>
                {neoInsights.largest
                  ? `${neoInsights.largest.estimated_diameter.kilometers.estimated_diameter_max.toFixed(2)} km max diameter`
                  : 'Select a range with NEO activity.'}
              </p>
            </article>
            <article className="insight-card">
              <span className="panel-label">Closest pass</span>
              <strong>{neoInsights.closest?.name ?? 'No data'}</strong>
              <p>
                {neoInsights.closest
                  ? `${Number(neoInsights.closest.close_approach_data[0]?.miss_distance.kilometers ?? 0).toLocaleString()} km miss distance`
                  : 'Select a range with NEO activity.'}
              </p>
            </article>
          </div>
          {neoLoading && <p className="status">Loading near-earth object feed…</p>}
          {neoError && <p className="status error">{neoError}</p>}
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Approach</th>
                  <th>Hazard</th>
                  <th>Max diameter</th>
                  <th>Miss distance</th>
                  <th>Velocity</th>
                </tr>
              </thead>
              <tbody>
                {visibleNeoItems.map((item) => {
                  const approach = item.close_approach_data[0];
                  return (
                    <tr key={item.id}>
                      <td>{item.name}</td>
                      <td>{approach?.close_approach_date_full ?? 'Unknown'}</td>
                      <td>{item.is_potentially_hazardous_asteroid ? 'High' : 'Normal'}</td>
                      <td>{item.estimated_diameter.kilometers.estimated_diameter_max.toFixed(2)} km</td>
                      <td>{Number(approach?.miss_distance.kilometers ?? 0).toLocaleString()} km</td>
                      <td>{Number(approach?.relative_velocity.kilometers_per_hour ?? 0).toLocaleString()} km/h</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!neoLoading && !neoError && visibleNeoItems.length === 0 && (
            <p className="status">No near-earth objects matched this filter and date range.</p>
          )}
        </section>

        <section className="panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Capability 3</p>
              <h2>Launch Tracker</h2>
            </div>
            <p className="section-copy">Monitor upcoming launches with provider and countdown context.</p>
          </div>
          <div className="filters">
            <label>
              Status filter
              <select value={launchStatus} onChange={(event) => setLaunchStatus(event.target.value)}>
                {launchStatusOptions.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {launchLoading && <p className="status">Loading launch schedule…</p>}
          {launchError && <p className="status error">{launchError}</p>}
          <div className="launch-grid">
            {filteredLaunches.map((launch) => (
              <article className="launch-card" key={launch.id}>
                <div className="launch-image">
                  {launch.image ? <img src={launch.image} alt="" loading="lazy" /> : <div className="image-fallback">Launch</div>}
                </div>
                <div className="card-body">
                  <div className="card-heading">
                    <div>
                      <p className="card-date">{new Date(launch.net).toLocaleString()}</p>
                      <h3>{launch.name}</h3>
                    </div>
                    <span className="badge">{launch.status.name}</span>
                  </div>
                  <p className="countdown">{countdownLabel(launch.net, launchNow)}</p>
                  <dl className="launch-meta">
                    <div>
                      <dt>Provider</dt>
                      <dd>{launch.launch_service_provider?.name ?? 'Unknown'}</dd>
                    </div>
                    <div>
                      <dt>Pad</dt>
                      <dd>{launch.pad?.name ?? launch.pad?.location?.name ?? 'Unknown'}</dd>
                    </div>
                  </dl>
                  <p>{launch.mission?.description ?? 'Mission details pending from provider.'}</p>
                </div>
              </article>
            ))}
          </div>
          {!launchLoading && !launchError && filteredLaunches.length === 0 && (
            <p className="status">No launches matched the selected status filter.</p>
          )}
        </section>

        <section className="panel planner-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Capability 4</p>
              <h2>Mission Planner</h2>
            </div>
            <p className="section-copy">Keep local notes and checklists for each mission day.</p>
          </div>
          <div className="planner-grid">
            <div className="planner-controls">
              <label>
                Planning date
                <input type="date" value={plannerDate} onChange={(event) => setPlannerDate(event.target.value)} />
              </label>
              <label>
                Mission notes
                <textarea
                  rows={8}
                  value={plannerEntry.notes}
                  onChange={(event) =>
                    updatePlannerEntry({ ...plannerEntry, notes: event.target.value })
                  }
                />
              </label>
              <div className="planner-actions">
                <button type="button" onClick={exportPlanner}>
                  Export JSON
                </button>
                <label className="file-input">
                  Import JSON
                  <input
                    type="file"
                    accept="application/json"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) {
                        void importPlanner(file);
                      }
                    }}
                  />
                </label>
              </div>
              {importError && <p className="status error">{importError}</p>}
            </div>
            <div className="planner-checklist">
              <div className="task-entry">
                <label>
                  New checklist item
                  <input
                    type="text"
                    value={taskDraft}
                    placeholder="Calibrate optics"
                    onChange={(event) => setTaskDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        addChecklistItem();
                      }
                    }}
                  />
                </label>
                <button type="button" onClick={addChecklistItem}>
                  Add task
                </button>
              </div>
              <ul className="checklist">
                {plannerEntry.checklist.map((item) => (
                  <li key={item.id}>
                    <label className="checkbox-item">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={(event) =>
                          updatePlannerEntry({
                            ...plannerEntry,
                            checklist: plannerEntry.checklist.map((entry) =>
                              entry.id === item.id ? { ...entry, done: event.target.checked } : entry,
                            ),
                          })
                        }
                      />
                      <span>{item.text}</span>
                    </label>
                    <button
                      type="button"
                      className="ghost-button"
                      aria-label={`Remove ${item.text}`}
                      onClick={() =>
                        updatePlannerEntry({
                          ...plannerEntry,
                          checklist: plannerEntry.checklist.filter((entry) => entry.id !== item.id),
                        })
                      }
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              {plannerEntry.checklist.length === 0 && (
                <p className="status">No checklist items yet for this day.</p>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
