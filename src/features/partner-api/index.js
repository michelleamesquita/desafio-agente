'use strict';
const { registerRoutes } = require('./routes');

module.exports = {
  name: 'partner-api',
  register(app) {
    registerRoutes(app);
  },
};
