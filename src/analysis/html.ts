import type { Localization } from "./fault-localization.js";
import type { StudyRow } from "../ct/study.js";
import type { KillMatrix } from "./metrics.js";
import type { SuiteMetrics } from "../schemas.js";

export interface SuiteReport {
  name: string;
  rows: number;
  generation_ms: number;
  coverage: Record<string, number>;
  curves: Record<string, number[]>;
}

export interface ReportData {
  model: { parameters: number; total: number; valid: number; tuples: Record<string, number> };
  suites: SuiteReport[];
  triggers: { mutant: string; trigger: string; hits: Record<string, number> }[];
  kills: KillMatrix;
  metrics: SuiteMetrics[];
  localizations: Localization[];
  study: StudyRow[];
  mutantIds: string[];
}

const esc = (v: unknown): string =>
  String(v ?? "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );

const fmt = (v: unknown): string =>
  typeof v === "number" && !Number.isInteger(v) ? v.toFixed(3) : esc(v);

const pct = (r: number | null | undefined) => (r == null ? "" : `${(r * 100).toFixed(1)}%`);
const num = (n: number) => n.toLocaleString("en-US");

function table(rows: Record<string, unknown>[], raw: string[] = []): string {
  if (!rows.length) return "<p class=muted>No data.</p>";
  const cols = Object.keys(rows[0]!);
  return `<div class="scroll"><table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr>${cols.map((c) => `<td>${raw.includes(c) ? String(r[c] ?? "") : fmt(r[c])}</td>`).join("")}</tr>`,
    )
    .join("")}</tbody></table></div>`;
}

const SERIES = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6", "--s7", "--s8"];

function chart(title: string, suites: SuiteReport[], strength: string): string {
  const W = 640;
  const H = 260;
  const pad = { l: 44, r: 12, t: 12, b: 32 };
  const maxX = Math.max(1, ...suites.map((s) => s.curves[strength]?.length ?? 0));
  const x = (i: number) => pad.l + (i / maxX) * (W - pad.l - pad.r);
  const y = (r: number) => H - pad.b - r * (H - pad.t - pad.b);
  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map(
      (r) =>
        `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(r)}" y2="${y(r)}" class="grid"/><text x="${pad.l - 6}" y="${y(r) + 4}" class="axis" text-anchor="end">${r * 100}%</text>`,
    )
    .join("");
  const ticks = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => Math.round(f * maxX))
    .map(
      (i) =>
        `<text x="${x(i)}" y="${H - pad.b + 18}" class="axis" text-anchor="middle">${i}</text>`,
    )
    .join("");
  const lines = suites
    .map((s, k) => {
      const curve = s.curves[strength] ?? [];
      const points = [`${x(0)},${y(0)}`, ...curve.map((r, i) => `${x(i + 1)},${y(r)}`)].join(" ");
      return `<polyline points="${points}" fill="none" stroke="var(${SERIES[k % SERIES.length]})" stroke-width="2"/>`;
    })
    .join("");
  const legend = suites
    .map(
      (s, k) =>
        `<span class="key"><i style="background:var(${SERIES[k % SERIES.length]})"></i>${esc(s.name)}</span>`,
    )
    .join("");
  return `<figure><figcaption>${esc(title)}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${grid}${ticks}${lines}<text x="${(W + pad.l) / 2}" y="${H - 2}" class="axis" text-anchor="middle">number of tests</text></svg><div class="legend">${legend}</div></figure>`;
}

function killTable(kills: KillMatrix): string {
  const rows = kills.mutants.map((m) => ({
    mutant: m.id,
    trigger: m.trigger,
    ...Object.fromEntries(
      kills.suites.map((suite) => {
        const cell = kills.cells[suite]?.[m.id];
        return [
          suite,
          cell
            ? cell.killed
              ? `<span class="ok">killed (${cell.failing})</span>`
              : `<span class="bad">survived</span>`
            : `<span class="muted">not run</span>`,
        ];
      }),
    ),
  }));
  return table(rows, kills.suites);
}

function localizationTable(items: Localization[]): string {
  const rows = items
    .filter((l) => l.failing > 0)
    .map((l) => ({
      mutant: l.mutant,
      suite: l.suite,
      failing: l.failing,
      "top suspicious combination": l.suspects[0]
        ? `<code>${esc(
            Object.entries(l.suspects[0].tuple)
              .map(([k, v]) => `${k}=${v}`)
              .join(", "),
          )}</code> (${l.suspects[0].failing}/${l.suspects[0].failingTotal})`
        : "",
      "implies trigger":
        l.suspects[0]?.impliesTrigger == null
          ? ""
          : l.suspects[0].impliesTrigger
            ? `<span class="ok">yes</span>`
            : `<span class="bad">no</span>`,
      "other suspects": l.suspects
        .slice(1)
        .map((s) =>
          Object.entries(s.tuple)
            .map(([k, v]) => `${k}=${v}`)
            .join(", "),
        )
        .map((t) => `<code>${esc(t)}</code>`)
        .join("<br>"),
    }));
  return table(rows, ["top suspicious combination", "implies trigger", "other suspects"]);
}

