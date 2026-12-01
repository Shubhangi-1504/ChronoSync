import express, { type NextFunction, type Request, type Response } from "express";
import { commitRouter } from "./routes/commit.js";
import { forkRouter } from "./routes/fork.js";
import { timelineRouter } from "./routes/timeline.js";
import { diffsRouter } from "./routes/diffs.js";

export const app = express();
app.use(express.json({ limit: "10mb" }));
app.use("/api", commitRouter);
app.use("/api", forkRouter);
app.use("/api", timelineRouter);
app.use("/api", diffsRouter);

app.use((_req, res) => { res.status(404).json({ error: "not_found" }); });

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "internal_error" });
});
