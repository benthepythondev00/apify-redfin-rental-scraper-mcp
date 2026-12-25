#!/usr/bin/env node
/**
 * Zero-dependency MIT-licensed MCP stdio server for:
 * Redfin Rental Scraper + Rent Change Monitor on Apify.
 *
 * Actor URL: https://apify.com/benthepythondev/redfin-rental-scraper
 * Hosted MCP: https://mcp.apify.com/?actors=benthepythondev/redfin-rental-scraper
 * Endpoint: POST https://api.apify.com/v2/acts/benthepythondev~redfin-rental-scraper/run-sync-get-dataset-items
 */

import readline from "node:readline";
import { fileURLToPath } from "node:url";

export const SERVER_NAME = "apify-redfin-rental-scraper-mcp";
export const SERVER_VERSION = "1.1.0";
export const PROTOCOL_VERSION = "2025-06-18";
export const ACTOR_SLUG = "benthepythondev~redfin-rental-scraper";
export const ACTOR_URL = "https://apify.com/benthepythondev/redfin-rental-scraper";
export const HOSTED_MCP_URL = "https://mcp.apify.com/?actors=benthepythondev/redfin-rental-scraper";
export const APIFY_SYNC_URL = `https://api.apify.com/v2/acts/${ACTOR_SLUG}/run-sync-get-dataset-items`;

export const MAX_LISTINGS = 500;
export const MAX_LISTING_URLS = 50;
export const PROPERTY_TYPES = ["apartments", "houses", "condos", "townhomes"];
export const PETS_ALLOWED = ["any", "dogs", "cats", "both"];
export const FIRST_RUN_MODES = ["emitAll", "seedOnly"];

const TOOL_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

const SHARED_SEARCH_PROPERTIES = {
  location: {
    type: "string",
    default: "San Francisco, CA",
    description: "US city and state, 5-digit ZIP code, or Redfin search link (e.g. 'San Francisco, CA' or '94109').",
  },
  propertyType: {
    type: "string",
    enum: PROPERTY_TYPES,
    default: "apartments",
    description: "Redfin rental property category: apartments, houses, condos, or townhomes.",
  },
  minPrice: { type: "integer", minimum: 0, maximum: 1000000, description: "Minimum monthly rent in USD." },
  maxPrice: { type: "integer", minimum: 0, maximum: 1000000, description: "Maximum monthly rent in USD." },
  minBeds: { type: "integer", minimum: 0, maximum: 20, description: "Minimum number of bedrooms." },
  maxBeds: { type: "integer", minimum: 0, maximum: 20, description: "Maximum number of bedrooms." },
  minBaths: { type: "integer", minimum: 0, maximum: 20, description: "Minimum number of bathrooms." },
  petsAllowed: {
    type: "string",
    enum: PETS_ALLOWED,
    default: "any",
    description: "Pet policy filter: any, dogs, cats, or both.",
  },
  maxListings: {
    type: "integer",
    minimum: 1,
    maximum: MAX_LISTINGS,
    default: 20,
    description: "Maximum number of listings to save per run (1 to 500, default 20).",
  },
  includePhotos: { type: "boolean", default: true, description: "Include Redfin CDN photo URLs in output (default true)." },
  includeAmenities: {
    type: "boolean",
    default: true,
    description: "Include unit/community amenities, floor plans, and 0-100 value_score (default true).",
  },
  maxTotalChargeUsd: {
    type: "number",
    minimum: 0.01,
    maximum: 100,
    description: "Optional Apify run spend cap in USD passed as query parameter maxTotalChargeUsd.",
  },
};

