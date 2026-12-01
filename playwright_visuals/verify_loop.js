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

async function verifyLoop() {
    // Configuration from .env
    const BROWSERLESS_URL = process.env.BROWSERLESS_URL;
    const TOKEN = process.env.BROWSERLESS_TOKEN;

    if (!BROWSERLESS_URL || !TOKEN) {
        console.error('[VerifyLoop] Missing BROWSERLESS_URL / BROWSERLESS_TOKEN — set them in playwright_visuals/.env');
        process.exit(1);
    }

    // FIX: Replace https:// with wss:// for direct WebSocket connection
    const wsEndpoint = BROWSERLESS_URL.replace('https://', 'wss://') + `?token=${TOKEN}`;
    
    console.log(`Connecting to Browserless via WebSocket at: ${wsEndpoint}...`);
    
    let browser;
    try {
        // Connect to the remote browser via CDP
        browser = await chromium.connectOverCDP(wsEndpoint);
        console.log('✅ CONNECTION SUCCESS: Connected to remote browser!');
        
        // Browserless v2: use the default context for consistency
        const context = browser.contexts()[0] || await browser.newContext();
        const page = await context.newPage();
        
        console.log('Testing internet access (google.com)...');
        await page.goto('https://www.google.com', { waitUntil: 'networkidle', timeout: 15000 });
        console.log('✅ INTERNET SUCCESS: Browser reached Google!');
        
        const screenshotPath = path.join(__dirname, 'loop_verification.png');
        await page.screenshot({ path: screenshotPath });
        console.log(`✅ SCREENSHOT SUCCESS: Saved to ${screenshotPath}`);
        
        await browser.close();
        console.log('\n🚀 VISUAL FEEDBACK LOOP IS FULLY OPERATIONAL!');
    } catch (error) {
        console.error('❌ LOOP VERIFICATION FAILED:');
        console.error(error);
        process.exit(1);
    }
}

verifyLoop();
