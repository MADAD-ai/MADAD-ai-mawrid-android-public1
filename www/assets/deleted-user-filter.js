(function (root, factory) {
  "use strict";

  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MawridDeletedUsers = api;

  if (typeof MadadDB !== "undefined" && MadadDB && root) {
    api.install(MadadDB, function () {
      return typeof supa === "undefined" ? null : supa;
    });
  }
})(typeof globalThis === "undefined" ? this : globalThis, function () {
  "use strict";

  const RPC_NAME = "mawrid_deleted_user_ids";
  // Aggregate-only RPCs of the caller: no identities inside. Their "buyer"/"supplier" keys are
  // balance groups, not person records, so the sanitizer must not strip them.
  const AGGREGATE_RPCS = new Set(["mawrid_finance_summary_v1"]);
  const BATCH_SIZE = 100;
  const ACTIVE_TTL = 10_000;
  const DELETED_TTL = 30 * 60_000;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const ID_ROLES = new Set([
    "account", "actor", "author", "buyer", "business_owner", "counterpart",
    "creator", "customer", "from_user", "member", "offerer", "owner",
    "profile", "recipient", "receiver", "requester", "reviewer", "sender",
    "seller", "supplier", "target", "to_user", "user", "vendor",
  ]);
  const ID_ROLE_ALIASES = new Map([
    ["counterpart_user", "counterpart"], ["other_party", "counterpart"],
    ["buyer_user", "buyer"], ["supplier_user", "supplier"],
    ["sender_user", "sender"], ["recipient_user", "recipient"],
    ["supplier_owner", "supplier"], ["actor_user", "actor"],
    ["other_user", "counterpart"], ["owner_profile", "owner"],
    ["buyer_profile", "buyer"], ["supplier_profile", "supplier"],
  ]);
  const PERSON_KEYS = new Set([
    "buyer", "buyers", "counterpart", "members", "owner", "owners",
    "participants", "profile", "profiles", "recipient", "recipients",
    "sender", "senders", "supplier", "suppliers", "user", "users", "vendor",
    "vendors",
  ]);
  const PREFIXED_IDENTITY = /^(buyer|customer|supplier|vendor|owner|seller|sender|recipient|counterpart|other_party|user|profile|author|actor|creator|member|requester|reviewer|offerer|from_user|to_user|receiver|target|account)_(?:full_)?(?:name|contact_name|business_name|business|company_name|display_name|username|email|phone|phone_number|avatar|avatar_url|photo|photo_url|image|image_url|profile_image|profile_photo|profile_picture|logo|logo_url|business_logo|business_logo_url)$/;
  const GENERIC_IDENTITY = new Set([
    "avatar", "avatar_url", "business_name", "company_name", "display_name",
    "email", "full_name", "logo_url", "name", "phone", "photo", "photo_url",
    "profile_image", "profile_photo", "username",
  ]);
  const UUID_MAP_FUNCTION = /^rfq_supplier_names$/i;

  function snake(value) {
    return String(value).replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  }

  function roleForIdKey(key) {
    const name = snake(key);
    if (name === "created_by" || name === "updated_by" || name === "submitted_by") return "actor";
    if (!name.endsWith("_id")) return null;
    const role = name.slice(0, -3);
    return ID_ROLE_ALIASES.get(role) || (ID_ROLES.has(role) ? role : null);
  }

  function sourceIsUserList(scope) {
    const fn = String(scope.fn || "").toLowerCase();
    return /(?:^|_)list_users$/.test(fn) || fn === "admin_list_admins" ||
      fn === "admin_list_suppliers";
  }

  function isPersonEntity(value, parentKey, scope) {
    const parent = snake(parentKey || "");
    if (scope.table === "profiles") return true;
    if (sourceIsUserList(scope) && (parent === "rows" || UUID.test(String(value && value.id || "")))) return true;
    if ((parent === "suppliers" || parent === "vendors") &&
        UUID.test(String(value && (value.owner_id || value.supplier_id) || "")) &&
        !UUID.test(String(value && value.id || ""))) return false;
    if (PERSON_KEYS.has(parent)) return true;
    return Boolean(
      value &&
      UUID.test(String(value.id || "")) &&
      ("account_type" in value || "email" in value || "phone" in value || "avatar_url" in value)
    );
  }

  function userIdForEntity(value, parentKey, scope) {
    if (!isPersonEntity(value, parentKey, scope)) return null;
    if (UUID.test(String(value.id || ""))) return String(value.id).toLowerCase();
    return scope.table === "profiles" && scope.ids && scope.ids.size === 1
      ? Array.from(scope.ids)[0]
      : null;
  }

  function collectIds(value, scope, parentKey, out) {
    if (Array.isArray(value)) {
      for (const item of value) collectIds(item, scope, parentKey, out);
      return;
    }
    if (!value || typeof value !== "object") return;

    const personId = userIdForEntity(value, parentKey, scope);
    if (personId) out.add(personId);
    if (scope.ids) scope.ids.forEach((id) => out.add(id));

    for (const [key, child] of Object.entries(value)) {
      const role = roleForIdKey(key);
      if (role && UUID.test(String(child || ""))) out.add(String(child).toLowerCase());
      if (UUID_MAP_FUNCTION.test(String(scope.fn || "")) && UUID.test(key)) out.add(key.toLowerCase());
      collectIds(child, scope, key, out);
    }
  }

  function defaultLogger(error) {
    if (typeof console !== "undefined" && typeof console.warn === "function") {
      const code = error && error.code ? String(error.code) : "unavailable";
      console.warn("[MAWRID/privacy] Deleted-user verification unavailable; identity fields are hidden.", code);
    }
  }

  function createGuard(options) {
    const config = options || {};
    const cache = new Map();
    const activeTtl = Number.isFinite(config.activeTtl) ? config.activeTtl : ACTIVE_TTL;
    const deletedTtl = Number.isFinite(config.deletedTtl) ? config.deletedTtl : DELETED_TTL;
    const log = typeof config.logger === "function" ? config.logger : defaultLogger;
    let warnedUntil = 0;

    function warn(error) {
      const now = Date.now();
      if (now < warnedUntil) return;
      warnedUntil = now + 30_000;
      log(error);
    }

    async function checkBatch(client, ids) {
      const unknown = new Map(ids.map((id) => [id, "unknown"]));
      try {
        if (!client || !client.auth || typeof client.auth.getSession !== "function") {
          throw new Error("Authenticated session unavailable");
        }
        const sessionResult = await client.auth.getSession();
        const session = sessionResult && sessionResult.data && sessionResult.data.session;
        if (!session || !session.user || !session.user.id) throw new Error("Authenticated session unavailable");
        if (typeof config.check !== "function") throw new Error("Deleted-user RPC unavailable");

        const result = await config.check(ids.slice());
        if (!result || result.error) throw (result && result.error) || new Error("Invalid deleted-user RPC response");
        if (!Array.isArray(result.data)) throw new Error("Invalid deleted-user RPC response");

        const deleted = new Set();
        for (const row of result.data) {
          const value = typeof row === "string" ? row : row && (row.user_id || row.id);
          if (UUID.test(String(value || ""))) deleted.add(String(value).toLowerCase());
        }

        const checkedAt = Date.now();
        for (const id of ids) {
          const state = deleted.has(id) ? "deleted" : "active";
          cache.set(id, {
            state,
            expires: checkedAt + (state === "deleted" ? deletedTtl : activeTtl),
          });
          unknown.set(id, state);
        }
      } catch (error) {
        warn(error);
      }
      return unknown;
    }

    async function statusesFor(ids) {
      const now = Date.now();
      const states = new Map();
      const missing = [];
      for (const raw of ids) {
        const id = String(raw).toLowerCase();
        const cached = cache.get(id);
        if (cached && cached.expires > now) states.set(id, cached.state);
        else {
          cache.delete(id);
          missing.push(id);
        }
      }

      for (let offset = 0; offset < missing.length; offset += BATCH_SIZE) {
        const batch = missing.slice(offset, offset + BATCH_SIZE);
        const result = await checkBatch(config.getClient && config.getClient(), batch);
        for (const [id, state] of result) states.set(id, state);
      }
      return states;
    }

    function arrayEntryShouldHide(value, key, scope, blockedRoles, personId, personState, statuses) {
      const parent = snake(key || "");
      const fn = String(scope.fn || "").toLowerCase();
      const table = String(scope.table || "").toLowerCase();
      const businessEntity = (parent === "suppliers" || parent === "vendors") &&
        UUID.test(String(value && (value.owner_id || value.supplier_id) || "")) &&
        !UUID.test(String(value && value.id || ""));
      const profile = table === "profiles" || sourceIsUserList(scope) ||
        (PERSON_KEYS.has(parent) && !businessEntity);
      const conversation = (
        "counterpart_id" in (value || {}) ||
        "counterpart" in (value || {}) ||
        "last_message" in (value || {}) ||
        "counterpartId" in (value || {}) ||
        "lastMessage" in (value || {})
      ) && (parent === "items" || parent === "" || parent === "conversations");
      const functionList = /list_(?:suppliers|rfq_suppliers|factories|admins)/.test(fn) &&
        (parent === "rows" || parent === "");
      const supplierNameList = UUID_MAP_FUNCTION.test(fn);
      const offerList = parent === "offers" || table === "rfq_offers";
      const recipientList = parent === "recipients" || table === "rfq_recipients";
      const messageList = parent === "messages" || /messages?/.test(table);
      const notificationList = parent === "notifications" || /notifications?/.test(table);
      const businessList = table === "businesses" || parent === "businesses" ||
        ((parent === "suppliers" || parent === "vendors") &&
          UUID.test(String(value && (value.owner_id || value.supplier_id) || "")));
      const isListEntry = profile || conversation || functionList || offerList || recipientList ||
        supplierNameList || messageList || notificationList || businessList;

      if (!isListEntry) return false;
      if (personState && personState !== "active") return true;
      if (blockedRoles.length) return true;
      if (profile && !personId) return true;
      if (conversation) {
        const counterpart = value.counterpart && typeof value.counterpart === "object" ? value.counterpart : {};
        const counterpartId = value.counterpart_id || value.other_party_id || counterpart.id;
        if (!UUID.test(String(counterpartId || ""))) return true;
        const state = statuses.get(String(counterpartId).toLowerCase());
        if (state !== "active") return true;
      }
      if (businessList && !rolesHaveOwner(value)) return true;
      if (functionList && !roleForValue(value, ["supplier", "seller", "owner", "user"])) return true;
      if (supplierNameList && !roleForValue(value, ["supplier", "seller", "owner", "user"])) return true;
      if (offerList && !roleForValue(value, ["supplier", "seller", "offerer"])) return true;
      if (recipientList && !roleForValue(value, ["recipient", "receiver", "supplier", "user"])) return true;
      if (messageList && !roleForValue(value, ["sender", "user", "author"])) return true;
      return false;
    }

    function roleForValue(value, candidates) {
      for (const [key, id] of Object.entries(value || {})) {
        const role = roleForIdKey(key);
        if (role && candidates.includes(role) && UUID.test(String(id || ""))) return String(id).toLowerCase();
      }
      return null;
    }

    function rolesHaveOwner(value) {
      return Boolean(roleForValue(value, ["owner", "business_owner", "supplier", "user"]));
    }

    function linkedIdentityRoles(value) {
      const roles = new Map();
      for (const [key, child] of Object.entries(value || {})) {
        const role = roleForIdKey(key);
        if (!role) continue;
        if (UUID.test(String(child || ""))) roles.set(role, String(child).toLowerCase());
        else roles.set(role, null);
      }
      return roles;
    }

    function roleIsBlocked(role, roles, statuses) {
      if (!roles.has(role)) return false;
      const id = roles.get(role);
      return !id || statuses.get(id) !== "active";
    }

    function removeIdentityField(key, parentIsPerson, personState, roles, statuses, scope, value) {
      const normalized = snake(key);
      const prefixMatch = normalized.match(PREFIXED_IDENTITY);
      if (prefixMatch) return roleIsBlocked(prefixMatch[1], roles, statuses);

      if (!GENERIC_IDENTITY.has(normalized)) return false;
      if (parentIsPerson) return personState !== "active";
      if (["name", "full_name", "display_name", "username"].includes(normalized) &&
          Object.keys(value || {}).some((field) => snake(field).endsWith("_id") &&
            field !== "id" && !roleForIdKey(field))) return false;

      for (const role of roles.keys()) {
        if (roleIsBlocked(role, roles, statuses)) return true;
      }

      if (["name", "full_name", "display_name", "username"].includes(normalized)) {
        return Array.from(roles.keys()).some((role) => roleIsBlocked(role, roles, statuses));
      }
      if (normalized === "business_name" || normalized === "company_name" || normalized === "logo_url") {
        const hasOwner = roles.has("owner") || roles.has("business_owner") || roles.has("supplier");
        if (!hasOwner) return String(scope.table || "").toLowerCase() === "businesses";
      }
      return false;
    }

    function sanitizeNode(value, scope, parentKey, statuses, asArrayEntry) {
      if (Array.isArray(value)) {
        const out = [];
        for (const item of value) {
          const clean = sanitizeNode(item, scope, parentKey, statuses, true);
          if (clean !== null && clean !== undefined) out.push(clean);
        }
        return out;
      }
      if (!value || typeof value !== "object") return value;

      const personId = userIdForEntity(value, parentKey, scope);
      const personState = personId ? statuses.get(personId) : null;
      if (personId && personState !== "active") return null;
      if (isPersonEntity(value, parentKey, scope) && !personId) return null;
      if (isPersonEntity(value, parentKey, scope) && String(value.status || "").toLowerCase() === "deleted") return null;

      const roles = linkedIdentityRoles(value);
      const blockedRoles = Array.from(roles.keys()).filter((role) => roleIsBlocked(role, roles, statuses));
      if (asArrayEntry && arrayEntryShouldHide(value, parentKey, scope, blockedRoles, personId, personState, statuses)) return null;

      const out = {};
      for (const [key, child] of Object.entries(value)) {
        if (removeIdentityField(key, isPersonEntity(value, parentKey, scope), personState, roles, statuses, scope, value)) continue;

        if (UUID_MAP_FUNCTION.test(String(scope.fn || "")) && UUID.test(key)) {
          if (statuses.get(key.toLowerCase()) !== "active") continue;
        }

        const nestedPersonKey = PERSON_KEYS.has(snake(key));
        if (nestedPersonKey && child && typeof child === "object" && !Array.isArray(child)) {
          const nestedId = userIdForEntity(child, key, scope);
          const matchingRole = snake(key).replace(/s$/, "");
          const parentId = roles.get(matchingRole);
          if (parentId && statuses.get(parentId) !== "active") continue;
          if (!nestedId && !parentId) continue;
        }

        const clean = sanitizeNode(child, scope, key, statuses, Array.isArray(child));
        if (clean !== null && clean !== undefined) out[key] = clean;
      }
      return out;
    }

    async function sanitize(value, scope) {
      const context = scope || {};
      const ids = new Set();
      collectIds(value, context, "", ids);
      const statuses = await statusesFor(Array.from(ids));
      return sanitizeNode(value, context, "", statuses, false);
    }

    function wrapBuilder(builder, scope, client) {
      if (!builder || typeof builder !== "object") return builder;
      let proxy;
      proxy = new Proxy(builder, {
        get(target, property) {
          const value = Reflect.get(target, property, target);
          if (property === "then" && typeof value === "function") {
            return function (resolve, reject) {
              return Promise.resolve(value.call(target)).then(async (result) => {
                if (!result || result.error) return result;
                const data = await sanitize(result.data, scope);
                const safe = Object.assign({}, result, { data });
                if (data && result.data && Array.isArray(data.rows) && Array.isArray(result.data.rows) &&
                    Number.isFinite(Number(data.total)) && data.rows.length < result.data.rows.length) {
                  data.total = Math.max(0, Number(data.total) - result.data.rows.length + data.rows.length);
                }
                return safe;
              }).then(resolve, reject);
            };
          }
          if (typeof value !== "function") return value;
          return function () {
            if (scope.table === "profiles" && scope.ids === undefined) scope.ids = new Set();
            if (scope.table === "profiles" && property === "eq" && arguments[0] === "id" &&
                UUID.test(String(arguments[1] || ""))) scope.ids.add(String(arguments[1]).toLowerCase());
            if (scope.table === "profiles" && property === "in" && arguments[0] === "id" &&
                Array.isArray(arguments[1])) {
              arguments[1].forEach((id) => {
                if (UUID.test(String(id || ""))) scope.ids.add(String(id).toLowerCase());
              });
            }
            const result = value.apply(target, arguments);
            return result === target ? proxy : wrapBuilder(result, scope, client);
          };
        },
      });
      return proxy;
    }

    function install(db, getClient) {
      if (!db || typeof getClient !== "function") return false;
      const client = getClient();
      if (!client || typeof client.from !== "function" || typeof client.rpc !== "function") return false;

      const rawFrom = client.from.bind(client);
      const rawRpc = client.rpc.bind(client);
      const check = async function (ids) {
        return rawRpc(RPC_NAME, { p_user_ids: ids });
      };
      config.check = check;
      config.getClient = getClient;

      client.from = function (table) {
        return wrapBuilder(rawFrom.apply(client, arguments), { table: String(table || "") }, client);
      };
      client.rpc = function (fn) {
        const args = Array.prototype.slice.call(arguments, 1);
        const builder = rawRpc.apply(client, arguments);
        if (String(fn) === RPC_NAME || AGGREGATE_RPCS.has(String(fn))) return builder;
        return wrapBuilder(builder, { fn: String(fn || "") }, client);
      };
      return true;
    }

    return { sanitize, install };
  }

  function install(db, getClient) {
    return createGuard().install(db, getClient);
  }

  async function filterByDeletedIds(rows, idField, check) {
    if (!Array.isArray(rows)) throw new TypeError("Expected an array of records");
    if (typeof idField !== "string" || !idField) throw new TypeError("Expected an identity field");
    if (typeof check !== "function") throw new TypeError("Expected a deleted-user checker");

    const ids = Array.from(new Set(rows
      .map((row) => row && String(row[idField] || "").toLowerCase())
      .filter((id) => UUID.test(id))));
    if (!ids.length) return [];

    const deleted = await check(ids);
    if (!(deleted instanceof Set)) throw new Error("Invalid deleted-user check result");
    const deletedIds = new Set(Array.from(deleted, (id) => String(id).toLowerCase()));

    return rows.filter((row) => {
      if (!row) return false;
      const id = String(row[idField] || "").toLowerCase();
      return UUID.test(id) && !deletedIds.has(id);
    });
  }

  return { createGuard, install, filterByDeletedIds };
});
