import { env } from "../config/env.js";

export class AgentError extends Error {
  constructor(message, { code = "AGENT_ERROR", status = 502 } = {}) {
    super(message);
    this.name = "AgentError";
    this.code = code;
    this.status = status;
  }
}

/**
 * Minimal OpenAI-compatible chat client for Groq. No SDK, no key in the
 * frontend, and no provider error body is echoed back to the browser.
 */
export function createGroqClient({
  apiKey = env.groqApiKey,
  baseUrl = env.groqBaseUrl,
  model = env.groqModel,
  timeoutMs = env.agentTimeoutMs,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!apiKey) {
    return {
      configured: false,
      model,
      async chat() {
        throw new AgentError(
          "The review copilot is not configured. Add GROQ_API_KEY to server/.env.",
          { code: "AGENT_NOT_CONFIGURED", status: 503 }
        );
      },
    };
  }

  return {
    configured: true,
    model,
    async chat({ messages, tools, toolChoice = "auto", temperature = env.agentTemperature }) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await fetchImpl(`${baseUrl}/chat/completions`, {
          method: "POST",
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages,
            ...(tools?.length ? { tools, tool_choice: toolChoice } : {}),
            temperature,
            max_tokens: 800,
            ...(model.includes("gpt-oss")
              ? { reasoning_effort: env.agentReasoningEffort }
              : {}),
          }),
        });
      } catch (err) {
        if (err.name === "AbortError") {
          throw new AgentError("The review copilot timed out. Try again.", {
            code: "AGENT_TIMEOUT",
            status: 504,
          });
        }
        throw new AgentError("The review copilot could not reach the AI service.", {
          code: "AGENT_UNREACHABLE",
          status: 502,
        });
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        // Never include the provider body in the client response: it can
        // contain request details. Log only the status and error code.
        let providerCode = "";
        try {
          const body = await response.text();
          const parsed = JSON.parse(body);
          providerCode = [parsed?.error?.type, parsed?.error?.code].filter(Boolean).join("/");
        } catch {
          // ignore unreadable provider bodies
        }
        console.warn(
          `[agent] Groq responded ${response.status}${providerCode ? ` (${providerCode})` : ""}`
        );

        const code =
          response.status === 401 || response.status === 403
            ? "AGENT_AUTH_FAILED"
            : response.status === 404
              ? "AGENT_MODEL_UNAVAILABLE"
              : response.status === 429
                ? "AGENT_RATE_LIMITED"
                : "AGENT_PROVIDER_ERROR";
        const message =
          code === "AGENT_AUTH_FAILED"
            ? "The AI service rejected the configured key. Check GROQ_API_KEY in server/.env."
            : code === "AGENT_MODEL_UNAVAILABLE"
              ? "The configured AI model is not available to this key. Set GROQ_MODEL to a model your Groq account can use."
              : code === "AGENT_RATE_LIMITED"
                ? "The AI service is rate-limiting requests. Try again shortly."
                : "The AI service returned an error. Try again.";
        throw new AgentError(message, { code, status: response.status === 429 ? 429 : 502 });
      }

      let data;
      try {
        data = await response.json();
      } catch {
        throw new AgentError("The AI service returned an unreadable response.", {
          code: "AGENT_BAD_RESPONSE",
          status: 502,
        });
      }

      const message = data?.choices?.[0]?.message;
      if (!message) {
        throw new AgentError("The AI service returned no message.", {
          code: "AGENT_BAD_RESPONSE",
          status: 502,
        });
      }
      if (data.usage?.total_tokens) {
        console.log(`[agent] Groq ${model} used ${data.usage.total_tokens} tokens`);
      }
      return { message, usage: data.usage || null };
    },
  };
}

export function toolCall(name, args = {}) {
  return {
    id: `call_${Math.random().toString(36).slice(2, 10)}`,
    type: "function",
    function: { name, arguments: JSON.stringify(args) },
  };
}
