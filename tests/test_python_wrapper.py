import json
import pathlib
import sys
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "python"))

import redfin_apify_mcp as mcp  # noqa: E402

SAMPLE_PATH = REPO_ROOT / "examples" / "live-sample-listings.json"


class TestRedfinPythonMcp(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.sample_rows = json.loads(SAMPLE_PATH.read_text(encoding="utf-8"))

    def test_live_sample_is_valid(self) -> None:
        self.assertEqual(len(self.sample_rows), 3)
        ids = {row["rental_id"] for row in self.sample_rows}
        self.assertIn("281087f6-790e-4a55-ba9d-154f771379d0", ids)
        self.assertEqual(self.sample_rows[0]["city"], "San Francisco")
        self.assertEqual(self.sample_rows[0]["value_score"], 43)

    def test_rpc_initialize_and_tools_list(self) -> None:
        init = mcp.handle_rpc_message({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
        self.assertEqual(init["result"]["serverInfo"]["name"], mcp.SERVER_NAME)
        self.assertEqual(init["result"]["serverInfo"]["version"], mcp.SERVER_VERSION)

        listed = mcp.handle_rpc_message({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
        names = [t["name"] for t in listed["result"]["tools"]]
        self.assertEqual(
            names,
            [
                "search_redfin_rentals",
                "monitor_redfin_rent_changes",
                "get_redfin_listing_details",
                "summarize_redfin_rental_market",
            ],
        )

    def test_search_monitor_urls_and_summary(self) -> None:
        seen = []

        def fake_post(url: str, headers: dict[str, str], body: bytes) -> tuple[int, str]:
            seen.append((url, headers, json.loads(body.decode("utf-8"))))
            return 200, json.dumps(self.sample_rows)

        res = mcp.handle_tool_call(
            "search_redfin_rentals",
            {"location": "San Francisco, CA", "propertyType": "houses", "maxListings": 3, "maxTotalChargeUsd": 0.25},
            token="tok",
            http_post=fake_post,
        )
        self.assertEqual(res["count"], 3)
        self.assertIn("maxTotalChargeUsd=0.25", seen[0][0])

        mon = mcp.handle_tool_call(
            "monitor_redfin_rent_changes",
            {"location": "San Francisco, CA", "monitorId": "sf-watch", "firstRunMode": "seedOnly"},
            token="tok",
            http_post=fake_post,
        )
        self.assertTrue(mon["query"]["onlyChanges"])
        self.assertEqual(mon["query"]["monitorId"], "sf-watch")
        self.assertEqual(mon["query"]["firstRunMode"], "seedOnly")

        details = mcp.handle_tool_call(
            "get_redfin_listing_details",
            {"listingUrls": ["https://www.redfin.com/CA/San-Francisco/109-Marview-Way-94131/home/1878485"]},
            token="tok",
            http_post=fake_post,
        )
        self.assertEqual(details["query"]["mode"], "urls")
        self.assertEqual(details["count"], 3)

        summary = mcp.summarize_market(self.sample_rows, {"location": "San Francisco, CA"})
        self.assertEqual(summary["totalListings"], 3)
        self.assertEqual(summary["rentMinUsd"], 1695.0)
        self.assertEqual(summary["rentMedianMinUsd"], 2795.0)
        self.assertEqual(summary["rentMaxUsd"], 2995.0)
        self.assertEqual(summary["avgValueScore"], 40.0)
        self.assertEqual(summary["topDeals"][0]["value_score"], 43)

    def test_validation_errors(self) -> None:
        with self.assertRaises(ValueError):
            mcp.build_search_payload({"minPrice": 4000, "maxPrice": 2000})
        with self.assertRaises(ValueError):
            mcp.build_direct_urls_payload({"listingUrls": ["https://example.com/not-redfin"]})
        with self.assertRaises(ValueError):
            mcp.build_monitor_payload({"firstRunMode": "invalid"})

    def test_metadata_and_hygiene(self) -> None:
        server = json.loads((REPO_ROOT / "server.json").read_text(encoding="utf-8"))
        self.assertEqual(server["name"], "io.github.benthepythondev00/redfin-rental-scraper")
        self.assertEqual(server["version"], "1.1.0")
        self.assertEqual(server["websiteUrl"], mcp.ACTOR_URL)

        glama = json.loads((REPO_ROOT / "glama.json").read_text(encoding="utf-8"))
        self.assertIn("benthepythondev00", glama["maintainers"])

        schema = json.loads((REPO_ROOT / "schema.jsonld").read_text(encoding="utf-8"))
        self.assertEqual(schema["@context"], "https://schema.org")
        self.assertEqual(schema["@graph"][0]["@type"], "SoftwareSourceCode")

        llms = (REPO_ROOT / "llms.txt").read_text(encoding="utf-8")
        self.assertIn(mcp.ACTOR_URL, llms)
        self.assertIn(mcp.HOSTED_MCP_URL, llms)

        for path in REPO_ROOT.rglob("*"):
            if not path.is_file() or "__pycache__" in path.parts or ".git" in path.parts:
                continue
            rel = path.relative_to(REPO_ROOT).as_posix()
            if rel.startswith(("examples/", "tests/")):
                continue
            text = path.read_text(encoding="utf-8", errors="ignore")
            self.assertNotIn("\u2014", text, f"em dash found in {rel}")
            self.assertNotIn("\u2013", text, f"en dash found in {rel}")


if __name__ == "__main__":
    unittest.main()
