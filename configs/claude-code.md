# Claude Code MCP Setup

Add the local Node.js stdio server to Claude Code:

```bash
claude mcp add apify-redfin-rental-scraper \
  -e APIFY_TOKEN=YOUR_APIFY_TOKEN \
  -- node "/ABSOLUTE/PATH/TO/apify-redfin-rental-scraper-mcp/src/server.mjs"
```

Or use the Python runtime:

```bash
claude mcp add apify-redfin-rental-scraper \
  -e APIFY_TOKEN=YOUR_APIFY_TOKEN \
  -- python3 "/ABSOLUTE/PATH/TO/apify-redfin-rental-scraper-mcp/python/redfin_apify_mcp.py"
```

Or connect directly to Hosted Apify MCP (Streamable HTTP, no local clone):

```bash
claude mcp add --transport http apify-redfin-rentals \
  "https://mcp.apify.com/?actors=benthepythondev/redfin-rental-scraper" \
  --header "Authorization: Bearer YOUR_APIFY_TOKEN"
```
