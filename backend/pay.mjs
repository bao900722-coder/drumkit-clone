// The site's one-time "Studio export" unlock on Waffo, plus the account
// read paths the header's AccountArea expects. Selling rules this module
// follows: the Worker picks its keys by the environment it runs in
// ([env.preview] test keys, [env.production] live keys), never by which
// keys happen to be present; an entitlement is granted only for a provider
// order this project's own checkout created, retrieved server-side with the
// merchant key, with the project metadata, tier, amount and currency all
// matching the site's own order record; the grant is atomic and idempotent
// (UNIQUE on project/provider/order), so duplicate callbacks and retries
// cannot double-grant. Pending, canceled or mismatched orders grant nothing.
import { waffoCredentials, createCheckoutSession, findProviderOrder } from "./waffo.mjs";

const TIERS = {
  studio: { tier: "studio", priceUsd: 9, currency: "USD", period: "onetime", productVar: "WAFFO_PRODUCT_STUDIO" },
};

const BUYER_COOKIE = "dkc_buyer";
const BUYER_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function jsonReply(value, status = 200, headers = undefined) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function publicSalesAllowed(env) {
  return env.PUBLIC_SALES_ALLOWED !== "0";
}

// The buyer's identity is an opaque httpOnly cookie; only its project-salted
// hash reaches the database. No account is needed to buy or to keep the unlock.
async function buyer(request, env) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${BUYER_COOKIE}=([A-Za-z0-9_-]{8,64})`));
  if (match) return { hash: await sha256Hex(`${match[1]}:${env.SHIPSITE_PROJECT_ID ?? ""}`), setCookie: null };
  const value = crypto.randomUUID().replaceAll("-", "");
  return {
    hash: await sha256Hex(`${value}:${env.SHIPSITE_PROJECT_ID ?? ""}`),
    setCookie: `${BUYER_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${BUYER_COOKIE_MAX_AGE}`,
  };
}

function tierCatalog(env) {
  const credentials = waffoCredentials(env);
  const tiers = {};
  for (const tier of Object.values(TIERS)) {
    const productId = typeof env[tier.productVar] === "string" ? env[tier.productVar] : "";
    tiers[tier.tier] = {
      productId,
      priceUsd: tier.priceUsd,
      period: tier.period,
      currency: tier.currency,
      available: Boolean(credentials && productId && publicSalesAllowed(env)),
    };
  }
  return { credentials, tiers };
}

async function hasEntitlement(env, project, buyerHashValue) {
  if (!env.DB || !buyerHashValue) return false;
  const row = await env.DB
    .prepare(`SELECT 1 FROM pay_entitlements WHERE project_id = ? AND buyer_hash = ? LIMIT 1`)
    .bind(project, buyerHashValue)
    .first();
  return Boolean(row);
}

function pricingRedirect(origin, reason, plan) {
  const search = new URLSearchParams({ checkout: reason });
  if (plan) search.set("plan", plan);
  return Response.redirect(`${origin}/pricing/?${search.toString()}`, 303);
}

function metadataOf(order) {
  if (order == null) return {};
  const raw = typeof order.metadata === "string" ? order.metadata : JSON.stringify(order.metadata ?? {});
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

const PAID_PATTERN = /paid|complete|settle|succeed|success|capture/;
const DEAD_PATTERN = /cancel|expire|fail|abandon|void/;

// Verify the provider order against the site's own record, then grant once.
// Returns the checkout return state: completed | canceled | pending | error.
async function settleOrder(env, order) {
  if (!order || order.status === "paid") return "completed";
  const { credentials } = tierStatus(env);
  if (!credentials) return "pending";
  const now = new Date().toISOString();
  const providerOrder = await findProviderOrder(env, {
    storeId: env.WAFFO_STORE_ID,
    orderMerchantExternalId: order.id,
  });
  if (!providerOrder) return order.status === "canceled" ? "canceled" : "pending";
  const status = String(providerOrder.status ?? "").toLowerCase();
  if (DEAD_PATTERN.test(status)) {
    await env.DB.prepare(`UPDATE pay_orders SET status = 'canceled', provider_order_id = ?, updated_at = ? WHERE id = ? AND project_id = ?`)
      .bind(String(providerOrder.id ?? ""), now, order.id, order.project_id)
      .run();
    return "canceled";
  }
  if (!PAID_PATTERN.test(status)) return "pending";
  // Every binding must match before a grant: project, tier, amount, currency.
  const meta = metadataOf(providerOrder);
  if (meta.shipsite_project_id !== order.project_id || meta.shipsite_tier_id !== order.tier) return "error";
  const amount = Number(providerOrder.amount ?? providerOrder.amountUsd ?? 0);
  const currency = String(providerOrder.currency ?? "").toUpperCase();
  if (currency !== String(order.currency).toUpperCase() || !(amount + 1e-9 >= order.amount_usd)) return "error";
  const providerOrderId = String(providerOrder.id ?? order.id);
  const grant = await env.DB
    .prepare(
      `INSERT INTO pay_entitlements (project_id, buyer_hash, tier, provider, provider_order_id, amount_usd, granted_at)
       SELECT ?, ?, ?, 'waffo', ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM pay_entitlements WHERE project_id = ? AND provider = 'waffo' AND provider_order_id = ?)`
    )
    .bind(order.project_id, order.buyer_hash, order.tier, providerOrderId, amount, now, order.project_id, providerOrderId)
    .run();
  await env.DB.prepare(`UPDATE pay_orders SET status = 'paid', provider_order_id = ?, updated_at = ? WHERE id = ? AND project_id = ?`)
    .bind(providerOrderId, now, order.id, order.project_id)
    .run();
  return grant.meta.changes || order.status === "paid" ? "completed" : "completed";
}

export async function handlePay(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const project = env.SHIPSITE_PROJECT_ID ?? "";

  // The page's hydration check and the pricing card both read this.
  if (path === "/api/pay/status" && (method === "GET" || method === "HEAD")) {
    const buyerId = await buyer(request, env);
    const { credentials, tiers } = tierCatalog(env);
    const entitled = credentials ? await hasEntitlement(env, project, buyerId.hash) : false;
    const headers = { "Cache-Control": "no-store" };
    if (buyerId.setCookie) headers["Set-Cookie"] = buyerId.setCookie;
    return jsonReply(
      {
        keysBound: Boolean(credentials),
        mode: credentials ? credentials.mode : "setup",
        ready: Object.values(tiers).some((tier) => tier.available),
        project,
        publicSales: publicSalesAllowed(env),
        tiers,
        entitled,
      },
      200,
      headers
    );
  }

  // The site's plan read: what this buyer has paid for (Shipsite contract).
  if (path === "/api/pay/plan" && (method === "GET" || method === "HEAD")) {
    const buyerId = await buyer(request, env);
    const { credentials, tiers } = tierCatalog(env);
    const paid = credentials ? await hasEntitlement(env, project, buyerId.hash) : false;
    const headers = { "Cache-Control": "no-store" };
    if (buyerId.setCookie) headers["Set-Cookie"] = buyerId.setCookie;
    return jsonReply(
      {
        project,
        paid,
        mode: credentials ? credentials.mode : "setup",
        tiers: Object.keys(tiers).map((tier) => ({ id: tier, paid: paid && tier === "studio" })),
      },
      200,
      headers
    );
  }

  if (path === "/api/pay/checkout" && method === "GET") {
    const planId = url.searchParams.get("plan") ?? "";
    const tier = TIERS[planId];
    if (!tier || !publicSalesAllowed(env)) return pricingRedirect(url.origin, "unavailable", planId || undefined);
    const { credentials, tiers } = tierCatalog(env);
    if (!credentials || !env.DB || !tiers[planId].available) return pricingRedirect(url.origin, "unavailable", planId);
    const buyerId = await buyer(request, env);
    const ref = `ord_${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;
    const now = new Date().toISOString();
    await env.DB
      .prepare(
        `INSERT INTO pay_orders (id, project_id, store_id, tier, period, amount_usd, currency, status, provider, buyer_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'waffo', ?, ?, ?)`
      )
      .bind(ref, project, String(env.WAFFO_STORE_ID ?? ""), tier.tier, tier.period, tier.priceUsd, tier.currency, buyerId.hash, now, now)
      .run();
    let checkoutUrl;
    try {
      const session = await createCheckoutSession(env, {
        storeId: env.WAFFO_STORE_ID,
        productId: tiers[planId].productId,
        currency: tier.currency,
        successUrl: `${url.origin}/api/pay/return?ref=${encodeURIComponent(ref)}`,
        orderMerchantExternalId: ref,
        metadata: { shipsite_project_id: project, shipsite_tier_id: tier.tier },
      });
      checkoutUrl = session.checkoutUrl;
    } catch (error) {
      console.warn(`pay-checkout-error: ${error?.message ?? error}`);
      return pricingRedirect(url.origin, "error", planId);
    }
    return new Response(null, {
      status: 303,
      headers: { Location: checkoutUrl, "Cache-Control": "no-store", ...(buyerId.setCookie ? { "Set-Cookie": buyerId.setCookie } : {}) },
    });
  }

  if (path === "/api/pay/return" && method === "GET") {
    const ref = (url.searchParams.get("ref") ?? "").slice(0, 48);
    const order = ref && env.DB
      ? await env.DB.prepare(`SELECT * FROM pay_orders WHERE id = ? AND project_id = ?`).bind(ref, project).first()
      : null;
    if (!order) return pricingRedirect(url.origin, "unknown");
    let state = "error";
    try {
      state = await settleOrder(env, order);
    } catch (error) {
      console.warn(`pay-return-error: ${error?.message ?? error}`);
    }
    return pricingRedirect(url.origin, state, order.tier);
  }

  // Retrieval-verified webhook: the event only names an order; the grant is
  // decided by reading the provider order with the merchant key. Unrelated
  // notifications are acknowledged without side effects.
  if (path === "/api/pay/webhook" && method === "POST") {
    const event = await request.json().catch(() => null);
    if (!env.DB) return jsonReply({ received: true });
    const ref = String(
      event?.data?.orderMerchantExternalId ?? event?.data?.order?.orderMerchantExternalId ?? event?.data?.merchantReference ?? ""
    ).slice(0, 48);
    if (!ref || !TIERS[String(event?.data?.tier ?? event?.data?.plan ?? "")] ) {
      const order = ref ? await env.DB.prepare(`SELECT * FROM pay_orders WHERE id = ? AND project_id = ?`).bind(ref, project).first() : null;
      if (order) {
        try {
          await settleOrder(env, order);
        } catch (error) {
          console.warn(`pay-webhook-error: ${error?.message ?? error}`);
        }
      }
    }
    return jsonReply({ received: true });
  }

  // Account reads (AccountArea contract). Google sign-in is wired to turn on
  // by itself once GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are on the Worker;
  // until then the header shows its own "coming soon" state.
  if (path === "/api/auth/config" && method === "GET") {
    return jsonReply({ sign_in_ready: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), providers: ["google"] });
  }
  if (path === "/api/auth/me" && method === "GET") {
    return jsonReply({ signedIn: false }, 401);
  }
  if (path === "/api/auth/logout" && method === "POST") {
    if (request.headers.get("x-requested-with")) return jsonReply({ ok: true });
    return Response.redirect(`${url.origin}/`, 303);
  }

  return null;
}

// A thrown payment call never becomes a raw error dump: checkout and return
// send the visitor back to the pricing page with an honest state; the JSON
// reads answer 503 payments_unavailable.
export function payFallback(request, error) {
  const url = new URL(request.url);
  const path = url.pathname;
  console.warn(`pay-error: ${error?.message ?? error}`);
  if (path === "/api/pay/checkout" || path === "/api/pay/return") {
    return pricingRedirect(url.origin, "error");
  }
  return jsonReply({ error: "payments_unavailable" }, 503);
}
