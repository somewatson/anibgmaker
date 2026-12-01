class AppState {
    constructor() {
        this.count = 100;
        this.speed = 1;
        this.color = '#00ffcc';
        this.accentColor = '#ff4fd8';
        this.accentColor2 = '#ffb300';
        this.bgColor = '#0a0a0a';
        this.theme = 'particles';
        this.hideMenu = false;
    }

    loadFromQueryString() {
        const params = new URLSearchParams(window.location.search);
        let hasParams = false;

        if (params.has('count')) {
            this.count = parseInt(params.get('count'));
            hasParams = true;
        }
        if (params.has('speed')) {
            this.speed = parseFloat(params.get('speed'));
            hasParams = true;
        }
        if (params.has('color')) {
            this.color = params.get('color');
            hasParams = true;
        }
        if (params.has('accentColor')) {
            this.accentColor = params.get('accentColor');
            hasParams = true;
        }
        if (params.has('accentColor2')) {
            this.accentColor2 = params.get('accentColor2');
            hasParams = true;
        }
        if (params.has('bgColor')) {
            this.bgColor = params.get('bgColor');
            hasParams = true;
        }
        if (params.has('theme')) {
            this.theme = params.get('theme');
            hasParams = true;
        }
        if (params.has('hideMenu')) {
            this.hideMenu = params.get('hideMenu') === 'true';
            hasParams = true;
        }

        return hasParams;
    }

    updateFromDOM() {

        const countSlider = document.getElementById('countSlider');
        const speedSlider = document.getElementById('speedSlider');
        const colorPicker = document.getElementById('colorPicker');
        const accentColorPicker = document.getElementById('accentColorPicker');
        const accentColor2Picker = document.getElementById('accentColor2Picker');
        const bgColorPicker = document.getElementById('bgColorPicker');
        const themeSelect = document.getElementById('themeSelect');

        if (countSlider) this.count = parseInt(countSlider.value);
        if (speedSlider) this.speed = parseFloat(speedSlider.value);
        if (colorPicker) this.color = colorPicker.value;
        if (accentColorPicker) this.accentColor = accentColorPicker.value;
        if (accentColor2Picker) this.accentColor2 = accentColor2Picker.value;
        if (bgColorPicker) this.bgColor = bgColorPicker.value;
        if (themeSelect) this.theme = themeSelect.value;
    }
}

class UIHandler {
    constructor(state, onStateChange) {
        this.state = state;
        this.onStateChange = onStateChange;
        this.initEventListeners();
    }

    initEventListeners() {
        const bind = (id, event, fn) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener(event, fn);
        };

        const updateAndSync = (type) => {
            this.state.updateFromDOM();
            this.syncStateToURL();
            this.onStateChange(type);
        };

        bind('countSlider', 'input', () => {
            updateAndSync('count');
            document.getElementById('countValue').textContent = this.state.count;
        });

        bind('speedSlider', 'input', () => {
            updateAndSync('speed');
            document.getElementById('speedValue').textContent = Math.round(this.state.speed * 10) / 10;
        });

        bind('colorPicker', 'input', () => {
            updateAndSync('color');
        });

        bind('accentColorPicker', 'input', () => {
            updateAndSync('accentColor');
        });

        bind('accentColor2Picker', 'input', () => {
            updateAndSync('accentColor2');
        });

        bind('bgColorPicker', 'input', () => {
            updateAndSync('bgColor');
        });

        bind('themeSelect', 'change', () => {
            updateAndSync('theme');
        });

        bind('prevThemeBtn', 'click', () => {
            const select = document.getElementById('themeSelect');
            const nextIndex = (select.selectedIndex - 1 + select.options.length) % select.options.length;
            select.selectedIndex = nextIndex;
            select.dispatchEvent(new Event('change'));
        });

