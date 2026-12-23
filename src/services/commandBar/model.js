/**
 * Prism — the ⌘K bar's model, prism-2b, through LiteLLM (an OpenAI-compatible API).
 *
 * Off unless configured. Environment variables:
 *   PRISM_COMMAND_BAR_MODEL_URL   - Base URL of the API, such as http://127.0.0.1:4000/v1. Turns the bar's model on.
 *   PRISM_COMMAND_BAR_MODEL       - The model's alias (default: prism-2b).
 *   PRISM_COMMAND_BAR_API_KEY     - Key for the API, if it asks for one.
 *   PRISM_COMMAND_BAR_TIMEOUT_MS  - How long to wait for an answer (default: 5000).
 *
 * The model was trained with one system prompt and the user's phrase alone (Prometeo's ds_v3):
 * it gets exactly that. Its answer is free-form here; a grammar (GBNF) to constrain it is
 * still to do.
 */

'use strict';

const fs   = require('fs');
const path = require('path');

const SYSTEM_PROMPT_PATH = path.join(__dirname, 'system-prompt.txt');
const DEFAULT_MODEL = 'prism-2b';
const DEFAULT_TIMEOUT_MS = 5000;

let systemPrompt = null;

/** messages[0].content of ds_v3's train.jsonl, byte for byte: a test checks its sha256. */
function readSystemPrompt() {
  if (systemPrompt === null) systemPrompt = fs.readFileSync(SYSTEM_PROMPT_PATH, 'utf8');
  return systemPrompt;
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {{ url: string, model: string, apiKey: string|null, timeoutMs: number }|null} Null when off.
 */
function modelConfig(env = process.env) {
  const url = (env.PRISM_COMMAND_BAR_MODEL_URL || '').trim();
  if (!url) return null;
  const timeoutMs = Number(env.PRISM_COMMAND_BAR_TIMEOUT_MS);
  return {
    url: url.replace(/\/+$/, ''),
    model: (env.PRISM_COMMAND_BAR_MODEL || '').trim() || DEFAULT_MODEL,
    apiKey: env.PRISM_COMMAND_BAR_API_KEY || null,
    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS,
  };
}

class ModelError extends Error {
  /** @param {'timeout'|'unreachable'|'http'|'bad_response'} kind */
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

/**
 * Ask the model what a phrase means.
 *
 * @param {{ url: string, model: string, apiKey: string|null, timeoutMs: number }} config
 * @param {string} phrase - What the person typed, as typed: the model was trained on it bare.
 * @returns {Promise<string>} The model's answer, raw.
 * @throws {ModelError}
 */
async function askModel(config, phrase) {
  let res;
  try {
    res = await fetch(`${config.url}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(config.apiKey && { Authorization: `Bearer ${config.apiKey}` }) },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'system', content: readSystemPrompt() }, { role: 'user', content: phrase }],
        temperature: 0,
        max_tokens: 512,
      }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });
  } catch (err) {
    if (err.name === 'TimeoutError') throw new ModelError('timeout', `The model did not answer within ${config.timeoutMs} ms.`);
    throw new ModelError('unreachable', `The model could not be reached: ${err.cause?.code ?? err.message}.`);
  }
  let body;
  try {
    body = await res.json();
  } catch (err) {
    if (err.name === 'TimeoutError') throw new ModelError('timeout', `The model did not answer within ${config.timeoutMs} ms.`);
    throw new ModelError('bad_response', `The model's API answered ${res.status} without JSON.`);
  }
  if (!res.ok) throw new ModelError('http', `The model's API answered ${res.status}.`);
  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new ModelError('bad_response', 'The model\'s API answered without a message.');
  return content;
}

module.exports = { DEFAULT_MODEL, DEFAULT_TIMEOUT_MS, ModelError, SYSTEM_PROMPT_PATH, askModel, modelConfig, readSystemPrompt };
