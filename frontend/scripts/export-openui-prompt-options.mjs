// Export the Averta OpenUI prompt options to JSON so the Python backend can
// build the OpenUI Gateway (cloud: true) system prompt from the generated
// library spec without needing Node at runtime.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { avertaPromptOptions } from "../src/lib/openuiPromptOptions.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../../src/churnguard/api/assistant_prompt_options.json");
const options = {
  preamble: avertaPromptOptions.preamble,
  additionalRules: avertaPromptOptions.additionalRules,
  examples: avertaPromptOptions.examples,
};
fs.writeFileSync(out, JSON.stringify(options, null, 2) + "\n", "utf8");
console.log(`Wrote ${out}`);
