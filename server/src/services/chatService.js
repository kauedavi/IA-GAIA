import { gemini, geminiModels } from "../config/gemini.js";
import { systemInstruction } from "../agent/systemInstruction.js";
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
// Teto por chamada: impede que uma única chamada travada consuma o prazo inteiro.
const configuredAttemptTimeout = Number(process.env.GEMINI_ATTEMPT_TIMEOUT_MS);
const GEMINI_ATTEMPT_TIMEOUT_MS = Number.isFinite(configuredAttemptTimeout) && configuredAttemptTimeout > 0
  ? Math.max(configuredAttemptTimeout, GEMINI_MIN_REQUEST_TIMEOUT_MS)
  : 20_000;
// Circuit breaker: após uma falha, o modelo fica em "cooldown" e é evitado
// (inclusive por outras requisições) até o tempo indicado.
const COOLDOWN_NETWORK_MS = 1_000;
const COOLDOWN_SERVER_ERROR_MS = 2_000;
const COOLDOWN_TIMEOUT_MS = 15_000;
const COOLDOWN_RATE_LIMIT_DEFAULT_MS = 30_000;
const COOLDOWN_RATE_LIMIT_MAX_MS = 300_000;
// Se todos os modelos estiverem em cooldown, espera no máximo isso antes de desistir.
const MAX_COOLDOWN_WAIT_MS = 5_000;
const modelHealth = new Map();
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

export async function chatService(message, metrics, streamOptions = {}, history = []) {
  const localResponse = respondToLocalRoomIntent(message);
  if (localResponse) return localResponse;

  const deadline = performance.now() + CHAT_DEADLINE_MS;

  let contents = [...history, { role: "user", parts: [{ text: message }] }];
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
    const functionParts = [];
    for (const call of calls) {
      const handler = toolHandlers[call.name];
      if (!handler) throw new Error(`Tool não registrada: ${call.name}`);
      const startedAt = performance.now();
      let result;
      try {
        result = await handler(call.args || {}, metrics);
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
      functionParts.push({ functionResponse: { name: call.name, response: toolResponse } });
    }
    contents.push({ role: "user", parts: functionParts });
    if (streamOptions.onStatus) {
      await streamOptions.onStatus("G.A.I.A está processando os dados consultados…");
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
  const models = geminiModels;
  // Alterna entre os modelos (principal → fallback → principal → fallback),
  // pulando os que estão em cooldown. Um 503/429 indica sobrecarga ou cota
  // esgotada do modelo, então trocar de modelo é mais eficaz do que insistir.
  const maxAttemptsPerModel = models.length > 1 ? MAX_ATTEMPTS_PER_MODEL : MAX_RETRIES;
  const attemptsByModel = new Map();
  let lastError;

  while (true) {
    const model = await pickModel(models, attemptsByModel, maxAttemptsPerModel, deadline, metrics, lastError);
    const attempt = attemptsByModel.get(model) || 0;
    attemptsByModel.set(model, attempt + 1);

    const remainingMs = Math.floor(deadline - performance.now());
    if (remainingMs < GEMINI_MIN_REQUEST_TIMEOUT_MS) throw lastError || createDeadlineError();
    if (metrics && model !== models[0]) metrics.fallback_attempted = true;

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
          systemInstruction,
          tools: toolDeclarations,
          temperature: 0.2,
          httpOptions: {
            timeout: Math.min(remainingMs, GEMINI_ATTEMPT_TIMEOUT_MS),
            retryOptions: { attempts: 1 },
          },
          ...(streamOptions.signal ? { abortSignal: streamOptions.signal } : {}),
        },
      };
      if (streamOptions.onStatus) {
        const status =
          attempt > 0
            ? "G.A.I.A está tentando novamente…"
            : model !== models[0]
              ? "G.A.I.A está tentando um modelo alternativo…"
              : "G.A.I.A está pensando…";
        await streamOptions.onStatus(status);
      }
      const response = streamOptions.onText
        ? await generateStreamingResponse(request, streamOptions)
        : await gemini.models.generateContent(request);
      outcome = "success";
      modelHealth.delete(model);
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
      markModelUnhealthy(model, error);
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

// Escolhe o próximo modelo: o disponível (fora de cooldown) com menos tentativas
// nesta requisição, respeitando a ordem configurada. Se todos estiverem em
// cooldown, espera o mais próximo liberar (até MAX_COOLDOWN_WAIT_MS) ou desiste.
async function pickModel(models, attemptsByModel, maxAttemptsPerModel, deadline, metrics, lastError) {
  const eligible = models.filter((model) => (attemptsByModel.get(model) || 0) < maxAttemptsPerModel);
  if (!eligible.length) throw lastError || createDeadlineError();

  const byFewestAttempts = (a, b) => (attemptsByModel.get(a) || 0) - (attemptsByModel.get(b) || 0);
  const now = Date.now();
  const available = eligible.filter((model) => getCooldownUntil(model) <= now);
  if (available.length) return available.sort(byFewestAttempts)[0];

  const next = [...eligible].sort((a, b) => getCooldownUntil(a) - getCooldownUntil(b))[0];
  const waitMs = getCooldownUntil(next) - now;
  const timeLeftAfterWait = deadline - performance.now() - waitMs;
  if (waitMs > MAX_COOLDOWN_WAIT_MS || timeLeftAfterWait < GEMINI_MIN_REQUEST_TIMEOUT_MS) {
    throw lastError || createCooldownError(modelHealth.get(next)?.status);
  }
  if (metrics) metrics.gemini_retry_delay_ms += waitMs;
  await delay(waitMs);
  return next;
}

function getCooldownUntil(model) {
  return modelHealth.get(model)?.until || 0;
}

function markModelUnhealthy(model, error) {
  let cooldownMs = COOLDOWN_NETWORK_MS;
  if (error?.status === 429) {
    cooldownMs = getRetryDelayMs(error) ?? COOLDOWN_RATE_LIMIT_DEFAULT_MS;
  } else if (isTimeoutError(error)) {
    cooldownMs = COOLDOWN_TIMEOUT_MS;
  } else if (error?.status >= 500) {
    cooldownMs = COOLDOWN_SERVER_ERROR_MS;
  }
  cooldownMs = Math.min(Math.max(cooldownMs, COOLDOWN_NETWORK_MS), COOLDOWN_RATE_LIMIT_MAX_MS);
  const status = Number.isInteger(error?.status) ? error.status : 503;
  modelHealth.set(model, { until: Date.now() + cooldownMs, status });
}

// O 429 do Gemini informa quanto esperar (RetryInfo.retryDelay, ex.: "37s",
// ou "Please retry in 37.5s" na mensagem).
function getRetryDelayMs(error) {
  const text = typeof error?.message === "string" ? error.message : "";
  const match =
    text.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/) ||
    text.match(/retry in (\d+(?:\.\d+)?)\s*s/i);
  return match ? Math.ceil(Number(match[1]) * 1000) : null;
}

export function resetGeminiModelHealth() {
  modelHealth.clear();
}

function createCooldownError(status = 503) {
  const error = new Error("Modelos Gemini temporariamente indisponíveis.");
  error.status = status === 429 ? 429 : 503;
  error.telemetryCategory = "gemini_failure";
  return error;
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
