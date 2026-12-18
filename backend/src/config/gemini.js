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
