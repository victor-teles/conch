import type { BindValue } from "@conch/core";

export interface SeedTable {
  name: string;
  columns: readonly string[];
  rows: BindValue[][];
}

export const MESSY_NOTES = `Facts about the "messy" product database:
- usr holds people. usr.status codes: 1 invited, 2 active, 3 suspended, 4 closed. An active customer is a user with status 2, is_internal = 0 and deleted_at IS NULL.
- acct holds paying organisations ("customers" in billing and revenue questions). acct.status is text: trial, active, churned.
- is_internal = 1 marks our own test users and accounts. Every business metric (customers, orders, revenue, MRR) excludes them, through usr.is_internal for people and acct.is_internal for anything tied to an account.
- deleted_at marks a soft delete. Deleted rows never count.
- tbl_ord_v2 is the source of truth for all orders, old ones included. orders_archive is a frozen export from 2025-07-01; never use it for answers.
- An order counts once it is placed: statuses placed, paid and refunded. void orders are not orders.
- Revenue is the sum of tbl_ord_v2.amount_cents / 100.0 for status 'paid', dated by paid_at (not created_at). Refunded orders are not revenue.
- Average order value is revenue divided by the number of those paid orders.
- acct_tx.kind codes: 1 charge, 2 refund, 3 credit, 4 chargeback. amount_cents is always positive.
- MRR is the sum of subscription.mrr_cents / 100.0 for subscriptions with status 'active' or 'past_due'.
- A paying customer is an account with an active subscription on a plan whose price_monthly > 0.
- invoice.status codes: 0 draft, 1 open, 2 paid, 3 void, 4 uncollectible. An overdue invoice is open with due_at before now.
- support_ticket.status codes: 1 open, 2 pending, 3 solved, 4 closed. "Open tickets" means status 1 or 2.
- Money columns ending in _cents are minor units; payment.amount, sku.list_price, plan.price_monthly and orders_archive.total are major units.`;

const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_START = Date.UTC(2024, 0, 1);
const ORDERS_START = Date.UTC(2025, 0, 1);
const ARCHIVE_CUTOFF = Date.UTC(2025, 6, 1);
const INVOICES_START = Date.UTC(2025, 6, 1);
const USER_COUNT = 300;
const INTERNAL_USERS = 12;
const ACCOUNT_COUNT = 120;
const INTERNAL_ACCOUNTS = 4;

// Park–Miller, seeded, so every build of the eval database is identical.
const createRandom = (seed: number) => {
  let state = seed;
  const next = (): number => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
  const below = (limit: number): number => Math.floor(next() * limit);
  const pick = <T>(items: readonly T[]): T => {
    const item = items[below(items.length)];
    if (item === undefined) {
      throw new Error("cannot pick from an empty list");
    }
    return item;
  };
  return {
    below,
    chance: (percent: number): boolean => below(100) < percent,
    pick,
  };
};

type Random = ReturnType<typeof createRandom>;

const pad = (value: number): string => String(value).padStart(2, "0");

export const stamp = (ms: number): string => {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
};

const between = (random: Random, from: number, to: number): number =>
  from + random.below(Math.max(1, Math.floor((to - from) / 1000))) * 1000;

const FIRST_NAMES = [
  "Ada",
  "Bea",
  "Caio",
  "Dana",
  "Emil",
  "Fumi",
  "Gael",
  "Hana",
  "Ivo",
  "Jun",
  "Kira",
  "Luca",
  "Mira",
  "Nils",
  "Omar",
  "Pia",
  "Rui",
  "Sara",
];
const LAST_NAMES = [
  "Abe",
  "Brandt",
  "Cruz",
  "Diallo",
  "Eriksen",
  "Fonseca",
  "Gupta",
  "Horvat",
  "Ivanova",
  "Jansen",
  "Kim",
  "Laurent",
  "Mendes",
  "Novak",
];
const COUNTRIES = [
  ["US", "United States", "Americas"],
  ["BR", "Brazil", "Americas"],
  ["CA", "Canada", "Americas"],
  ["DE", "Germany", "Europe"],
  ["FR", "France", "Europe"],
  ["GB", "United Kingdom", "Europe"],
  ["PT", "Portugal", "Europe"],
  ["JP", "Japan", "Asia"],
  ["IN", "India", "Asia"],
] as const;
const USER_COUNTRIES = [
  "US",
  "US",
  "US",
  "BR",
  "BR",
  "DE",
  "FR",
  "GB",
  "PT",
  "JP",
  "IN",
  "CA",
];
const COMPANY_WORDS = [
  "Acme",
  "Birch",
  "Cobalt",
  "Delta",
  "Ember",
  "Fjord",
  "Granite",
  "Harbor",
  "Indigo",
  "Juniper",
  "Kestrel",
  "Lumen",
];
const COMPANY_SUFFIXES = [
  "Labs",
  "Logistics",
  "Foods",
  "Health",
  "Studio",
  "Systems",
  "Works",
  "Retail",
  "Energy",
  "Bank",
];

