import {
  BlockReason,
  FinishReason,
  GoogleGenerativeAI,
  GoogleGenerativeAIAbortError,
  GoogleGenerativeAIFetchError,
  GoogleGenerativeAIResponseError,
  type Part,
} from "@google/generative-ai";
import type { ReceiptAnalysisDiagnostic } from "../../../lib/types/receipt";

const models = {
  extraction: "gemini-2.5-flash",
  name_standardization: "gemini-2.5-flash-lite",
};

type Stage = ReceiptAnalysisDiagnostic["stage"];
type Code = ReceiptAnalysisDiagnostic["code"];
type Details = Omit<ReceiptAnalysisDiagnostic, "stage" | "model" | "code">;

export class ReceiptAiError extends Error {
  readonly diagnostic: ReceiptAnalysisDiagnostic;

  constructor(stage: Stage, code: Code, message: string, details?: Details) {
    const operation = stage === "extraction" ? "Receipt extraction" : "Item name standardization";
    super(`${operation} with Gemini (${models[stage]}) failed. ${message}`);
    this.diagnostic = { stage, model: models[stage], code, ...details };
  }
}

function describeRequestError(error: unknown, stage: Stage): ReceiptAiError {
  if (error instanceof GoogleGenerativeAIAbortError) {
    return new ReceiptAiError(stage, "request_aborted", "The Gemini request was interrupted. Try again.");
  }
  if (error instanceof SyntaxError) {
    return new ReceiptAiError(stage, "invalid_json", "The Gemini API returned an unreadable response.");
  }
  if (!(error instanceof GoogleGenerativeAIFetchError)) {
    return new ReceiptAiError(stage, "provider_error", "The request to Gemini failed before it returned a result.");
  }

  const status = error.status;
  const keyError = Array.isArray(error.errorDetails) && error.errorDetails.find(
    (detail) => detail?.reason === "API_KEY_INVALID" || detail?.reason === "API_KEY_EXPIRED"
  );
  let message: string;
  if (keyError) {
    message = "Gemini rejected the API key. Check GOOGLE_GEMINI_API_KEY.";
  } else {
    switch (status) {
      case 400:
        message = stage === "extraction"
          ? "Gemini rejected the request. Check the receipt image format and size."
          : "Gemini rejected the item name request.";
        break;
      case 401:
      case 403:
        message = "Gemini denied access. Check the API key and project permissions.";
        break;
      case 404:
        message = "Gemini could not find the configured model.";
        break;
      case 413:
        message = "Gemini rejected the request because it was too large.";
        break;
      case 429:
        message = "Gemini reached a quota or rate limit. Check the project quota or try again later.";
        break;
      default:
        message = status && status >= 500
          ? "The Gemini service returned an error. Try again later."
          : "Gemini returned an HTTP error.";
    }
  }
  const details = { upstreamStatus: status, upstreamReason: keyError ? keyError.reason : undefined };
  return new ReceiptAiError(stage, "provider_error", status ? `HTTP ${status}. ${message}` : message, details);
}

export async function generateGeminiJson(
  client: GoogleGenerativeAI | null,
  stage: Stage,
  contents: string | Array<string | Part>,
): Promise<unknown> {
  if (!client) {
    throw new ReceiptAiError(stage, "missing_api_key", "Set GOOGLE_GEMINI_API_KEY on the server.");
  }
  const model = client.getGenerativeModel({
    model: models[stage],
    ...(stage === "name_standardization" && {
      generationConfig: { temperature: 0.3, maxOutputTokens: 2048, responseMimeType: "application/json" },
    }),
  });
  const { response } = await model.generateContent(contents).catch((error: unknown) => {
    throw describeRequestError(error, stage);
  });

  const blockReason = response.promptFeedback?.blockReason;
  if (blockReason && blockReason !== BlockReason.BLOCKED_REASON_UNSPECIFIED) {
    const reason = Object.values(BlockReason).includes(blockReason) ? blockReason : BlockReason.OTHER;
    throw new ReceiptAiError(stage, "response_blocked", `Gemini blocked the request (${reason}).`, { blockReason: reason });
  }
  const finishReason = response.candidates?.[0]?.finishReason;
  if (finishReason === FinishReason.MAX_TOKENS) {
    throw new ReceiptAiError(stage, "output_truncated",
      "Gemini reached its output token limit before it finished the response (MAX_TOKENS).", { finishReason });
  }
  if (finishReason && finishReason !== FinishReason.STOP && finishReason !== FinishReason.FINISH_REASON_UNSPECIFIED) {
    const reason = Object.values(FinishReason).includes(finishReason) ? finishReason : FinishReason.OTHER;
    throw new ReceiptAiError(stage, "generation_stopped", `Gemini stopped generating the response (${reason}).`, { finishReason: reason });
  }

  let text: string;
  try {
    text = response.text().trim();
  } catch (error) {
    if (error instanceof GoogleGenerativeAIResponseError) {
      throw new ReceiptAiError(stage, "empty_output", "Gemini returned no usable text.", { finishReason });
    }
    throw error;
  }
  if (!text) {
    throw new ReceiptAiError(stage, "empty_output", "Gemini returned no text.", { finishReason });
  }

  const jsonMatch = text.match(/```json\n?([\s\S]*?)\n?```/) || text.match(/\{[\s\S]*\}/);
  try {
    return JSON.parse(jsonMatch?.[1] ?? jsonMatch?.[0] ?? text);
  } catch {
    throw new ReceiptAiError(stage, "invalid_json", "Gemini returned malformed JSON.", { finishReason });
  }
}
