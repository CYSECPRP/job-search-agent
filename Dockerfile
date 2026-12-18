FROM node:26.13.0-bookworm-slim
ENV NEXT_TELEMETRY_DISABLED=1 JOB_AGENT_REQUIRE_TEX=1
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates 'texlive-latex-extra=2022.*' 'texlive-fonts-recommended=2022.*' 'lmodern=2.005-*' \
    && pdflatex --version | grep 'TeX Live 2022' \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN node --test tests/letter.test.ts
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_LINKEDIN_OIDC
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ARG NEXT_PUBLIC_GMAIL_METADATA_ENABLED
ARG NEXT_PUBLIC_GMAIL_REVIEW_ENABLED
RUN npm run build
ENV NODE_ENV=production
USER node
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0"]