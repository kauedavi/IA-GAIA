import "./env.js";
import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  throw new Error("GEMINI_API_KEY não configurada.");
}

export const gemini = new GoogleGenAI({ apiKey });
export const geminiModel = process.env.GEMINI_MODEL || "gemini-3.8-flash";
export const geminiFallbackModel =
  process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite";

// GEMINI_FALLBACK_MODEL aceita um ou mais modelos separados por vírgula
// (ex.: "gemini-3.5-flash-lite,gemini-3.6-flash"). Cada modelo tem cota
// própria na API, então mais fallbacks = mais chances quando há 429.
export const geminiModels = [geminiModel, ...geminiFallbackModel.split(",")]
  .map((model) => model.trim())
  .filter((model, index, list) => model && list.indexOf(model) === index);
