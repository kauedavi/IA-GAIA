import { gemini, geminiFallbackModel, geminiModel } from "../config/gemini.js";
import { buildSystemInstruction } from "../agent/systemInstruction.js";
import { toolDeclarations, toolHandlers } from "../agent/tools/index.js";
import { performance } from "node:perf_hooks";
import { respondToLocalRoomIntent } from "./localRoomIntent.js";

const MAX_ROUNDS = 4;
const MAX_RETRIES = 3;
const MAX_ATTEMPTS_PER_MODEL = 2;
// Precisa ficar abaixo do limite do cliente (55s em client/src/features/assistant.js)
// para que o erro chegue ao usuário antes de o cliente cancelar a requisição.
const DEFAULT_CHAT_DEADLINE_MS = 45_000;
const GEMINI_MIN_REQUEST_TIMEOUT_MS = 10_000;
const configuredChatDeadline = Number(process.env.GEMINI_CHAT_DEADLINE_MS);
const CHAT_DEADLINE_MS = Number.isFinite(configuredChatDeadline) && configuredChatDeadline > 0
  ? Math.min(configuredChatDeadline, 300_000)
  : DEFAULT_CHAT_DEADLINE_MS;
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const RETRYABLE_ERROR_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "EAI_AGAIN",
  "ETIMEDOUT",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_SOCKET",
]);

export async function chatService(message, metrics, streamOptions = {}) {
  const localResponse = respondToLocalRoomIntent(message);
  if (localResponse) return localResponse;

  const deadline = performance.now() + CHAT_DEADLINE_MS;

  let contents = [{ role: "user", parts: [{ text: message }] }];
  let action = { type: "NONE" };

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    if (metrics) metrics.rounds += 1;
    const response = await generateWithFallback(contents, metrics, deadline, streamOptions);

    const calls = response.functionCalls || [];
    if (!calls.length) {
      return { message: response.text || "Não consegui gerar uma resposta.", action };
    }

    if (streamOptions.onStatus) {
      const progressLabels = [...new Set(calls.map(({ name }) => getToolProgressLabel(name)))];
      await streamOptions.onStatus(
        progressLabels.length === 1 ? progressLabels[0] : "Consultando informações…"
      );
    }

    const modelParts = response.candidates?.[0]?.content?.parts;
    contents.push({
      role: "model",
      parts: modelParts?.length
        ? modelParts
        : calls.map((call) => ({ functionCall: call }))
    });
    const functionParts = calls.map((call) => {
      const handler = toolHandlers[call.name];
      if (!handler) throw new Error(`Tool não registrada: ${call.name}`);
      const startedAt = performance.now();
      let result;
      try {
        result = handler(call.args || {}, metrics);
      } finally {
        if (metrics) {
          metrics.tools_called.push(call.name);
          metrics.tool_duration_ms += performance.now() - startedAt;
        }
      }
      const { action: resultAction, ...toolResponse } = result;
      if (resultAction) action = resultAction;
      if (metrics) {
        metrics.tool_response_bytes += Buffer.byteLength(JSON.stringify(toolResponse), "utf8");
      }
      return { functionResponse: { name: call.name, response: toolResponse } };
    });
    contents.push({ role: "user", parts: functionParts });
    if (streamOptions.onStatus) {
      await streamOptions.onStatus("Enviando os dados consultados ao Gemini…");
    }
  }

  throw new Error("Limite de chamadas de ferramentas excedido.");
}

function getToolProgressLabel(name) {
  switch (name) {
    case "consultar_horarios":
      return "Consultando os horários cadastrados…";
    case "consultar_rota":
      return "Consultando os dados da sala…";
    default:
      return "Consultando informações…";
  }
}

