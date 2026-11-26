# Image légère : Node 22 sans aucune dépendance npm à installer
FROM node:22-alpine
WORKDIR /app
COPY package.json server.js websocket.js game.js ./
COPY public ./public
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:3000/healthz || exit 1
CMD ["node", "server.js"]
