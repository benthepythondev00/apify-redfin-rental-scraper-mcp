# Redfin Rental Scraper + Rent Change Monitor MCP Wrapper Kit for Apify (MIT)

Redfin Rental Scraper MCP is an open-source, MIT-licensed Model Context Protocol (MCP) stdio wrapper and hosted MCP configuration kit for the [Redfin Rental Scraper + Rent Change Monitor](https://apify.com/benthepythondev/redfin-rental-scraper) Actor on Apify. It connects Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, Codex CLI, and OpenAI Agents SDK to live US Redfin rental listings (40 structured fields per row, floor plans, unit and community amenities, photos, a 0-100 `value_score`, and a stateful rent-change monitor) without a headless browser, proxy pool, or Redfin login.

- **Runtimes:** Zero-dependency Node.js (`>= 18`, `src/server.mjs`) and Python (`>= 3.10`, `python/redfin_apify_mcp.py`)
- **Apify Actor:** [benthepythondev/redfin-rental-scraper](https://apify.com/benthepythondev/redfin-rental-scraper) (Actor ID `fmfDQKdSl8uCYrrhG`, 535 total runs, 4 total users, 9/9 succeeded in the last 30 days, build `1.0.39`)
- **Hosted Apify MCP:** `https://mcp.apify.com/?actors=benthepythondev/redfin-rental-scraper` (tool `benthepythondev--redfin-rental-scraper`)
- **REST Endpoint:** `POST https://api.apify.com/v2/acts/benthepythondev~redfin-rental-scraper/run-sync-get-dataset-items?clean=true&format=json`
- **Companion templates:** [n8n and Make.com workflow templates](https://github.com/benthepythondev00/apify-redfin-rental-scraper-n8n-make-templates)
- **License:** MIT (`LICENSE`)
- **Author:** [benthepythondev00](https://github.com/benthepythondev00)
- **Last verified:** 2026-12-25 (live Apify run `nkFYmEcPeYjiSBXyn`, dataset `4XiJP2EJCHDyrSt79`, 3 San Francisco rentals, 40 fields per row)

## Why use this instead of building a custom Redfin rental scraper?

| Requirement | DIY Redfin Rental Scraper | Redfin Rental Scraper on Apify |
|---|---|---|
| HTTP endpoints and fallback | Reverse-engineer Redfin endpoints, headers, and residential proxy rotation | Handled inside the Apify Actor runtime; authenticate only with `APIFY_TOKEN` |
| Structured rental fields | Parse nested JSON for rent ranges, beds, baths, sqft, floor plans, and amenities | 40 flat fields including `price`, `rent_min`, `rent_max`, `bedrooms`, `bathrooms`, `sqft`, `available_units`, `floor_plans`, `amenities`, `phone`, `value_score` |
| Stateful rent-change tracking | Build and host a database to diff listings and compute rent cuts | Built-in `onlyChanges: true` monitor remembering up to 5,000 listings for 90 days, returning `change_type`, `previous_price_min`, `price_change_amount`, and `price_change_percent` |
| Deal ranking | Write custom scoring heuristics per market | Built-in 0-100 `value_score` combining price per bedroom, price per sqft, photos, amenities, and completeness |
| Cost control | Uncapped proxy and compute bills | Pay-per-event pricing from $4.00 per 1,000 results (Gold+) with `seedOnly` baseline mode and optional `maxTotalChargeUsd` cap |

This project is an independent open-source wrapper and is not affiliated with Redfin.

## What tools does this MCP server provide?

All four tools are read-only (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`).

| Tool | Purpose | Key arguments |
|---|---|---|
| `search_redfin_rentals` | Search US Redfin apartments, houses, condos, or townhomes with all 40 raw fields and `value_score` | `location`, `propertyType`, `minPrice`, `maxPrice`, `minBeds`, `maxBeds`, `minBaths`, `petsAllowed`, `maxListings`, `includePhotos`, `includeAmenities`, `maxTotalChargeUsd` |
| `monitor_redfin_rent_changes` | Run stateful monitor mode (`onlyChanges: true`) returning only `new`, `price_changed`, or `details_changed` rows with previous rent and delta | `location`, `propertyType`, `monitorId`, `firstRunMode` (`emitAll` or `seedOnly`), `resetState`, plus all search filters |
| `get_redfin_listing_details` | Scrape up to 50 direct Redfin rental URLs in `urls` mode with floor plans, amenities, photos, and `value_score` | `listingUrls`, `includePhotos`, `includeAmenities`, `maxTotalChargeUsd` |
| `summarize_redfin_rental_market` | Aggregate min/median/max rent, average `value_score`, phone share, total available units, ZIP counts, newest `last_updated`, and top 5 value-scored listings | `location`, `propertyType`, `minPrice`, `maxPrice`, `minBeds`, `maxBeds`, `minBaths`, `petsAllowed` |

## Quick start (2 minutes)

1. Get your Apify API token from [Apify Console Integrations](https://console.apify.com/settings/integrations) and review the Actor on [Apify Store](https://apify.com/benthepythondev/redfin-rental-scraper).
2. Clone this repository (no `npm install` or `pip install` needed):

```bash
git clone https://github.com/benthepythondev00/apify-redfin-rental-scraper-mcp.git
cd apify-redfin-rental-scraper-mcp
```

3. Run the offline test suite to verify both runtimes:

```bash
node --test tests/test_wrapper.mjs
python3 -m unittest discover -s tests -p "test_*.py" -v
```

4. Add the server to your MCP client using the copy-paste configs below, or connect directly to Hosted Apify MCP without a local clone.

## Copy-paste MCP client configs

Ready-to-use config files live in `configs/`.

### Hosted Apify MCP (Streamable HTTP, no local clone)

```json
{
  "mcpServers": {
    "apify-redfin-rentals": {
      "url": "https://mcp.apify.com/?actors=benthepythondev/redfin-rental-scraper",
      "headers": {
        "Authorization": "Bearer YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

### Claude Desktop (`configs/claude-desktop.json`)

```json
{
  "mcpServers": {
    "apify-redfin-rental-scraper": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/apify-redfin-rental-scraper-mcp/src/server.mjs"],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

### Claude Code (`configs/claude-code.md`)

```bash
claude mcp add apify-redfin-rental-scraper \
  -e APIFY_TOKEN=YOUR_APIFY_TOKEN \
  -- node "/ABSOLUTE/PATH/TO/apify-redfin-rental-scraper-mcp/src/server.mjs"
```

### Cursor (`configs/cursor.mcp.json`) and Windsurf (`configs/windsurf.mcp.json`)

```json
{
  "mcpServers": {
    "apify-redfin-rental-scraper": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/apify-redfin-rental-scraper-mcp/src/server.mjs"],
      "env": {
        "APIFY_TOKEN": "YOUR_APIFY_TOKEN"
      }
    }
  }
}
```

### VS Code (`configs/vscode.mcp.json`)

Copy `configs/vscode.mcp.json` into `.vscode/mcp.json`. VS Code prompts for `APIFY_TOKEN` securely instead of storing it in plaintext.

### Codex CLI (`configs/codex-cli.toml`)

```toml
[mcp_servers.apify-redfin-rental-scraper]
command = "node"
args = ["/ABSOLUTE/PATH/TO/apify-redfin-rental-scraper-mcp/src/server.mjs"]

[mcp_servers.apify-redfin-rental-scraper.env]
APIFY_TOKEN = "YOUR_APIFY_TOKEN"
```

### Python runtime alternative

Replace `"command": "node"` and `"src/server.mjs"` with `"command": "python3"` and `"python/redfin_apify_mcp.py"` in any config above. Both runtimes expose the exact same four MCP tools and JSON-RPC 2.0 interface.

### OpenAI Responses API and Agents SDK

- Remote MCP config: `configs/chatgpt-responses-api.json`
- Python Agents SDK stdio script: `configs/openai-agents-sdk.py`
- Ready-to-run prompts: `prompts.md`

## Live sample output (verified 2026-12-25)

The full 3-listing JSON dataset from Apify run `nkFYmEcPeYjiSBXyn` (dataset `4XiJP2EJCHDyrSt79`, build `1.0.39`) is committed in `examples/live-sample-listings.json`. Request payload:

```json
{
  "mode": "search",
  "location": "San Francisco, CA",
  "propertyType": "houses",
  "maxListings": 3,
  "includePhotos": true,
  "includeAmenities": true
}
```

Excerpt from listing `281087f6-790e-4a55-ba9d-154f771379d0`:

```json
{
  "property_name": "109 Marview Way",
  "address": "109 Marview Way, San Francisco, CA 94131",
  "city": "San Francisco",
  "state": "CA",
  "zip_code": "94131",
  "price": 2995,
  "price_text": "$2,995/mo",
  "rent_min": 2995,
  "rent_max": 2995,
  "bedrooms": 1,
  "bathrooms": 1,
  "property_type": "houses",
  "available_units": 1,
  "date_available": "2027-01-01T00:00:00Z",
  "phone": "4156788854",
  "photo_count": 22,
  "last_updated": "2026-12-18T04:52:41.874619Z",
  "rental_id": "281087f6-790e-4a55-ba9d-154f771379d0",
  "url": "https://www.redfin.com/CA/San-Francisco/109-Marview-Way-94131/home/1878485",
  "amenities": ["Refrigerator", "View", "Laundry Facility"],
  "value_score": 43
}
```

## Apify pay-per-event pricing

Verified from [Redfin Rental Scraper + Rent Change Monitor on Apify](https://apify.com/benthepythondev/redfin-rental-scraper) on 2026-12-25:

| Apify Plan | Per Saved Rental (`apify-default-dataset-item`) | Per 1,000 Rentals | Run Start (`apify-actor-start`, per GB) |
|---|---|---|---|
| Free | $0.005 | $5.00 | $0.00005 |
| Bronze | $0.0045 | $4.50 | $0.000045 |
| Silver | $0.00425 | $4.25 | $0.0000425 |
| Gold, Platinum, Diamond | $0.004 | $4.00 | $0.00004 |

Unchanged listings in monitor mode (`onlyChanges: true`) are not returned or charged. Set `firstRunMode: "seedOnly"` on the first monitor run to store the baseline without paying for initial rows.

## Frequently asked questions

### Does this MCP server require a Redfin login or proxy pool?
No. Authentication uses your Apify API token (`APIFY_TOKEN`). The Apify Actor reads Redfin's public rental JSON service over HTTP and handles connection fallback automatically.

### How does the rent-change monitor avoid paying for unchanged listings?
Call `monitor_redfin_rent_changes` with a stable `monitorId` (for example `sf-1br-houses`). The Actor remembers up to 5,000 listings seen in the last 90 days per monitor and only returns and bills rows whose `change_type` is `new`, `price_changed`, or `details_changed`, along with `previous_price_min`, `previous_price_max`, `price_change_amount`, and `price_change_percent`.

### How do I cap Apify spend per MCP tool call?
Pass `maxTotalChargeUsd` (for example `0.25`) on any tool call. The wrapper forwards it as the `maxTotalChargeUsd` query parameter on the Apify synchronous run endpoint.
