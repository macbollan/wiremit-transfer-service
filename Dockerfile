FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# Install from the lockfile before copying code so dependency layers can be reused.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

COPY --chown=node:node server.js ./

USER node
EXPOSE 3000
CMD ["node", "server.js"]
