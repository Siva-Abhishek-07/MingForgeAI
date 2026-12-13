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

module.exports = {
  isGeminiConfigured,
  getGeminiClient,
  getGeminiModel,
};
