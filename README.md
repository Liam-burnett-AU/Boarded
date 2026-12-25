# Boarded

**Know what you're riding. Remember where you've been.**

Boarded is a free, open source public transport app for South East Queensland. See live trains, buses, ferries and trams, find out which one you're on, and keep a private history of your trips.

> **Status:** early but usable. Live maps, the trip planner, saved trips and alerts work. Guess my ride is being tested.

## Why Boarded?

Some transport apps show everything at once and slow your phone down. Others only show the lines. Boarded lets you choose what you want to see, then loads only that.

## Features

* **Live map:** view trains, buses, ferries, trams or everything together
* **Every stop:** choose a bus route to see its stops and live buses
* **Guess my ride** (being tested): use your location to suggest which service you're on
* **Trip details:** next stops, arrival times, platforms and train numbers
* **Plan a trip:** choose a start and finish, and see which services to take and where they are
* **My trips:** save where and when you got on and off
* **Long distance trains:** timetables for services across Queensland
* **Backup and restore:** move your trip history using a file you control

## Privacy

* No account needed
* Saved trips stay on your phone
* Ride matching happens on your phone, so your location is not sent to the Boarded server
* Your trips leave your phone only if you export a backup

## How it works

1. A nightly job splits the public timetable into small files.
2. A Cloudflare Worker reads the live feeds and sends the app only what it needs.
3. The app draws the map, matches your ride and stores your trips on your phone.

**Tech:** TypeScript, Preact, Vite, MapLibre GL, Cloudflare Workers and IndexedDB.

## Install on iPhone

The site is at <https://boarded.lbdevelopment.workers.dev>.

1. Open it in Safari.
2. Tap **Share**, then **Add to Home Screen**.
3. Open Boarded from its new icon before saving any trips.

## Run it locally

Needs Node 22 or newer.

```bash
npm install
npm run dev      # development server (offline support is off here)
npm test
npm run build    # type check and build into dist/
npm run preview  # serve the built site, including offline support
```

## Deploy

The `Timetable` GitHub Action builds the timetable files and publishes them with the site and Worker to Cloudflare. It runs on pushes to `main` and every night.

It needs two repository secrets (**Settings → Secrets and variables → Actions**):

* `CLOUDFLARE_API_TOKEN`: created from the **Edit Cloudflare Workers** template
* `CLOUDFLARE_ACCOUNT_ID`: the account to publish to

Once it publishes, disconnect Cloudflare's own Git builds. They do not include the timetable, so they would remove it.

For local work, `npm run dev` serves the app and `npx wrangler dev` runs the Worker beside it. Live trains also need timetable files in `dist/data/seq`.

## Roadmap

- [x] Website and iPhone install
- [x] Timetable processing
- [x] Live train map
- [x] Buses, ferries and trams
- [x] Stops, search and alerts
- [ ] Guess my ride (built, waiting on test rides)
- [x] Saved trips, backup and restore
- [x] Long distance timetables
- [x] iPhone polish: offline, updates and screen lock
- [ ] Automatic get off detection (may need a native app)
- [ ] More of Australia

See [PLAN.md](PLAN.md) for the full build plan.

## Contributing

Ideas, bug reports and pull requests are welcome. For a large change, please open an issue first so we can discuss it.

Please do not post real trip backups or location history in issues. Use made up sample data.

## Data and credits

Long distance times are typed in from [Queensland Rail Travel's published timetable](https://www.queenslandrailtravel.com.au/Pages/Timetable.aspx), in `src/long/timetables.json`.

Timetable and live data comes from TransLink, Department of Transport and Main Roads, Queensland. See [TransLink open data](https://translink.com.au/about-translink/open-data) for its licence and terms.

Boarded is an independent project. It is not affiliated with or endorsed by TransLink, Queensland Rail or the Queensland Government. Live information can be late or wrong, so check official sources for important trips.

## Licence

The code is released under the [MIT Licence](LICENSE). Transport data is covered by its own licence. The Barlow fonts are used under the SIL Open Font Licence.
