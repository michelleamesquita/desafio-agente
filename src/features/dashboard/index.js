'use strict';
const { createService } = require('./service');

module.exports = {
  name: 'dashboard',
  register(app) {
    app.services.dashboard = createService(app);
  },
};
