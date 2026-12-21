"""Turns the Playwright reports of the web study into one result file per target (amendment 7, parts B, C, D).

  python3 paper/scripts/web_results.py <folder with out-<target>.json> <probe.json>
  python3 paper/scripts/web_results.py --excalidraw <folder with <target>.log> <run id>
  python3 paper/scripts/web_results.py --summary

probe.json holds the heading of the current slide after each step, on the unchanged deck. It says which
slides a trace uses, and so whether a mutant changes something that the trace touches.
"""
import glob
import json
import os
import re
import sys
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "results", "web", "reveal")
TRACES = os.path.join(os.path.dirname(ROOT), "drift-bench", "traces", "reveal")
SLIDES = {"title": "The HTML Presentation Framework", "hello": "Hello There", "vertical": "Vertical Slides"}


def specs(suite):
    for child in suite.get("suites", []):
        yield from specs(child)
    yield from suite.get("specs", [])


def failed_step(result):
    for step in result.get("steps", []):
        if step.get("error"):
            return step["title"].split(":")[0]
    return None


def stop_type(result):
    message = re.sub(r"\x1b\[[0-9;]*m", "", (result.get("error") or {}).get("message", ""))
    if result["status"] == "timedOut":
        return "timeout"
    return "oracle_failed" if "expect(" in message else "target_not_found" if "waiting for" in message else "action_failed"


def touches(mutant, trace, rows):
    """Does the change reach a step or a check of this version of the trace? Rule of amendment 7, part C."""
    slide = next(name for key, name in SLIDES.items() if key in mutant or (key == "title" and "start-dialog" in mutant))
    has_check = any(c["check"].get("target", {}).get("name") == slide for s in trace["steps"] for c in s["checkpoints"])
    if mutant.startswith(("d1", "d5")) or mutant == "d3-title-heading-last":
        return has_check
    shown = [(row["h"] or [""])[0] for row in rows]
    actions = [s["action"]["kind"] for s in trace["steps"]]
    if mutant.startswith("d6"):  # a key pressed while that slide is shown
        return any(shown[i - 1] == slide and actions[i] == "press" for i in range(1, len(actions)))
    if mutant == "d4-start-dialog":  # the first action on the page, when it is not another address
        return len(actions) > 1 and actions[1] != "goto"
    return has_check or any(shown[i] == slide and actions[i] == "press" for i in range(1, len(actions)))


def convert(folder, probe_file):
    probe = json.load(open(probe_file))
    os.makedirs(OUT, exist_ok=True)
    for path in sorted(glob.glob(os.path.join(folder, "out-*.json"))):
        target = os.path.basename(path)[4:-5]
        report = json.load(open(path))
        replays = defaultdict(list)
        for suite in report["suites"]:
            for spec in specs(suite):
                version, name = spec["file"].split("/")
                for test in spec["tests"]:
                    result = test["results"][0]
                    good = result["status"] == "passed"
                    replays[(version, name[:-8])].append({
                        "outcome": "pass" if good else "fail",
                        "stop": None if good else {"step": failed_step(result), "type": stop_type(result)},
                        "ms": result["duration"],
                        "bugs_fixed": sorted(a["description"].split(" ")[0] for a in test.get("annotations", []) if a["type"] == "bug fixed"),
                    })
        rows = []
        for (version, name), runs in sorted(replays.items()):
            trace = json.load(open(os.path.join(TRACES, f"{name}.trace.json")))
            if version == "raw":
                for step in trace["steps"]:
                    step["checkpoints"] = [c for c in step["checkpoints"] if not c["id"].startswith("ai-")]
            rows.append({"trace_id": name, "version": version, "replays": runs,
                         **({"touched": touches(target, trace, probe[name]["rows"])} if re.match(r"d\d-", target) else {})})
        data = {"rq": "rq3", "kind": "web_replay", "system": "reveal.js", "app_commit": "e240e175232fa2de660a02bc0d7bf5f655b159bb",
                "target": target, "browser": "chromium", "model_calls": 0, "started_at": report["stats"]["startTime"], "traces": rows}
        json.dump(data, open(os.path.join(OUT, f"{target}.json"), "w"), indent=1)


