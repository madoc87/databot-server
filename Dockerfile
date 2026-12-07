# Imagem leve do Node.js (versão LTS com suporte de segurança)
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# Instala exatamente as versões do package-lock.json
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY . .

EXPOSE 5008
CMD ["node", "server.js"]
