# Imagem dos testes: igual à do back-end, mas com as dependências de desenvolvimento
FROM node:26-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY --chown=node:node . .
USER node
CMD ["npm", "test"]
