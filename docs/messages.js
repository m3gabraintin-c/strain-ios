// The recommendation text as keys with arguments: the web's copy of StrainCore's CallText.swift.
// The iPhone app has the same keys in Strain/Localizable.xcstrings; web-tests/messages.test.js fails if they differ.
// A message is { key, args }. An argument is an already rounded number as text, or { list: [messages], separator: key }.

export const ENGLISH = {
  "advice.doMore": "Do more",
  "advice.keepSteady": "Keep it steady",
  "advice.doLess": "Do less",
  "advice.rest": "Rest today",
  "measure.hrv": "Heart rate variability",
  "measure.restingHR": "Resting heart rate",
  "measure.sleep": "Sleep",
  "measure.feel": "How you feel",
  "measure.inline.hrv": "heart rate variability",
  "measure.inline.restingHR": "resting heart rate",
  "measure.inline.sleep": "sleep",
  "list.comma": ", ",
  "list.or": " or ",
  "status.buildingBaseline": "Building your baseline",
  "status.notEnoughData": "Not enough data today",
  "reason.sick": "You marked yourself sick, sore or injured.",
  "reason.sleep": "You slept %1$@ h, %2$@%% of your %3$@ h target.",
  "reason.sleepQuality": "You slept %1$@ h, %2$@%% of your %3$@ h target. Sleep quality %4$@ of 100.",
  "reason.feel.great": "Your check-in says you feel great today.",
  "reason.feel.good": "Your check-in says you feel good today.",
  "reason.feel.okay": "Your check-in says you feel okay today.",
  "reason.feel.tired": "Your check-in says you feel tired today.",
  "reason.feel.rough": "Your check-in says you feel rough today.",
  "reason.hrv.noSpread": "Heart rate variability is %1$@ ms; your usual is %2$@ ms.",
  "reason.hrv.usual": "Heart rate variability is %1$@ ms, close to your usual %2$@ ms.",
  "reason.hrv.little.higher": "Heart rate variability is %1$@ ms, a little higher than your usual %2$@ ms.",
  "reason.hrv.little.lower": "Heart rate variability is %1$@ ms, a little lower than your usual %2$@ ms.",
  "reason.hrv.clearly.higher": "Heart rate variability is %1$@ ms, clearly higher than your usual %2$@ ms.",
  "reason.hrv.clearly.lower": "Heart rate variability is %1$@ ms, clearly lower than your usual %2$@ ms.",
  "reason.hrv.far.higher": "Heart rate variability is %1$@ ms, far higher than your usual %2$@ ms.",
  "reason.hrv.far.lower": "Heart rate variability is %1$@ ms, far lower than your usual %2$@ ms.",
  "reason.restingHR.noSpread": "Resting heart rate is %1$@ bpm; your usual is %2$@ bpm.",
  "reason.restingHR.usual": "Resting heart rate is %1$@ bpm, close to your usual %2$@ bpm.",
  "reason.restingHR.little.higher": "Resting heart rate is %1$@ bpm, a little higher than your usual %2$@ bpm.",
  "reason.restingHR.little.lower": "Resting heart rate is %1$@ bpm, a little lower than your usual %2$@ bpm.",
  "reason.restingHR.clearly.higher": "Resting heart rate is %1$@ bpm, clearly higher than your usual %2$@ bpm.",
  "reason.restingHR.clearly.lower": "Resting heart rate is %1$@ bpm, clearly lower than your usual %2$@ bpm.",
  "reason.restingHR.far.higher": "Resting heart rate is %1$@ bpm, far higher than your usual %2$@ bpm.",
  "reason.restingHR.far.lower": "Resting heart rate is %1$@ bpm, far lower than your usual %2$@ bpm.",
  "reason.load.activity.same": "Your activity over the last 7 days was about the same as usual.",
  "reason.load.activity.more": "Your activity over the last 7 days was %1$@%% more than usual.",
  "reason.load.activity.less": "Your activity over the last 7 days was %1$@%% less than usual.",
  "reason.load.strength.same": "Your strength training over the last 7 days was about the same as usual.",
  "reason.load.strength.more": "Your strength training over the last 7 days was %1$@%% more than usual.",
  "reason.load.strength.less": "Your strength training over the last 7 days was %1$@%% less than usual.",
  "note.missing": "Missing today: %1$@. Add a check-in, or wear your watch tonight.",
  "note.noHistory": "No training history yet, so this is based on recovery only.",
  "note.baseline": "Heart rate variability and resting heart rate count once there are 14 days of watch data (%1$@/14).",
  "note.absent": "No %1$@ today, so the other measures count more.",
};

export const message = (key, ...args) => ({ key, args });

/** The sentence for a message. "%1$@" in a template is the first argument and "%%" a percent sign. */
export function messageText({ key, args }, templates = ENGLISH) {
  const values = args.map(a => (typeof a === "string" ? a : a.list.map(m => messageText(m, templates)).join(templates[a.separator])));
  return templates[key].replace(/%(?:%|(\d+)\$@)/g, (all, n) => (n ? values[n - 1] ?? all : "%"));
}
