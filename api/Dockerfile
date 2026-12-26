FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
# The default, 127.0.0.1, would refuse connections from outside the container.
ENV HOST=0.0.0.0
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY drizzle ./drizzle
# Amazon's public certificates, used to check that the database is really RDS.
COPY certs ./certs
USER node
EXPOSE 3002
# Start node directly, because npm may not pass on the signal to shut down.
CMD ["node", "dist/server.js"]
