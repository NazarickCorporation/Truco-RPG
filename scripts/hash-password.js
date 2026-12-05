#!/usr/bin/env node
'use strict';
/**
 * Gera o hash seguro (scrypt) de uma senha para usar em MASTER_PASSWORD_HASH.
 *   npm run hash-password -- "MinhaNovaSenha!123"
 */
const { hashPassword } = require('../server/auth');

const pw = process.argv[2];
if (!pw || pw.length < 10) {
  console.error('Uso: npm run hash-password -- "SenhaComPeloMenos10Caracteres"');
  process.exit(1);
}
console.log(hashPassword(pw));
