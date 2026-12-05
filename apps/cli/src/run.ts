import { main } from '../../desktop/src/commands';

export function run(name: string, ui: boolean): void {
  main(process.argv.slice(2), { ui }).catch((error: Error) => {
    const msg = error.name === 'WrongPasswordError' ? 'Wrong master password.' : error.message;
    console.error(`${name}: ${msg}`);
    process.exitCode = 1;
  });
}
