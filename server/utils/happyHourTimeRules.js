// Which Time Rules a property may choose for a Happy Hour offer (Super Admin switches). A rule is
// on unless it was switched off, so a property saved before the switches keeps all three. With all
// three off, "By order time" is used, as an offer must have a rule.
const SWITCHES = {
  kot: "happyHourRuleOrderTimeEnabled",
  "open-table": "happyHourRuleOpenTableEnabled",
  "bill-time": "happyHourRuleBillTimeEnabled",
};

function allowedTimingModes(tenant) {
  const allowed = Object.keys(SWITCHES).filter((mode) => tenant?.[SWITCHES[mode]] !== false);
  return allowed.length ? allowed : ["kot"];
}

module.exports = { allowedTimingModes };
