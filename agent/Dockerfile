FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.8.14 /uv /bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY brief.py assemble.py intake.py reference.py ./
COPY prompts ./prompts
COPY monday_navigator ./monday_navigator
RUN mkdir -p apps && ln -s ../monday_navigator apps/monday_navigator
ENV PYTHONPATH=/app PORT=8080
CMD ["sh", "-c", "uv run --no-sync adk api_server --host 0.0.0.0 --port $PORT --allow_origins '*' /app/apps"]