async function generateWithFallback(contents, metrics, deadline, streamOptions) {
  const models = [geminiModel, geminiFallbackModel].filter(
    (model, index, list) => model && list.indexOf(model) === index
  );
  // Alterna entre os modelos (principal → fallback → principal → fallback).
  // Um 503/429 costuma indicar sobrecarga do modelo, então trocar de modelo
  // imediatamente é mais eficaz do que insistir no mesmo.
  const attemptsPerModel = models.length > 1 ? MAX_ATTEMPTS_PER_MODEL : MAX_RETRIES;
  let lastError;

  for (let attempt = 0; attempt < attemptsPerModel; attempt += 1) {
    for (const [modelIndex, model] of models.entries()) {
      if (attempt > 0 && modelIndex === 0) {
        // Backoff apenas ao voltar a um modelo que já falhou.
        const retryDelay = 1000 * attempt;
        const delayMs = Math.min(retryDelay, deadline - performance.now());
        if (delayMs <= 0) throw createDeadlineError();
        if (metrics) metrics.gemini_retry_delay_ms += delayMs;
        await delay(delayMs);
      }

      const remainingMs = Math.floor(deadline - performance.now());
      if (remainingMs < GEMINI_MIN_REQUEST_TIMEOUT_MS) throw createDeadlineError();
      if (attempt === 0 && metrics && model !== models[0]) {
        metrics.fallback_attempted = true;
      }

      const startedAt = performance.now();
      if (metrics) {
        metrics.gemini_attempts += 1;
        if (attempt > 0) metrics.gemini_retries += 1;
        if (!metrics.models_used.includes(model)) metrics.models_used.push(model);
      }
      let outcome = "failure";
      let errorStatus = null;
      try {
        const request = {
          model,
          contents,
          config: {
            // Recalculado a cada chamada: o agente precisa saber que dia é hoje.
                        systemInstruction: buildSystemInstruction(),
            tools: toolDeclarations,
            temperature: 0.2,
            httpOptions: {
              timeout: remainingMs,
              retryOptions: { attempts: 1 },
            },
            ...(streamOptions.signal ? { abortSignal: streamOptions.signal } : {}),
          },
        };
        if (streamOptions.onStatus) {
          const status =
            attempt > 0
              ? "Tentando novamente no Gemini…"
              : model !== models[0]
                ? "Usando o modelo alternativo do Gemini…"
                : "Consultando o Gemini…";
          await streamOptions.onStatus(status);
        }
        const response = streamOptions.onText
          ? await generateStreamingResponse(request, streamOptions)
          : await gemini.models.generateContent(request);
        outcome = "success";
        if (metrics) {
          metrics.selected_model = model;
          if (model !== models[0]) metrics.fallback_used = true;
        }
        return response;
      } catch (error) {
        lastError = error;
        errorStatus = Number.isInteger(error?.status) ? error.status : null;
        if (streamOptions.signal?.aborted || error?.code === "CLIENT_DISCONNECTED") {
          outcome = "cancelled";
          throw error;
        }
        outcome = "failure";
        setTelemetryCategory(error, isTimeoutError(error) ? "gemini_timeout" : "gemini_failure");
        if (metrics) metrics.gemini_failures += 1;
        if (!isTransientError(error)) throw error;
      } finally {
        const duration = performance.now() - startedAt;
        if (metrics) {
          metrics.gemini_duration_ms += duration;
          metrics.gemini_calls.push({
            round: metrics.rounds,
            model,
            attempt: attempt + 1,
            duration_ms: Math.round(duration),
            outcome,
            status: errorStatus,
          });
        }
      }
    }
  }

  throw lastError;
}

async function generateStreamingResponse(request, { onText, onReset, signal }) {
  const stream = await gemini.models.generateContentStream(request);
  const parts = [];
  const functionCalls = [];
  let text = "";
  let hasEmittedText = false;

  try {
    for await (const chunk of stream) {
      if (signal?.aborted) throw createAbortError();

      const chunkParts = chunk.candidates?.[0]?.content?.parts || [];
      parts.push(...chunkParts);
      const calls = chunk.functionCalls?.length
        ? chunk.functionCalls
        : chunkParts.filter((part) => part.functionCall).map((part) => part.functionCall);
      if (calls.length) {
        functionCalls.push(...calls);
        if (hasEmittedText) {
          await onReset();
          hasEmittedText = false;
          text = "";
        }
        continue;
      }

      const chunkText = chunk.text || chunkParts
        .filter((part) => part.text && !part.thought)
        .map((part) => part.text)
        .join("");
      if (chunkText) {
        text += chunkText;
        hasEmittedText = true;
        await onText(chunkText);
      }
    }
  } catch (error) {
    if (hasEmittedText) await onReset();
    throw error;
  }

  return {
    text,
    functionCalls,
    candidates: parts.length ? [{ content: { parts } }] : [],
  };
}

function isTransientError(error) {
  if (RETRYABLE_STATUSES.has(error?.status)) return true;
  if (error?.name === "TimeoutError" || error?.name === "AbortError") return true;
  const codes = [error?.code, error?.cause?.code];
  return codes.some((code) => RETRYABLE_ERROR_CODES.has(code));
}

function isTimeoutError(error) {
  if (
    error?.name === "TimeoutError" ||
    error?.status === 408 ||
    error?.status === 504
  ) {
    return true;
  }
  const codes = [error?.code, error?.cause?.code];
  return codes.some((code) =>
    ["ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT"].includes(code)
  );
}

function setTelemetryCategory(error, category) {
  if (error && typeof error === "object" && Object.isExtensible(error)) {
    error.telemetryCategory = category;
  }
}

function createDeadlineError() {
  const error = new Error("Tempo limite de processamento excedido.");
  error.status = 503;
  error.telemetryCategory = "gemini_timeout";
  return error;
}

function createAbortError() {
  const error = new Error("Requisição interrompida.");
  error.name = "AbortError";
  return error;
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
