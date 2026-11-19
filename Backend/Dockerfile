FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src

# Folder upload dibuat di image; isinya dipakai oleh named volume uploads_data.
RUN mkdir -p uploads

EXPOSE 3000
CMD ["sh", "-c", "npm run db:setup && npm start"]
