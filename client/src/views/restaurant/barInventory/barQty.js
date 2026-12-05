const round2 = (n) => Math.round(n * 100) / 100;

// A total in ML shown as bottles and the ML left over, e.g. 4870 ML of a 750 ML item = "6 btl + 370 ML".
export function bottlesAndMl(totalMl, bottleSizeMl) {
  const total = Math.abs(Number(totalMl) || 0);
  const bottles = Math.floor(round2(total) / bottleSizeMl);
  const ml = round2(total - bottles * bottleSizeMl);
  return `${totalMl < 0 ? '-' : ''}${bottles} btl + ${ml} ML`;
}
