import express from "express";
import cors from "cors";
import routes from "../routes/index.js";
import ErrorHandler from "../middlewares/error.js";

const app = express();

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(routes);
app.use(ErrorHandler);

export default app;
