# Etapa 1: gera os arquivos finais do React (HTML, CSS e JS)
FROM node:26-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Etapa 2: só o Nginx com os arquivos prontos (imagem pequena, sem Node)
FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html