        bind('nextThemeBtn', 'click', () => {
            const select = document.getElementById('themeSelect');
            const nextIndex = (select.selectedIndex + 1) % select.options.length;
            select.selectedIndex = nextIndex;
            select.dispatchEvent(new Event('change'));
        });

        bind('hideMenuBtn', 'click', () => {
            const controls = document.getElementById('controls');
            const showMenuBtn = document.getElementById('showMenuBtn');
            if (controls) controls.style.display = 'none';
            if (showMenuBtn) showMenuBtn.style.display = 'block';
        });

        bind('showMenuBtn', 'click', () => {
            const controls = document.getElementById('controls');
            const showMenuBtn = document.getElementById('showMenuBtn');
            if (controls) controls.style.display = 'block';
            if (showMenuBtn) showMenuBtn.style.display = 'none';
        });

        bind('obsHelpBtn', 'click', () => {
            const menu = document.getElementById('obsHelpMenu');
            menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
        });

        bind('randomizeBtn', 'click', () => {
            this.randomize();
            this.syncStateToURL();
        });
        bind('randomizeColorsBtn', 'click', () => {
            this.randomizeColors();
            this.syncStateToURL();
        });

        bind('copyUrlBtn', 'click', () => {
            this.copyConfigURL();
        });
    }

    syncStateToURL() {
        const params = new URLSearchParams();
        params.set('count', this.state.count);
        params.set('speed', this.state.speed);
        params.set('color', this.state.color);
        params.set('accentColor', this.state.accentColor);
        params.set('accentColor2', this.state.accentColor2);
        params.set('bgColor', this.state.bgColor);
        params.set('theme', this.state.theme);
        params.set('hideMenu', this.state.hideMenu);
        
        const newURL = `${window.location.pathname}?${params.toString()}`;
        window.history.replaceState({}, '', newURL);
        return newURL;
    }


    copyConfigURL() {
        const relativeURL = this.syncStateToURL();
        const fullURL = window.location.origin + relativeURL;
        
        navigator.clipboard.writeText(fullURL).then(() => {
            const btn = document.getElementById('copyUrlBtn');
            const originalText = btn.textContent;
            btn.textContent = 'Copied!';
            setTimeout(() => {
                btn.textContent = originalText;
            }, 2000);
        }).catch(err => {
            console.error('Failed to copy: ', err);
        });
    }


    // A random theme plus a harmonious color palette = a pleasant full "style"
    randomize() {
        const themeSelect = document.getElementById('themeSelect');
        themeSelect.value = themeSelect.options[Math.floor(Math.random() * themeSelect.options.length)].value;
        this._applyHarmoniousPalette();

        this.state.updateFromDOM();
        this.onStateChange('all');
    }

    // Sets the four color pickers to a harmonious palette: main color,
    // an analogous accent, a complementary second accent, and a dark
    // background tinted toward the main hue. No state events fired.
    _applyHarmoniousPalette() {
        const hslToHex = (h, s, l) => {
            l /= 100;
            const a = s * Math.min(l, 1 - l) / 100;
            const f = n => {
                const k = (n + h / 30) % 12;
                const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
                return Math.round(255 * color).toString(16).padStart(2, '0');
            };
            return `#${f(0)}${f(8)}${f(4)}`;
        };

        const base = Math.floor(Math.random() * 360);
        const hue1 = (base + 50 + Math.floor(Math.random() * 60)) % 360;   // analogous sibling
        const hue2 = (hue1 + 150 + Math.floor(Math.random() * 50)) % 360;  // strong contrast

        document.getElementById('colorPicker').value = hslToHex(base, 62, 58);
        document.getElementById('accentColorPicker').value = hslToHex(hue1, 74, 62);
        document.getElementById('accentColor2Picker').value = hslToHex(hue2, 78, 58);
        document.getElementById('bgColorPicker').value = hslToHex(base, 30, 10);
    }

    randomizeColors() {
        this._applyHarmoniousPalette();
        this.state.updateFromDOM();
        this.onStateChange('colors');
    }
}