const PLANS = [
  [1, "free", "Free", 0],
  [2, "starter", "Starter", 29],
  [3, "growth", "Growth", 99],
  [4, "enterprise", "Enterprise", 499],
] as const;
const PLAN_WEIGHTS = [1, 1, 2, 2, 2, 3, 3, 3, 4];

const CATEGORIES = [
  [1, "Hardware", null],
  [2, "Software", null],
  [3, "Services", null],
  [4, "Sensors", 1],
  [5, "Gateways", 1],
  [6, "Licenses", 2],
  [7, "Add-ons", 2],
  [8, "Onboarding", 3],
] as const;
const SKU_CATEGORIES = [1, 4, 4, 4, 5, 5, 2, 6, 6, 7, 7, 3, 8];
const SKU_NOUNS = [
  "Sensor",
  "Gateway",
  "Relay",
  "License",
  "Seat Pack",
  "Support Plan",
  "Setup Session",
  "Cable Kit",
  "Dashboard",
  "Probe",
];
const SKU_COUNT = 30;

interface User {
  id: number;
  internal: boolean;
}

interface Account {
  id: number;
  createdAt: number;
  internal: boolean;
  members: number[];
  planId: number;
  status: string;
}

interface Order {
  id: number;
  acctId: number;
  amountCents: number;
  createdAt: number;
  paidAt: number | null;
  status: string;
}

interface Subscription {
  id: number;
  acctId: number;
  mrrCents: number;
  planId: number;
  startedAt: number;
  status: string;
}

const table = (name: string, columns: readonly string[]): SeedTable => ({
  columns,
  name,
  rows: [],
});

const userRow = (random: Random, id: number, now: number): BindValue[] => {
  const internal = id <= INTERNAL_USERS;
  const first = random.pick(FIRST_NAMES);
  const last = random.pick(LAST_NAMES);
  const createdAt = between(random, HISTORY_START, now - DAY_MS);
  const status = internal
    ? 2
    : random.pick([2, 2, 2, 2, 2, 2, 2, 1, 1, 3, 4, 4]);
  const deleted = !internal && random.chance(7);
  const referrerPool = random.chance(50) ? 28 : id - INTERNAL_USERS - 1;
  const referredBy =
    id > 40 && random.chance(35)
      ? INTERNAL_USERS + 1 + random.below(referrerPool)
      : null;
  const domain = internal ? "conch-internal.test" : "example.com";
  return [
    id,
    `${first}.${last}.${id}@${domain}`.toLowerCase(),
    `${first} ${last}`,
    status,
    internal ? 1 : 0,
    random.pick(USER_COUNTRIES),
    referredBy,
    stamp(createdAt),
    random.chance(80) ? stamp(between(random, createdAt, now)) : null,
    deleted ? stamp(between(random, createdAt, now)) : null,
  ];
};

const buildUsers = (random: Random, now: number) => {
  const rows = table("usr", [
    "id",
    "email",
    "full_name",
    "status",
    "is_internal",
    "country_code",
    "referred_by",
    "created_at",
    "last_login_at",
    "deleted_at",
  ]);
  const users: User[] = [];
  for (let id = 1; id <= USER_COUNT; id += 1) {
    rows.rows.push(userRow(random, id, now));
    users.push({ id, internal: id <= INTERNAL_USERS });
  }
  return { rows, users };
};

const pickMembers = (
  random: Random,
  internal: boolean,
  owner: number
): number[] => {
  const members = [owner];
  const extra = random.below(internal ? 3 : 6);
  for (let index = 0; index < extra; index += 1) {
    const candidate = internal
      ? 1 + random.below(INTERNAL_USERS)
      : INTERNAL_USERS + 1 + random.below(USER_COUNT - INTERNAL_USERS);
    if (!members.includes(candidate)) {
      members.push(candidate);
    }
  }
  return members;
};

const buildAccounts = (random: Random, now: number) => {
  const acct = table("acct", [
    "id",
    "name",
    "status",
    "plan_id",
    "owner_usr_id",
    "is_internal",
    "created_at",
    "deleted_at",
  ]);
  const members = table("acct_members", [
    "acct_id",
    "usr_id",
    "role",
    "joined_at",
  ]);
  const accounts: Account[] = [];
  for (let id = 1; id <= ACCOUNT_COUNT; id += 1) {
    const internal = id <= INTERNAL_ACCOUNTS;
    const owner = internal
      ? id
      : INTERNAL_USERS + 1 + random.below(USER_COUNT - INTERNAL_USERS);
    const createdAt = between(random, Date.UTC(2024, 2, 1), now - 15 * DAY_MS);
    const status = internal
      ? "active"
      : random.pick([
          "trial",
          "active",
          "active",
          "active",
          "active",
          "churned",
        ]);
    const planId = internal ? 3 : random.pick(PLAN_WEIGHTS);
    const name = internal
      ? `Conch Internal ${id}`
      : `${random.pick(COMPANY_WORDS)} ${random.pick(COMPANY_SUFFIXES)} ${id}`;
    const deleted = !internal && random.chance(5);
    acct.rows.push([
      id,
      name,
      status,
      planId,
      owner,
      internal ? 1 : 0,
      stamp(createdAt),
      deleted ? stamp(between(random, createdAt, now)) : null,
    ]);
    const accountMembers = pickMembers(random, internal, owner);
    for (const [index, usrId] of accountMembers.entries()) {
      members.rows.push([
        id,
        usrId,
        index === 0 ? "owner" : random.pick(["admin", "member", "member"]),
        stamp(createdAt + index * DAY_MS),
      ]);
    }
    accounts.push({
      createdAt,
      id,
      internal,
      members: accountMembers,
      planId,
      status,
    });
  }
  return { accounts, acct, members };
};