export const TOOLS = [
  {
    name: "search_redfin_rentals",
    title: "Search Redfin Rentals",
    description:
      "Search US rental listings on Redfin via benthepythondev/redfin-rental-scraper on Apify with filters for location, property type, rent range, bedrooms, bathrooms, and pets. Returns 40 structured fields including floor plans, amenities, photos, phone, and a 0-100 value_score.",
    annotations: TOOL_ANNOTATIONS,
    inputSchema: { type: "object", properties: SHARED_SEARCH_PROPERTIES, additionalProperties: false },
  },
  {
    name: "monitor_redfin_rent_changes",
    title: "Monitor Redfin Rent Changes",
    description:
      "Run Redfin Rental Scraper in stateful monitor mode (onlyChanges: true) to return only new listings and rows whose rent, beds, baths, or availability changed, including previous_price_min, previous_price_max, price_change_amount, and price_change_percent.",
    annotations: TOOL_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        ...SHARED_SEARCH_PROPERTIES,
        monitorId: {
          type: "string",
          description: "Stable name for this saved search (first 80 chars used), e.g. 'sf-2br-monitor'. Empty derives it from location and filters.",
        },
        firstRunMode: {
          type: "string",
          enum: FIRST_RUN_MODES,
          default: "emitAll",
          description: "emitAll returns all current listings as new on run 1; seedOnly stores the baseline and returns nothing so only later changes are billed.",
        },
        resetState: {
          type: "boolean",
          default: false,
          description: "Forget this monitor's stored listings once. Turn it off again afterwards.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_redfin_listing_details",
    title: "Get Redfin Rental Details by URL",
    description:
      "Scrape up to 50 direct Redfin rental listing URLs in urls mode to retrieve rent range, beds, baths, square footage, floor plans, unit and community amenities, photos, contact phone, and 0-100 value_score.",
    annotations: TOOL_ANNOTATIONS,
    inputSchema: {
      type: "object",
      required: ["listingUrls"],
      properties: {
        listingUrls: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: MAX_LISTING_URLS,
          description: "Direct Redfin rental listing URLs (e.g. https://www.redfin.com/CA/San-Francisco/...).",
        },
        includePhotos: { type: "boolean", default: true, description: "Include photo URLs (default true)." },
        includeAmenities: { type: "boolean", default: true, description: "Include amenities, floor plans, and value_score (default true)." },
        maxTotalChargeUsd: { type: "number", minimum: 0.01, maximum: 100, description: "Optional Apify run spend cap in USD." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "summarize_redfin_rental_market",
    title: "Summarize Redfin Rental Market",
    description:
      "Fetch Redfin rentals for a city or ZIP and compute market benchmarks: total listings, total available units, min/median/max monthly rent, average value_score, phone share, ZIP breakdown, newest last_updated timestamp, and top 5 value-scored listings.",
    annotations: TOOL_ANNOTATIONS,
    inputSchema: { type: "object", properties: SHARED_SEARCH_PROPERTIES, additionalProperties: false },
  },
];

function clampInt(value, minVal, maxVal, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") throw new Error(`Expected an integer, got boolean ${value}`);
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error(`Expected an integer, got ${JSON.stringify(value)}`);
  const i = Math.trunc(n);
  if (i < minVal || i > maxVal) throw new Error(`Value ${i} out of range [${minVal}, ${maxVal}]`);
  return i;
}

export function buildSearchPayload(args = {}) {
  const location = String(args.location ?? "San Francisco, CA").trim();
  if (!location) throw new Error("location must be a non-empty US city/state, ZIP code, or Redfin search URL");
  const propertyType = String(args.propertyType ?? "apartments").trim();
  if (!PROPERTY_TYPES.includes(propertyType)) throw new Error(`propertyType must be one of: ${PROPERTY_TYPES.join(", ")}`);
  const petsAllowed = String(args.petsAllowed ?? "any").trim();
  if (!PETS_ALLOWED.includes(petsAllowed)) throw new Error(`petsAllowed must be one of: ${PETS_ALLOWED.join(", ")}`);

  const payload = {
    mode: "search",
    location,
    propertyType,
    petsAllowed,
    maxListings: clampInt(args.maxListings, 1, MAX_LISTINGS, 20),
    includePhotos: args.includePhotos === undefined ? true : Boolean(args.includePhotos),
    includeAmenities: args.includeAmenities === undefined ? true : Boolean(args.includeAmenities),
  };

  if (args.minPrice !== undefined && args.minPrice !== null) payload.minPrice = clampInt(args.minPrice, 0, 1000000, 0);
  if (args.maxPrice !== undefined && args.maxPrice !== null) payload.maxPrice = clampInt(args.maxPrice, 0, 1000000, 0);
  if (payload.minPrice !== undefined && payload.maxPrice !== undefined && payload.minPrice > payload.maxPrice) {
    throw new Error("minPrice cannot exceed maxPrice");
  }
  if (args.minBeds !== undefined && args.minBeds !== null) payload.minBeds = clampInt(args.minBeds, 0, 20, 0);
  if (args.maxBeds !== undefined && args.maxBeds !== null) payload.maxBeds = clampInt(args.maxBeds, 0, 20, 20);
  if (payload.minBeds !== undefined && payload.maxBeds !== undefined && payload.minBeds > payload.maxBeds) {
    throw new Error("minBeds cannot exceed maxBeds");
  }
  if (args.minBaths !== undefined && args.minBaths !== null) payload.minBaths = clampInt(args.minBaths, 0, 20, 0);
  return payload;
}

export function buildMonitorPayload(args = {}) {
  const payload = buildSearchPayload(args);
  const firstRunMode = String(args.firstRunMode ?? "emitAll").trim();
  if (!FIRST_RUN_MODES.includes(firstRunMode)) {
    throw new Error(`firstRunMode must be one of: ${FIRST_RUN_MODES.join(", ")}`);
  }
  payload.onlyChanges = true;
  payload.firstRunMode = firstRunMode;
  payload.resetState = Boolean(args.resetState ?? false);
  const monitorId = args.monitorId !== undefined && args.monitorId !== null ? String(args.monitorId).trim().slice(0, 80) : "";
  if (monitorId) payload.monitorId = monitorId;
  return payload;
}

export function buildDirectUrlsPayload(args = {}) {
  const urls = args.listingUrls;
  if (!Array.isArray(urls) || urls.length === 0) throw new Error("listingUrls must be a non-empty array of Redfin URLs");
  if (urls.length > MAX_LISTING_URLS) throw new Error(`listingUrls supports at most ${MAX_LISTING_URLS} URLs per call`);
  const cleaned = urls.map((u) => String(u ?? "").trim()).filter(Boolean);
  if (cleaned.length === 0) throw new Error("listingUrls must contain at least one valid Redfin URL");
  for (const url of cleaned) {
    if (!/^https?:\/\/(www\.)?redfin\.com\//i.test(url)) throw new Error(`Invalid Redfin URL: ${url}`);
  }
  return {
    mode: "urls",
    listingUrls: cleaned,
    maxListings: cleaned.length,
    includePhotos: args.includePhotos === undefined ? true : Boolean(args.includePhotos),
    includeAmenities: args.includeAmenities === undefined ? true : Boolean(args.includeAmenities),
  };
}

export function buildApifyUrl(maxTotalChargeUsd) {
  const params = new URLSearchParams({ clean: "true", format: "json" });
  if (maxTotalChargeUsd !== undefined && maxTotalChargeUsd !== null && maxTotalChargeUsd !== "") {
    const cap = Number(maxTotalChargeUsd);
    if (!Number.isFinite(cap) || cap < 0.01 || cap > 100) throw new Error("maxTotalChargeUsd must be between 0.01 and 100");
    params.set("maxTotalChargeUsd", String(cap));
  }
  return `${APIFY_SYNC_URL}?${params.toString()}`;
}

export async function callApifyActor(payload, options = {}) {
  const token = (options.token ?? process.env.APIFY_TOKEN ?? "").trim();
  if (!token) throw new Error("APIFY_TOKEN environment variable is required. Get a token at https://console.apify.com/settings/integrations");
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const url = buildApifyUrl(options.maxTotalChargeUsd);
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`Apify API error HTTP ${response.status}: ${text.slice(0, 300)}`);
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error("Unexpected Apify dataset response: expected JSON array");
  return parsed.filter((row) => row && typeof row === "object" && row.rental_id && row.status !== "no_results");
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function summarizeMarket(rows, query = {}) {
  const minRents = rows.map((r) => Number(r.rent_min ?? r.price)).filter((n) => Number.isFinite(n) && n > 0);
  const maxRents = rows.map((r) => Number(r.rent_max ?? r.price)).filter((n) => Number.isFinite(n) && n > 0);
  const scores = rows.map((r) => Number(r.value_score)).filter((n) => Number.isFinite(n) && n >= 0);
  const phoneCount = rows.filter((r) => Boolean(String(r.phone ?? "").trim())).length;
  const totalUnits = rows.reduce((acc, r) => acc + (Number(r.available_units) || 0), 0);
  const zipCounts = {};
  let newestLastUpdated = null;

  for (const row of rows) {
    const zip = String(row.zip_code ?? "").trim();
    if (zip) zipCounts[zip] = (zipCounts[zip] || 0) + 1;
    if (row.last_updated && (!newestLastUpdated || String(row.last_updated) > newestLastUpdated)) {
      newestLastUpdated = String(row.last_updated);
    }
  }

  const topDeals = [...rows]
    .sort((a, b) => {
      const scoreDiff = Number(b.value_score ?? 0) - Number(a.value_score ?? 0);
      if (scoreDiff !== 0) return scoreDiff;
      return Number(a.price ?? Infinity) - Number(b.price ?? Infinity);
    })
    .slice(0, 5)
    .map((r) => ({
      rental_id: r.rental_id,
      property_name: r.property_name,
      address: r.address,
      price: r.price,
      price_text: r.price_text,
      bedrooms: r.bedrooms,
      bathrooms: r.bathrooms,
      available_units: r.available_units,
      value_score: r.value_score,
      phone: r.phone,
      url: r.url,
    }));

  return {
    actor: ACTOR_URL,
    query,
    totalListings: rows.length,
    totalAvailableUnits: totalUnits,
    phoneCount,
    phoneSharePct: rows.length ? Math.round((phoneCount / rows.length) * 1000) / 10 : 0,
    rentMinUsd: minRents.length ? Math.min(...minRents) : null,
    rentMedianMinUsd: median(minRents),
    rentMaxUsd: maxRents.length ? Math.max(...maxRents) : null,
    avgValueScore: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
    newestLastUpdated,
    zipCounts,
    topDeals,
  };
}

export async function handleToolCall(name, args = {}, options = {}) {
  if (name === "search_redfin_rentals") {
    const payload = buildSearchPayload(args);
    const listings = await callApifyActor(payload, { ...options, maxTotalChargeUsd: args.maxTotalChargeUsd });
    return { actor: ACTOR_URL, query: payload, count: listings.length, listings };
  }
  if (name === "monitor_redfin_rent_changes") {
    const payload = buildMonitorPayload(args);
    const changes = await callApifyActor(payload, { ...options, maxTotalChargeUsd: args.maxTotalChargeUsd });
    const changeCounts = { new: 0, price_changed: 0, details_changed: 0 };
    for (const row of changes) {
      if (row.change_type && Object.hasOwn(changeCounts, row.change_type)) changeCounts[row.change_type] += 1;
    }
    return { actor: ACTOR_URL, query: payload, count: changes.length, changeCounts, changes };
  }
  if (name === "get_redfin_listing_details") {
    const payload = buildDirectUrlsPayload(args);
    const listings = await callApifyActor(payload, { ...options, maxTotalChargeUsd: args.maxTotalChargeUsd });
    return { actor: ACTOR_URL, query: payload, count: listings.length, listings };
  }
  if (name === "summarize_redfin_rental_market") {
    const payload = buildSearchPayload(args);
    const raw = await callApifyActor(payload, { ...options, maxTotalChargeUsd: args.maxTotalChargeUsd });
    return summarizeMarket(raw, payload);
  }
  throw new Error(`Unknown tool: ${name}`);
}

export async function handleRpcMessage(msg, options = {}) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" } };
  }
  if (msg.id === undefined) return null;
  try {
    if (msg.method === "initialize") {
      return {
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        },
      };
    }
    if (msg.method === "ping") return { jsonrpc: "2.0", id: msg.id, result: {} };
    if (msg.method === "tools/list") return { jsonrpc: "2.0", id: msg.id, result: { tools: TOOLS } };
    if (msg.method === "tools/call") {
      const data = await handleToolCall(msg.params?.name, msg.params?.arguments ?? {}, options);
      return {
        jsonrpc: "2.0",
        id: msg.id,
        result: { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data, isError: false },
      };
    }
    return { jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  } catch (err) {
    if (msg.method === "tools/call") {
      return { jsonrpc: "2.0", id: msg.id, result: { content: [{ type: "text", text: `Error: ${err.message}` }], isError: true } };
    }
    return { jsonrpc: "2.0", id: msg.id, error: { code: -32603, message: err.message } };
  }
}

function startStdioServer() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
      return;
    }
    const response = await handleRpcMessage(parsed);
    if (response !== null) process.stdout.write(JSON.stringify(response) + "\n");
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  startStdioServer();
}
