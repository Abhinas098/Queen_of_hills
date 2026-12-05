module.exports = {
    apps: [
        {
            name: 'Restaurant Management Software',
            script: 'server.js',
            instances: 1,
            exec_mode: "fork",
            watch: false,
            ignore_watch: ["node_modules", "logs", ".git", "uploads"],
            env: {
                NODE_ENV: "production"
            },
            max_memory_restart: "600M"
        }
    ]
};

