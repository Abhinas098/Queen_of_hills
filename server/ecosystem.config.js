module.exports = {
    apps: [
        {
            name: 'restrohub',
            cwd: __dirname,
            script: 'server.js',
            instances: 1,
            exec_mode: 'fork',
            watch: false,
            env: {
                NODE_ENV: 'production'
            },
            max_memory_restart: '600M',
            time: true,
            kill_timeout: 8000,
            // Waits longer between restarts while something stays broken (database down).
            exp_backoff_restart_delay: 200
        }
    ]
};
