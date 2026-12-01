const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function testConnection() {
    const host = '192.168.1.166';
    const port = '3500';
    const token = '6R0W53R135510';
    const wsEndpoint = `ws://${host}:${port}/chromium?token=${token}`;
    
    console.log(`Attempting to connect to Browserless at: ${wsEndpoint}`);
    
    let browser;
    try {
        // Connect to the remote browser via CDP
        browser = await chromium.connectOverCDP(wsEndpoint);
        console.log('✅ Successfully connected to Browserless!');
        
        const context = await browser.newContext();
        const page = await context.newPage();
        
        // We try to load the local index.html. 
        // Note: Since the browser is on your machine, it needs a reachable URL.
        // If you are hosting it on a local server (e.g. http://192.168.1.166:8080), change this.
        const targetUrl = `http://${host}:8080/index.html`; 
        console.log(`Navigating to: ${targetUrl}`);
        
        try {
            await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 10000 });
            console.log('✅ Page loaded successfully!');
            
            const screenshotPath = path.join(__dirname, 'connection_test.png');
            await page.screenshot({ path: screenshotPath });
            console.log(`✅ Screenshot saved to ${screenshotPath}`);
        } catch (e) {
            console.error('❌ Failed to load the page. This is common if the web server isn\'t running on the same machine/port as the browser.');
            console.error('Error details:', e.message);
        }
        
        await browser.close();
    } catch (error) {
        console.error('❌ Connection failed:');
        console.error(error);
        process.exit(1);
    }
}

testConnection();
