"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createGuard, filterByDeletedIds } = require("../www/assets/deleted-user-filter.js");

const ACTIVE = "11111111-1111-4111-8111-111111111111";
const DELETED = "22222222-2222-4222-8222-222222222222";
const MISSING = "33333333-3333-4333-8333-333333333333";

function harness({ deleted = [DELETED], session = true, fail = false, profiles = [], rpcData = {} } = {}) {
  const calls = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: session ? { user: { id: ACTIVE } } : null } }) },
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (name !== "mawrid_deleted_user_ids") {
        return { data: Object.prototype.hasOwnProperty.call(rpcData, name) ? rpcData[name] : [], error: null };
      }
      if (fail) return { data: null, error: new Error("RPC unavailable") };
      return { data: deleted.filter((id) => args.p_user_ids.includes(id)).map((user_id) => ({ user_id })), error: null };
    },
    from: (table) => ({
      select() { return this; },
      eq() { return this; },
      in() { return this; },
      then(resolve, reject) {
        return Promise.resolve({ data: table === "profiles" ? profiles : [], error: null }).then(resolve, reject);
      },
    }),
  };
  const db = { ready: true };
  createGuard({ logger() {} }).install(db, () => client);
  return { client, calls };
}

test("filters deleted profile rows while keeping active users visible", async () => {
  const { client } = harness({
    profiles: [
      { id: ACTIVE, full_name: "Active buyer", avatar_url: "active.png" },
      { id: DELETED, full_name: "Deleted buyer", avatar_url: "deleted.png" },
    ],
  });
  const { data } = await client.from("profiles").select("id,full_name,avatar_url");
  assert.deepEqual(data.map((row) => row.id), [ACTIVE]);
  assert.equal(data[0].full_name, "Active buyer");
});

test("filters deleted accounts from administration lists and adjusts the visible count", async () => {
  const { client } = harness({
    rpcData: {
      admin_list_users: {
        rows: [
          { id: ACTIVE, name: "Active buyer", status: "active" },
          { id: DELETED, name: "Deleted buyer", status: "deleted" },
        ],
        total: 8,
      },
    },
  });
  const { data } = await client.rpc("admin_list_users");
  assert.deepEqual(data.rows.map((row) => row.id), [ACTIVE]);
  assert.equal(data.total, 7);
});

test("preserves order and invoice values while hiding deleted identities", async () => {
  const { client } = harness({
    deleted: [DELETED],
    rpcData: {
      order_invoice_history: {
        order: { id: "order-1", buyer_id: DELETED, buyer_name: "Deleted buyer", total: 1540, status: "paid" },
        invoice: {
          id: "invoice-1", supplier_id: ACTIVE, supplier_name: "Active supplier",
          supplier_avatar_url: "supplier.png", amount: 1540, status: "settled",
        },
      },
    },
  });
  const { data } = await client.rpc("order_invoice_history");
  assert.equal(data.order.total, 1540);
  assert.equal(data.order.status, "paid");
  assert.equal(data.order.buyer_id, DELETED);
  assert.equal("buyer_name" in data.order, false);
  assert.equal(data.invoice.amount, 1540);
  assert.equal(data.invoice.status, "settled");
  assert.equal("supplier_avatar_url" in data.invoice, true);
  assert.equal(data.invoice.supplier_name, "Active supplier");
});

test("hides deleted conversations, suppliers and offers without hiding active entries", async () => {
  const { client } = harness({
    rpcData: {
      mawrid_display_fixture: {
        conversations: { items: [
          { id: "deleted-chat", counterpart_id: DELETED, counterpart: { id: DELETED, name: "Deleted buyer" } },
          { id: "active-chat", counterpart_id: ACTIVE, counterpart: { id: ACTIVE, name: "Active buyer" } },
        ] },
        suppliers: [
          { id: "deleted-business", owner_id: DELETED, business_name: "Deleted business" },
          { id: "active-business", owner_id: ACTIVE, business_name: "Active business" },
        ],
        offers: [
          { id: "deleted-offer", supplier_id: DELETED, supplier_name: "Deleted supplier" },
          { id: "active-offer", supplier_id: ACTIVE, supplier_name: "Active supplier" },
        ],
      },
    },
  });
  const { data } = await client.rpc("mawrid_display_fixture");
  assert.deepEqual(data.conversations.items.map((row) => row.id), ["active-chat"]);
  assert.deepEqual(data.suppliers.map((row) => row.owner_id), [ACTIVE]);
  assert.deepEqual(data.offers.map((row) => row.supplier_id), [ACTIVE]);
});

