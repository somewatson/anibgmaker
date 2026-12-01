const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

// Load secrets/URLs from this directory's .env (kept out of git)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
        const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
        if (m) process.env[m[1]] = m[2];
    }
}

async function runFeedbackLoop() {
    const BROWSERLESS_URL = process.env.BROWSERLESS_URL;
    const TOKEN = process.env.BROWSERLESS_TOKEN;
    const PROJECT_URL = process.env.PROJECT_URL || 'http://localhost:3000';

    if (!BROWSERLESS_URL || !TOKEN) {
        console.error('[ExecuteLoop] Missing BROWSERLESS_URL / BROWSERLESS_TOKEN — set them in playwright_visuals/.env');
        process.exit(1);
    }

    const wsEndpoint = BROWSERLESS_URL.replace('https://', 'wss://') + `?token=${TOKEN}`;
    
    console.log(`Connecting to Browserless...`);
    let browser;
    try {
        browser = await chromium.connectOverCDP(wsEndpoint);
        
        const context = await browser.newContext({
            extraHTTPHeaders: {
                'ngrok-skip-browser-warning': 'true'
            }
        });
        
        const page = await context.newPage();
        
        // Set resolution to a modern 1080p landscape
        await page.setViewportSize({ width: 1920, height: 1080 });
        
        console.log(`Navigating to Project: ${PROJECT_URL}...`);
        await page.goto(PROJECT_URL, { waitUntil: 'networkidle', timeout: 30000 });
        
        await page.waitForTimeout(3000);
        
        // Use a timestamp to ensure a unique filename
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const screenshotPath = path.join(__dirname, 'screenshots', `screenshot_${timestamp}.png`);
        
        await page.screenshot({ path: screenshotPath, fullPage: true });
        console.log(`✅ Screenshot captured: ${screenshotPath}`);
        
        await browser.close();
        return screenshotPath;
    } catch (error) {
        console.error('❌ Loop failed:', error);
        process.exit(1);
    }
}

runFeedbackLoop();
