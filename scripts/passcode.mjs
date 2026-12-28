import { randomBytes, scryptSync } from 'node:crypto';
import { stdin, stdout } from 'node:process';
import { emitKeypressEvents } from 'node:readline';

if (!stdin.isTTY) throw new Error('Use an interactive terminal');
emitKeypressEvents(stdin);
stdin.setRawMode(true);
stdout.write('Choose six digits, then press Enter: ');
let pin = '';
stdin.on('keypress', (char, key) => {
  if (key.ctrl && key.name === 'c') process.exit(1);
  if (key.name === 'backspace') pin = pin.slice(0,-1);
  if (/^[0-9]$/.test(char) && pin.length < 6) pin += char;
  if (key.name === 'return' && pin.length === 6) {
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(pin, salt, 32).toString('hex');
    console.log('\nPORTFOLIO_PIN_HASH=' + salt + '.' + hash);
    stdin.setRawMode(false);
    process.exit(0);
  }
});
