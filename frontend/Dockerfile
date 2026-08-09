# Use an official Node runtime as a parent image
FROM node:20-alpine

# Set the working directory
WORKDIR /app

# Copy package.json and install dependencies first (for better caching)
COPY package*.json ./
RUN npm install

# Copy the rest of the frontend code
COPY . .

# Expose the default Vite port
EXPOSE 5173

# Run Vite development server and expose it to the Docker network
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]