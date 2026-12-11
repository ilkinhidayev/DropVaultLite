FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY payments/package.json payments/
COPY web/package.json web/
RUN npm ci --workspace shared --workspace server --include-workspace-root
COPY shared shared
COPY server server
# The full-flow test starts the mock payment provider in the same process.
COPY payments payments
WORKDIR /app/server
EXPOSE 3000
# Applies migrations and seeds demo data when the database is empty, then listens.
CMD ["npm", "start"]
