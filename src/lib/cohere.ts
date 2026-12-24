const BASE_URL = "https://api.cohere.com/v1";

function apiKey(): string {
  const key = process.env.COHERE_API_KEY;
  if (!key) {
    throw new Error("COHERE_API_KEY is not set. Add it to .env.local.");
  }
  return key;
}

export async function embedTexts(
  texts: string[],
  inputType: "query" | "passage"
): Promise<number[][]> {
  const model = process.env.COHERE_EMBED_MODEL || "embed-multilingual-v3.0";

  const res = await fetch(`${BASE_URL}/embed`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      texts,
      input_type: inputType === "query" ? "search_query" : "search_document",
    }),
  });

  if (!res.ok) {
    throw new Error(`Cohere embeddings request failed (${res.status}): ${await res.text()}`);
  }

  const data = (await res.json()) as { embeddings: number[][] };
  return data.embeddings;
}
