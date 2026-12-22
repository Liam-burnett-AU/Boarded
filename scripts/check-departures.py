"""Independent check: departure boards from the small files must match the raw timetable.

Deliberately shares no code with the splitter.
Usage: python3 -I scripts/check-departures.py <unzipped GTFS folder> <data folder>
"""
import collections
import csv
import datetime
import json
import os
import subprocess
import sys

raw, data = sys.argv[1], sys.argv[2]


def rows(table):
    with open(os.path.join(raw, table + ".txt"), encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            yield {k: v.strip() for k, v in row.items()}


def seconds(text):
    hours, minutes, secs = map(int, text.split(":"))
    return hours * 3600 + minutes * 60 + secs


stops = {s["stop_id"]: s for s in rows("stops")}
trips = {t["trip_id"]: t["service_id"] for t in rows("trips")}
calendar = {c["service_id"]: c for c in rows("calendar")}
exceptions = {(d["service_id"], d["date"]): d["exception_type"] for d in rows("calendar_dates")}


def runs(service, date):
    exception = exceptions.get((service, date.strftime("%Y%m%d")))
    if exception:
        return exception == "1"
    week = calendar.get(service)
    return bool(week) and week["start_date"] <= date.strftime("%Y%m%d") <= week["end_date"] \
        and week[date.strftime("%A").lower()] == "1"


last = {}
for r in rows("stop_times"):
    seq = int(r["stop_sequence"])
    last[r["trip_id"]] = max(seq, last.get(r["trip_id"], seq))

station = next(i for i, s in stops.items() if s["stop_name"].lower() == "central station" and s.get("location_type") == "1")
platforms = {i for i, s in stops.items() if s.get("parent_station") == station}
calls = collections.Counter()
visits = collections.defaultdict(list)
for r in rows("stop_times"):
    if int(r["stop_sequence"]) != last[r["trip_id"]] and r.get("pickup_type") != "1":
        calls[r["stop_id"]] += 1
busiest = calls.most_common(1)[0][0]
quiet = sorted(i for i, n in calls.items() if 100 < n < 1000)[0]
chosen = {station: platforms, busiest: {busiest}, quiet: {quiet}}
wanted = set().union(*chosen.values())
for r in rows("stop_times"):
    if r["stop_id"] in wanted and int(r["stop_sequence"]) != last[r["trip_id"]] and r.get("pickup_type") != "1":
        visits[r["stop_id"]].append((seconds(r["departure_time"] or r["arrival_time"]), r["trip_id"]))

today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=10))).date()
christmas = datetime.date(today.year, 12, 25)
moments = [(today, "08:00"), (today, "23:30"), (today + datetime.timedelta(1), "00:00"), (christmas, "09:00")]

failures = 0
results = []
for stop, members in chosen.items():
    for date, clock in moments:
        start = seconds(clock + ":00")
        expected = []
        for offset in (-1, 0, 1):
            day = date + datetime.timedelta(offset)
            for member in members:
                for time, trip in visits[member]:
                    shifted = time + offset * 86400
                    if start <= shifted <= start + 3600 and runs(trips[trip], day):
                        expected.append([shifted, trip])
        out = subprocess.run(
            ["node", "scripts/departures.ts", data, stop, date.strftime("%Y%m%d"), clock, "--json"],
            capture_output=True, text=True, check=True).stdout
        actual = json.loads(out)
        ok = sorted(actual) == sorted(expected)
        failures += not ok
        results.append(f"{stops[stop]['stop_name']} [{stop}] {date} {clock}: "
                       f"{len(expected)} expected, {len(actual)} built, {'match' if ok else 'MISMATCH'}")

# one annotation: GitHub only keeps the first ten from a step
print(f"::{'error' if failures else 'notice'} title=check::" + "%0A".join(results).replace("\n", "%0A"))

for stop in (station, busiest):
    board = subprocess.run(["node", "scripts/departures.ts", data, stop, today.strftime("%Y%m%d"), "08:00"],
                           capture_output=True, text=True, check=True).stdout
    board = "\n".join(board.splitlines()[:14])
    print(f"::notice title={stops[stop]['stop_name']} [{stop}]::" + board.replace("%", "%25").replace("\n", "%0A"))

sys.exit(1 if failures else 0)