export function renderHtml(data: ReportData): string {
  const strengths = Object.keys(data.model.tuples);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Editly CT report</title>
<style>
  :root { --bg: #fff; --fg: #1b1b1f; --muted: #666; --line: #ddd; --bad: #b3261e; --good: #1e7b34;
    --s1: #2a6fdb; --s2: #d9480f; --s3: #2b8a3e; --s4: #ae3ec9; --s5: #e67700; --s6: #0b7285; --s7: #5c5f66; --s8: #c2255c; }
  @media (prefers-color-scheme: dark) { :root { --bg: #151518; --fg: #e8e8ea; --muted: #999; --line: #333; --bad: #f28b82; --good: #81c995;
    --s1: #74a7ff; --s2: #ff8a5b; --s3: #69db7c; --s4: #da77f2; --s5: #ffc078; --s6: #66d9e8; --s7: #adb5bd; --s8: #faa2c1; } }
  body { margin: 0 auto; max-width: 1100px; padding: 24px 16px; font: 14px/1.5 system-ui, sans-serif; background: var(--bg); color: var(--fg); }
  h1 { font-size: 22px; } h2 { font-size: 17px; margin-top: 36px; }
  p { max-width: 760px; }
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; font-variant-numeric: tabular-nums; }
  th, td { border-bottom: 1px solid var(--line); padding: 4px 10px; text-align: left; white-space: nowrap; vertical-align: top; }
  th { color: var(--muted); font-weight: 600; }
  .ok { color: var(--good); } .bad { color: var(--bad); } .muted { color: var(--muted); }
  .stats { display: flex; flex-wrap: wrap; gap: 24px; }
  .stats div { min-width: 120px; } .stats b { display: block; font-size: 22px; }
  .charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
  figure { margin: 0; } figcaption { font-weight: 600; margin-bottom: 4px; }
  svg { width: 100%; height: auto; } .grid { stroke: var(--line); } .axis { fill: var(--muted); font-size: 11px; }
  .legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; }
  .key i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; }
  code { font-size: 12px; }
</style>
</head>
<body>
<h1>Editly combinatorial testing</h1>
<p class="muted">Generated ${esc(new Date().toISOString())}</p>

<h2>Input space</h2>
<div class="stats">
  <div><b>${data.model.parameters}</b>parameters</div>
  <div><b>${num(data.model.total)}</b>combinations</div>
  <div><b>${num(data.model.valid)}</b>valid combinations</div>
  ${strengths.map((t) => `<div><b>${num(data.model.tuples[t]!)}</b>valid ${esc(t)} tuples</div>`).join("")}
</div>

<h2>Suites and t-way coverage</h2>
${table(
  data.suites.map((s) => ({
    suite: s.name,
    tests: s.rows,
    "generation ms": s.generation_ms,
    ...Object.fromEntries(strengths.map((t) => [`${t} coverage`, pct(s.coverage[t])])),
  })),
)}
<div class="charts">
${["t2", "t3"]
  .filter((t) => strengths.includes(t))
  .map((t) => chart(`${t} coverage vs number of tests`, data.suites, t))
  .join("")}
</div>

<h2>Rows hitting each mutant trigger</h2>
<p>Number of rows in each suite that satisfy the interaction which makes the mutant observable. A suite with 0 rows cannot detect that mutant; a t-way suite always has at least one row for every t-way trigger.</p>
${table(
  data.triggers.map((t) => ({
    mutant: t.mutant,
    trigger: t.trigger,
    ...Object.fromEntries(
      Object.entries(t.hits).map(([s, n]) => [
        s,
        n === 0 ? `<span class="bad">0</span>` : String(n),
      ]),
    ),
  })),
  data.suites.map((s) => s.name),
)}

<h2>Seed study</h2>
<p>Each strategy generated with ${data.study[1]?.suites ?? 0} different seeds (random tie-breaking for IPOG, sampling seed for random). Columns mut-NN give the share of suites containing at least one row that hits the mutant trigger.</p>
${table(
  data.study.map((r) => ({
    strategy: r.strategy,
    suites: r.suites,
    tests: r.rows,
    "t2 coverage": pct(r.t2),
    "t3 coverage": pct(r.t3),
    ...Object.fromEntries(
      Object.entries(r.hits).map(([id, h]) => [
        id,
        h < 1 ? `<span class="bad">${pct(h)}</span>` : pct(h),
      ]),
    ),
  })),
  data.mutantIds,
)}

<h2>Mutation results (executed on Editly)</h2>
${killTable(data.kills)}

<h2>Metrics per suite</h2>
${table(
  data.metrics.map((m) => ({
    suite: m.suite,
    tests: m.tests,
    "false positive rate": pct(m.false_positive_rate),
    "mutation score": pct(m.mutation_score),
    killed: m.killed,
    "render ms": m.render_ms,
  })),
)}

<h2>Fault localization</h2>
<p>Smallest combinations that occur in failing tests on the mutant but in no passing test. "Implies trigger" checks that every valid input containing the combination satisfies the mutant's real trigger.</p>
${localizationTable(data.localizations)}
</body>
</html>
`;
}
