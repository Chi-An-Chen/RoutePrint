FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY LICENSE index.html tsconfig.json vite.config.ts ./
COPY src/ ./src/
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
RUN python -m pip install --no-cache-dir gunicorn==27.0.1 \
    && groupadd --gid 10001 routeprint \
    && useradd --no-create-home --uid 10001 --gid 10001 routeprint \
    && install -d -o routeprint -g routeprint /app/.run
COPY --from=web /app/dist/ ./dist/
COPY LICENSE THIRD_PARTY.md ./
COPY host/ ./host/
COPY repro/build_city.py repro/build_civic.py repro/build_data.sh repro/CITY.md repro/CIVIC.md ./repro/
USER routeprint
EXPOSE 4173
CMD ["gunicorn", "--no-control-socket", "--bind", "0.0.0.0:4173", "--workers", "1", "--threads", "4", "--timeout", "120", "host.app:application"]