test("omits deleted suppliers from RFQ name lookups", async () => {
  const { client } = harness({
    rpcData: {
      rfq_supplier_names: [
        { supplier_id: DELETED, display_name: "Deleted supplier" },
        { supplier_id: ACTIVE, display_name: "Active supplier" },
      ],
    },
  });
  const { data } = await client.rpc("rfq_supplier_names");
  assert.deepEqual(data.map((row) => row.supplier_id), [ACTIVE]);
  assert.equal(data[0].display_name, "Active supplier");
});

test("RFQ supplier choices, selected recipients and counts exclude deleted UUIDs", async () => {
  const rows = [
    { supplier_id: ACTIVE, display_name: "Active supplier" },
    { supplier_id: DELETED, display_name: "Deleted account" },
  ];
  const checked = [];
  const visible = await filterByDeletedIds(rows, "supplier_id", async (ids) => {
    checked.push(...ids);
    return new Set([DELETED]);
  });
  const selectedIds = visible.map((row) => row.supplier_id);
  assert.deepEqual(checked, [ACTIVE, DELETED]);
  assert.deepEqual(visible.map((row) => row.display_name), ["Active supplier"]);
  assert.deepEqual(selectedIds, [ACTIVE]);
  assert.equal(visible.length, 1);
});

test("RFQ supplier choices fail closed when deleted-user verification fails", async () => {
  const rows = [
    { supplier_id: ACTIVE, display_name: "Active supplier" },
    { supplier_id: DELETED, display_name: "Deleted account" },
  ];
  await assert.rejects(
    filterByDeletedIds(rows, "supplier_id", async () => { throw new Error("verification unavailable"); }),
    /verification unavailable/
  );
});

test("RFQ loading and sending are wired to the deleted-user checker", () => {
  const app = fs.readFileSync(path.join(__dirname, "../www/assets/app.mawrid-account-tabs.js"), "utf8");
  const loadStart = app.indexOf("async function rfqSupLoad");
  const loadEnd = app.indexOf("const RQ2_CH", loadStart);
  const sendStart = app.indexOf("async function sendRfq");
  const sendEnd = app.indexOf("const RFQ_CUR", sendStart);
  assert.ok(loadStart >= 0 && loadEnd > loadStart);
  assert.ok(sendStart >= 0 && sendEnd > sendStart);

  const loader = app.slice(loadStart, loadEnd);
  const submitter = app.slice(sendStart, sendEnd);
  assert.match(loader, /filterByDeletedIds\(Array\.isArray\(d\)\?d:\[\],"supplier_id",deletedUserIds\)/);
  assert.match(submitter, /deletedUserIds\(RFQ_SUPS\.map\(s=>s\.supplier_id\),true\)/);
  assert.match(submitter, /if\(deleted\.size\)/);
  assert.match(submitter, /p_supplier_ids:to/);
  assert.match(app, /if\(!Array\.isArray\(data\)\)throw new Error\("Invalid deleted-user RPC response"\)/);
});

test("fails closed on identity fields when verification fails but preserves records", async () => {
  const { client } = harness({
    fail: true,
    rpcData: {
      order_invoice_history: {
        order: { id: "order-1", buyer_id: DELETED, buyer_name: "Deleted buyer", total: 1540, status: "paid" },
        invoice: { id: "invoice-1", supplier_id: ACTIVE, supplier_name: "Active supplier", amount: 1540, status: "settled" },
      },
    },
  });
  const { data } = await client.rpc("order_invoice_history");
  assert.equal(data.order.total, 1540);
  assert.equal(data.order.status, "paid");
  assert.equal("buyer_name" in data.order, false);
  assert.equal("supplier_name" in data.invoice, false);
});

