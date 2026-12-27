# Imagem do back-end (a mesma serve para a API, o worker e a migração)
FROM node:26-alpine

WORKDIR /app

# Primeiro só as dependências: o Docker reaproveita essa etapa se elas não mudarem
COPY package*.json ./
RUN npm ci --omit=dev

# Depois o código. O dono é o usuário "node", para ele conseguir ler os arquivos
# mesmo quando a permissão no computador é só do dono (600)
COPY --chown=node:node . .

# Não roda como administrador (mais seguro)
USER node

EXPOSE 3001
CMD ["node", "src/api.js"]