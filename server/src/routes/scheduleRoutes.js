import { Router } from "express";
import { scheduleListController } from "../controllers/scheduleController.js";

export const scheduleRoutes = Router();

scheduleRoutes.get("/horarios", scheduleListController);
