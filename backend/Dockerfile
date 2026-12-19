FROM node:22-bookworm-slim AS base
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./

FROM base AS dev
RUN npm ci
COPY backend/ ./
COPY data-science/handoff /app/data-science/handoff
EXPOSE 3000
CMD ["sh", "-c", "npm run migrate up && npm run seed:admin && npm run start:dev"]

FROM base AS prod
ENV NODE_ENV=production
RUN npm ci --omit=dev
COPY backend/ ./
COPY data-science/handoff /app/data-science/handoff
USER node
EXPOSE 3000
CMD ["npm", "start"]
