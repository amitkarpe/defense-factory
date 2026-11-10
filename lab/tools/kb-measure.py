#!/usr/bin/env python3
"""Spike (Goal 5, milestone 5): ask the knowledge base about the later notice of each sample pair.

Read-only. The knowledge base holds the EARLIER notice of each pair. For each LATER notice we ask
for the nearest earlier notices and write down what came back, with the scores.

    kb-measure.py <knowledge base id> <lab/scenarios> <output folder>

A knowledge base always returns its nearest notices, also for a notice that is new. So "the same
advice" needs a rule on the score. We report two rules:
  1. no rule:   the nearest earlier notice counts as "the same";
  2. best rule: the score limit that gives the most right answers on these ten pairs. It is picked
     AFTER seeing the scores, so it is the best case for the knowledge base, not a fair forecast.
"""
import json, os, subprocess, sys

MAX_QUERY = 1000  # characters sent as the question


def retrieve(kb, text):
    """The nearest earlier notices for one text: [(file name, best score)], best first."""
    ask = {"knowledgeBaseId": kb, "retrievalQuery": {"text": text[:MAX_QUERY]},
           "retrievalConfiguration": {"vectorSearchConfiguration": {"numberOfResults": 10}}}
    out = subprocess.run(["aws", "bedrock-agent-runtime", "retrieve", "--cli-input-json", json.dumps(ask), "--output", "json"],
                         check=True, capture_output=True, text=True).stdout
    best = {}
    for r in json.loads(out).get("retrievalResults", []):
        uri = (r.get("location", {}).get("s3Location") or {}).get("uri", "")
        name = uri.rsplit("/", 1)[-1] or "?"
        best[name] = max(best.get(name, 0.0), float(r.get("score", 0.0)))
    return sorted(best.items(), key=lambda kv: -kv[1])


def judge(rows, limit):
    """Right answers with one score limit. A repeat is right when the nearest notice is its earlier notice
    and the score reaches the limit. A look-alike is right when no score reaches the limit."""
    same = sum(1 for r in rows if r["kind"] == "same" and r["nearest"] == r["a"] and r["score"] >= limit)
    apart = sum(1 for r in rows if r["kind"] != "same" and r["score"] < limit)
    return same, apart


def best_limit(rows):
    """The limit with the most right answers. On a tie: the one that keeps more look-alikes apart."""
    limits = sorted({r["score"] for r in rows}) + [max([r["score"] for r in rows] + [0]) + 0.0001]
    return max(limits, key=lambda t: (sum(judge(rows, t)), judge(rows, t)[1], -t))


def main():
    kb, samples, out = sys.argv[1], sys.argv[2], sys.argv[3]
    pairs = json.load(open(os.path.join(samples, "memory", "pairs.json")))["pairs"]
    rows = []
    for p in pairs:
        text = open(os.path.join(samples, p["b"]), encoding="utf-8", errors="replace").read()
        hits = retrieve(kb, text)
        rows.append({"id": p["id"], "kind": p["kind"], "a": os.path.basename(p["a"]), "b": p["b"],
                     "nearest": hits[0][0] if hits else "", "score": round(hits[0][1], 4) if hits else 0.0,
                     "others": [[n, round(s, 4)] for n, s in hits[1:]]})
    repeats = sum(1 for r in rows if r["kind"] == "same")
    alikes = len(rows) - repeats
    nearest_right = sum(1 for r in rows if r["kind"] == "same" and r["nearest"] == r["a"])
    limit = best_limit(rows)
    same, apart = judge(rows, limit)
    result = {"repeats": repeats, "lookAlikes": alikes,
              "noRule": {"repeatsRecognised": nearest_right, "lookAlikesKeptApart": 0},
              "bestRule": {"limit": round(limit, 4), "repeatsRecognised": same, "lookAlikesKeptApart": apart,
                           "note": "picked after seeing the scores: the best case, not a forecast"},
              "rows": rows}
    json.dump(result, open(os.path.join(out, "kb-result.json"), "w"), indent=1)
    lines = ["| Pair | Kind | Later notice | Nearest earlier notice | Score | Right notice first |", "|---|---|---|---|---|---|"]
    for r in rows:
        first = ("yes" if r["nearest"] == r["a"] else "NO") if r["kind"] == "same" else "n/a"
        lines.append(f"| {r['id']} | {r['kind']} | {os.path.basename(r['b'])} | {r['nearest']} | {r['score']:.3f} | {first} |")
    lines += ["",
              f"No rule (the nearest notice is \"the same\"): repeats recognised {nearest_right} of {repeats}; look-alikes kept apart 0 of {alikes}.",
              f"Best rule (score limit {limit:.3f}, picked after seeing the scores): repeats recognised {same} of {repeats}; look-alikes kept apart {apart} of {alikes}."]
    open(os.path.join(out, "kb-result.md"), "w").write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