const planPrice = (planId: number): number =>
  PLANS.find(([id]) => id === planId)?.[3] ?? 0;

const subscriptionStatus = (random: Random, account: Account): string => {
  if (account.status === "churned") {
    return "canceled";
  }
  if (account.status === "trial") {
    return "trialing";
  }
  return random.chance(12) ? "past_due" : "active";
};

const buildSubscriptions = (
  random: Random,
  accounts: readonly Account[],
  now: number
) => {
  const rows = table("subscription", [
    "id",
    "acct_id",
    "plan_id",
    "status",
    "mrr_cents",
    "started_at",
    "canceled_at",
  ]);
  const subscriptions: Subscription[] = [];
  for (const account of accounts) {
    const status = subscriptionStatus(random, account);
    const billed = status === "active" || status === "past_due";
    const mrrCents = billed ? planPrice(account.planId) * 100 : 0;
    const id = subscriptions.length + 1;
    rows.rows.push([
      id,
      account.id,
      account.planId,
      status,
      mrrCents,
      stamp(account.createdAt),
      status === "canceled"
        ? stamp(between(random, account.createdAt, now))
        : null,
    ]);
    subscriptions.push({
      acctId: account.id,
      id,
      mrrCents,
      planId: account.planId,
      startedAt: account.createdAt,
      status,
    });
  }
  return { rows, subscriptions };
};

const buildCatalog = (random: Random) => {
  const category = table("sku_category", ["id", "name", "parent_id"]);
  category.rows.push(
    ...CATEGORIES.map(([id, name, parent]) => [id, name, parent])
  );
  const sku = table("sku", [
    "id",
    "sku_code",
    "title",
    "category_id",
    "list_price",
    "is_active",
    "created_at",
  ]);
  const prices: number[] = [];
  for (let id = 1; id <= SKU_COUNT; id += 1) {
    const price = 15 + random.below(480) + id / 100;
    prices.push(price);
    sku.rows.push([
      id,
      `SKU-${1000 + id}`,
      `${random.pick(SKU_NOUNS)} ${String.fromCodePoint(64 + (id % 26) + 1)}${id}`,
      random.pick(SKU_CATEGORIES),
      price,
      random.chance(85) ? 1 : 0,
      stamp(HISTORY_START + id * 3 * DAY_MS),
    ]);
  }
  return { category, prices, sku };
};

const orderStatus = (random: Random): string =>
  random.pick([
    ...Array.from({ length: 80 }, () => "paid"),
    ...Array.from({ length: 8 }, () => "placed"),
    ...Array.from({ length: 6 }, () => "refunded"),
    ...Array.from({ length: 6 }, () => "void"),
  ]);

const buildOrders = (
  random: Random,
  accounts: readonly Account[],
  prices: readonly number[],
  now: number
) => {
  const orders = table("tbl_ord_v2", [
    "id",
    "acct_id",
    "usr_id",
    "status",
    "amount_cents",
    "currency",
    "created_at",
    "paid_at",
    "deleted_at",
  ]);
  const lines = table("ord_line", [
    "id",
    "ord_id",
    "sku_id",
    "qty",
    "unit_price_cents",
  ]);
  const placed: Order[] = [];
  const deleted = new Set<number>();
  for (let day = ORDERS_START; day < now; day += DAY_MS) {
    const growth = Math.floor(
      ((day - ORDERS_START) / (now - ORDERS_START)) * 3
    );
    const count = 2 + growth + random.below(3);
    for (let index = 0; index < count; index += 1) {
      const createdAt = day + random.below(DAY_MS / 1000) * 1000;
      if (createdAt > now) {
        continue;
      }
      const account = random.pick(accounts);
      const id = placed.length + 1;
      let amountCents = 0;
      for (let line = random.below(3); line >= 0; line -= 1) {
        const skuId = 1 + random.below(SKU_COUNT);
        const unitCents = Math.round((prices[skuId - 1] ?? 0) * 100);
        const qty = 1 + random.below(4);
        amountCents += unitCents * qty;
        lines.rows.push([lines.rows.length + 1, id, skuId, qty, unitCents]);
      }
      let status = orderStatus(random);
      let paidAt: number | null = null;
      if (status === "paid" || status === "refunded") {
        paidAt = createdAt + random.below((9 * DAY_MS) / 1000) * 1000;
        if (paidAt > now) {
          status = "placed";
          paidAt = null;
        }
      }
      const deletedAt = random.chance(4) ? createdAt + DAY_MS : null;
      const softDeleted = deletedAt !== null && deletedAt <= now;
      if (softDeleted) {
        deleted.add(id);
      }
      orders.rows.push([
        id,
        account.id,
        random.pick(account.members),
        status,
        amountCents,
        "USD",
        stamp(createdAt),
        paidAt === null ? null : stamp(paidAt),
        softDeleted ? stamp(deletedAt) : null,
      ]);
      placed.push({
        acctId: account.id,
        amountCents,
        createdAt,
        id,
        paidAt,
        status,
      });
    }
  }
  return { deleted, lines, orders, placed };
};

