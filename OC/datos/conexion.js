import sql from 'msnodesqlv8';
import { config } from '../config.js';

export async function conectar(base = config.base) {
  const valor = (s) => '{' + s.replaceAll('}', '}}') + '}';
  const cadena = `Driver=${valor(config.driver)};Server=${valor(config.instancia)};` +
    `Database=${valor(base)};Trusted_Connection=Yes;Encrypt=Yes;` +
    `TrustServerCertificate=${config.confiarCertificado ? 'Yes' : 'No'};`;
  const pool = new sql.Pool({ connectionString: cadena, poolSize: 6 });
  await pool.promises.open();
  return {
    async filas(texto, parametros = []) {
      return (await pool.promises.query(texto, parametros)).first || [];
    },
    cerrar: () => pool.promises.close(),
  };
}
