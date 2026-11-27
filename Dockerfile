FROM node:24-bookworm-slim

WORKDIR /app

# Install Python 3 + PyMuPDF/Pillow for the unchanged extract.py PDF extractor
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-venv python3-pip \
  && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN python3 -m venv /opt/venv \
  && /opt/venv/bin/pip install --no-cache-dir -r requirements.txt

ENV PYTHON_BIN=/opt/venv/bin/python

# Install backend dependencies only (frontend is deployed separately on Vercel)
COPY package.json package-lock.json tsconfig.server.json ./
RUN npm ci

COPY extract.py ./
COPY server ./server

RUN npm run build:server && npm prune --omit=dev

ENV NODE_ENV=production

CMD ["npm", "start"]
