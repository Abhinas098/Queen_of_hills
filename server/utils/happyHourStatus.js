// Status of a Happy Hour offer at an IST moment. All values are strings ("YYYY-MM-DD", "HH:mm"),
// so plain comparison works. A window with startTime > endTime runs past midnight, and its
// after-midnight part belongs to the day on which it started.
const { todayIST: istTodayDate } = require("./businessDate");
const { slotsOf } = require("./happyHourSlots");

function istNowTime(now = new Date()) {
  return now.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}

function previousDate(date) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function runsOn(offer, date) {
  return date >= offer.startDate && date <= offer.endDate && offer.days.includes(new Date(`${date}T00:00:00Z`).getUTCDay());
}

// A slot includes startTime and excludes endTime.
function isWithinWindow(offer, date, time) {
  return slotsOf(offer).some(({ startTime, endTime }) => {
    if (startTime < endTime) return runsOn(offer, date) && time >= startTime && time < endTime;
    return (runsOn(offer, date) && time >= startTime) || (runsOn(offer, previousDate(date)) && time < endTime);
  });
}

const addDays = (date, days) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// Whether any slot still has to start. Days repeat weekly, so a week ahead is enough to look.
function hasRunAhead(offer, date, time) {
  if (offer.startDate > date) return true;
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const day = addDays(date, ahead);
    if (day > offer.endDate) return false;
    if (runsOn(offer, day) && (ahead > 0 || slotsOf(offer).some((slot) => slot.startTime > time))) return true;
  }
  return false;
}

// "off" | "running" | "expired" | "upcoming"
function offerStatus(offer, date, time) {
  if (!offer.active) return "off";
  if (isWithinWindow(offer, date, time)) return "running";
  return hasRunAhead(offer, date, time) ? "upcoming" : "expired";
}

module.exports = { istTodayDate, istNowTime, isWithinWindow, offerStatus };
