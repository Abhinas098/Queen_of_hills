import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import jsconfigPaths from 'vite-jsconfig-paths';
import os from 'node:os';

// This PC's address on the network, so `npm start` opens the app by IP. Virtual adapters (WSL,
// VirtualBox, VPN) are skipped. Empty with no network, and the app then opens on localhost.
function lanAddress() {
    const found = Object.entries(os.networkInterfaces())
        .filter(([name]) => !/virtual|vethernet|vmware|vbox|wsl|docker|bluetooth|tailscale|zerotier|vpn|loopback/i.test(name))
        .flatMap(([, list]) => list || [])
        .filter((entry) => entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.'))
        .map((entry) => entry.address);
    return found.find((address) => address.startsWith('192.168.')) || found[0] || '';
}

export default defineConfig(({ mode }) => {
    // depending on your application, base can also be "/"
    const env = loadEnv(mode, process.cwd(), '');
    // client/.env is not in git, so a build on a server has no VITE_APP_BASE_NAME.
    const API_URL = env.VITE_APP_BASE_NAME || '/';
    const PORT = 3000;
    const IP = lanAddress();

    return {
        server: {
            // this ensures that the browser opens upon server start, at the network address
            open: IP ? `http://${IP}:${PORT}/` : true,
            // this sets a default port to 3000
            port: PORT,
            host: true,
            proxy: {
                '/uploads': {
                    target: 'http://localhost:5000',
                    changeOrigin: true,
                }
            }
        },
        build: {
            chunkSizeWarningLimit: 1600
        },
        preview: {
            open: true,
            host: true
        },
        define: {
            global: 'window'
        },
        resolve: {
            alias: [
                // { find: '', replacement: path.resolve(__dirname, 'src') },
                // {
                //   find: /^~(.+)/,
                //   replacement: path.join(process.cwd(), 'node_modules/$1')
                // },
                // {
                //   find: /^src(.+)/,
                //   replacement: path.join(process.cwd(), 'src/$1')
                // }
                // {
                //   find: 'assets',
                //   replacement: path.join(process.cwd(), 'src/assets')
                // },
            ]
        },
        base: API_URL,
        plugins: [react(), jsconfigPaths()]
    };
});
