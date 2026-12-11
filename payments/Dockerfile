FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY payments/package.json payments/
COPY web/package.json web/
RUN npm ci --workspace shared --workspace payments --include-workspace-root
COPY shared shared
COPY payments payments
WORKDIR /app/payments
EXPOSE 4000
CMD ["npm", "start"]
