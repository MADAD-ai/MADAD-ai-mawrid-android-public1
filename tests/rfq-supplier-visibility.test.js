"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../www/assets/app.mawrid-account-tabs.js"), "utf8");
const cut = (a, b) => {
  const i = source.indexOf(a);
  assert.notEqual(i, -1, a);
  const j = source.indexOf(b, i);
  assert.notEqual(j, -1, b);
  return source.slice(i, j);
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SUP = "22222222-2222-4222-8222-222222222222";
const BUYER = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const id = (n) => `11111111-1111-4111-8111-11111111111${n}`;
const req = (n, status, requester = BUYER) => ({
  id: id(n), requester_id: requester, title: "RFQ " + n, product_name: "p", quantity: 5,
  location: "x", delivery_date: null, status, created_at: "2026-12-13T00:00:00Z",
});

// Builds the real rfqFetch / rfqFetchTracked / rqtBucket code against a fake PostgREST.
function harness({ requests, recipients, offers = [], failOnce = false, deleted = [] }) {
  let failNext = false;
  const table = (name) => {
    const f = {};
    const q = {
      select() { return q; },
      eq(c, v) { f.eq = [c, v]; return q; },
      in(c, v) { f.in = v; return q; },
      order() { return q; },
      then(res, rej) {
        if (failNext && name === "rfq_requests" && f.in) return rej(new Error("offline"));
        let d = [];
        if (name === "rfq_requests") d = f.eq ? [] : requests.filter((r) => f.in.includes(r.id));
        // fake that ignores the id filter, like a mis-scoped read, to prove the client guard
        if (name === "rfq_requests" && harness.leak) d = requests;
        if (name === "rfq_recipients") d = recipients.filter((r) => r.supplier_id === f.eq[1]);
        if (name === "rfq_offers") d = offers.filter((o) => f.in.includes(o.rfq_id));
        res({ data: d, error: null });
      },
    };
    return q;
  };
  const ctx = {
    user: { id: SUP, role: "supplier" }, rfqs: [], UUID_RE, RFQ_SUPN: {}, RFQ_UID: null, RFQ_AT: 0,
    RFQ_ST: { loaded: false, failed: false, err: null, failAt: 0 }, sbLog() {}, bnSupBadges() {},
    rfqExpired: () => false, rfqToday: () => "2026-12-13",
    MadadDB: {
      ready: true,
      rpc: async (fn) => (fn === "mawrid_deleted_user_ids" ? deleted : []),
      rfqTable: table,
    },
  };
  vm.createContext(ctx);
  vm.runInContext(
    "const DUID_CACHE=new Map;" +
      cut("async function deletedUserIds", "window.MAWRID_DELETED_USERS=") + ";" +
      cut("const rfqNum=", "function rfqReset") + ";" +
      cut("async function rfqFetch(", "function rfqWhy") + ";" +
      cut("const rqtReqSt=", "function rqtGroup") + ";" +
      "const myRfqs=()=>rfqs.filter(r=>r.to.includes(user.id));" +
      "this.fetchTracked=rfqFetchTracked;this.mine=myRfqs;this.bucket=rqtBucket;",
    ctx,
  );
  return { ctx, setFail: (v) => { failNext = v; } };
}

test("assigned requests appear for every status/recipient combination", async () => {
  const { ctx } = harness({
    requests: [req(1, "published"), req(2, "receiving_quotes"), req(3, "receiving_quotes"), req(4, "published")],
    recipients: [
      { rfq_id: id(1), supplier_id: SUP, status: "invited" },
      { rfq_id: id(2), supplier_id: SUP, status: "quoted" },
      { rfq_id: id(3), supplier_id: SUP, status: "invited" },
      { rfq_id: id(4), supplier_id: SUP, status: "quoted" },
    ],
    offers: [
      { id: "o2", rfq_id: id(2), supplier_id: SUP, unit_price: 10, status: "submitted" },
      { id: "o4", rfq_id: id(4), supplier_id: SUP, unit_price: 10, status: "submitted" },
    ],
  });
  await ctx.fetchTracked();
  const mine = ctx.mine();
  assert.deepEqual(mine.map((r) => r.id).sort(), [id(1), id(2), id(3), id(4)]);
  const by = Object.fromEntries(mine.map((r) => [r.id, [r.st, r.vw, ctx.bucket(r)]]));
  assert.deepEqual(by[id(1)], ["published", "invited", "new"]);
  assert.deepEqual(by[id(2)], ["receiving_quotes", "quoted", "wait"]);
  assert.deepEqual(by[id(3)], ["receiving_quotes", "invited", "new"]);
  assert.deepEqual(by[id(4)], ["published", "quoted", "wait"]);
  assert.equal(ctx.RFQ_ST.loaded, true);
});

test("requests not assigned to the supplier never appear", async () => {
  const h = harness({
    requests: [req(1, "published"), req(2, "published", OTHER)],
    recipients: [{ rfq_id: id(1), supplier_id: SUP, status: "invited" },
                 { rfq_id: id(2), supplier_id: OTHER, status: "invited" }],
  });
  harness.leak = true; // even if the server returned an unassigned row, the client must drop it
  try { await h.ctx.fetchTracked(); } finally { harness.leak = false; }
  assert.deepEqual(h.ctx.mine().map((r) => r.id), [id(1)]);
});

test("requests from deleted requesters stay hidden", async () => {
  const { ctx } = harness({
    requests: [req(1, "published"), req(2, "receiving_quotes", OTHER)],
    recipients: [{ rfq_id: id(1), supplier_id: SUP, status: "invited" },
                 { rfq_id: id(2), supplier_id: SUP, status: "quoted" }],
    deleted: [OTHER],
  });
  await ctx.fetchTracked();
  assert.deepEqual(ctx.mine().map((r) => r.id), [id(1)]);
});

test("a failed refresh keeps the last good list and flags it stale", async () => {
  const h = harness({
    requests: [req(1, "published")],
    recipients: [{ rfq_id: id(1), supplier_id: SUP, status: "invited" }],
  });
  await h.ctx.fetchTracked();
  assert.equal(h.ctx.mine().length, 1);
  h.setFail(true);
  await assert.rejects(h.ctx.fetchTracked(), /offline/);
  assert.equal(h.ctx.mine().length, 1, "list must not vanish silently");
  assert.equal(h.ctx.RFQ_ST.failed, true);
});

test("a first-ever failed load shows an empty failed state, not stale data", async () => {
  const h = harness({
    requests: [req(1, "published")],
    recipients: [{ rfq_id: id(1), supplier_id: SUP, status: "invited" }],
  });
  h.setFail(true);
  await assert.rejects(h.ctx.fetchTracked(), /offline/);
  assert.equal(h.ctx.mine().length, 0);
  assert.equal(h.ctx.RFQ_ST.loaded, false);
  assert.equal(h.ctx.RFQ_ST.failed, true);
});

test("bell RFQ notifications (event_key is null in my_notification_inbox) open the request", async () => {
  const calls = [];
  const ctx = {
    user: { id: SUP, role: "supplier" }, UUID_RE, console,
    ntfOpenRfq: async (n) => calls.push(["rfq", n.rfq_id]),
    ntfOpenOrd: async () => calls.push(["order"]),
    go: (p) => calls.push(["go", p]),
  };
  vm.runInNewContext(
    cut("function ntfMap(x){", "function ntfCalc") + cut("async function ntfNav(", "function ntfFocusSec") + ";this.map=ntfMap;this.nav=ntfNav",
    ctx,
  );
  // exactly what the RPC returns for an rfq row: source 'rfq', category 'quotes', target_id = rfq id, event_key null
  const row = { id: "n1", source: "rfq", category: "quotes", title: "طلب عرض سعر جديد", target_type: "rfq", target_id: id(1), event_key: null };
  await ctx.nav(ctx.map(row));
  assert.deepEqual(calls, [["rfq", id(1)]]);
});