const buildArchive = (random: Random, orders: readonly Order[]): SeedTable => {
  const archive = table("orders_archive", [
    "order_id",
    "customer_id",
    "status",
    "total",
    "order_date",
    "exported_at",
  ]);
  for (const order of orders) {
    if (order.createdAt >= ARCHIVE_CUTOFF) {
      continue;
    }
    const stale = order.status === "paid" && random.chance(10);
    const drift = random.chance(5) ? 1.1 : 1;
    archive.rows.push([
      order.id,
      order.acctId,
      stale ? "placed" : order.status,
      Math.round(order.amountCents * drift) / 100,
      stamp(order.createdAt),
      stamp(ARCHIVE_CUTOFF + 3 * 60 * 60 * 1000),
    ]);
  }
  return archive;
};

const buildLedger = (
  random: Random,
  orders: readonly Order[],
  deleted: ReadonlySet<number>,
  now: number
): SeedTable => {
  const ledger = table("acct_tx", [
    "id",
    "acct_id",
    "ord_id",
    "kind",
    "amount_cents",
    "created_at",
    "posted_at",
  ]);
  const push = (
    acctId: number,
    ordId: number | null,
    kind: number,
    amountCents: number,
    at: number
  ) => {
    const posted = at + random.below((2 * DAY_MS) / 1000) * 1000;
    ledger.rows.push([
      ledger.rows.length + 1,
      acctId,
      ordId,
      kind,
      amountCents,
      stamp(at),
      posted <= now ? stamp(posted) : null,
    ]);
  };
  for (const order of orders) {
    if (order.paidAt === null || deleted.has(order.id)) {
      continue;
    }
    push(order.acctId, order.id, 1, order.amountCents, order.paidAt);
    const refundAt = order.paidAt + (1 + random.below(14)) * DAY_MS;
    if (order.status === "refunded" && refundAt <= now) {
      push(order.acctId, order.id, 2, order.amountCents, refundAt);
    } else if (order.status === "paid" && random.chance(1)) {
      push(order.acctId, order.id, 4, order.amountCents, refundAt);
    }
  }
  for (let index = 0; index < 40; index += 1) {
    const order = random.pick(orders);
    push(
      order.acctId,
      null,
      3,
      500 * (1 + random.below(10)),
      between(random, ORDERS_START, now)
    );
  }
  return ledger;
};

const monthStarts = (from: number, now: number): number[] => {
  const start = new Date(from);
  const months: number[] = [];
  for (
    let month = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1);
    month <= now;
    month = Date.UTC(
      new Date(month).getUTCFullYear(),
      new Date(month).getUTCMonth() + 1,
      1
    )
  ) {
    months.push(month);
  }
  return months;
};

const invoiceOutcome = (
  random: Random,
  issuedAt: number,
  dueAt: number,
  now: number
) => {
  const roll = random.below(100);
  if (roll < 3) {
    return { paidAt: null, status: 3 };
  }
  if (roll < 5) {
    return { paidAt: null, status: dueAt < now ? 4 : 1 };
  }
  const paidAt = issuedAt + random.below((40 * DAY_MS) / 1000) * 1000;
  return paidAt <= now && roll < 98
    ? { paidAt, status: 2 }
    : { paidAt: null, status: 1 };
};

