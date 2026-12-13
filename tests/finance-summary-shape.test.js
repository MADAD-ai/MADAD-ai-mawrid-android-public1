"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const guard = require("../www/assets/deleted-user-filter.js");
const mwf = fs.readFileSync(path.join(__dirname, "../www/assets/mwf-js.237bd6af33.js"), "utf8");

// Exact shape returned by public.mawrid_finance_summary_v1() in production.
const LIVE = {
  buyer: { held: 0, frozen: 0, refunded: 0, paid_total: 0, refund_pending: 0 },
  currency: "SDG",
  supplier: { held: 1016915.4, frozen: 0, paid_out: 1309905.78, available: 0 },
  generated_at: "2026-12-13T08:20:11.118825+00:00",
};

function loadFinanceHelpers() {
  const ctx = { H: (x) => x };
  const code = mwf.slice(mwf.indexOf("function norm("), mwf.indexOf("var DEF={")) +
    mwf.slice(mwf.indexOf("var DEF={"), mwf.indexOf("var SRC="));
  vm.runInNewContext(code + ";this.rs=readSummary;this.normalizeKey=norm", ctx);
  return ctx;
}

function readSummary(raw, role) {
  return loadFinanceHelpers().rs(raw, role);
}

test("norm normalizes finance keys consistently", () => {
  const normalizeKey = loadFinanceHelpers().normalizeKey;
  assert.equal(normalizeKey("paid_out"), "paidout");
  assert.equal(normalizeKey("Available-Balance"), "availablebalance");
  assert.equal(normalizeKey("TOTAL Paid"), "totalpaid");
  assert.equal(normalizeKey("مستحقات المورد"), "");
});

// Fake supabase client whose rpc() resolves like supabase-js, then install the real guard on it.
function guardedClient(payload) {
  const client = {
    from: () => ({}),
    rpc: (fn) => Promise.resolve({ data: fn === "mawrid_deleted_user_ids" ? [] : payload, error: null }),
  };
  guard.install({}, () => client);
  return client;
}

test("readSummary accepts the real supplier and buyer response", () => {
  const s = readSummary(LIVE, "supplier");
  assert.equal(s.bad, undefined);
  assert.equal(s.m.held[0].a, 1016915.4);
  assert.equal(s.m.paid[0].a, 1309905.78);
  assert.equal(s.m.avail[0].a, 0);
  const b = readSummary(LIVE, "buyer");
  assert.equal(b.bad, undefined);
});

test("readSummary rejects unusable responses instead of showing zeros", () => {
  assert.equal(readSummary({ currency: "SDG", generated_at: "x" }, "supplier").bad, true);
  assert.equal(readSummary({ error: "boom" }, "supplier").bad, true);
  assert.equal(readSummary([], "supplier").bad, true);
  assert.equal(readSummary({ supplier: { note: "n/a" }, currency: "SDG" }, "supplier").bad, true);
});

test("deleted-user guard keeps the finance summary balance groups intact", async () => {
  const client = guardedClient(JSON.parse(JSON.stringify(LIVE)));
  const { data } = await client.rpc("mawrid_finance_summary_v1");
  assert.deepEqual(data, LIVE);
  assert.equal(readSummary(data, "supplier").bad, undefined);
});

test("deleted-user guard still strips person records from other RPCs", async () => {
  const client = guardedClient({ supplier: { held: 1 }, currency: "SDG" });
  const { data } = await client.rpc("some_other_rpc");
  assert.equal("supplier" in data, false, "unchanged behaviour for non-aggregate RPCs");
});
