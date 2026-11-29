import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { ensureBaseSetup } from './modules/demo/demo.service';

async function bootstrap() {
  await prisma.$connect();
  await ensureBaseSetup();

  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(
      `CoCo S.R.L. (TrinAlize) API escuchando en http://localhost:${env.PORT}`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Error al iniciar servidor:', err);
  process.exit(1);
});
