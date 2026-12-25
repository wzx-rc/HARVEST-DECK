#!/usr/bin/env python3
"""Daily health figures of Sunflower Land, from the game's public nightly dumps.

For each dump day not yet in the output file: farms in total (lines of all.jsonl.gz), farms
active over 1 / 7 / 30 / 90 days, blacklisted ones, how many farms were created each day, and
how many of the farms created 8 to 14 days earlier still played in the last 7 days.
Only counts are kept: no farm, name or id is written. Usage: global-stats.py <out.json>
"""
import gzip, json, os, sys, time, urllib.request, zlib

BASE = os.environ.get("SFL_API_BASE", "https://api.sunflower-land.com")
CDN = "https://community.sunflower-land.com"
DAY = 86_400_000
UA = {"User-Agent": "harvest-desk-stats/1.0"}


def key() -> str:
    return os.environ.get("SFL_API_KEY", "").strip().strip("<>")


def index() -> list[str]:
    req = urllib.request.Request(f"{BASE}/community/data?type=nightlyDump", headers={"x-api-key": key(), **UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        files = [d["filename"] for d in json.load(r)["data"]]
    return sorted(f[:10] for f in files if f.endswith("/active.jsonl.gz"))


def lines(day: str, name: str):
    with urllib.request.urlopen(urllib.request.Request(f"{CDN}/{day}/{name}.jsonl.gz", headers=UA), timeout=120) as r:
        with gzip.GzipFile(fileobj=r) as g:
            yield from g


def count(day: str, name: str) -> int:
    """Lines of a dump, without building them: only the line ends are counted."""
    z = zlib.decompressobj(47)
    n = 0
    with urllib.request.urlopen(urllib.request.Request(f"{CDN}/{day}/{name}.jsonl.gz", headers=UA), timeout=120) as r:
        while chunk := r.read(1 << 20):
            while chunk:
                n += z.decompress(chunk, 1 << 24).count(b"\n")
                chunk = z.unconsumed_tail
                if z.eof:  # several gzip members back to back
                    chunk, z = z.unused_data, zlib.decompressobj(47)
    return n


def active(day: str) -> tuple[dict, dict]:
    rows = []
    for line in lines(day, "active"):
        j = json.loads(line)
        rows.append((int(j.get("lastActivity") or 0), int(j["farm"].get("createdAt") or 0), bool(j.get("isBlacklisted"))))
    now = max(r[0] for r in rows)
    ago = lambda t: (now - t) / DAY
    stat = {f"a{d}": sum(1 for la, _, _ in rows if la and ago(la) < d) for d in (1, 7, 30, 90)}
    stat["bl"] = sum(1 for _, _, b in rows if b)
    cohort = [la for la, c, _ in rows if c and 8 <= ago(c) < 15]
    stat["ret"] = round(sum(1 for la in cohort if ago(la) < 7) / len(cohort), 4) if cohort else None
    created: dict[str, int] = {}
    for _, c, _ in rows:
        # The day of the dump is cut short: it is filled by the next dump.
        if c and 1 <= ago(c) < 88:
            d = time.strftime("%Y-%m-%d", time.gmtime(c / 1000))
            created[d] = created.get(d, 0) + 1
    created.pop(min(created), None)  # first day of the window is partial too
    return stat, created


def main(out: str) -> None:
    data = {"days": {}, "created": {}}
    if os.path.exists(out):
        data = json.load(open(out))
    todo = [d for d in index() if d not in data["days"]]
    for day in todo:
        try:
            stat, created = active(day)
            stat["total"] = count(day, "all")
        except Exception as e:  # an expired or broken dump must not stop the others
            print(f"{day}: skipped ({e})", file=sys.stderr)
            continue
        data["days"][day] = stat
        data["created"].update(created)
        print(day, stat, flush=True)
        json.dump({"days": dict(sorted(data["days"].items())), "created": dict(sorted(data["created"].items()))}, open(out, "w"), separators=(",", ":"))


if __name__ == "__main__":
    main(sys.argv[1])
