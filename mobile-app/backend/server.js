const { createApp } = require('./app');
const { query } = require('./db');
const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32) { console.error('JWT_SECRET must be set (32+ chars)'); process.exit(1); }
const port = process.env.PORT || 3000;
createApp({ query, jwtSecret: secret }).listen(port, () => console.log('backend listening on ' + port));
