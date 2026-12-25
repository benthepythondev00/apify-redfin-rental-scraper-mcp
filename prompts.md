# Copy-Paste Prompts for Redfin Rental Scraper + Rent Change Monitor MCP

Use these prompts in Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, Codex CLI, or ChatGPT once the MCP server is connected.

## 1. Search rentals by budget, bedrooms, and pets
> Use `search_redfin_rentals` to find up to 15 dog-friendly apartments in San Francisco, CA with monthly rent between $2,000 and $3,800 and at least 1 bedroom. Sort them by `value_score` descending and show property name, address, `price_text`, bedrooms, available units, phone, and URL.

## 2. Seed a rent-change monitor baseline without paying for initial rows
> Call `monitor_redfin_rent_changes` for `location: "Austin, TX"`, `propertyType: "apartments"`, `maxPrice: 2400`, `minBeds: 2`, `monitorId: "austin-2br-under-2400"`, and `firstRunMode: "seedOnly"` so only future new listings and rent drops are returned and billed.

## 3. Check for rent cuts and new listings on an existing monitor
> Run `monitor_redfin_rent_changes` with `monitorId: "austin-2br-under-2400"`, `location: "Austin, TX"`, `propertyType: "apartments"`, `maxPrice: 2400`, `minBeds: 2`. Highlight every row where `change_type` is `price_changed` with a negative `price_change_amount` and list the previous rent vs new rent.

## 4. Benchmark a rental market before underwriting
> Use `summarize_redfin_rental_market` for `location: "San Francisco, CA"`, `propertyType: "houses"`, `maxListings: 25`, `maxTotalChargeUsd: 0.25`. Summarize the median rent, rent range, average `value_score`, ZIP code distribution, and top 5 value-scored properties.

## 5. Enrich specific Redfin rental URLs
> Use `get_redfin_listing_details` on `["https://www.redfin.com/CA/San-Francisco/109-Marview-Way-94131/home/1878485"]` with `includeAmenities: true` and report the floor plans, deposit, unit amenities, community amenities, and `value_score`.
