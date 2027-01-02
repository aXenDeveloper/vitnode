FROM mcr.microsoft.com/playwright:v1.56.1-noble
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends postgresql-16 && rm -rf /var/lib/apt/lists/*
ENV PATH="/usr/lib/postgresql/16/bin:${PATH}" HOME=/tmp PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app
RUN npm install --no-audit --no-fund --save-exact --legacy-peer-deps \
    @playwright/test@1.56.1 @tanstack/react-router@1.120.5 \
    react@19.2.3 react-dom@19.2.3 next@16.3.8 hono@4.10.8 \
    esbuild@0.27.3 postgres@3.4.7 drizzle-orm@1.0.0-rc.6 zod@4.1.12
COPY . /app/
USER pwuser
ENTRYPOINT ["bash", "/app/entry.sh"]
