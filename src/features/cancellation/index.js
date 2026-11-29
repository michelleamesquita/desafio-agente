'use strict';
const { createService } = require('./service');

module.exports = {
  name: 'cancellation',
  register(app) {
    app.services.cancellation = createService(app);
  },
};
