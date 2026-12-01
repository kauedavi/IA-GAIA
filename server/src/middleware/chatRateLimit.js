import { ipKeyGenerator, rateLimit } from "express-rate-limit";

// Limita quantas mensagens cada pessoa manda ao chat, para ninguém gastar o
// Gemini (pago) sem limite. A contagem vale para /chat e /chat/stream juntos.
// - Com login (req.usuario): cada conta tem a própria cota.
// - Visitante: a cota é por IP. Numa escola, muitos alunos saem pelo mesmo IP,
//   por isso o limite do visitante é maior.
const WINDOW_MS = 60_000;
const DEFAULT_USER_LIMIT = 10;
const DEFAULT_VISITOR_LIMIT = 60;

function readPositiveInteger(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function buildKey(req) {
  return req.usuario?.id ? `usuario:${req.usuario.id}` : `ip:${ipKeyGenerator(req.ip)}`;
}

export function createChatRateLimit({
  userLimit = readPositiveInteger("GAIA_CHAT_LIMIT_USER", DEFAULT_USER_LIMIT),
  visitorLimit = readPositiveInteger("GAIA_CHAT_LIMIT_VISITOR", DEFAULT_VISITOR_LIMIT),
  windowMs = WINDOW_MS,
} = {}) {
  return rateLimit({
    windowMs,
    limit: (req) => (req.usuario?.id ? userLimit : visitorLimit),
    keyGenerator: buildKey,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: "Muitas mensagens em pouco tempo. Aguarde um minuto e tente de novo.",
      });
    },
  });
}

export const chatRateLimit = createChatRateLimit();
