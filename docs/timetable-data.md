# Timetable data

The `Timetable` GitHub Action downloads the TransLink timetable, splits it into small JSON files and checks the result. The raw files are never committed, and the phone never downloads them.

Every ID carries its region, such as `seq:600339`. File names use the ID without the region. Shapes are defined in `src/timetable/format.ts`.

| File | Contents |
|---|---|
| `manifest.json` | Region, time zone, build time and feed version |
| `services.json` | The days each service runs, plus added and removed dates |
| `live.json` | Route types and train stops, used by the Worker |
| `rail.json` | Train lines, stations and platforms, drawn on the map |
| `reach.json` | Station of each platform and the track between stations |
| `busstops/<cell>.json` | Bus stops in one tenth of a degree square, with their routes |
| `plan/<date>.json` | Every trip on one day, for the trip planner (8 days ahead) |
| `plan/stops.json` | Names and positions of the stops those trips use |
| `routelist.json` | Every route that is not a train |
| `routemap/<id>.json` | One bus, ferry or tram route: stops, directions and paths |
| `search.json` | Names and positions of every stop and route |
| `routes/<id>.json` | Stop sequences, timing profiles and trips |
| `shapes/<id>.json` | Path of each route for the map |
| `stops/<id>.json` | Scheduled departures. Stations list their platforms. |
| `stops/<id>/<n>.json` | Busy stops only: departures in 3 hour blocks |

Times are seconds from the start of the service day, so they can pass 24 hours. A departure board therefore also looks at yesterday's services.

## Check a stop

Once the workflow is on the default branch: **Actions → Timetable → Run workflow**, then enter a stop ID. The departures appear in the run summary.

These are scheduled times only. The live trains map adds delays; departure boards with delays come in Phase 4.

## Run it yourself

With an unzipped timetable in `data/gtfs` (`data/` is ignored by Git):

```bash
npm run split -- data/gtfs data/seq
```

```bash
npm run departures -- data/seq place_censta 20261222 08:00
```
