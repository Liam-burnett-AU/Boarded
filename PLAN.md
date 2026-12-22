# Boarded: Build Plan v5

Hand this file to Claude Code along with exported images of the 12 mockup screens. This replaces all earlier versions.

**Name:** Boarded. It is a working title. Check the App Store, Google Play, domain names and IP Australia trade marks before launching publicly.

## 1. Goal

A fast public transport app for South East Queensland that can:

* show every live train, bus, ferry and tram, one transport type at a time or all together
* work out which service the user is riding, then show everything about it
* save each trip to a private travel history stored only on the phone
* list long distance Queensland trains
* expand around Australia later

**The speed rule:** the phone downloads only small, already processed data. It never downloads the raw TransLink files.

## 2. Screens

| # | Screen | What it does |
|---|---|---|
| 1 | Nearby | Ride prompt, usual trip and closest stops |
| 2 | Stop departures | Live board for one stop, filtered by route |
| 3 | One bus route | The route, every stop and every live bus on it |
| 4 | Follow a trip | Stop by stop progress |
| 5 | Search | Routes, stops and stations |
| 6 | Alerts | Saved routes first |
| 7 | Choose what to see | All, Trains, Buses, Ferries, Trams, Long distance |
| 8 | Live map by type | Every vehicle of that type. Tap one for details. |
| 9 | Long distance trains | Timetable only for now |
| 10 | Guess my ride | Best match, details and other options |
| 11 | On board | Next stops, platform, arrival time, trip recording |
| 12 | My trips | History, totals, backup and restore |

## 3. What the data contains

Checked against the real feeds on Tuesday 22 December 2026 at about 9:50 am. Vehicle counts change all day.

| Live vehicles | Count | Compressed size after trimming |
|---|---|---|
| Trains | 64 | about 1.5 KB |
| Buses | 1,079 | about 22 KB |
| Ferries | 22 | about 0.7 KB |
| Trams | 16 | about 0.3 KB |
| All | 1,181 | about 25 KB |

| Wanted | Available? | Notes |
|---|---|---|
| Live location | Yes | Every vehicle had a location, next stop and trip ID |
| Train ID | Partly | See below |
| Platform | Yes, scheduled or current stop | Look up `stop_id` in `stops.txt`, then use `platform_code` |
| Arrival times | Yes | Nearly all train stop updates had an arrival time |
| Bus stops on a route | Yes | From `stop_times.txt` and `stops.txt` |
| Speed and direction | No | Work these out from consecutive locations |
| How full it is | No | No vehicle reported it |

**Train ID:** labels such as `1722` or `1A41` match the end of the trip ID for all 64 trains checked. They look like the number of that **service**, not the physical train. Call it "Train number". The feed did not show a separate ID for the physical train set. Ferries show the vessel name.

**Raw sizes, which is why the phone must not load them**

* Timetable zip: 50 MB
* `stop_times.txt`: 303 MB and 5.4 million rows
* `shapes.txt`: 54 MB
* Live trip updates: 1.7 MB per refresh

**Location age:** the middle value was 8 seconds for trains and 16 seconds for buses, but the oldest bus location was over 2 hours old. Fade vehicles older than 2 minutes and hide them after 10 minutes.

**CORS:** the feeds sent no CORS header, so a web page cannot read them directly. The Worker is required.

### Links

* Timetable: `https://gtfsrt.api.translink.com.au/GTFS/SEQ_GTFS.zip`
* Locations: `https://gtfsrt.api.translink.com.au/api/realtime/SEQ/VehiclePositions`
* Delays: `https://gtfsrt.api.translink.com.au/api/realtime/SEQ/TripUpdates`
* Alerts: `https://gtfsrt.api.translink.com.au/api/realtime/SEQ/Alerts`

No sign in is needed. TransLink lists its live data as CC BY, so credit TransLink in the app. Do not use its logo or imply the app is official.

## 4. Architecture

```
Nightly GitHub Action
  downloads the timetable, splits it into small files by stop, route and trip
        |
        v
Cloudflare Worker + stored files
  fetches live feeds every 10 to 15 seconds at most, caches them,
  joins them to the timetable, returns small JSON
        |
        v
Phone app
  map, ride matching and all saved trips
  (trips never leave the phone unless the user makes a backup)
```

* TypeScript, Vite and Preact or Svelte
* MapLibre GL, drawing vehicles as one map layer, not separate page elements
* IndexedDB, the storage built into the browser, holds trips, saved stops and settings
* No accounts, no sign in and no online database
* Check that decoding the 1.7 MB trip updates feed fits the Worker plan's CPU limit. If not, decode it once in a scheduled job.

