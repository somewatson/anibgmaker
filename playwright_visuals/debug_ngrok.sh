#!/bin/bash

# This script launches a standalone ngrok tunnel to the Browserless container.
# It is used to debug why the docker-compose ngrok service might be silent.

TOKEN="TOKEN"
TARGET="browserless:3000"

echo "Starting manual ngrok tunnel to $TARGET..."
echo "If this fails with 'network not found', try replacing '$TARGET' with your local IP (e.g., 192.168.1.166:3500)"

# Run ngrok in an interactive terminal to see the output immediately
docker run --rm -it \
  -e NGROK_AUTHTOKEN=$TOKEN \
  ngrok/ngrok http $TARGET
