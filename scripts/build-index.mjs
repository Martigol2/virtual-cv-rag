// Chunks the EN/ES knowledge files by heading, embeds each chunk with the Cohere
// embeddings API, and writes src/data/index.json for the chat API to search.
// Usage: npm run build:index

import { readFileSync, writeFileSync } from "node:fs";
import { config } from "dotenv";
config({ path: ".env.local" });

const apiKey = process.env.COHERE_API_KEY;
const embedModel = process.env.COHERE_EMBED_MODEL || "embed-multilingual-v3.0";
if (!apiKey) {
  console.error("Set COHERE_API_KEY in .env.local first (free trial key: dashboard.cohere.com/api-keys).");
  process.exit(1);
}

const SOURCES = [
  { file: "../src/data/knowledge.md", lang: "en" },
  { file: "../src/data/knowledge_es.md", lang: "es" },
];

// Headings whose chunk should always be included in context regardless of similarity
// score — baseline facts (like "is he currently employed?") that a recruiter might
// phrase in ways that don't embed close to the chunk itself, but that the bot should
// never get wrong by omission.
const PINNED_HEADINGS = ["Current employment status", "Situación laboral actual"];

// Split on level-2 and level-3 headings ("## ..." / "### ..."), so each role/entry
// under a broad section (e.g. "Work experience") becomes its own chunk. Each level-3
// chunk is prefixed with its parent level-2 heading for context.
function chunkMarkdown(source) {
  const lines = source.split("\n");
  const chunks = [];
  let current = [];
  let currentH2 = "";

  function flush() {
    const text = current.join("\n").trim();
    if (text) {
      const pinned = PINNED_HEADINGS.some((h) => currentH2.startsWith(h));
      chunks.push({ text, pinned });
    }
    current = [];
  }

  for (const line of lines) {
    if (/^## /.test(line)) {
      flush();
      currentH2 = line.replace(/^##\s+/, "");
      current.push(line);
    } else if (/^### /.test(line)) {
      flush();
      current.push(`## ${currentH2}`, line);
    } else {
      current.push(line);
    }
  }
  flush();
  return chunks;
}

const allChunks = [];
for (const { file, lang } of SOURCES) {
  const source = readFileSync(new URL(file, import.meta.url), "utf-8");
  for (const { text, pinned } of chunkMarkdown(source)) {
    allChunks.push({ lang, text, pinned });
  }
}

console.log(`Embedding ${allChunks.length} chunks (EN + ES) with ${embedModel}...`);

// Cohere caps embed requests at 96 texts per call — batch to stay under that.
const BATCH_SIZE = 90;
const embeddings = [];
for (let i = 0; i < allChunks.length; i += BATCH_SIZE) {
  const batch = allChunks.slice(i, i + BATCH_SIZE);
  const res = await fetch("https://api.cohere.com/v1/embed", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: embedModel,
      texts: batch.map((c) => c.text),
      input_type: "search_document",
    }),
  });

  if (!res.ok) {
    console.error(`Embeddings request failed (${res.status}): ${await res.text()}`);
    process.exit(1);
  }

  const { embeddings: batchEmbeddings } = await res.json();
  embeddings.push(...batchEmbeddings);
}

const indexed = allChunks.map((c, i) => ({ ...c, embedding: embeddings[i] }));

writeFileSync(
  new URL("../src/data/index.json", import.meta.url),
  JSON.stringify({ model: embedModel, chunks: indexed }, null, 2)
);

console.log(`Wrote src/data/index.json with ${indexed.length} chunks.`);