const buildBilling = (
  random: Random,
  subscriptions: readonly Subscription[],
  now: number
) => {
  const invoice = table("invoice", [
    "id",
    "acct_id",
    "subscription_id",
    "number",
    "status",
    "total_cents",
    "issued_at",
    "due_at",
    "paid_at",
  ]);
  const invoiceLine = table("invoice_line", [
    "id",
    "invoice_id",
    "description",
    "amount_cents",
  ]);
  const payment = table("payment", [
    "id",
    "invoice_id",
    "amount",
    "method",
    "status",
    "created_at",
  ]);
  const addPayment = (
    invoiceId: number,
    amount: number,
    status: string,
    at: number
  ) =>
    payment.rows.push([
      payment.rows.length + 1,
      invoiceId,
      amount,
      random.pick(["card", "card", "ach", "wire"]),
      status,
      stamp(at),
    ]);
  for (const subscription of subscriptions) {
    if (subscription.mrrCents === 0) {
      continue;
    }
    const terms = subscription.planId === 4 ? 30 : 14;
    const billingDay =
      Math.min(28, new Date(subscription.startedAt).getUTCDate()) - 1;
    for (const monthStart of monthStarts(
      Math.max(subscription.startedAt, INVOICES_START - DAY_MS),
      now
    )) {
      const issuedAt = monthStart + billingDay * DAY_MS;
      if (issuedAt > now) {
        continue;
      }
      const id = invoice.rows.length + 1;
      const dueAt = issuedAt + terms * DAY_MS;
      const { paidAt, status } = invoiceOutcome(random, issuedAt, dueAt, now);
      invoice.rows.push([
        id,
        subscription.acctId,
        subscription.id,
        `INV-${String(id).padStart(5, "0")}`,
        status,
        subscription.mrrCents,
        stamp(issuedAt + 9 * 60 * 60 * 1000),
        stamp(dueAt),
        paidAt === null ? null : stamp(paidAt),
      ]);
      invoiceLine.rows.push([
        invoiceLine.rows.length + 1,
        id,
        `Plan ${subscription.planId}, ${stamp(issuedAt).slice(0, 7)}`,
        subscription.mrrCents,
      ]);
      if (paidAt !== null) {
        if (random.chance(10)) {
          addPayment(
            id,
            subscription.mrrCents / 100,
            "failed",
            paidAt - DAY_MS
          );
        }
        addPayment(id, subscription.mrrCents / 100, "succeeded", paidAt);
      } else if (status === 1 && random.chance(30)) {
        addPayment(
          id,
          subscription.mrrCents / 100,
          "pending",
          Math.min(now, issuedAt + DAY_MS)
        );
      }
    }
    if (subscription.status === "active" && random.chance(10)) {
      const id = invoice.rows.length + 1;
      invoice.rows.push([
        id,
        subscription.acctId,
        subscription.id,
        `INV-${String(id).padStart(5, "0")}`,
        0,
        subscription.mrrCents,
        null,
        null,
        null,
      ]);
    }
  }
  return { invoice, invoiceLine, payment };
};

const ticketStatus = (
  random: Random,
  createdAt: number,
  now: number
): number => {
  const recent = now - createdAt < 30 * DAY_MS;
  return recent
    ? random.pick([1, 1, 2, 2, 3])
    : random.pick([1, 2, 3, 3, 3, 4, 4, 4, 4]);
};

const buildSupport = (
  random: Random,
  accounts: readonly Account[],
  now: number
) => {
  const ticket = table("support_ticket", [
    "id",
    "acct_id",
    "usr_id",
    "subject",
    "status",
    "priority",
    "created_at",
    "solved_at",
  ]);
  const comment = table("ticket_comment", [
    "id",
    "ticket_id",
    "usr_id",
    "body",
    "created_at",
  ]);
  for (let id = 1; id <= 420; id += 1) {
    const account = random.pick(accounts);
    const usrId = random.pick(account.members);
    const createdAt = between(random, ORDERS_START, now);
    const status = ticketStatus(random, createdAt, now);
    const solvedAt =
      status >= 3
        ? Math.min(now, createdAt + random.below((10 * DAY_MS) / 1000) * 1000)
        : null;
    ticket.rows.push([
      id,
      account.id,
      usrId,
      random.pick([
        "Cannot log in",
        "Invoice question",
        "Gateway offline",
        "Add seats",
        "Export fails",
        "Billing address",
      ]),
      status,
      random.pick(["low", "normal", "normal", "normal", "high", "urgent"]),
      stamp(createdAt),
      solvedAt === null ? null : stamp(solvedAt),
    ]);
    for (let index = random.below(3); index >= 0; index -= 1) {
      comment.rows.push([
        comment.rows.length + 1,
        id,
        usrId,
        "Thanks, looking into it.",
        stamp(Math.min(now, createdAt + index * DAY_MS)),
      ]);
    }
  }
  return { comment, ticket };
};

const buildCoupons = (random: Random, orders: readonly Order[]) => {
  const coupon = table("coupon", ["id", "code", "percent_off", "expires_at"]);
  coupon.rows.push(
    [1, "WELCOME10", 10, "2026-12-31 23:59:59"],
    [2, "SPRING25", 25, "2026-04-30 23:59:59"],
    [3, "PARTNER15", 15, null],
    [4, "BLACKFRIDAY", 30, "2025-11-30 23:59:59"],
    [5, "LOYALTY5", 5, null],
    [6, "LEGACY20", 20, "2025-01-31 23:59:59"]
  );
  const redemption = table("coupon_redemption", [
    "id",
    "coupon_id",
    "ord_id",
    "redeemed_at",
  ]);
  for (let id = 1; id <= 60; id += 1) {
    const order = random.pick(orders);
    redemption.rows.push([
      id,
      1 + random.below(6),
      order.id,
      stamp(order.createdAt),
    ]);
  }
  return { coupon, redemption };
};