test("does not treat a missing session as a successful active-user check", async () => {
  const { client, calls } = harness({ session: false, profiles: [{ id: ACTIVE, full_name: "Private name" }] });
  const { data } = await client.from("profiles").select("full_name").eq("id", ACTIVE);
  assert.deepEqual(data, []);
  assert.equal(calls.length, 0);
});

test("checks at most 100 UUIDs per RPC call", async () => {
  const ids = Array.from({ length: 205 }, (_, i) =>
    `${String(i + 1).padStart(8, "0")}-1111-4111-8111-111111111111`
  );
  const { client, calls } = harness({
    deleted: [],
    rpcData: { bulk_identity_fixture: ids.map((user_id) => ({ user_id })) },
  });
  await client.rpc("bulk_identity_fixture", { users: ids.map((id) => ({ user_id: id })) });
  const checks = calls.filter((call) => call.name === "mawrid_deleted_user_ids");
  assert.deepEqual(checks.map((call) => call.args.p_user_ids.length), [100, 100, 5]);
});

test("only checks UUIDs and returns no identity information from the filtering RPC", async () => {
  const { client, calls } = harness({
    rpcData: { user_identity_fixture: { user_id: ACTIVE, name: "Active buyer", amount: 4 } },
  });
  await client.rpc("user_identity_fixture", { user_id: ACTIVE, name: "Active buyer", amount: 4 });
  const check = calls.find((call) => call.name === "mawrid_deleted_user_ids");
  assert.deepEqual(Object.keys(check.args), ["p_user_ids"]);
  assert.deepEqual(check.args.p_user_ids, [ACTIVE]);
});

test("preserves historical participant IDs while removing their identifying fields", async () => {
  const { client } = harness({
    rpcData: {
      mawrid_history_fixture: {
        order_id: "order-1", buyer_id: DELETED, buyer_name: "Deleted buyer",
        buyer_avatar_url: "deleted.png", total: 1540, status: "settled",
      },
    },
  });
  const { data } = await client.rpc("mawrid_history_fixture");
  assert.equal(data.buyer_id, DELETED);
  assert.equal(data.total, 1540);
  assert.equal(data.status, "settled");
  assert.equal("buyer_name" in data, false);
  assert.equal("buyer_avatar_url" in data, false);
});

test("migration exposes only the bounded UUID lookup to authenticated sessions", () => {
  const sql = fs.readFileSync(
    path.join(__dirname, "../supabase/migrations/20261212234700_mawrid_deleted_user_ids.sql"),
    "utf8"
  );
  assert.match(sql, /SECURITY DEFINER/i);
  assert.match(sql, /auth\.uid\(\)\s+IS\s+NULL/i);
  assert.match(sql, /cardinality\(p_user_ids\)\s*>\s*100/i);
  assert.match(sql, /One or more user IDs could not be verified/i);
  assert.match(sql, /RETURNS TABLE\(user_id uuid\)/i);
  assert.match(sql, /p\.status\s*=\s*'deleted'/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION .* FROM PUBLIC/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION .* FROM anon/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION .* TO authenticated/i);
  assert.doesNotMatch(sql, /GRANT\s+SELECT\s+ON\s+(?:TABLE\s+)?public\.profiles/i);
});

test("RFQ public supplier catalog includes suppliers without a business in the deleted-user RPC scope", () => {
  const sql = fs.readFileSync(
    path.join(__dirname, "../supabase/migrations/20261213020000_mawrid_deleted_supplier_catalog_without_business_scope.sql"),
    "utf8"
  );
  assert.match(sql, /p\.account_type\s*=\s*'supplier'/i);
  assert.match(sql, /not exists\s*\(\s*select 1 from public\.businesses/i);
  assert.match(sql, /private\.madad_business_publicly_visible/i);
  assert.match(sql, /auth\.uid\(\)/i);
  assert.match(sql, /v_count\s*>\s*100/i);
  assert.match(sql, /where pr\.status\s*=\s*'deleted'/i);
  assert.doesNotMatch(sql, /GRANT\s+SELECT\s+ON\s+(?:TABLE\s+)?public\.profiles/i);
});
