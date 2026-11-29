'use strict';
const { createGateway } = require('./gateway');
const { createService } = require('./service');

const TICK_MS = 250;

module.exports = {
  name: 'purchasing',
  register(app) {
    const purchasing = createService(app, createGateway(app.config));
    app.services.purchasing = purchasing;

    // Agendador: aplica as respostas do gateway vencidas. Como a decisao esta no banco
    // (gateway_due_at), um reinicio do servidor retoma os pendentes.
    let timer = null;
    app.onStart.push(() => {
      purchasing.resolveDue();
      timer = setInterval(() => {
        try {
          purchasing.resolveDue();
        } catch (err) {
          console.error('agendador do gateway:', err);
        }
      }, TICK_MS);
      timer.unref();
    });
    app.onStop.push(() => {
      if (timer) clearInterval(timer);
      timer = null;
    });
  },
};
