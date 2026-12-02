// Run after npm run build. Measures the production bundle in Edge with fictitious IPC.
const { spawn } = require("node:child_process");
const { mkdtempSync, readFileSync, readdirSync } = require("node:fs");
const { createServer } = require("node:http");
const { cpus, release, tmpdir } = require("node:os");
const { join } = require("node:path");
const { fixture } = require("./work-history.cjs");

const sizes = [600, 2500, 10000];
const browser = process.env.CW_BROWSER || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const assets = join(__dirname, "..", "dist", "assets");
const asset = (ext) => readFileSync(join(assets, readdirSync(assets).find((name) => name.endsWith(ext))), "utf8");
const js = asset(".js");
const css = asset(".css");
const roundedMedian = (values) => Number(values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)].toFixed(2));

async function measureInterface(size) {
  const report = (data) => fetch("/result", { method: "POST", body: JSON.stringify({ size, ...data }) });
  function waitFor(selector, action = () => {}) {
    return new Promise((resolve, reject) => {
      const start = performance.now();
      const limit = setTimeout(() => {
        observer.disconnect();
        reject(Error(`No apareció ${selector}`));
      }, 5000);
      const observer = new MutationObserver(check);
      function check() {
        const element = document.querySelector(selector);
        if (!element) return;
        element.getBoundingClientRect();
        observer.disconnect();
        clearTimeout(limit);
        resolve(performance.now() - start);
      }
      observer.observe(document.body, { childList: true, subtree: true });
      action();
      check();
    });
  }
  function query(text) {
    const input = document.getElementById("history-search");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  try {
    await waitFor(".scopeActions button:nth-child(2)");
    const open = () => document.querySelector(".scopeActions button:nth-child(2)").click();
    const dayRecent = '[data-history-day="01-18-26"]';
    const dayOlder = '[data-history-day="12-01-25"]';
    const scopeRecent = '[data-scope-id="100"]';
    const scopeOlder = '[data-scope-id="1"]';
    const opened = await waitFor(dayRecent, open);
    const samples = { day: [], scope: [] };
    for (const [mode, term, recent, older] of [["day", "#1", dayRecent, dayOlder], ["scope", "brief unico", scopeRecent, scopeOlder]]) {
      if (mode === "scope") await waitFor(recent, () => document.querySelector('.workHistory input[type="radio"][value="scope"]').click());
      for (let i = 0; i < 9; i++) {
        const elapsed = await waitFor(older, () => query(term));
        if (i > 1) samples[mode].push(elapsed);
        await waitFor(recent, () => query(""));
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    }
    await report({ opened, ...samples, userAgent: navigator.userAgent });
  } catch (e) {
    await report({ error: e.message });
  }
}

async function main() {
  const { indexWorkHistory, searchWorkHistory } = await import("../src/historyGroups.ts");
  console.log(`${process.platform} ${release()} · ${process.arch} · ${cpus()[0].model} · Node ${process.version}`);
  for (const size of sizes) {
    const { jobs, scopes, periods } = fixture(size);
    const samples = { group: [], day: [], scope: [] };
    for (let i = 0; i < 29; i++) {
      let start = performance.now();
      const index = indexWorkHistory(jobs, scopes, periods);
      const group = performance.now() - start;
      start = performance.now();
      searchWorkHistory(index, "day", "#1", false);
      const day = performance.now() - start;
      start = performance.now();
      searchWorkHistory(index, "scope", "brief unico", false);
      const scope = performance.now() - start;
      if (i > 7) for (const [key, elapsed] of Object.entries({ group, day, scope })) samples[key].push(elapsed);
    }
    console.log("Lógica, mediana ms", size, Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, roundedMedian(values)])));
  }

  let completed = 0;
  let finished;
  const results = new Promise((resolve, reject) => { finished = { resolve, reject }; });
  const server = createServer((req, res) => {
    if (req.method === "POST" && req.url === "/result") {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        const { size, opened, day, scope, userAgent, error } = JSON.parse(body);
        res.end();
        if (error) return finished.reject(Error(error));
        if (completed === 0) console.log(userAgent, "· ventana 1366×768 · DPR 1");
        console.log("Interfaz, ms", size, { open: Number(opened.toFixed(2)), day: roundedMedian(day), scope: roundedMedian(scope) });
        if (++completed === sizes.length) finished.resolve();
      });
      return;
    }
    const size = Number(req.url.slice(1));
    if (!sizes.includes(size)) { res.writeHead(404).end(); return; }
    const next = sizes[sizes.indexOf(size) + 1];
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><style>${css}</style><div id="root"></div><script>(${fixture})(${size})</script>` +
      `<script type="module">${js}; await (${measureInterface})(${size}); ${next ? `location.href = '/${next}'` : ""}</script>`);
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const edge = spawn(browser, ["--headless", "--disable-gpu", "--no-first-run", "--disable-extensions", "--window-size=1366,768", "--force-device-scale-factor=1",
    "--user-data-dir=" + mkdtempSync(join(tmpdir(), "cw-history-bench-")), `http://127.0.0.1:${server.address().port}/${sizes[0]}`], { stdio: "ignore", windowsHide: true });
  edge.on("error", finished.reject);
  edge.once("exit", (status) => finished.reject(Error(`Edge terminó con código ${status}`)));
  const timeout = setTimeout(() => finished.reject(Error("Tiempo agotado en la medición con Edge")), 25000);
  try { await results; } finally {
    clearTimeout(timeout);
    edge.kill();
    server.closeAllConnections();
    server.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
