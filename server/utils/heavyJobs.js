// Heavy work (building a big Excel file) runs a few at a time. The rest wait in line instead of all
// starting together and starving the live POS requests of CPU and memory. Lives in this process only;
// it needs no Redis and no extra service, and a job that fails just rejects to its own caller.
const MAX_AT_ONCE = Number(process.env.HEAVY_JOBS_AT_ONCE) || 2;

let running = 0;
const waiting = [];

function next() {
  if (running >= MAX_AT_ONCE || waiting.length === 0) return;
  const { job, resolve, reject } = waiting.shift();
  running += 1;
  Promise.resolve()
    .then(job)
    .then(resolve, reject)
    .finally(() => {
      running -= 1;
      next();
    });
}

function runHeavy(job) {
  return new Promise((resolve, reject) => {
    waiting.push({ job, resolve, reject });
    next();
  });
}

module.exports = { runHeavy };
