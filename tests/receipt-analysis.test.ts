import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { NextRequest } from "next/server";

function candidate(text: string, finishReason = "STOP") {
  return Response.json({ candidates: [{ finishReason, content: { parts: [{ text }] } }] });
}

test("receipt analysis returns Gemini diagnostics and preserves extracted items", async (suite) => {
  const directory = mkdtempSync(join(tmpdir(), "fin-receipt-analysis-"));
  const apiKey = "test-gemini-key";
  process.env.DATABASE_PATH = join(directory, "finance.db");
  process.env.FINANCE_MCP_KEY = "test-receipt-service-key";
  process.env.GOOGLE_GEMINI_API_KEY = apiKey;
  const fixture = new Database(process.env.DATABASE_PATH);
  let closeDatabase: (() => void) | undefined;
  try {
    fixture.exec(readFileSync("drizzle/0000_cloudy_vision.sql", "utf8"));
    fixture.exec("INSERT INTO users VALUES (1, 'receipt-test', 'test')");
    const { sqlite } = await import("../app/lib/db/drizzle");
    closeDatabase = () => sqlite.close();
    const { POST } = await import("../app/api/receipts/analyze/route");

    async function analyze(...responses: Response[]) {
      const fetch = suite.mock.method(globalThis, "fetch", async () => {
        const response = responses.shift();
        assert.ok(response, "Unexpected Gemini request");
        return response;
      });
      try {
        const form = new FormData();
        form.set("receipt", new File(["mock-image"], "receipt.png", { type: "image/png" }));
        const response = await POST(new NextRequest("http://localhost/api/receipts/analyze", {
          method: "POST",
          headers: { "x-api-key": process.env.FINANCE_MCP_KEY! },
          body: form,
        }));
        assert.equal(responses.length, 0);
        return { status: response.status, body: await response.json() };
      } finally {
        fetch.mock.restore();
      }
    }

    await suite.test("reports API key and quota errors without raw provider content", async () => {
      const upstream = (status: number, reason?: string) => Response.json({
        error: { message: `Provider echoed ${apiKey} and mock-image`, details: [{ reason }] },
      }, { status });
      const badKey = await analyze(upstream(400, "API_KEY_INVALID"));
      assert.equal(badKey.status, 500);
      assert.equal(badKey.body.success, false);
      assert.match(badKey.body.error, /rejected the API key/);
      assert.deepEqual(badKey.body.diagnostic, {
        stage: "extraction", model: "gemini-2.5-flash", code: "provider_error", upstreamStatus: 400,
        upstreamReason: "API_KEY_INVALID",
      });
      assert.doesNotMatch(JSON.stringify(badKey.body), /test-gemini-key|mock-image/);

      const quota = await analyze(upstream(429));
      assert.match(quota.body.error, /quota or rate limit/);
      assert.equal(quota.body.diagnostic.upstreamStatus, 429);
    });

    await suite.test("reports blocked, truncated, empty, malformed, and invalid output", async () => {
      const cases: Array<[Response, string, RegExp]> = [
        [Response.json({ promptFeedback: { blockReason: "SAFETY" } }), "response_blocked", /SAFETY/],
        [candidate('{"lineItems": [', "MAX_TOKENS"), "output_truncated", /MAX_TOKENS/],
        [candidate(""), "empty_output", /returned no text/],
        [candidate('{"lineItems": ['), "invalid_json", /malformed JSON/],
        [candidate('{"totalAmount": 500, "lineItems": [null]}'), "invalid_data", /line item 1/],
      ];
      for (const [response, code, message] of cases) {
        const { status, body } = await analyze(response);
        assert.equal(status, 500);
        assert.equal(body.diagnostic.code, code);
        assert.match(body.error, message);
      }
      const empty = await analyze(candidate('{"totalAmount": 0, "lineItems": []}'));
      assert.equal(empty.status, 400);
      assert.equal(empty.body.diagnostic.code, "no_items");
    });

    await suite.test("returns a warning when name standardization fails", async () => {
      const receipt = '{"totalAmount": 500, "lineItems": [{"name": "Organic Milk", "amount": 500}]}';
      const result = await analyze(candidate(receipt), candidate("", "MAX_TOKENS"));
      assert.equal(result.status, 200);
      assert.equal(result.body.success, true);
      assert.equal(result.body.lineItems[0].name, "Organic Milk");
      assert.deepEqual(result.body.warnings[0].diagnostic, {
        stage: "name_standardization", model: "gemini-2.5-flash-lite",
        code: "output_truncated", finishReason: "MAX_TOKENS",
      });
      const success = await analyze(candidate(receipt), candidate('{"items":[{"index":0,"standardizedName":"牛奶"}]}'));
      assert.equal(success.status, 200);
      assert.equal(success.body.lineItems[0].name, "牛奶");
      assert.equal(success.body.warnings, undefined);
    });
  } finally {
    closeDatabase?.();
    fixture.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
