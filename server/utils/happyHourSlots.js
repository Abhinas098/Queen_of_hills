// The daily time slots of a Happy Hour offer. Pure. Every slot runs on all of the offer's days.
// Offers saved before multiple slots have only startTime/endTime, which count as their one slot.
function slotsOf(offer) {
  if (offer.timeSlots?.length) return Array.from(offer.timeSlots);
  return offer.startTime && offer.endTime ? [{ startTime: offer.startTime, endTime: offer.endTime }] : [];
}

const toMinutes = (time) => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};

// A slot as clock ranges within one day; one that runs past midnight is two ranges.
function dayRanges({ startTime, endTime }) {
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  return start < end ? [[start, end]] : [[start, 24 * 60], [0, end]];
}

// A slot excludes its end, so one may start at the minute another ends.
const overlaps = (a, b) => dayRanges(a).some(([s1, e1]) => dayRanges(b).some(([s2, e2]) => s1 < e2 && s2 < e1));

// The first problem with a list of well-formed slots, or "".
function findSlotProblem(slots) {
  if (!slots.length) return "Add at least one time";
  if (slots.some((slot) => slot.startTime === slot.endTime)) return "Start time and end time cannot be the same";
  if (slots.some((slot, i) => slots.slice(i + 1).some((other) => overlaps(slot, other)))) return "Time slots cannot overlap";
  return "";
}

module.exports = { slotsOf, findSlotProblem };
