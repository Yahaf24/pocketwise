const fs = require('fs');
const path = require('path');
const { query } = require('../db');
query(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'))
  .then(() => { console.log('schema applied'); process.exit(0); })
  .catch((e) => { console.error(e.message); process.exit(1); });
