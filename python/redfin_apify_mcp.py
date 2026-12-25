#!/usr/bin/env python3
"""Zero-dependency MIT-licensed Python MCP stdio server for Redfin Rental Scraper + Rent Change Monitor on Apify.

Actor URL: https://apify.com/benthepythondev/redfin-rental-scraper
Hosted MCP: https://mcp.apify.com/?actors=benthepythondev/redfin-rental-scraper
Endpoint: POST https://api.apify.com/v2/acts/benthepythondev~redfin-rental-scraper/run-sync-get-dataset-items
"""
from __future__ import annotations

import json
import os
import re
import statistics
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable

SERVER_NAME = "apify-redfin-rental-scraper-mcp"
SERVER_VERSION = "1.1.0"
PROTOCOL_VERSION = "2025-06-18"
ACTOR_SLUG = "benthepythondev~redfin-rental-scraper"
ACTOR_URL = "https://apify.com/benthepythondev/redfin-rental-scraper"
HOSTED_MCP_URL = "https://mcp.apify.com/?actors=benthepythondev/redfin-rental-scraper"
APIFY_SYNC_URL = f"https://api.apify.com/v2/acts/{ACTOR_SLUG}/run-sync-get-dataset-items"

MAX_LISTINGS = 500
MAX_LISTING_URLS = 50
PROPERTY_TYPES = ("apartments", "houses", "condos", "townhomes")
PETS_ALLOWED = ("any", "dogs", "cats", "both")
FIRST_RUN_MODES = ("emitAll", "seedOnly")
TOOL_ANNOTATIONS = {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": True}

SHARED_SEARCH_PROPERTIES: dict[str, Any] = {
    "location": {"type": "string", "default": "San Francisco, CA", "description": "US city and state, 5-digit ZIP code, or Redfin search link."},
    "propertyType": {"type": "string", "enum": list(PROPERTY_TYPES), "default": "apartments"},
    "minPrice": {"type": "integer", "minimum": 0, "maximum": 1000000},
    "maxPrice": {"type": "integer", "minimum": 0, "maximum": 1000000},
    "minBeds": {"type": "integer", "minimum": 0, "maximum": 20},
    "maxBeds": {"type": "integer", "minimum": 0, "maximum": 20},
    "minBaths": {"type": "integer", "minimum": 0, "maximum": 20},
    "petsAllowed": {"type": "string", "enum": list(PETS_ALLOWED), "default": "any"},
    "maxListings": {"type": "integer", "minimum": 1, "maximum": MAX_LISTINGS, "default": 20},
    "includePhotos": {"type": "boolean", "default": True},
    "includeAmenities": {"type": "boolean", "default": True},
    "maxTotalChargeUsd": {"type": "number", "minimum": 0.01, "maximum": 100},
}

TOOLS = [
    {
        "name": "search_redfin_rentals",
        "title": "Search Redfin Rentals",
        "description": "Search US rental listings on Redfin via Apify with rent, bedroom, bathroom, and pet filters, returning 40 structured fields and a 0-100 value_score.",
        "annotations": TOOL_ANNOTATIONS,
        "inputSchema": {"type": "object", "properties": SHARED_SEARCH_PROPERTIES, "additionalProperties": False},
    },
    {
        "name": "monitor_redfin_rent_changes",
        "title": "Monitor Redfin Rent Changes",
        "description": "Run Redfin Rental Scraper in stateful monitor mode (onlyChanges: true) returning only new listings and rent or detail changes with previous rent.",
        "annotations": TOOL_ANNOTATIONS,
        "inputSchema": {
            "type": "object",
            "properties": {
                **SHARED_SEARCH_PROPERTIES,
                "monitorId": {"type": "string"},
                "firstRunMode": {"type": "string", "enum": list(FIRST_RUN_MODES), "default": "emitAll"},
                "resetState": {"type": "boolean", "default": False},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "get_redfin_listing_details",
        "title": "Get Redfin Rental Details by URL",
        "description": "Scrape up to 50 direct Redfin rental listing URLs in urls mode.",
        "annotations": TOOL_ANNOTATIONS,
        "inputSchema": {
            "type": "object",
            "required": ["listingUrls"],
            "properties": {
                "listingUrls": {"type": "array", "items": {"type": "string"}, "minItems": 1, "maxItems": MAX_LISTING_URLS},
                "includePhotos": {"type": "boolean", "default": True},
                "includeAmenities": {"type": "boolean", "default": True},
                "maxTotalChargeUsd": {"type": "number", "minimum": 0.01, "maximum": 100},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "summarize_redfin_rental_market",
        "title": "Summarize Redfin Rental Market",
        "description": "Aggregate Redfin rental market stats, average value_score, ZIP breakdown, and top 5 value-scored listings.",
        "annotations": TOOL_ANNOTATIONS,
        "inputSchema": {"type": "object", "properties": SHARED_SEARCH_PROPERTIES, "additionalProperties": False},
    },
]


def _clamp_int(value: Any, min_val: int, max_val: int, fallback: int) -> int:
    if value is None or value == "":
        return fallback
    if isinstance(value, bool):
        raise ValueError(f"Expected integer, got boolean {value!r}")
    iv = int(value)
    if iv < min_val or iv > max_val:
        raise ValueError(f"Value {iv} out of range [{min_val}, {max_val}]")
    return iv


def build_search_payload(args: dict[str, Any] | None = None) -> dict[str, Any]:
    args = args or {}
    location = str(args.get("location", "San Francisco, CA")).strip()
    if not location:
        raise ValueError("location must be a non-empty US city/state, ZIP code, or Redfin search URL")
    property_type = str(args.get("propertyType", "apartments")).strip()
    if property_type not in PROPERTY_TYPES:
        raise ValueError(f"propertyType must be one of: {', '.join(PROPERTY_TYPES)}")
    pets_allowed = str(args.get("petsAllowed", "any")).strip()
    if pets_allowed not in PETS_ALLOWED:
        raise ValueError(f"petsAllowed must be one of: {', '.join(PETS_ALLOWED)}")

    payload: dict[str, Any] = {
        "mode": "search",
        "location": location,
        "propertyType": property_type,
        "petsAllowed": pets_allowed,
        "maxListings": _clamp_int(args.get("maxListings"), 1, MAX_LISTINGS, 20),
        "includePhotos": True if args.get("includePhotos") is None else bool(args.get("includePhotos")),
        "includeAmenities": True if args.get("includeAmenities") is None else bool(args.get("includeAmenities")),
    }
    if args.get("minPrice") is not None:
        payload["minPrice"] = _clamp_int(args.get("minPrice"), 0, 1000000, 0)
    if args.get("maxPrice") is not None:
        payload["maxPrice"] = _clamp_int(args.get("maxPrice"), 0, 1000000, 0)
    if "minPrice" in payload and "maxPrice" in payload and payload["minPrice"] > payload["maxPrice"]:
        raise ValueError("minPrice cannot exceed maxPrice")
    if args.get("minBeds") is not None:
        payload["minBeds"] = _clamp_int(args.get("minBeds"), 0, 20, 0)
    if args.get("maxBeds") is not None:
        payload["maxBeds"] = _clamp_int(args.get("maxBeds"), 0, 20, 20)
    if "minBeds" in payload and "maxBeds" in payload and payload["minBeds"] > payload["maxBeds"]:
        raise ValueError("minBeds cannot exceed maxBeds")
    if args.get("minBaths") is not None:
        payload["minBaths"] = _clamp_int(args.get("minBaths"), 0, 20, 0)
    return payload


def build_monitor_payload(args: dict[str, Any] | None = None) -> dict[str, Any]:
    args = args or {}
    payload = build_search_payload(args)
    first_run_mode = str(args.get("firstRunMode", "emitAll")).strip()
    if first_run_mode not in FIRST_RUN_MODES:
        raise ValueError(f"firstRunMode must be one of: {', '.join(FIRST_RUN_MODES)}")
    payload["onlyChanges"] = True
    payload["firstRunMode"] = first_run_mode
    payload["resetState"] = bool(args.get("resetState", False))
    monitor_id = str(args.get("monitorId") or "").strip()[:80]
    if monitor_id:
        payload["monitorId"] = monitor_id
    return payload


def build_direct_urls_payload(args: dict[str, Any] | None = None) -> dict[str, Any]:
    args = args or {}
    urls = args.get("listingUrls")
    if not isinstance(urls, list) or not urls:
        raise ValueError("listingUrls must be a non-empty list of Redfin URLs")
    if len(urls) > MAX_LISTING_URLS:
        raise ValueError(f"listingUrls supports at most {MAX_LISTING_URLS} URLs per call")
    cleaned = [str(u).strip() for u in urls if str(u).strip()]
    if not cleaned:
        raise ValueError("listingUrls must contain at least one valid Redfin URL")
    for url in cleaned:
        if not re.match(r"^https?://(www\.)?redfin\.com/", url, flags=re.IGNORECASE):
            raise ValueError(f"Invalid Redfin URL: {url}")
    return {
        "mode": "urls",
        "listingUrls": cleaned,
        "maxListings": len(cleaned),
        "includePhotos": True if args.get("includePhotos") is None else bool(args.get("includePhotos")),
        "includeAmenities": True if args.get("includeAmenities") is None else bool(args.get("includeAmenities")),
    }


def build_apify_url(max_total_charge_usd: Any = None) -> str:
    params = {"clean": "true", "format": "json"}
    if max_total_charge_usd is not None and max_total_charge_usd != "":
        cap = float(max_total_charge_usd)
        if cap < 0.01 or cap > 100:
            raise ValueError("maxTotalChargeUsd must be between 0.01 and 100")
        params["maxTotalChargeUsd"] = str(cap)
    return f"{APIFY_SYNC_URL}?{urllib.parse.urlencode(params)}"


def call_apify_actor(
    payload: dict[str, Any],
    *,
    token: str | None = None,
    max_total_charge_usd: Any = None,
    http_post: Callable[[str, dict[str, str], bytes], tuple[int, str]] | None = None,
) -> list[dict[str, Any]]:
    tok = (token if token is not None else os.environ.get("APIFY_TOKEN", "")).strip()
    if not tok:
        raise RuntimeError("APIFY_TOKEN environment variable is required. Get a token at https://console.apify.com/settings/integrations")
    url = build_apify_url(max_total_charge_usd)
    headers = {"Authorization": f"Bearer {tok}", "Content-Type": "application/json", "Accept": "application/json"}
    body = json.dumps(payload).encode("utf-8")
    if http_post is not None:
        status, text = http_post(url, headers, body)
    else:
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=180) as resp:
                status, text = resp.status, resp.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            status, text = exc.code, exc.read().decode("utf-8", errors="replace")
    if status < 200 or status >= 300:
        raise RuntimeError(f"Apify API error HTTP {status}: {text[:300]}")
    parsed = json.loads(text)
    if not isinstance(parsed, list):
        raise RuntimeError("Unexpected Apify dataset response: expected JSON array")
    return [row for row in parsed if isinstance(row, dict) and row.get("rental_id") and row.get("status") != "no_results"]


def summarize_market(rows: list[dict[str, Any]], query: dict[str, Any] | None = None) -> dict[str, Any]:
    min_rents = [float(r.get("rent_min") or r.get("price")) for r in rows if (r.get("rent_min") or r.get("price")) and float(r.get("rent_min") or r.get("price")) > 0]
    max_rents = [float(r.get("rent_max") or r.get("price")) for r in rows if (r.get("rent_max") or r.get("price")) and float(r.get("rent_max") or r.get("price")) > 0]
    scores = [float(r["value_score"]) for r in rows if r.get("value_score") is not None]
    phone_count = sum(1 for r in rows if str(r.get("phone") or "").strip())
    total_units = sum(int(r.get("available_units") or 0) for r in rows)
    zip_counts: dict[str, int] = {}
    newest_last_updated: str | None = None
    for row in rows:
        z = str(row.get("zip_code") or "").strip()
        if z:
            zip_counts[z] = zip_counts.get(z, 0) + 1
        lu = row.get("last_updated")
        if lu and (newest_last_updated is None or str(lu) > newest_last_updated):
            newest_last_updated = str(lu)
    ranked = sorted(
        rows,
        key=lambda r: (-int(r.get("value_score") or 0), float(r.get("price") or 1e12)),
    )
    top_deals = [
        {
            "rental_id": r.get("rental_id"),
            "property_name": r.get("property_name"),
            "address": r.get("address"),
            "price": r.get("price"),
            "price_text": r.get("price_text"),
            "bedrooms": r.get("bedrooms"),
            "bathrooms": r.get("bathrooms"),
            "available_units": r.get("available_units"),
            "value_score": r.get("value_score"),
            "phone": r.get("phone"),
            "url": r.get("url"),
        }
        for r in ranked[:5]
    ]
    return {
        "actor": ACTOR_URL,
        "query": query or {},
        "totalListings": len(rows),
        "totalAvailableUnits": total_units,
        "phoneCount": phone_count,
        "phoneSharePct": round((phone_count / len(rows)) * 100, 1) if rows else 0.0,
        "rentMinUsd": min(min_rents) if min_rents else None,
        "rentMedianMinUsd": statistics.median(min_rents) if min_rents else None,
        "rentMaxUsd": max(max_rents) if max_rents else None,
        "avgValueScore": round(sum(scores) / len(scores), 1) if scores else None,
        "newestLastUpdated": newest_last_updated,
        "zipCounts": zip_counts,
        "topDeals": top_deals,
    }


def handle_tool_call(
    name: str,
    args: dict[str, Any] | None = None,
    *,
    token: str | None = None,
    http_post: Callable[[str, dict[str, str], bytes], tuple[int, str]] | None = None,
) -> dict[str, Any]:
    args = args or {}
    if name == "search_redfin_rentals":
        payload = build_search_payload(args)
        listings = call_apify_actor(payload, token=token, max_total_charge_usd=args.get("maxTotalChargeUsd"), http_post=http_post)
        return {"actor": ACTOR_URL, "query": payload, "count": len(listings), "listings": listings}
    if name == "monitor_redfin_rent_changes":
        payload = build_monitor_payload(args)
        changes = call_apify_actor(payload, token=token, max_total_charge_usd=args.get("maxTotalChargeUsd"), http_post=http_post)
        change_counts = {"new": 0, "price_changed": 0, "details_changed": 0}
        for row in changes:
            ct = row.get("change_type")
            if ct in change_counts:
                change_counts[ct] += 1
        return {"actor": ACTOR_URL, "query": payload, "count": len(changes), "changeCounts": change_counts, "changes": changes}
    if name == "get_redfin_listing_details":
        payload = build_direct_urls_payload(args)
        listings = call_apify_actor(payload, token=token, max_total_charge_usd=args.get("maxTotalChargeUsd"), http_post=http_post)
        return {"actor": ACTOR_URL, "query": payload, "count": len(listings), "listings": listings}
    if name == "summarize_redfin_rental_market":
        payload = build_search_payload(args)
        raw = call_apify_actor(payload, token=token, max_total_charge_usd=args.get("maxTotalChargeUsd"), http_post=http_post)
        return summarize_market(raw, payload)
    raise ValueError(f"Unknown tool: {name}")


def handle_rpc_message(
    msg: dict[str, Any],
    *,
    token: str | None = None,
    http_post: Callable[[str, dict[str, str], bytes], tuple[int, str]] | None = None,
) -> dict[str, Any] | None:
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0" or not isinstance(msg.get("method"), str):
        return {"jsonrpc": "2.0", "id": msg.get("id") if isinstance(msg, dict) else None, "error": {"code": -32600, "message": "Invalid JSON-RPC 2.0 request"}}
    if "id" not in msg:
        return None
    req_id, method = msg["id"], msg["method"]
    try:
        if method == "initialize":
            return {"jsonrpc": "2.0", "id": req_id, "result": {"protocolVersion": PROTOCOL_VERSION, "capabilities": {"tools": {}}, "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION}}}
        if method == "ping":
            return {"jsonrpc": "2.0", "id": req_id, "result": {}}
        if method == "tools/list":
            return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
        if method == "tools/call":
            params = msg.get("params") or {}
            data = handle_tool_call(params.get("name", ""), params.get("arguments") or {}, token=token, http_post=http_post)
            return {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": json.dumps(data, indent=2)}], "structuredContent": data, "isError": False}}
        return {"jsonrpc": "2.0", "id": req_id, "error": { "code": -32601, "message": f"Method not found: {method}" }}
    except Exception as exc:
        if method == "tools/call":
            return {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": f"Error: {exc}"}], "isError": True}}
        return {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32603, "message": str(exc)}}


def main() -> int:
    for line in sys.stdin:
        trimmed = line.strip()
        if not trimmed:
            continue
        try:
            parsed = json.loads(trimmed)
        except json.JSONDecodeError:
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}}) + "\n")
            sys.stdout.flush()
            continue
        resp = handle_rpc_message(parsed)
        if resp is not None:
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
