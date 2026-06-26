import { Router } from "express";
import { reloadRules } from "../agents/threat/rules.js";

export const adminRouter = Router();

adminRouter.post("/rules/reload", async (_req, res) => {
  try {
    const count = await reloadRules();
    res.json({ reloaded: true, ruleCount: count });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});
