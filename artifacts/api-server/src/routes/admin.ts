import { Router } from "express";
import { reloadRules } from "../agents/threat/rules.js";
import { reloadFrameworks } from "../agents/risk/frameworks.js";

export const adminRouter = Router();

adminRouter.post("/rules/reload", async (_req, res) => {
  try {
    const count = await reloadRules();
    reloadFrameworks();
    res.json({ reloaded: true, ruleCount: count, frameworksReloaded: true });
  } catch (err) {
    console.error("Rule reload failed:", err);
    res.status(500).json({ error: "Rule reload failed" });
  }
});
