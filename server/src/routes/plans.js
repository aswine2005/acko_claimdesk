import { Router } from "express";
import { listPlans } from "../services/vehicles.js";

const router = Router();

router.get("/", (req, res, next) => {
  try {
    res.json({ plans: listPlans() });
  } catch (err) {
    next(err);
  }
});

export default router;
