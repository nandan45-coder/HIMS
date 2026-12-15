FROM node:22-bookworm-slim
WORKDIR /app
RUN chown node:node /app
USER node
COPY --chown=node:node package*.json ./
COPY --chown=node:node backend/package.json backend/
COPY --chown=node:node frontend/package.json frontend/
RUN npm ci --workspace frontend --no-audit --no-fund
COPY --chown=node:node shared shared
COPY --chown=node:node frontend frontend
CMD ["npm","run","dev","-w","frontend","--","--host","0.0.0.0"]
