"""Connect OpenAI Agents SDK to the local Redfin Rental Scraper + Rent Change Monitor MCP stdio server."""
import asyncio
import os
from agents import Agent, Runner
from agents.mcp import MCPServerStdio


async def main() -> None:
    token = os.environ["APIFY_TOKEN"]
    async with MCPServerStdio(
        params={
            "command": "node",
            "args": ["/ABSOLUTE/PATH/TO/apify-redfin-rental-scraper-mcp/src/server.mjs"],
            "env": {"APIFY_TOKEN": token},
        }
    ) as server:
        agent = Agent(
            name="Redfin Rental Analyst",
            instructions="Use the Redfin Rental Scraper MCP tools to research US rental listings, track rent changes, and summarize value_score benchmarks.",
            mcp_servers=[server],
        )
        result = await Runner.run(
            agent,
            "Summarize the San Francisco, CA rental market for houses (maxListings=10) and highlight the top value_score listings with phone and URL.",
        )
        print(result.final_output)


if __name__ == "__main__":
    asyncio.run(main())
