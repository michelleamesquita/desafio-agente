'use strict';
const { createService } = require('./service');

module.exports = {
  name: 'checkin',
  register(app) {
    app.services.checkin = createService(app);
  },
};
