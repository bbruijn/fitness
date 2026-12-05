#!/usr/bin/env node
/**
 * Ask a Venice chat model one question and print the answer. Also a quick check that the key works.
 *
 *   npm run chat
 *   npm run chat -- "Give me three cues for a good deadlift"
 *   npm run chat -- --model <id> "..."
 */
import { parseArgs } from 'node:util'
import { veniceClient } from './venice.mjs'

const DEFAULT_MODEL = 'zai-org-glm-5-2'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { model: { type: 'string', short: 'm', default: DEFAULT_MODEL } },
})
const prompt = positionals.join(' ').trim() || 'Reply with one short sentence confirming that you are reachable.'

try {
  const completion = await veniceClient().chat.completions.create({
    model: values.model,
    messages: [{ role: 'user', content: prompt }],
    // Venice otherwise adds its own system prompt, about 1,600 input tokens on every call.
    venice_parameters: { include_venice_system_prompt: false },
  })
  console.log(completion.choices[0]?.message?.content?.trim() || '(empty reply)')
  const { usage } = completion
  if (usage) console.error(`[${completion.model}: ${usage.prompt_tokens} tokens in, ${usage.completion_tokens} out]`)
} catch (error) {
  // The client's errors carry the HTTP status and Venice's own message.
  console.error(`Error: ${error.status ? `Venice answered ${error.status}. ` : ''}${error.message}`)
  process.exit(1)
}
