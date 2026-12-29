FROM node:22-slim

WORKDIR /app

# Copy package manifests and install production dependencies only
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy gateway source
COPY server.js phone.js ./

# Default sessions directory (override with SESSIONS_DIR=/data/sessions when mounting a Railway Volume)
ENV NODE_ENV=production
ENV PORT=4000
ENV SESSIONS_DIR=/data/sessions

RUN mkdir -p /data/sessions

EXPOSE 4000

CMD ["node", "server.js"]