### Website first, then an iPhone Home Screen app

Boarded is one website. On iPhone, the user adds it with Safari's **Add to Home Screen**, and it opens full screen with its own icon. There is no App Store version and no second codebase.

**Required for iPhone**

* Serve over HTTPS, which location access needs
* Web app manifest with `name` and `short_name` "Boarded", `display: standalone`, `start_url`, `theme_color` and `background_color` `#0b0c1e`
* A 180 x 180 PNG `apple-touch-icon` with no transparency, plus 192 and 512 px manifest icons
* `viewport-fit=cover` and safe area padding, so the notch and home bar never cover buttons
* A back button on every inner screen, because there is no browser toolbar
* A service worker that opens the app offline and shows a clear "No connection" message
* Text inputs of at least 16 px, so iPhone does not zoom in
* An install guide shown in Safari and hidden when already running in standalone mode

**Install before saving trips.** Safari and the Home Screen app can keep separate storage, so trips saved in Safari may not appear in the installed app. In Safari, show the install guide before the first trip is saved. Backup and restore can move trips across.

**Limits**

* No reliable location when the phone is locked or another app is open. When the user returns, check the location again and ask "Did you get off?"
* While recording, offer to keep the screen awake with the Wake Lock API. Explain that it uses more battery.

**Optional later:** a native wrapper such as Capacitor, only if automatic get off detection is worth the extra work. Keep location code behind one interface so this stays possible.

## 5. Map behaviour

1. Opening Map shows the chooser, and it remembers the last choice.
2. **Trains, Ferries, Trams:** show every vehicle.
3. **Buses:** show nearby buses first. Choosing a route shows all of its stops and buses.
4. **All:** group vehicles into numbered clusters when zoomed out.
5. Show bus stops only when zoomed in or when a route is selected.
6. Slide vehicles between updates, but never move them past their last known location.
7. Pause updates when the app is hidden.

## 6. Guess my ride

Location matching runs on the phone so the user's location is not sent to the server.

1. Collect phone locations for 60 to 90 seconds. Ignore poor accuracy readings.
2. Continue only if the user is moving faster than walking pace, or is waiting at a stop.
3. Find vehicles within about 500 m. Allow extra distance for old vehicle locations.
4. Score each one:

| Signal | Weight |
|---|---|
| Distance from the vehicle's estimated position now | 35% |
| Phone stays on the route's path | 25% |
| Same direction | 20% |
| Similar speed | 10% |
| Stops at the same time and place | 10% |

5. Strong match: show one answer. Close scores: show the top three. Weak match: ask the user to choose.
6. **Always ask before starting a trip.** Never record a guess as fact.

These weights are starting values. Tune them using recorded test rides.

**Hard cases:** tunnels with no GPS, trains passing each other, buses following each other on the busway, roads beside train lines, and services with no live location.

**Getting off:** suggest ending the trip when the phone moves away from the vehicle for 60 seconds, or stays near a stop after the vehicle leaves. Let the user correct the stop and time.

## 7. Saved trips

All trips stay on the phone in IndexedDB. No server receives them. Each trip has its own random ID.

```json
{
  "schemaVersion": 1,
  "id": "random-uuid",
  "mode": "train",
  "routeName": "Cleveland line",
  "vehicleLabel": "1722",
  "gtfsTripId": "example",
  "serviceDate": "2026-12-22",
  "board": {
    "stopId": "example", "stopName": "Central", "platform": "4",
    "time": "2026-12-22T09:32:00+10:00", "lat": 0, "lon": 0
  },
  "alight": {
    "stopId": "example", "stopName": "Birkdale", "platform": "1",
    "time": "2026-12-22T10:13:00+10:00", "lat": 0, "lon": 0
  },
  "delaySeconds": 0,
  "distanceMetres": 0,
  "matchConfidence": 0.92,
  "confirmedByUser": true
}
```

Copy names and platforms into each trip, because timetable IDs can change later.

**Storage requirements**

* Save the trip as soon as it starts, then update it. Closing the app must not lose it.
* Put storage behind one `TripStore` interface so the native version can swap it later.
* Use `schemaVersion` to upgrade old trips when the app changes.
* Ask the browser for persistent storage with `navigator.storage.persist()`. It can say no.

**Risk: local trips can be lost.** Clearing browser data, deleting the app or losing the phone removes them. Safari can also clear storage for sites that are not used for a while, so ask the user to add the app to the Home Screen before their first saved trip.

