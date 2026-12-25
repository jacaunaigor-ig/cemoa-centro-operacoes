/**
 * Regra comum ao espelho Supabase → memória do servidor.
 * O banco manda, inclusive nas remoções: sem isso, alerta cancelado em uma instância segue ativo nas outras.
 * Duas exceções evitam apagar trabalho do operador: o que mudou aqui durante a consulta e o que não foi gravado no banco.
 */
const FOLGA_MS = 15_000;

export class MarcasLocais {
  private mudou = new Map<string, number>();
  private semGravar = new Set<string>();

  tocar(chave: string, em = Date.now()) {
    this.mudou.set(chave, em);
    this.semGravar.delete(chave);
  }

  naoGravou(chave: string) {
    this.semGravar.add(chave);
  }

  /** Verdadeiro quando o estado local desta chave vale mais que o do banco lido a partir de `inicio`. */
  protegida(chave: string, inicio: number): boolean {
    if (this.semGravar.has(chave)) return true;
    const em = this.mudou.get(chave);
    if (em == null) return false;
    if (em > inicio - FOLGA_MS) return true;
    this.mudou.delete(chave);
    return false;
  }
}

export function espelhar<T>(
  local: Map<string, T>,
  remoto: Map<string, T>,
  marcas: MarcasLocais,
  inicio: number,
) {
  for (const chave of [...local.keys()]) {
    if (!remoto.has(chave) && !marcas.protegida(chave, inicio)) local.delete(chave);
  }
  for (const [chave, valor] of remoto) {
    if (!marcas.protegida(chave, inicio)) local.set(chave, valor);
  }
}