type FillerType = "INTEGER" | "TEXT" | "REAL";

interface FillerColumn {
  name: string;
  type: FillerType;
  value: (random: Random, index: number) => BindValue;
}

interface FillerTable {
  name: string;
  rows: number;
  columns: readonly FillerColumn[];
}

const id: FillerColumn = {
  name: "id",
  type: "INTEGER",
  value: (_, index) => index + 1,
};
const int = (name: string, max: number): FillerColumn => ({
  name,
  type: "INTEGER",
  value: (random) => random.below(max),
});
const text = (name: string, values: readonly string[]): FillerColumn => ({
  name,
  type: "TEXT",
  value: (random) => random.pick(values),
});
const listed = (name: string, values: readonly string[]): FillerColumn => ({
  name,
  type: "TEXT",
  value: (_, index) => values[index % values.length] ?? "",
});
const usrRef = (name = "usr_id"): FillerColumn => ({
  name,
  type: "INTEGER",
  value: (random) => 1 + random.below(USER_COUNT),
});
const acctRef = (name = "acct_id"): FillerColumn => ({
  name,
  type: "INTEGER",
  value: (random) => 1 + random.below(ACCOUNT_COUNT),
});
const time = (name: string): FillerColumn => ({
  name,
  type: "TEXT",
  value: (random) =>
    stamp(between(random, ORDERS_START, Date.UTC(2026, 5, 29))),
});
const real = (name: string, max: number): FillerColumn => ({
  name,
  type: "REAL",
  value: (random) => random.below(max * 100) / 100,
});

const FILLER_TABLES: readonly FillerTable[] = [
  {
    columns: [
      id,
      text("flag_key", [
        "new_editor",
        "fast_export",
        "beta_ai",
        "sso",
        "audit_v2",
      ]),
      int("rollout_pct", 101),
      time("created_at"),
    ],
    name: "feature_flag",
    rows: 5,
  },
  {
    columns: [acctRef(), int("feature_flag_id", 5), int("enabled", 2)],
    name: "acct_feature_flag",
    rows: 60,
  },
  {
    columns: [
      id,
      usrRef(),
      text("user_agent", ["Mac", "Windows", "iOS", "Android"]),
      time("started_at"),
      time("ended_at"),
    ],
    name: "session_log",
    rows: 80,
  },
  {
    columns: [
      id,
      usrRef(),
      text("event_name", ["login", "export", "invite_sent", "report_viewed"]),
      time("occurred_at"),
    ],
    name: "event_log",
    rows: 120,
  },
  {
    columns: [
      id,
      usrRef("actor_usr_id"),
      text("action", ["update", "create", "remove"]),
      text("entity", ["acct", "usr", "sku"]),
      time("created_at"),
    ],
    name: "audit_trail",
    rows: 60,
  },
  {
    columns: [
      id,
      acctRef(),
      text("label", ["ci", "zapier", "backend"]),
      time("created_at"),
      time("last_used_at"),
    ],
    name: "api_token",
    rows: 30,
  },
  {
    columns: [
      id,
      acctRef(),
      text("url", [
        "https://hooks.example.com/a",
        "https://hooks.example.com/b",
      ]),
      int("active", 2),
    ],
    name: "webhook_endpoint",
    rows: 25,
  },
  {
    columns: [
      id,
      int("webhook_endpoint_id", 25),
      int("http_status", 600),
      int("attempt", 4),
      time("sent_at"),
    ],
    name: "webhook_delivery",
    rows: 90,
  },
  {
    columns: [
      id,
      text("code", ["LIS", "SFO", "FRA", "NRT"]),
      text("city", ["Lisbon", "San Francisco", "Frankfurt", "Tokyo"]),
    ],
    name: "warehouse",
    rows: 4,
  },
  {
    columns: [
      int("warehouse_id", 4),
      int("sku_id", SKU_COUNT),
      int("on_hand", 500),
      time("counted_at"),
    ],
    name: "inventory_lvl",
    rows: 60,
  },
  {
    columns: [
      id,
      int("ord_id", 1500),
      text("carrier", ["UPS", "DHL", "FedEx"]),
      text("state", ["label", "in_transit", "delivered"]),
      time("shipped_at"),
    ],
    name: "shipment",
    rows: 80,
  },
  {
    columns: [
      id,
      acctRef(),
      text("line1", ["1 Main St", "22 Rua Augusta", "5 Hauptstrasse"]),
      text("country_code", ["US", "PT", "DE"]),
      text("kind", ["billing", "shipping"]),
    ],
    name: "addr",
    rows: 70,
  },
  {
    columns: [
      id,
      text("base", ["USD"]),
      text("quote", ["EUR", "BRL", "GBP", "JPY"]),
      real("rate", 200),
      time("as_of"),
    ],
    name: "currency_rate",
    rows: 40,
  },
  {
    columns: [
      id,
      usrRef(),
      text("template", ["welcome", "invoice", "reset_password"]),
      text("state", ["queued", "sent", "bounced"]),
      time("created_at"),
    ],
    name: "email_outbox",
    rows: 90,
  },
  {
    columns: [
      usrRef(),
      text("channel", ["email", "push", "sms"]),
      int("enabled", 2),
    ],
    name: "notification_pref",
    rows: 80,
  },
  {
    columns: [
      id,
      acctRef(),
      text("email", ["new.hire@example.com", "ops@example.com"]),
      text("state", ["sent", "accepted", "expired"]),
      time("sent_at"),
    ],
    name: "team_invite",
    rows: 40,
  },
  {
    columns: [
      id,
      usrRef(),
      int("score", 11),
      text("comment", ["", "Great", "Too slow", "Love it"]),
      time("answered_at"),
    ],
    name: "nps_response",
    rows: 70,
  },
  {
    columns: [
      id,
      usrRef(),
      text("experiment", ["pricing_page_v3", "onboarding_v2"]),
      text("variant", ["control", "treatment"]),
      time("assigned_at"),
    ],
    name: "exp_assignment",
    rows: 80,
  },
  {
    columns: [
      listed("k", [
        "maintenance_mode",
        "max_seats",
        "support_email",
        "trial_days",
      ]),
      listed("v", ["0", "50", "help@example.com", "14"]),
    ],
    name: "cfg_kv",
    rows: 4,
  },
  {
    columns: [
      id,
      listed("name", [
        "0001_init",
        "0002_orders_v2",
        "0003_acct_tx",
        "0004_soft_delete",
      ]),
      time("applied_at"),
    ],
    name: "schema_migrations",
    rows: 4,
  },
  {
    columns: [
      text("legacy_id", ["L-001", "L-002", "L-003"]),
      text("payload", ["{}", '{"x":1}']),
      int("processed", 2),
    ],
    name: "tmp_import_2023",
    rows: 30,
  },
];

