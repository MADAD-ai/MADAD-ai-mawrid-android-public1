"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "../www/assets/app.mawrid-account-tabs.js"),
  "utf8",
);
const RFQ_ID = "11111111-1111-4111-8111-111111111111";
const SUPPLIER_ID = "22222222-2222-4222-8222-222222222222";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function renderRfqCard(request) {
  const start = source.indexOf("function rqtCard(r,b){");
  const end = source.indexOf("function dQuotes()", start);
  const context = {
    rqtMine: () => null,
    rqtReqExp: () => null,
    rfqPill: () => "<span>new</span>",
    rqtKv: (rows) => rows.map((row) => row[1]).join(" "),
    fmt: String,
    esc: String,
    rqtFormHtml: (rfq) => `<form class="rqt-f" id="rqf-${rfq.id}">submit offer</form>`,
  };
  assert.notEqual(start, -1, "supplier RFQ card renderer exists");
  assert.notEqual(end, -1, "supplier RFQ card renderer is bounded by the list renderer");
  vm.runInNewContext(source.slice(start, end), context);
  return context.rqtCard(request, "new");
}

function notificationHarness({ requests = [], load, routeAfterLoad } = {}) {
  const calls = [];
  const location = { hash: "#home" };
  const card = {
    focus(options) {
      calls.push(["focus", options]);
    },
    scrollIntoView(options) {
      calls.push(["scroll", options]);
    },
    markup: "",
  };
  const context = {
    user: { id: SUPPLIER_ID, role: "supplier" },
    UUID_RE,
    location,
    RQT_TAB: "wait",
    go(path) {
      calls.push(["go", path]);
      location.hash = `#${path}`;
    },
    async rfqLoad() {
      calls.push(["load"]);
      if (load) await load();
      if (routeAfterLoad) location.hash = routeAfterLoad;
    },
    myRfqs() {
      calls.push(["requests"]);
      return requests;
    },
    rqtBucket() {
      return "new";
    },
    dash(section) {
      calls.push(["dash", section]);
      const request = requests.find(
        (rfq) => String(rfq.id).toLowerCase() === RFQ_ID && rfq.by !== SUPPLIER_ID,
      );
      if (section === "quotations" && request) card.markup = renderRfqCard(request);
    },
    document: {
      getElementById(id) {
        calls.push(["find-card", id]);
        return id === `rqt-${RFQ_ID}` && card.markup.includes(`id="${id}"`) ? card : null;
      },
    },
    toast(message, type) {
      calls.push(["toast", message, type]);
    },
  };
  const start = source.indexOf("var RFQ_NTF_TOK=0;");
  const end = source.indexOf("function ntfFocusSec", start);
  assert.notEqual(start, -1, "RFQ notification navigation exists");
  assert.notEqual(end, -1, "RFQ notification navigation ends before order routing");
  vm.runInNewContext(source.slice(start, end), context);
  return { context, calls, card };
}

test("RFQ notification waits for supplier data and opens the assigned request", async () => {
  const { context, calls, card } = notificationHarness({
    requests: [{
      id: RFQ_ID,
      by: "33333333-3333-4333-8333-333333333333",
      p: "Test Product",
      q: 9,
      l: "Port Sudan",
      d: "2026-12-20",
      c: "2026-12-01",
      s: "Grade A",
    }],
  });

  await context.ntfNav({ k: "rfq_published", c: "quotes", s: "rfq", rfq_id: RFQ_ID });

  assert.deepEqual(calls.map(([name]) => name), [
    "go",
    "load",
    "requests",
    "dash",
    "find-card",
    "focus",
    "scroll",
  ]);
  assert.equal(context.location.hash, "#dash/quotations");
  assert.equal(context.RQT_TAB, "new");
  assert.equal(calls.find(([name]) => name === "find-card")[1], `rqt-${RFQ_ID}`);
  assert.match(card.markup, /Test Product/);
  assert.match(card.markup, /9 وحدة/);
  assert.match(card.markup, /Port Sudan/);
  assert.match(card.markup, /Grade A/);
  assert.match(card.markup, /rqf-11111111-1111-4111-8111-111111111111/);
});

test("RFQ notification does not open a request absent from the supplier list", async () => {
  const { context, calls } = notificationHarness();

  await context.ntfNav({ k: "rfq_published", c: "quotes", s: "rfq", rfq_id: RFQ_ID });

  assert.equal(calls.some(([name]) => name === "dash"), false);
  assert.match(calls.find(([name]) => name === "toast")[1], /غير موجود أو غير موجّه/);
});

test("RFQ notification stops if the user navigates away while data loads", async () => {
  const { context, calls } = notificationHarness({
    requests: [{ id: RFQ_ID, by: "33333333-3333-4333-8333-333333333333" }],
    routeAfterLoad: "#dash/products",
  });

  await context.ntfNav({ k: "rfq_published", c: "quotes", s: "rfq", rfq_id: RFQ_ID });

  assert.equal(calls.some(([name]) => name === "requests"), false);
  assert.equal(calls.some(([name]) => name === "dash"), false);
});

test("RFQ notification reports failed data loads", async () => {
  const { context, calls } = notificationHarness({
    load: async () => {
      throw new Error("offline");
    },
  });

  await context.ntfNav({ k: "rfq_published", c: "quotes", s: "rfq", rfq_id: RFQ_ID });

  assert.match(calls.find(([name]) => name === "toast")[1], /تعذّر تحميل طلبات عروض الأسعار/);
  assert.equal(calls.some(([name]) => name === "dash"), false);
});

test("notification mapping keeps RFQ IDs and quotations bypass only the payout gate", () => {
  const mapStart = source.indexOf("function ntfMap(x){");
  const mapEnd = source.indexOf("function ntfCalc", mapStart);
  const mapContext = {};
  vm.runInNewContext(source.slice(mapStart, mapEnd) + ";this.map=ntfMap;", mapContext);
  assert.equal(mapContext.map({ rfq_id: RFQ_ID }).rfq_id, RFQ_ID);

  const match = source.match(/PAYBLOCK=\[([^\]]+)\]/);
  assert.ok(match, "payout-gated page list exists");
  const blockedPages = vm.runInNewContext(`[${match[1]}]`);
  assert.equal(blockedPages.includes("quotations"), false);
  for (const page of ["add", "edit", "orders", "pricing"]) {
    assert.equal(blockedPages.includes(page), true);
  }
});
