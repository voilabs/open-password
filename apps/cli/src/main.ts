import { main } from '../../desktop/src/commands';

main().catch((error: Error) => {
  const msg = error.name === 'WrongPasswordError' ? 'Wrong master password.' : error.message;
  console.error(`open-password: ${msg}`);
  process.exitCode = 1;
});
