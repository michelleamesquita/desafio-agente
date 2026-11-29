'use strict';

// Ordem de registro das features. Cada feature adiciona UMA linha aqui.
// (Se um merge conflitar neste arquivo, mantenha todas as linhas.)
module.exports = [
  require('./access'),
  require('./events'),
  require('./purchasing'),
  require('./storefront'),
  require('./checkin'),
  require('./partner-api'),
  require('./cancellation'),
  require('./dashboard'),
];
