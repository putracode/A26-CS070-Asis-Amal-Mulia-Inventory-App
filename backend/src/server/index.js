import express from "express";
import cors from "cors";
import swaggerUi from "swagger-ui-express";
import routes from "../routes/index.js";
import ErrorHandler from "../middlewares/error.js";
import openapi from "../docs/openapi.js";

const app = express();

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

app.get("/openapi.json", (_req, res) => res.json(openapi));
app.use(
  "/docs",
  swaggerUi.serve,
  swaggerUi.setup(openapi, {
    customSiteTitle: "API Contract · Asis Amal Mulia",
    swaggerOptions: { persistAuthorization: true },
  })
);

app.use(routes);
app.use(ErrorHandler);

export default app;
