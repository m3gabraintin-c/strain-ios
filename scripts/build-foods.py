"""Builds the offline food list from FSANZ spreadsheets (CC BY 4.0).

Download these three files from foodstandards.gov.au into .tmp/fsanz/ first:
  details.xlsx   AFCD Release 3 - Food Details             (science-data/food-nutrient-databases/afcd/data-files)
  nutrients.xlsx AFCD Release 3 - Nutrient profiles
  measures.xlsx  AUSNUT 2023 - Food measures               (science-data/food-nutrient-databases/ausnut/data-files)

Run: python3 -I scripts/build-foods.py
Writes docs/foods.json and Strain/Food/Foods.json (the same file, one copy per app).

Each food is [key, name, unit, kcal, protein g, carbs g, fat g, portions] per 100 g (or 100 mL when unit is "ml"),
portions being [[label, grams or mL], ...] from AUSNUT, matched by food key.
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
import xlsx

SRC = ".tmp/fsanz"
KJ_PER_KCAL = 4.184


def table(path, sheet):
    rows = list(xlsx.rows(path, sheet))
    head = next(i for i, r in enumerate(rows) if r and r[0] in ("Public Food Key", "Survey ID"))
    names = [" ".join(h.split()) for h in rows[head]]
    return names, [r for r in rows[head + 1:] if r and r[0]]


def column(names, start):
    return next(i for i, n in enumerate(names) if n.startswith(start))


def num(row, i):
    try:
        return float(row[i]) if i < len(row) and row[i] != "" else 0.0
    except ValueError:
        return 0.0


def nutrients(sheet):
    names, rows = table(f"{SRC}/nutrients.xlsx", sheet)
    energy = column(names, "Energy with dietary fibre, equated")   # the figure on Australian labels
    protein, fat = column(names, "Protein"), column(names, "Fat, total")
    carbs = column(names, "Available carbohydrate, with sugar alcohols")
    return {r[0]: (r[3], round(num(r, energy) / KJ_PER_KCAL, 1), round(num(r, protein), 1),
                   round(num(r, carbs), 1), round(num(r, fat), 1)) for r in rows}


per_g, per_ml = nutrients(2), nutrients(3)

portions = {}
_, measures = table(f"{SRC}/measures.xlsx", 2)
for r in measures:
    key, qty, d1, rest, grams, ml = r[1], r[4], r[5], [x for x in r[6:9] if x], num(r, 9), num(r, 10)
    if d1 == "density" or grams <= 0:   # shortcut: density rows (g per mL for cups etc.) are skipped
        continue
    amount = ml if key in per_ml else grams
    if amount <= 0:
        continue
    label = " ".join([qty.rstrip("0").rstrip(".") if "." in qty else qty, *rest, d1])
    portions.setdefault(key, [])
    if len(portions[key]) < 8 and all(p[0] != label for p in portions[key]):
        portions[key].append([label, round(amount, 1)])

foods = []
for key, (name, kcal, p, c, f) in sorted(per_g.items(), key=lambda kv: kv[1][0].lower()):
    unit = "ml" if key in per_ml else "g"
    if unit == "ml":
        name, kcal, p, c, f = per_ml[key]
    foods.append([key, name, unit, kcal, p, c, f, portions.get(key, [])])

out = {
    "source": "Australian Food Composition Database - Release 3 (December 2025) and AUSNUT 2023 - Food measures. "
              "© Food Standards Australia New Zealand, used under CC BY 4.0. Energy converted from kJ.",
    "foods": foods,
}
text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
for path in ["docs/foods.json", "Strain/Food/Foods.json"]:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)
print(f"{len(foods)} foods, {sum(1 for x in foods if x[7])} with portions, {len(text) // 1024} KB")
