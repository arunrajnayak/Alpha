import { bootstrapMoodInputs } from '../src/lib/screener/pipeline';

bootstrapMoodInputs().then(console.log).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
