// Waffo merchant client for the site's Worker. Requests are signed the way
// the platform's store script signs them (verified against api.waffo.ai):
//   signature = base64(RSA-SHA256("POST\n" + path + "\n" + timestamp + "\n" + sha256base64(body)))
// sent as x-merchant-id / x-timestamp / x-signature, with an optional
// x-idempotency-key. Credentials are picked by the environment the Worker
// runs in ([env.preview] test keys, [env.production] live keys), never by
// which keys happen to be present.

const API = "https://api.waffo.ai";

/** The merchant credentials for this environment, or null when the owner has not added them yet. */
export function waffoCredentials(env) {
  const live = env.SHIPSITE_ENVIRONMENT === "production";
  const merchantId = live ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID;
  const privateKey = live ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY;
  if (!merchantId || !privateKey) return null;
  return { merchantId, privateKey, mode: live ? "live" : "test" };
}

async function signingKey(privateKeyPem) {
  const pem = privateKeyPem.replace(/\\n/g, "\n").trim();
  const base64 = pem.includes("-----")
    ? pem.split("-----").filter((part) => part && !/^(BEGIN|END) [A-Z ]+KEY$/.test(part.trim()) && part.trim().length > 40).join("").replace(/\s+/g, "")
    : pem.replace(/\s+/g, "");
  const der = hexless(base64);
  return crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

function hexless(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function sign(privateKey, path, timestamp, digest) {
  const payload = new TextEncoder().encode(`POST\n${path}\n${timestamp}\n${digest}`);
  const mac = await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, privateKey, payload);
  return btoa(String.fromCharCode(...new Uint8Array(mac)));
}

/** Signed POST to api.waffo.ai. Returns the parsed answer (`data` already unwrapped for GraphQL). */
export async function waffoPost(env, path, payload, idempotencyKey) {
  const credentials = waffoCredentials(env);
  if (!credentials) throw new Error("payment_keys_missing");
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const digest = await sha256Base64(body);
  const key = await signingKey(credentials.privateKey);
  const headers = {
    "content-type": "application/json",
    "x-merchant-id": credentials.merchantId,
    "x-timestamp": timestamp,
    "x-signature": await sign(key, path, timestamp, digest),
  };
  if (idempotencyKey) headers["x-idempotency-key"] = idempotencyKey;
  const response = await fetch(API + path, { method: "POST", headers, body });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok || (Array.isArray(answer.errors) && answer.errors.length)) {
    throw new Error(`waffo_${response.status}: ${JSON.stringify(answer.errors ?? answer.error ?? "").slice(0, 300)}`);
  }
  return answer.data ?? answer;
}

async function sha256Base64(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

/** Merchant-mode checkout session for a one-time product. */
export async function createCheckoutSession(env, { storeId, productId, currency, successUrl, orderMerchantExternalId, metadata }) {
  const data = await waffoPost(env, "/v1/actions/checkout/create-session", {
    storeId,
    productId,
    currency,
    successUrl,
    orderMerchantExternalId,
    metadata,
  // Waffo idempotency keys allow only letters, numbers, hyphens and
  // underscores (docs.waffo.ai, "Invalid idempotency key format").
  }, `checkout-${orderMerchantExternalId}`);
  const checkoutUrl = data?.checkoutUrl ?? data?.checkoutSession?.checkoutUrl ?? data?.url;
  if (typeof checkoutUrl !== "string" || !/^https:\/\//.test(checkoutUrl)) {
    throw new Error(`waffo_no_checkout_url: ${JSON.stringify(data).slice(0, 200)}`);
  }
  return { checkoutUrl };
}

/** The provider order this site's checkout created, found by our own order reference. */
export async function findProviderOrder(env, { storeId, orderMerchantExternalId }) {
  const data = await waffoPost(env, "/v1/graphql", {
    query: `query Order($storeId: ID!, $ref: String!) {
      onetimeOrders(storeId: $storeId, filter: { orderMerchantExternalId: { eq: $ref } }) {
        id
        status
        amount
        currency
        orderMerchantExternalId
        metadata
      }
    }`,
    variables: { storeId, ref: orderMerchantExternalId },
  }, undefined, true).catch((error) => { throw error; });
  const orders = data?.onetimeOrders ?? data?.orders ?? [];
  return Array.isArray(orders) ? orders.find((order) => order?.orderMerchantExternalId === orderMerchantExternalId) ?? null : null;
}
