# Visual Feedback Loop with Playwright & Browserless

This directory contains the implementation for an automated visual feedback loop used to improve the aesthetics of the background animations.

## Overview
The goal is to allow the AI to "see" the rendered output of the application in a real browser, analyze the results, and iteratively adjust the code based on visual evidence.

## Architecture
- **Browser Instance**: A headless Chromium browser is run inside a Docker container using the `browserless/chromium` image on a remote server.
- **Connection**: The AI connects to this remote browser instance via the Chrome DevTools Protocol (CDP).
- **Project Exposure**: The local development project is exposed via an ngrok tunnel so the remote browser can access it.
- **Loop**: 
    1. AI modifies animation/theme code in the project.
    2. AI triggers a screenshot request to the Browserless instance.
    3. AI analyzes the resulting image using vision capabilities.
    4. AI refines the parameters and repeats.

## Setup Instructions

### 1. Start the Browserless Server (on the Docker Server)
Use the provided `docker-compose.yml` to launch the browser instance:
```bash
docker-compose up -d
```
*For more advanced configuration options, refer to the [Browserless Open Source Docker Compose documentation](https://docs.browserless.io/enterprise/open-source#docker-compose).*

### 2. Start the Project and Tunnel (on the Dev Machine)
Use the `concurrently` script to launch the local server and the project tunnel simultaneously:
```bash
npm run dev:all
```
This will:
- Start the project server (typically port 80/5173).
- Start an ngrok tunnel to expose the project to the internet.

### 3. Configuration
Update the `playwright_visuals/.env` file with the necessary keys:
- `NGROK_AUTHTOKEN`: Your ngrok authentication token.
- `BROWSERLESS_TOKEN`: The token defined in your `docker-compose.yml`.
- `BROWSERLESS_URL`: The public ngrok URL of the Browserless container.

### 4. Integration
The AI will use the `playwright` library to connect to the server:
```javascript
const browser = await chromium.connectOverCDP('wss://<your-browserless-url>/chromium?token=<your-token>');
```
