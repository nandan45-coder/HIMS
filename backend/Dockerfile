FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && apt-get clean
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node package*.json ./
COPY --chown=node:node backend/package.json backend/
COPY --chown=node:node frontend/package.json frontend/
RUN npm ci --workspace backend --no-audit --no-fund
COPY --chown=node:node shared shared
COPY --chown=node:node backend backend
CMD ["sh","-c","npm run generate && npm run migrate && npm run seed && exec npm run dev:api"]
