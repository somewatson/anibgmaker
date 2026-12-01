const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

async function takeScreenshot() {
    console.log('Starting screenshot process...');
    const indexHtmlPath = path.resolve(__dirname, 'index.html');
    const filePath = `file://${indexHtmlPath}`;
    const screenshotPath = path.join(__dirname, 'screenshot.png');
    
    console.log(`Target file: ${filePath}`);
    
    let browser;
    try {
        browser = await chromium.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        const context = await browser.newContext({
            viewport: { width: 1280, height: 720 }
        });
        const page = await context.newPage();
        
        console.log('Navigating to page...');
        await page.goto(filePath, { waitUntil: 'networkidle' });
        
        console.log('Waiting for animations (2s)...');
        await page.waitForTimeout(2000);
        
        console.log('Capturing screenshot...');
        await page.screenshot({ path: screenshotPath });
        
        console.log(`Screenshot successfully saved to ${screenshotPath}`);
        
        await browser.close();
        return true;
    } catch (error) {
        console.error('Error capturing screenshot:', error);
        if (browser) await browser.close();
        return false;
    }
}

takeScreenshot().then(success => {
    process.exit(success ? 0 : 1);
});
