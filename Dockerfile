# NY Bridgeway: frontend + ADK agents + data MCP server in one container.
# Build from the repository root:  gcloud run deploy ny-bridgeway --source .

FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
# "/" = the agents API is on the same origin as the page.
ARG VITE_GOOGLE_MAPS_API_KEY=""
ENV VITE_ADK_API_URL=/ \
    VITE_ADK_APP_NAME=bridgeway_agent \
    VITE_GOOGLE_MAPS_API_KEY=$VITE_GOOGLE_MAPS_API_KEY
RUN npm run build

FROM python:3.12-slim
ARG TOOLBOX_VERSION=1.19.0
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fL -o /usr/local/bin/toolbox \
      "https://storage.googleapis.com/mcp-toolbox-for-databases/v${TOOLBOX_VERSION}/linux/amd64/toolbox" \
 && chmod +x /usr/local/bin/toolbox
RUN pip install --no-cache-dir "google-adk[toolbox]" uvicorn
WORKDIR /app
COPY agent-samples/ /app/agents/
COPY mcp/tools.yaml /app/mcp/tools.yaml
COPY deploy/main.py deploy/start.sh /app/
COPY --from=web /web/dist /app/static
ENV PYTHONUNBUFFERED=1
CMD ["sh", "/app/start.sh"]
