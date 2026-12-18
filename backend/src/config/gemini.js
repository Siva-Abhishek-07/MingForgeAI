const { GoogleGenAI } = require('@google/genai');

let aiClient = null;

function isGeminiConfigured() {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim() && !key.includes('your_google_gemini_api_key'));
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

async function generateWithTimeout({ contents, config, timeoutMs = 12000 }) {
  const client = getGeminiClient();
  if (!client) throw new Error('Gemini not configured');

  const primaryModel = getGeminiModel();
  const runCall = (model) => {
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
  };

  try {
    return await runCall(primaryModel);
  } catch (err) {
    const isTransient = /429|503|quota|resource_exhausted|rate|unavailable|high demand|overloaded/i.test(
      err?.message || ''
    );
    if (isTransient) {
      console.warn(`Gemini transient error on "${primaryModel}", retrying with gemini-2.5-flash-lite after 1.2s...`);
      await new Promise((r) => setTimeout(r, 1200));
      return await runCall('gemini-2.5-flash-lite');
    }
    if (primaryModel !== 'gemini-2.5-flash') {
      console.warn(`Primary model "${primaryModel}" failed (${err.message}), retrying gemini-2.5-flash`);
      return await runCall('gemini-2.5-flash');
    }
    throw err;
  }
}

module.exports = {
  isGeminiConfigured,
  getGeminiClient,
  getGeminiModel,
  generateWithTimeout,
};
