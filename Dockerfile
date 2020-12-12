FROM node:14-alpine

WORKDIR /app

COPY package.json tsconfig.json ./
RUN npm install --no-package-lock

COPY src ./src
COPY scripts ./scripts
RUN npm run build

ENV PORT=4100
ENV COLLABMARK_DB=/data/collabmark.sqlite

EXPOSE 4100

CMD ["node", "dist/server/index.js"]
