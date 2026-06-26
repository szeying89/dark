import OpenAI from "openai";

let _client: OpenAI | null = null;

export function getOpenAIClient(): OpenAI {
  if (!_client) {
    const apiKey = process.env.OPENAI_API_KEY;
    const baseURL = process.env.OPENAI_BASE_URL;
    _client = new OpenAI({
      apiKey: apiKey ?? "placeholder",
      ...(baseURL ? { baseURL } : {}),
    });
  }
  return _client;
}

export const MODEL = process.env.OPENAI_MODEL ?? "gpt-5.4";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/**
 * Deterministic LLM call (temperature=0) for agent use.
 * Returns parsed JSON if the response is valid JSON, otherwise raw text.
 */
export async function deterministicChat(
  messages: ChatMessage[],
  options?: { maxTokens?: number; responseFormat?: "json" | "text" }
): Promise<string> {
  const client = getOpenAIClient();
  const response = await client.chat.completions.create({
    model: MODEL,
    temperature: 0,
    max_tokens: options?.maxTokens ?? 4096,
    messages,
    ...(options?.responseFormat === "json"
      ? { response_format: { type: "json_object" } }
      : {}),
  });
  return response.choices[0]?.message?.content ?? "";
}

export type { OpenAI };
