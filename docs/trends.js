import * as E from "./engine.js";
import { allDays, caption, card, chart, h, header, METRICS, mf, noDataHelp, openSheet, segmented, today } from "./ui.js";
import { loadChart, loadDetail, metricDetail } from "./today.js";
import { refresh } from "./app.js";

// ============================================================ Trends

let trendRange = 28;
export function renderTrends() {
  const days = allDays(), keys = E.lastDays(today(), trendRange);
  return [
    segmented([[7, "7 days"], [28, "28 days"], [90, "90 days"]], trendRange, v => { trendRange = v; refresh(); }, "Range"),
    ["sleep", "restingHR", "hrv", "heartRate", "energy"].map(k => {
      const m = METRICS[k];
      const values = Object.fromEntries(keys.map(d => [d, days[d]?.[m.field]]).filter(([, v]) => v != null));
      const base = E.baseline(Object.values(values));
      return card(
        h("button", { class: "item", type: "button", style: "padding:0", onclick: () => openSheet(m.short, () => metricDetail(m, trendRange)), "aria-label": `${m.title}. Shows details` },
          header(m.title, { color: m.color, glyph: m.glyph, trailing: base && `avg ${mf(m, base.mean)}`, chevron: true })),
        Object.keys(values).length
          ? [chart({ keys, values, color: m.color, bars: m.bars, band: m.bars ? null : base, axes: true, height: 160, format: v => mf(m, v), label: m.title,
                     hint: (m.bars ? "" : "Shaded band: your usual range · ") + "Tap a day for its value" })]
          : noDataHelp(m.what));
    }),
    card(h("button", { class: "item", type: "button", style: "padding:0", onclick: () => openSheet("Training load", () => loadDetail(trendRange)), "aria-label": "Load ratio. Shows details" },
        header("Load ratio", { color: "load", glyph: "◔", chevron: true })),
      loadChart(keys, 190),
      caption("Higher of activity and strength ratio, from complete days before each date.")),
  ];
}
