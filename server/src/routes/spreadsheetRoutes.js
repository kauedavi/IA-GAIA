import { Router } from "express";
import {
  spreadsheetEvents,
  spreadsheetList,
  spreadsheetStatus,
} from "../controllers/spreadsheetController.js";

export const spreadsheetRoutes = Router();

spreadsheetRoutes.get("/planilha/status", spreadsheetStatus);
spreadsheetRoutes.get("/planilha/dados", spreadsheetList);
spreadsheetRoutes.get("/planilha/eventos", spreadsheetEvents);