const fillerDdl = (filler: FillerTable): string => {
  const columns = filler.columns.map((column) =>
    column.name === "id"
      ? "id INTEGER PRIMARY KEY"
      : `${column.name} ${column.type}`
  );
  return `CREATE TABLE ${filler.name} (${columns.join(", ")})`;
};

const fillerRows = (random: Random, filler: FillerTable): SeedTable => {
  const rows = table(
    filler.name,
    filler.columns.map((column) => column.name)
  );
  for (let index = 0; index < filler.rows; index += 1) {
    rows.rows.push(filler.columns.map((column) => column.value(random, index)));
  }
  return rows;
};

export const MESSY_SCHEMA: readonly string[] = [
  "CREATE TABLE country_ref (code TEXT PRIMARY KEY, name TEXT NOT NULL, region TEXT NOT NULL)",
  `CREATE TABLE usr (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    status INTEGER NOT NULL,
    is_internal INTEGER NOT NULL DEFAULT 0,
    country_code TEXT REFERENCES country_ref (code),
    referred_by INTEGER REFERENCES usr (id),
    created_at TEXT NOT NULL,
    last_login_at TEXT,
    deleted_at TEXT
  )`,
  "CREATE TABLE plan (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, price_monthly REAL NOT NULL)",
  `CREATE TABLE acct (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    status TEXT NOT NULL,
    plan_id INTEGER REFERENCES plan (id),
    owner_usr_id INTEGER NOT NULL REFERENCES usr (id),
    is_internal INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    deleted_at TEXT
  )`,
  `CREATE TABLE acct_members (
    acct_id INTEGER NOT NULL REFERENCES acct (id),
    usr_id INTEGER NOT NULL REFERENCES usr (id),
    role TEXT NOT NULL,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (acct_id, usr_id)
  )`,
  `CREATE TABLE subscription (
    id INTEGER PRIMARY KEY,
    acct_id INTEGER NOT NULL REFERENCES acct (id),
    plan_id INTEGER NOT NULL REFERENCES plan (id),
    status TEXT NOT NULL,
    mrr_cents INTEGER NOT NULL,
    started_at TEXT NOT NULL,
    canceled_at TEXT
  )`,
  "CREATE TABLE sku_category (id INTEGER PRIMARY KEY, name TEXT NOT NULL, parent_id INTEGER REFERENCES sku_category (id))",
  `CREATE TABLE sku (
    id INTEGER PRIMARY KEY,
    sku_code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    category_id INTEGER NOT NULL REFERENCES sku_category (id),
    list_price REAL NOT NULL,
    is_active INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE tbl_ord_v2 (
    id INTEGER PRIMARY KEY,
    acct_id INTEGER NOT NULL REFERENCES acct (id),
    usr_id INTEGER NOT NULL REFERENCES usr (id),
    status TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL,
    created_at TEXT NOT NULL,
    paid_at TEXT,
    deleted_at TEXT
  )`,
  `CREATE TABLE ord_line (
    id INTEGER PRIMARY KEY,
    ord_id INTEGER NOT NULL REFERENCES tbl_ord_v2 (id),
    sku_id INTEGER NOT NULL REFERENCES sku (id),
    qty INTEGER NOT NULL,
    unit_price_cents INTEGER NOT NULL
  )`,
  `CREATE TABLE orders_archive (
    order_id INTEGER PRIMARY KEY,
    customer_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    total REAL NOT NULL,
    order_date TEXT NOT NULL,
    exported_at TEXT NOT NULL
  )`,
  `CREATE TABLE acct_tx (
    id INTEGER PRIMARY KEY,
    acct_id INTEGER NOT NULL REFERENCES acct (id),
    ord_id INTEGER REFERENCES tbl_ord_v2 (id),
    kind INTEGER NOT NULL,
    amount_cents INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    posted_at TEXT
  )`,
  `CREATE TABLE invoice (
    id INTEGER PRIMARY KEY,
    acct_id INTEGER NOT NULL REFERENCES acct (id),
    subscription_id INTEGER REFERENCES subscription (id),
    number TEXT NOT NULL UNIQUE,
    status INTEGER NOT NULL,
    total_cents INTEGER NOT NULL,
    issued_at TEXT,
    due_at TEXT,
    paid_at TEXT
  )`,
  `CREATE TABLE invoice_line (
    id INTEGER PRIMARY KEY,
    invoice_id INTEGER NOT NULL REFERENCES invoice (id),
    description TEXT NOT NULL,
    amount_cents INTEGER NOT NULL
  )`,
  `CREATE TABLE payment (
    id INTEGER PRIMARY KEY,
    invoice_id INTEGER NOT NULL REFERENCES invoice (id),
    amount REAL NOT NULL,
    method TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE support_ticket (
    id INTEGER PRIMARY KEY,
    acct_id INTEGER NOT NULL REFERENCES acct (id),
    usr_id INTEGER NOT NULL REFERENCES usr (id),
    subject TEXT NOT NULL,
    status INTEGER NOT NULL,
    priority TEXT NOT NULL,
    created_at TEXT NOT NULL,
    solved_at TEXT
  )`,
  `CREATE TABLE ticket_comment (
    id INTEGER PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES support_ticket (id),
    usr_id INTEGER NOT NULL REFERENCES usr (id),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  "CREATE TABLE coupon (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, percent_off INTEGER NOT NULL, expires_at TEXT)",
  `CREATE TABLE coupon_redemption (
    id INTEGER PRIMARY KEY,
    coupon_id INTEGER NOT NULL REFERENCES coupon (id),
    ord_id INTEGER NOT NULL REFERENCES tbl_ord_v2 (id),
    redeemed_at TEXT NOT NULL
  )`,
  ...FILLER_TABLES.map(fillerDdl),
  "CREATE INDEX tbl_ord_v2_created_at ON tbl_ord_v2 (created_at)",
  "CREATE INDEX tbl_ord_v2_paid_at ON tbl_ord_v2 (paid_at)",
  "CREATE INDEX ord_line_ord_id ON ord_line (ord_id)",
];

export const buildMessyData = (now: Date): SeedTable[] => {
  const end = now.getTime();
  const random = createRandom(20_260_630);
  const countries = table("country_ref", ["code", "name", "region"]);
  countries.rows.push(
    ...COUNTRIES.map(([code, name, region]) => [code, name, region])
  );
  const plans = table("plan", ["id", "code", "name", "price_monthly"]);
  plans.rows.push(
    ...PLANS.map(([planId, code, name, price]) => [planId, code, name, price])
  );
  const { rows: usr } = buildUsers(random, end);
  const { accounts, acct, members } = buildAccounts(random, end);
  const { rows: subscription, subscriptions } = buildSubscriptions(
    random,
    accounts,
    end
  );
  const { category, prices, sku } = buildCatalog(random);
  const { deleted, lines, orders, placed } = buildOrders(
    random,
    accounts,
    prices,
    end
  );
  const billing = buildBilling(random, subscriptions, end);
  const support = buildSupport(random, accounts, end);
  const coupons = buildCoupons(random, placed);
  return [
    countries,
    usr,
    plans,
    acct,
    members,
    subscription,
    category,
    sku,
    orders,
    lines,
    buildArchive(random, placed),
    buildLedger(random, placed, deleted, end),
    billing.invoice,
    billing.invoiceLine,
    billing.payment,
    support.ticket,
    support.comment,
    coupons.coupon,
    coupons.redemption,
    ...FILLER_TABLES.map((filler) => fillerRows(random, filler)),
  ];
};
