import { readFileSync } from "node:fs";
import type { Dataset } from "../src/lib/data/types";
import { computeSnapshot, DEFAULT_THRESHOLDS } from "../src/lib/metrics";
import { DEFAULT_PLAN } from "../src/lib/planner";
import { buildStrategy } from "../src/lib/strategy";
import { capacitySweep } from "../src/lib/planner";

const dataset = JSON.parse(readFileSync("src/test/fixtures/campusfest-2025.json", "utf8")) as Dataset;
const snapshot = computeSnapshot(dataset, dataset.event.history_end, DEFAULT_THRESHOLDS);
const { plan, bets } = buildStrategy(snapshot, DEFAULT_PLAN, DEFAULT_THRESHOLDS);
console.log(JSON.stringify({ dataset, snapshot, plan, bets, sweep: capacitySweep(snapshot, DEFAULT_PLAN) }));
