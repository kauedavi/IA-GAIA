import { Router } from "express";
import { chatController, chatStreamController } from "../controllers/chatController.js";
import { autenticacaoOpcional } from "../middleware/supabaseAuth.js";
import { chatRateLimit } from "../middleware/chatRateLimit.js";

export const chatRoutes = Router();

// Opcional de propósito: o visitante usa o chat sem conta. Quando há token
// válido, req.usuario traz { id, email, role, nome }.
// O limite vem depois da autenticação para contar por conta quando há login.
chatRoutes.post("/chat", autenticacaoOpcional, chatRateLimit, chatController);
chatRoutes.post("/chat/stream", autenticacaoOpcional, chatRateLimit, chatStreamController);
