const { chromium } = require('playwright');
const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const port = 3000;
const screenshotPath = path.join(__dirname, 'screenshot.png');
const indexHtmlPath = path.resolve(__dirname, 'index.html');
const filePath = `file://${indexHtmlPath}`;

app.get('/screenshot', async (req, res) => {
    console.log(`Capturing screenshot of ${filePath}...`);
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
        
        await page.goto(filePath, { waitUntil: 'networkidle' });
        await page.waitForTimeout(2000); 
        
        await page.screenshot({ path: screenshotPath });
        console.log(`Screenshot saved to ${screenshotPath}`);
        
        await browser.close();
        
        if (fs.existsSync(screenshotPath)) {
            res.sendFile(screenshotPath);
        } else {
            res.status(404).send('Screenshot file not found');
        }
    } catch (error) {
        console.error('Error capturing screenshot:', error);
        if (browser) await browser.close();
        res.status(500).send(error.message);
    }
});

app.get('/interact', async (req, res) => {
    const { selector, action, value } = req.query;
    console.log(`Interaction: ${action} on ${selector} with value ${value}`);
    let browser;
    try {
        browser = await chromium.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        const context = await browser.newContext();
        const page = await context.newPage();
        await page.goto(filePath, { waitUntil: 'networkidle' });

        if (action === 'click') {
            await page.click(selector);
        } else if (action === 'type') {
            await page.fill(selector, value);
        }

        await page.waitForTimeout(1000);
        await page.screenshot({ path: screenshotPath });
        await browser.close();
        
        res.sendFile(screenshotPath);
    } catch (error) {
        console.error('Error during interaction:', error);
        if (browser) await browser.close();
        res.status(500).send(error.message);
    }
});

app.listen(port, '0.0.0.0', () => {
    console.log(`Screenshot Bridge listening at http://0.0.0.0:${port}`);
});
