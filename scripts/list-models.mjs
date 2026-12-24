// Lists the chat models available to your NVIDIA API key, so you can pick one to put
// in .env.local as NVIDIA_CHAT_MODEL. Embeddings run on Cohere (see .env.local.example),
// not NVIDIA, so embedding candidates here are only useful if you ever move back.
// Usage: npm run list-models

import { config } from "dotenv";
config({ path: ".env.local" });

const apiKey = process.env.NVIDIA_API_KEY;
if (!apiKey) {
  console.error("Set NVIDIA_API_KEY in .env.local first (get a free key at https://build.nvidia.com).");
  process.exit(1);
}

const res = await fetch("https://integrate.api.nvidia.com/v1/models", {
  headers: { Authorization: `Bearer ${apiKey}` },
});

if (!res.ok) {
  console.error(`Request failed (${res.status}): ${await res.text()}`);
  process.exit(1);
}

const { data } = await res.json();
const ids = data.map((m) => m.id).sort();

const nemotron = ids.filter((id) => /nemotron/i.test(id));
const embed = ids.filter((id) => /embed/i.test(id));
const other = ids.filter((id) => !nemotron.includes(id) && !embed.includes(id));

console.log(`\nFound ${ids.length} models available to your key.\n`);
console.log("Nemotron (chat) candidates for NVIDIA_CHAT_MODEL:");
nemotron.forEach((id) => console.log(`  ${id}`));
console.log("\nNVIDIA embedding models (not used — this app embeds via Cohere, see .env.local.example):");
embed.forEach((id) => console.log(`  ${id}`));
console.log(`\n(${other.length} other models also available — see build.nvidia.com for the full catalog.)`);
