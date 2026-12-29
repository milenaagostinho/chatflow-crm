# Já vem com o navegador. A versão precisa ser a mesma do @playwright/test no package.json
FROM mcr.microsoft.com/playwright:v1.66.0-noble

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
CMD ["npm", "test"]
