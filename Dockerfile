FROM node:24-alpine

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm install --production

# Copy application files
COPY src/ ./src/
COPY templates/ ./templates/

# Create logs directory
RUN mkdir -p logs

# Set environment variables
ENV NODE_ENV=production
ENV PORT=8080
ENV API_KEY=test-api-key

# Expose port
EXPOSE 8080

# Run the server
CMD ["node", "src/index.js"]
