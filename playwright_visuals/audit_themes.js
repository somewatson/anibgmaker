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

async function auditThemes() {
    const BROWSERLESS_URL = process.env.BROWSERLESS_URL;
    const TOKEN = process.env.BROWSERLESS_TOKEN;
    const PROJECT_URL = process.env.PROJECT_URL || 'http://localhost:3000';

    if (!BROWSERLESS_URL || !TOKEN) {
        console.error('[ThemeAudit] Missing BROWSERLESS_URL / BROWSERLESS_TOKEN — set them in playwright_visuals/.env');
        process.exit(1);
    }

    const wsEndpoint = BROWSERLESS_URL.replace('https://', 'wss://') + `?token=${TOKEN}`;
    
    const themesToAudit = [
        'default', 'fireworks', 'tronCity', 'tronCircuit', 'tronArena', 
        'warp', 'tunnel', 'matrix', 'bubbles', 'confetti', 'snow', 
        'beach', 'shapes', 'birds'
    ];

    console.log(`Connecting to Browserless...`);
    
    if (!fs.existsSync('playwright_visuals/theme_audit')) {
        fs.mkdirSync('playwright_visuals/theme_audit', { recursive: true });
    }

    for (const theme of themesToAudit) {
        let browser;
        try {
            browser = await chromium.connectOverCDP(wsEndpoint);
            const context = await browser.newContext({
                extraHTTPHeaders: { 'ngrok-skip-browser-warning': 'true' }
            });
            const page = await context.newPage();
            await page.setViewportSize({ width: 1920, height: 1080 });

            console.log(`Auditing theme: ${theme}...`);
            const auditUrl = `${PROJECT_URL}?theme=${theme}`;
            await page.goto(auditUrl, { waitUntil: 'networkidle', timeout: 30000 });
            
            await new Promise(resolve => setTimeout(resolve, 2000));
            
            const screenshotPath = path.join('playwright_visuals/theme_audit', `${theme}.png`);
            await page.screenshot({ path: screenshotPath });
            console.log(`✅ Saved audit for ${theme}`);
            
            await browser.close();
        } catch (error) {
            console.error(`❌ Failed to audit theme ${theme}:`, error.message);
            if (browser) await browser.close();
        }
    }
    console.log('\n🚀 THEME AUDIT COMPLETE.');
}

auditThemes();
