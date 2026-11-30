module.exports = {
    content: ['./index.html'],
    theme: {
        extend: {
            colors: {
                cyberDark: '#030712',
                cyberDeep: '#050b14',
                cyberCard: '#090f19',
                cyberBorder: '#142334',
                neonGreen: '#00ff66',
                neonCyan: '#00d9ff',
                neonEmerald: '#10b981',
                terminalBg: '#070d18',
            },
            fontFamily: {
                mono: ['"JetBrains Mono"', 'monospace'],
                sans: ['Inter', 'sans-serif'],
            },
            boxShadow: {
                'neon-glow': '0 0 25px rgba(0, 255, 102, .35)',
                'cyan-glow': '0 0 25px rgba(0, 217, 255, .35)',
                terminal: '0 25px 60px -15px rgba(0, 0, 0, .9), 0 0 1px 1px rgba(0, 255, 102, .18)',
            },
        },
    },
};
