FROM node:24-alpine

WORKDIR /app

# Installed before copying the code, so that changing code doesn't repeat this.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173 4173

CMD ["npm", "run", "dev"]
