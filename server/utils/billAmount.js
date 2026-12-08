// What a restaurant bill came to. Checkout stores the rounded total in `totalPaid` and keeps
// `roundOff` beside it only to show it, so the two are not added. An older bill that stored the
// unrounded sum (a total with paise next to a round off) still needs the round off applied.
function billAmount(tx) {
  const paid = Number(tx?.totalPaid) || 0;
  const off = Number(tx?.roundOff) || 0;
  if (!off || Math.abs(paid - Math.round(paid)) < 0.005) return paid;
  return Math.round((paid + off) * 100) / 100;
}

module.exports = { billAmount };
