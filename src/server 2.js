'use strict';
const { createApp } = require('./app');

async function main() {
  const app = createApp();
  await app.listen(app.config.port);
  console.log(`Catraca no ar em http://localhost:${app.port} (gateway: ${app.config.gatewayMode}, escala de atraso: ${app.config.gatewayDelayScale})`);

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
