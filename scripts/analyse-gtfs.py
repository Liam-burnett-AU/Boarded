"""Measures the TransLink timetable so the split into small files can be designed.

Usage: python3 -I scripts/analyse-gtfs.py SEQ_GTFS.zip
Prints GitHub Actions notices, which are readable without downloading the logs.
"""
import collections
import csv
import gzip
import io
import json
import sys
import zipfile

archive = zipfile.ZipFile(sys.argv[1])


def rows(name):
    with archive.open(name) as raw:
        yield from csv.DictReader(io.TextIOWrapper(raw, "utf-8-sig", newline=""))


def notice(title, value):
    text = value if isinstance(value, str) else json.dumps(value, separators=(",", ":"))
    text = text.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")
    print(f"::notice title={title}::{text}")


def packed(value):
    return len(gzip.compress(json.dumps(value, separators=(",", ":")).encode(), 6))


def spread(sizes):
    ordered = sorted(sizes)
    return {
        "files": len(ordered),
        "median": ordered[len(ordered) // 2],
        "p99": ordered[int(len(ordered) * 0.99)],
        "max": ordered[-1],
        "total": sum(ordered),
    }


def seconds(text):
    hours, minutes, secs = text.strip().split(":")
    return int(hours) * 3600 + int(minutes) * 60 + int(secs)


notice("files", {i.filename: [i.file_size, i.compress_size] for i in archive.infolist()})

routes = {r["route_id"]: r for r in rows("routes.txt")}
stops = {s["stop_id"]: s for s in rows("stops.txt")}
trips = {t["trip_id"]: t for t in rows("trips.txt")}
notice("counts", {
    "routes": len(routes),
    "route_types": collections.Counter(r["route_type"] for r in routes.values()),
    "stops": len(stops),
    "stations": sum(s.get("location_type") == "1" for s in stops.values()),
    "with_platform": sum(bool(s.get("platform_code")) for s in stops.values()),
    "trips": len(trips),
    "services": len({t["service_id"] for t in trips.values()}),
    "calendar": sum(1 for _ in rows("calendar.txt")),
    "calendar_dates": collections.Counter(r["exception_type"] for r in rows("calendar_dates.txt")),
})

calls = collections.defaultdict(list)
total = after_midnight = 0
latest = ""
for r in rows("stop_times.txt"):
    total += 1
    time = seconds(r["departure_time"] or r["arrival_time"])
    if time >= 86400:
        after_midnight += 1
    latest = max(latest, r["departure_time"].strip().zfill(8))
    calls[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"], time))

patterns = {}  # (route, stops) -> index
profiles = {}  # (pattern, minutes after start) -> index
by_route = collections.defaultdict(lambda: {"patterns": set(), "profiles": set(), "trips": []})
by_stop = collections.defaultdict(list)
for trip_id, visits in calls.items():
    visits.sort()
    trip = trips[trip_id]
    route = trip["route_id"]
    start = visits[0][2]
    pattern = patterns.setdefault((route, tuple(v[1] for v in visits)), len(patterns))
    profile = profiles.setdefault((pattern, tuple(v[2] - start for v in visits)), len(profiles))
    entry = by_route[route]
    entry["patterns"].add(pattern)
    entry["profiles"].add(profile)
    entry["trips"].append([trip_id, trip["service_id"], profile, start])
    for _, stop_id, time in visits:
        by_stop[stop_id].append([time, route, trip["service_id"], trip.get("trip_headsign", ""), trip_id])

notice("stop_times", {
    "rows": total,
    "after_24h": after_midnight,
    "latest": latest,
    "stop_patterns": len(patterns),
    "time_profiles": len(profiles),
})

pattern_list = list(patterns)
profile_list = list(profiles)
notice("per_route_gzip", spread([
    packed({
        "patterns": {p: pattern_list[p][1] for p in e["patterns"]},
        "profiles": {p: profile_list[p] for p in e["profiles"]},
        "trips": e["trips"],
    })
    for e in by_route.values()
]))
notice("per_stop_gzip", spread([packed(sorted(v)) for v in by_stop.values()]))
busiest = sorted(by_stop, key=lambda s: len(by_stop[s]), reverse=True)[:5]
notice("busiest_stops", [[stops[s]["stop_name"], len(by_stop[s]), packed(sorted(by_stop[s]))] for s in busiest])

shapes = collections.defaultdict(list)
for r in rows("shapes.txt"):
    shapes[r["shape_id"]].append((int(r["shape_pt_sequence"]), round(float(r["shape_pt_lat"]), 5),
                                  round(float(r["shape_pt_lon"]), 5)))
notice("shapes_gzip", spread([packed([p[1:] for p in sorted(v)]) for v in shapes.values()]))
notice("search_index_gzip", {
    "stops": packed([[s["stop_id"], s["stop_name"], s["stop_lat"], s["stop_lon"],
                      s.get("parent_station", ""), s.get("platform_code", "")] for s in stops.values()]),
    "routes": packed([[r["route_id"], r["route_short_name"], r["route_long_name"], r["route_type"]]
                      for r in routes.values()]),
})