**Backup and restore**

* **Back up** creates one JSON file the user can save anywhere. Also offer CSV for spreadsheets.
* **Restore** checks the file, skips trips with an ID already saved, and shows a count before importing.
* Remind the user after every 20 new trips. The file is not encrypted, so say that it contains travel history.

**Privacy requirements**

* No trip data or phone location in API requests, logs or analytics. Test this by checking network traffic during a ride.
* Save the get on and get off points only. Full GPS tracks are off by default.
* Include delete one trip and delete everything.

## 8. Long distance trains

The SEQ timetable has no long distance routes. Queensland Rail Travel publishes PDF timetables.

* **First version:** enter the timetables by hand into a small JSON file, with a source link and an effective date.
* **Services:** Tilt Train, Spirit of Queensland, Spirit of the Outback, Westlander, Inlander, Kuranda Scenic Railway, Gulflander.
* **Live location:** no public feed found so far. Label these "Timetable only".
* Users can still log these trips manually.

TransLink also publishes regional feeds. Cairns returned live data when checked. Bowen, Innisfail and Maryborough Hervey Bay responded with almost nothing at that time.

## 9. Ready for the rest of Australia

Do not build this yet, but make these choices now:

* Put a region in every ID, such as `seq:600339`
* Put each data source behind the same adapter interface
* Store a time zone per region. Never assume Brisbane time.
* Keep secret API keys in the Worker, as some states may need them

## 10. API

| Endpoint | Returns |
|---|---|
| `GET /api/:region/vehicles?mode=train` | Live vehicles of one type |
| `GET /api/:region/vehicles?route=ID` | Live vehicles on one route |
| `GET /api/:region/routes/:id` | Path and every stop |
| `GET /api/:region/trips/:id` | Stops, platforms, times and delay |
| `GET /api/:region/stops/:id/departures` | Live board |
| `GET /api/:region/alerts` | Service alerts |

## 11. Tricky bits

* Times can pass `24:00:00` for services after midnight.
* Use both `calendar.txt` and `calendar_dates.txt`.
* Stations are parent stops with platforms underneath.
* Train routes are listed by pairs, such as "Cleveland to Airport". Group them into lines people recognise.
* Platforms can change. Prefer the live stop over the timetable.
* If live data fails, show timetable times and label them clearly.

## 12. Design

* Dark mode only: background `#0b0c1e`, panels `#14162f`, primary `#28265c`, secondary `#3d5c93`
* White text, `#a9b9dc` secondary text, `#ffc062` for late or limited information
* Barlow and Barlow Semi Condensed
* Touch targets of at least 44 px. Never rely on colour alone.

## 13. Build order

| Phase | Build | Done when |
|---|---|---|
| 0 | Website shell, manifest and icon | It installs on a real iPhone and opens full screen |
| 1 | Timetable splitter | One stop matches the TransLink site |
| 2 | Worker and live trains map | All live trains move smoothly on a real phone |
| 3 | Buses, ferries, trams and All | All mode scrolls without lag |
| 4 | Stops, search, trip details and alerts | Platforms and times match real services |
| 5 | Guess my ride | Correct on at least 8 of 10 test rides |
| 6 | Saved trips, backup and restore | Trips survive a restart, and a backup restores on a second device |
| 7 | Long distance timetables | All services listed with source dates |
| 8 | iPhone polish | Installs from Safari, opens full screen and offline, and keeps trips after a restart |
| Optional | Native wrapper | Get off detection works with the phone locked |
| Later | Other states | A second region works without changing the screens |

## 14. Open source setup

* Use `README.md` as the project front page, and update it as features start working.
* Add a `LICENSE` file before going public. MIT is the working choice.
* Never commit API keys, Cloudflare tokens or `.env` files. Use GitHub Actions secrets and turn on secret scanning.
* Use made up trips in tests and screenshots, never real travel history.
* Do not commit the raw TransLink files. Download them during the build.
* Check the licence of every library, font and map source, and credit them where required.

## 15. First prompt for Claude Code

```
Read PLAN.md and README.md fully and look at the mockup images.
Build Phase 0 and stop so I can test it on my iPhone. After I say it
works, build Phase 1 only. Download the GTFS zip, confirm the file sizes in
section 3, and propose how to split the data before writing the splitter.
Prefix IDs with a region from the start. Add tests for times past
24:00:00 and calendar_dates exceptions. Stop when Phase 1 is done so I
can check it.
```
