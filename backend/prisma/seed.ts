import { seedDemoData } from '../src/modules/demo/demo.service';

seedDemoData()
  .then((res) => {
    console.log('Seed completado:', res);
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error en seed:', err);
    process.exit(1);
  });
