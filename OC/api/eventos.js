export function canalEnVivo() {
  const clientes = new Set();
  function terminar(c) {
    c.res.end('event: fin\ndata: sesion\n\n');
    clientes.delete(c);
  }
  const pulso = setInterval(() => {
    for (const c of clientes) {
      if (c.vence <= Date.now()) terminar(c);
      else c.res.write(': pulso\n\n');
    }
  }, 15000).unref();
  return {
    conectar(req, res) {
      res.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
        Connection: 'keep-alive',
      });
      res.flushHeaders();
      res.write('retry: 2000\n: conectado\n\n');
      const cliente = { res, token: req.token, vence: Date.now() + req.cuenta.segundos * 1000 };
      clientes.add(cliente);
      res.on('close', () => clientes.delete(cliente));
    },
    avisar(tipo) {
      for (const c of clientes) {
        if (c.vence <= Date.now()) terminar(c);
        else c.res.write(`event: actualizar\ndata: ${tipo}\n\n`);
      }
    },
    revocar(token) {
      for (const c of clientes) if (c.token === token) terminar(c);
    },
    cerrar() {
      clearInterval(pulso);
      for (const c of clientes) c.res.end();
      clientes.clear();
    },
  };
}
