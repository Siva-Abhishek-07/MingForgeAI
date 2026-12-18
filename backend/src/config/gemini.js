const { GoogleGenAI } = require('@google/genai');

let aiClient = null;
let roundRobinCounter = 0;
let openAiCooldownUntil = 0;

function isGeminiConfigured() {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim() && !key.includes('your_google_gemini_api_key'));
}

function isOpenAIConfigured() {
  const key = process.env.OPENAI_API_KEY;
  if (!key || !key.trim() || key.includes('your_openai_api_key')) return false;
  return Date.now() >= openAiCooldownUntil;
}

function isAnyAiConfigured() {
  return isGeminiConfigured() || isOpenAIConfigured();
}

function getGeminiClient() {
  if (!isGeminiConfigured()) return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
  }
  return aiClient;
}

function getGeminiModel() {
  return process.env.GEMINI_MODEL || 'gemini-2.5-flash';
}

function getOpenAIModel() {
  return process.env.OPENAI_MODEL || 'gpt-4o-mini';
}

async function runGeminiCall({ contents, config, timeoutMs, modelOverride }) {
  const client = getGeminiClient();
  if (!client) throw new Error('Gemini not configured');
  const model = modelOverride || getGeminiModel();
  const mergedConfig = { ...(config || {}) };
  if (model.includes('2.5') && !mergedConfig.thinkingConfig) {
    mergedConfig.thinkingConfig = { thinkingBudget: 0 };
  }
  const timer = new Promise((_, reject) =>
    setTimeout(() => reject(new Error(`Gemini timeout (${model})`)), timeoutMs)
  );
  return Promise.race([
    client.models.generateContent({ model, contents, config: mergedConfig }),
    timer,
  ]);
}

async function runOpenAICall({ contents, config, timeoutMs }) {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('OpenAI not configured');
  const model = getOpenAIModel();

  const promptText =
    typeof contents === 'string'
      ? contents
      : JSON.stringify(contents);

  const body = {
    model,
    messages: [{ role: 'user', content: promptText }],
    temperature: 0.35,
  };
  if (config?.responseMimeType === 'application/json') {
    body.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `OpenAI HTTP ${res.status}`);
    }
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content || '';
    return { text, provider: 'openai', model };
  } finally {
    clearTimeout(timer);
  }
}

async function generateWithTimeout({ contents, config, timeoutMs = 15000 }) {
  const hasGemini = isGeminiConfigured();
  const hasOpenAI = isOpenAIConfigured();

  if (!hasGemini && !hasOpenAI) {
    throw new Error('No AI provider configured (GEMINI_API_KEY or OPENAI_API_KEY)');
  }

  // Round-robin when both providers are configured (only for string prompts; multimodal PDF OCR uses Gemini)
  const isMultimodal = Array.isArray(contents);
  let useOpenAIFirst = false;
  if (hasGemini && hasOpenAI && !isMultimodal) {
    useOpenAIFirst = roundRobinCounter % 2 === 1;
    roundRobinCounter += 1;
  } else if (!hasGemini && hasOpenAI) {
    useOpenAIFirst = true;
  }

    if (useOpenAIFirst) {
    try {
      return await runOpenAICall({ contents, config, timeoutMs });
    } catch (openAiErr) {
      if (/no credits|billing|insufficient_quota/i.test(openAiErr?.message || '')) {
        openAiCooldownUntil = Date.now() + 10 * 60 * 1000;
      }
      if (hasGemini) {
        console.warn(`OpenAI failed (${openAiErr.message}), failing over to Gemini...`);
        return await runGeminiCall({ contents, config, timeoutMs });
      }
      throw openAiErr;
    }
  }

  try {
    const res = await runGeminiCall({ contents, config, timeoutMs });
    return { ...res, text: res.text, provider: 'gemini' };
  } catch (geminiErr) {
    if (hasOpenAI && !isMultimodal) {
      console.warn(`Gemini failed (${geminiErr.message}), failing over to OpenAI...`);
      return await runOpenAICall({ contents, config, timeoutMs });
    }
    const isTransient = /429|503|quota|resource_exhausted|rate|unavailable|high demand|overloaded/i.test(
      geminiErr?.message || ''
    );
    if (isTransient) {
      await new Promise((r) => setTimeout(r, 1000));
      const res = await runGeminiCall({ contents, config, timeoutMs, modelOverride: 'gemini-2.5-flash-lite' });
      return { ...res, text: res.text, provider: 'gemini' };
    }
    throw geminiErr;
  }
}

module.exports = {
  isGeminiConfigured,
  isOpenAIConfigured,
  isAnyAiConfigured,
  getGeminiClient,
  getGeminiModel,
  getOpenAIModel,
  generateWithTimeout,
};
