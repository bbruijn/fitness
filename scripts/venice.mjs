/**
 * Shared Venice API setup for the scripts in this folder: the base URL, the key from the environment and an
 * OpenAI-style client. Venice is OpenAI-compatible, so the standard client works once it points at Venice.
 *
 * These scripts run in Node on your own machine. The key must never reach the app in the browser.
 */
import { existsSync } from 'node:fs'
import OpenAI from 'openai'

export const VENICE_BASE_URL = 'https://api.venice.ai/api/v1'

/**
 * The API key from VENICE_API_KEY. A value in the shell wins, then .env.local, then .env (both in the project
 * root and ignored by git). Exits with an explanation when there is none.
 */
export function veniceKey() {
  for (const file of ['.env.local', '.env']) {
    // loadEnvFile leaves variables that are already set alone, so earlier sources win.
    if (existsSync(file)) process.loadEnvFile(file)
  }
  const key = process.env.VENICE_API_KEY
  if (!key) {
    console.error('Error: VENICE_API_KEY is not set. Copy .env.example to .env and fill in your key.')
    process.exit(1)
  }
  return key
}

/** An OpenAI-style client that talks to Venice. */
export function veniceClient() {
  return new OpenAI({ baseURL: VENICE_BASE_URL, apiKey: veniceKey() })
}