def convert_excalidraw(folder, run):
    """The traces as the agents left them, on older commits of the app, from the public job logs of the
    workflow web-releases (one <target>.log each). The logs give the outcome of each replay, not its stop."""
    out = os.path.join(ROOT, "results", "web", "excalidraw")
    os.makedirs(out, exist_ok=True)
    workflow = open(os.path.join(os.path.dirname(ROOT), ".github", "workflows", "web-releases.yml")).read()
    for target, commit in re.findall(r"name: ([\w-]+), commit: ([0-9a-f]{40})", workflow):
        log = re.sub(r"\x1b\[[0-9;]*m", "", open(os.path.join(folder, f"{target}.log")).read())
        assert f"COMMIT={commit}" in log
        replays = defaultdict(list)
        for mark, name in re.findall(r"([✓✘]) +\d+ \[chromium\] › \S+/([\w-]+)\.spec\.ts", log):
            replays[name].append({"outcome": "pass" if mark == "✓" else "fail"})
        assert [len(runs) for runs in replays.values()] == [3] * 6
        data = {"rq": "rq3", "kind": "web_replay", "system": "excalidraw", "app_commit": commit, "target": target, "run": int(run),
                "browser": "chromium", "model_calls": 0,
                "traces": [{"trace_id": name, "version": "raw", "replays": runs} for name, runs in sorted(replays.items())]}
        json.dump(data, open(os.path.join(out, f"{target}.json"), "w"), indent=1)
        print(target, sum(x["outcome"] == "pass" for runs in replays.values() for x in runs), "of 18 pass")


def summary():
    held, device = Counter(), {}
    for path in sorted(glob.glob(os.path.join(TRACES, "*.json"))):
        trace = json.load(open(path))
        device[trace["id"]] = "desktop" if "Desktop" in trace["persona"]["context"]["device"] else "phone"
        raw = [c for s in trace["steps"] for c in s["checkpoints"] if not c["id"].startswith("ai-")]
        needs = sum("target" in s["action"] for s in trace["steps"])
        holds = sum(c.get("observed") != "failed" for c in raw)
        added = sum(c["id"].startswith("ai-") for s in trace["steps"] for c in s["checkpoints"])
        held["cannot fail" if needs + holds == 0 else "can fail"] += 1
        print(f"{trace['id']:32} steps {len(trace['steps']):3}  need an element {needs}  checks expected to hold {holds}  recorded bugs {len(raw) - holds}  checks added {added}")
    print("as left by the agents:", dict(held), "\n")
    classes, devices = defaultdict(lambda: defaultdict(list)), defaultdict(Counter)
    for path in sorted(glob.glob(os.path.join(OUT, "*.json"))):
        data = json.load(open(path))
        for version in ("raw", "checked"):
            rows = [r for r in data["traces"] if r["version"] == version]
            red = [r for r in rows if any(x["outcome"] == "fail" for x in r["replays"])]
            mixed = [r["trace_id"] for r in red if any(x["outcome"] == "pass" for x in r["replays"])]
            stops = Counter(x["stop"]["type"] for r in rows for x in r["replays"] if x["stop"])
            line = f"{data['target']:26} {version:8} red {len(red):2} of {len(rows)}"
            if "touched" in rows[0]:
                touched = [r for r in rows if r["touched"]]
                seen = [r for r in touched if r in red]
                line += f"  touched {len(touched)}, red among them {len(seen)}, red though not touched {len(red) - len(seen)}"
                classes[data["target"][:2]][version].append((len(touched), len(seen)))
                for r in touched:
                    devices[(data["target"][:2], version, device[r["trace_id"]])]["red" if r in red else "green"] += 1
            print(line, dict(stops), "MIXED " + ",".join(mixed) if mixed else "")
    print()
    for name, versions in sorted(classes.items()):
        for version, pairs in versions.items():
            touched, seen = sum(p[0] for p in pairs), sum(p[1] for p in pairs)
            print(f"{name} {version:8} trace x mutant pairs touched {touched}, red {seen}, green {touched - seen}; mutants seen by a red trace {sum(p[1] > 0 for p in pairs)} of {len(pairs)}")
    print()
    for (name, version, kind), counts in sorted(devices.items()):
        print(f"{name} {version:8} {kind:8} red {counts['red']}, green {counts['green']}")


if __name__ == "__main__":
    if sys.argv[1:] == ["--summary"]:
        summary()
    elif sys.argv[1] == "--excalidraw":
        convert_excalidraw(*sys.argv[2:])
    else:
        convert(*sys.argv[1:])
