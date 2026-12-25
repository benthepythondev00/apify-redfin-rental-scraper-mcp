import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  ACTOR_URL,
  PROTOCOL_VERSION,
  SERVER_NAME,
  SERVER_VERSION,
  TOOLS,
  buildApifyUrl,
  buildDirectUrlsPayload,
  buildMonitorPayload,
  buildSearchPayload,
  handleRpcMessage,
  summarizeMarket,
} from "../src/server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_PATH = path.resolve(__dirname, "../examples/live-sample-listings.json");
const SAMPLE_ROWS = JSON.parse(fs.readFileSync(SAMPLE_PATH, "utf-8"));

function mockFetch(rows) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify(rows);
      },
    };
  };
  return { fetchImpl, calls };
}

test("initialize, ping, and tools/list return expected MCP metadata", async () => {
  const init = await handleRpcMessage({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
  assert.equal(init.result.protocolVersion, PROTOCOL_VERSION);
  assert.equal(init.result.serverInfo.name, SERVER_NAME);
  assert.equal(init.result.serverInfo.version, SERVER_VERSION);

  const ping = await handleRpcMessage({ jsonrpc: "2.0", id: 2, method: "ping" });
  assert.deepEqual(ping.result, {});

  const list = await handleRpcMessage({ jsonrpc: "2.0", id: 3, method: "tools/list" });
  assert.equal(list.result.tools.length, 4);
  assert.deepEqual(
    list.result.tools.map((t) => t.name),
    [
      "search_redfin_rentals",
      "monitor_redfin_rent_changes",
      "get_redfin_listing_details",
      "summarize_redfin_rental_market",
    ],
  );
  for (const tool of TOOLS) {
    assert.equal(tool.annotations.readOnlyHint, true);
    assert.equal(tool.annotations.destructiveHint, false);
  }
});

test("buildSearchPayload and buildMonitorPayload validate inputs", () => {
  const search = buildSearchPayload({
    location: "Austin, TX",
    propertyType: "apartments",
    minPrice: 1500,
    maxPrice: 3000,
    minBeds: 1,
    maxBeds: 2,
    minBaths: 1,
    petsAllowed: "dogs",
    maxListings: 50,
  });
  assert.equal(search.mode, "search");
  assert.equal(search.location, "Austin, TX");
  assert.equal(search.petsAllowed, "dogs");
  assert.equal(search.maxListings, 50);

  const monitor = buildMonitorPayload({
    location: "San Francisco, CA",
    monitorId: "sf-1br-watch",
    firstRunMode: "seedOnly",
  });
  assert.equal(monitor.onlyChanges, true);
  assert.equal(monitor.monitorId, "sf-1br-watch");
  assert.equal(monitor.firstRunMode, "seedOnly");
  assert.equal(monitor.resetState, false);

  assert.throws(() => buildSearchPayload({ minPrice: 3500, maxPrice: 2000 }), /minPrice cannot exceed maxPrice/);
  assert.throws(() => buildSearchPayload({ propertyType: "invalid" }), /propertyType/);
  assert.throws(() => buildMonitorPayload({ firstRunMode: "bad" }), /firstRunMode/);
});

test("buildDirectUrlsPayload validates Redfin URLs", () => {
  const payload = buildDirectUrlsPayload({
    listingUrls: ["https://www.redfin.com/CA/San-Francisco/109-Marview-Way-94131/home/1878485"],
  });
  assert.equal(payload.mode, "urls");
  assert.equal(payload.maxListings, 1);
  assert.throws(() => buildDirectUrlsPayload({ listingUrls: ["https://example.com/foo"] }), /Invalid Redfin URL/);
  assert.throws(() => buildDirectUrlsPayload({ listingUrls: [] }), /non-empty/);
});

test("buildApifyUrl appends optional spend cap", () => {
  assert.equal(
    buildApifyUrl(),
    "https://api.apify.com/v2/acts/benthepythondev~redfin-rental-scraper/run-sync-get-dataset-items?clean=true&format=json",
  );
  assert.match(buildApifyUrl(0.5), /maxTotalChargeUsd=0\.5/);
  assert.throws(() => buildApifyUrl(0), /maxTotalChargeUsd/);
});

test("search_redfin_rentals and summarize_redfin_rental_market work with live sample data", async () => {
  const { fetchImpl, calls } = mockFetch([
    ...SAMPLE_ROWS,
    { status: "no_results", message: "Should be filtered out" },
  ]);

  const searchRes = await handleRpcMessage(
    {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: {
        name: "search_redfin_rentals",
        arguments: { location: "San Francisco, CA", propertyType: "houses", maxListings: 3, maxTotalChargeUsd: 0.25 },
      },
    },
    { token: "test-token", fetchImpl },
  );
  assert.equal(searchRes.result.isError, false);
  assert.equal(searchRes.result.structuredContent.count, 3);
  assert.equal(searchRes.result.structuredContent.actor, ACTOR_URL);
  assert.match(calls[0].url, /maxTotalChargeUsd=0\.25/);

  const summary = summarizeMarket(SAMPLE_ROWS, { location: "San Francisco, CA" });
  assert.equal(summary.totalListings, 3);
  assert.equal(summary.totalAvailableUnits, 3);
  assert.equal(summary.rentMinUsd, 1695);
  assert.equal(summary.rentMedianMinUsd, 2795);
  assert.equal(summary.rentMaxUsd, 2995);
  assert.equal(summary.avgValueScore, 40);
  assert.equal(summary.phoneSharePct, 100);
  assert.equal(summary.topDeals[0].value_score, 43);
});

test("monitor_redfin_rent_changes counts change_type buckets", async () => {
  const monitoredRows = [
    { ...SAMPLE_ROWS[0], change_type: "new", monitor_id: "sf-houses" },
    {
      ...SAMPLE_ROWS[1],
      change_type: "price_changed",
      monitor_id: "sf-houses",
      previous_price_min: 1895,
      price_change_amount: -200,
      price_change_percent: -10.55,
    },
  ];
  const { fetchImpl, calls } = mockFetch(monitoredRows);
  const res = await handleRpcMessage(
    {
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: {
        name: "monitor_redfin_rent_changes",
        arguments: { location: "San Francisco, CA", propertyType: "houses", monitorId: "sf-houses" },
      },
    },
    { token: "test-token", fetchImpl },
  );
  assert.equal(res.result.isError, false);
  assert.equal(calls[0].body.onlyChanges, true);
  assert.equal(calls[0].body.monitorId, "sf-houses");
  assert.deepEqual(res.result.structuredContent.changeCounts, { new: 1, price_changed: 1, details_changed: 0 });
});

test("missing APIFY_TOKEN returns MCP tool error without crashing", async () => {
  const res = await handleRpcMessage(
    {
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: { name: "search_redfin_rentals", arguments: { location: "San Francisco, CA" } },
    },
    { token: "" },
  );
  assert.equal(res.result.isError, true);
  assert.match(res.result.content[0].text, /APIFY_TOKEN/);
});
