// O que fica por cima do campo: placar, minimapa, cartão de quem eu controlo, letreiros e cobranças da disputa. Texto em
// canvas custa caro a cada quadro, então cada peça é desenhada numa tela à parte e só refeita quando muda.
import { ATRIBUTOS, CORES_TIME, NOME_TIME, type Campo, type Escalado, type Lance, type QuadroFut, type TipoLance } from '../../futebol/tipos';
import { tela } from './figuras';

/** cor do marcador de cada pessoa, pela ordem em Partida.pessoas */
export const CORES_PESSOA = ['#ffe14d', '#6dff8c', '#ff9af2', '#7df3ff', '#ffb066', '#c9b6ff', '#d6ff5c', '#ff8f8f'] as const;
export const corPessoa = (i: number): string => CORES_PESSOA[i % CORES_PESSOA.length]!;
export const FONTE = '"Chakra Petch","Segoe UI",system-ui,sans-serif';
const ESCURO = '#0f1420e6';

/** letreiro no meio da tela: [texto, segundos, tamanho] */
const LETREIRO: Partial<Record<TipoLance, [string, number, number]>> = {
  gol: ['GOOOL!', 2.8, 92], golcontra: ['Gol contra!', 2.6, 70], penalti: ['Pênalti!', 1.9, 64], vermelho: ['Cartão vermelho', 2, 46], amarelo: ['Cartão amarelo', 1.6, 38],
  impedimento: ['Impedimento', 1.6, 42], falta: ['Falta', 1.2, 42], escanteio: ['Escanteio', 1.2, 38], lateral: ['Lateral', 0.9, 30], meta: ['Tiro de meta', 1, 32],
  trave: ['Na trave!', 1.3, 54], defesa: ['Defendeu!', 1.1, 44], vantagem: ['Vantagem: segue o jogo', 1.3, 30], inicio: ['Bola rolando!', 1.3, 50],
  intervalo: ['Intervalo', 2.2, 56], fim: ['Fim de jogo', 3, 64], perdeu: ['Perdeu!', 1.6, 56],
};
/** letreiro pequeno em cima do lance */
const NO_LANCE: Partial<Record<TipoLance, string>> = {
  chapeu: 'Chapéu!', caneta: 'Caneta!', corte: 'Que drible!', giro: 'Giro!', bicicleta: 'Bicicleta!', voleio: 'Voleio!', desarme: 'Desarme!',
};
export const textoDoLance = (t: TipoLance): string => LETREIRO[t]?.[0] ?? NO_LANCE[t] ?? '';
export const noLance = (t: TipoLance) => NO_LANCE[t];

class Peca {
  c: HTMLCanvasElement | null = null;
  private chave = '';
  /** w, h em pixels de tela (CSS); refaz só se a chave mudar */
  usar(chave: string, w: number, h: number, S: number, pintar: (g: CanvasRenderingContext2D) => void) {
    if (chave === this.chave && this.c) return this.c;
    this.chave = chave;
    const [c, g] = tela(w * S, h * S);
    g.scale(S, S);
    pintar(g);
    return (this.c = c);
  }
}
const texto = (g: CanvasRenderingContext2D, s: string, x: number, y: number, t: number, al: CanvasTextAlign = 'left', cor = '#fff', max?: number) => {
  g.font = `700 ${t}px ${FONTE}`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = cor; g.fillText(s, x, y, max);
};
const caixa = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, cor: string) => { g.fillStyle = cor; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };

export interface Medida { w: number; h: number; S: number; compacto: boolean; emPe: boolean; toque: boolean }
export function medida(w: number, h: number, S: number, toque: boolean): Medida {
  return { w, h, S, compacto: w < 700 || h < 520, emPe: w < h && w < 700, toque };
}
/** faixas da tela (px CSS) que o campo deixa livres: em cima ficam placar e torcida; em pé, embaixo ficam os botões */
export const reservas = (m: Medida) => m.emPe ? { topo: Math.min(200, m.h * 0.24), baixo: m.toque ? 292 : 70, lados: 0 } : m.compacto ? { topo: 60, baixo: 0, lados: m.toque ? 130 : 0 } : { topo: m.h * 0.17, baixo: 8, lados: 0 };

export class Hud {
  private readonly placar = new Peca();
  private readonly mapa = new Peca();
  private readonly disputa = new Peca();
  private readonly faixaNome = new Peca();
  private readonly cartoes = new Map<number, Peca>();
  private letreiro: { tipo: TipoLance; ate: number; de: number; c: HTMLCanvasElement } | null = null;
  /** transparência de cada canto, que cai quando o jogo passa por baixo */
  private alfa = { mapa: 1, cartao: 1 };

  constructor(private readonly campo: Campo, private readonly times: readonly [readonly Escalado[], readonly Escalado[]]) {}
  private escalado(j: number): Escalado | undefined { const n = this.times[0].length; return j < n ? this.times[0][j] : this.times[1][j - n]; }

  /** Lance novo: troca o letreiro do meio (os grandes não são interrompidos pelos pequenos). */
  anunciar(l: Lance, t: number, S: number) {
    const d = LETREIRO[l.tipo];
    if (!d) return;
    const atual = this.letreiro && t < this.letreiro.ate ? LETREIRO[this.letreiro.tipo] : undefined;
    if (atual && atual[2] > d[2] + 12 && t - this.letreiro!.de < atual[1] * 0.7) return;
    const quem = this.escalado(l.j)?.nome ?? '', outro = this.escalado(l.outro)?.nome;
    const sub = l.tipo === 'gol' ? quem + (outro ? `, com passe de ${outro}` : '') : ['golcontra', 'amarelo', 'vermelho', 'defesa', 'impedimento', 'perdeu'].includes(l.tipo) ? quem : '';
    const cheio = l.tipo === 'gol' || l.tipo === 'vermelho' || l.tipo === 'penalti';
    const [, md] = tela(4, 4);
    md.font = `700 ${d[2]}px ${FONTE}`;
    const w0 = md.measureText(d[0]).width;
    md.font = `700 22px ${FONTE}`;
    const ws = sub ? md.measureText(sub).width + 44 : 0, w = Math.max(w0 + 90, ws + 40), h = d[2] * 1.25 + (sub ? 44 : 10);
    const [c, g] = tela(w * S, h * S);
    g.scale(S, S);
    const meio = w / 2, y = d[2] * 0.62;
    g.lineJoin = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${d[2]}px ${FONTE}`;
    g.lineWidth = d[2] * 0.2; g.strokeStyle = '#0f1420'; g.strokeText(d[0], meio, y);
    if (cheio) { g.lineWidth = d[2] * 0.09; g.strokeStyle = l.tipo === 'vermelho' ? '#e0243a' : CORES_TIME[l.time]; g.strokeText(d[0], meio, y); }
    g.fillStyle = l.tipo === 'amarelo' ? '#ffd34d' : '#fff'; g.fillText(d[0], meio, y);
    if (l.tipo === 'amarelo' || l.tipo === 'vermelho') { g.save(); g.translate(meio - w0 / 2 - 24, y); g.rotate(-0.15); caixa(g, -10, -15, 20, 29, 3, l.tipo === 'amarelo' ? '#ffd34d' : '#e0243a'); g.restore(); }
    if (sub) { caixa(g, meio - ws / 2, h - 36, ws, 32, 16, ESCURO); texto(g, sub, meio, h - 20, 20, 'center'); }
    this.letreiro = { tipo: l.tipo, de: t, ate: t + d[1], c };
  }

  desenhar(g: CanvasRenderingContext2D, q: QuadroFut, m: Medida, t: number, dt: number, meu: readonly number[], nomes: readonly string[], naTela: (x: number, y: number) => { x: number; y: number }) {
    const { S, w, h, compacto } = m;
    const po = (c: HTMLCanvasElement, x: number, y: number, a = 1) => { if (a < 1) g.globalAlpha = a; g.drawImage(c, Math.round(x * S), Math.round(y * S)); g.globalAlpha = 1; };
    // ---- placar
    const acr = q.acrescimo > 0, minuto = Math.floor(q.minuto), rel = `${acr ? (q.tempo === 1 ? 45 : 90) : minuto}'`, mais = acr ? `+${Math.max(1, Math.ceil(q.acrescimo))}` : '';
    const nome = compacto ? 34 : 104, pw = nome * 2 + 76 + (compacto ? 52 : 64), ph = compacto ? 32 : 42;
    po(this.placar.usar(`${q.placar.join('-')}|${rel}${mais}|${q.tempo}|${q.fase === 'disputa'}|${nome}|${S}`, pw, ph + 16, S, p => {
      caixa(p, 0, 0, pw, ph, 9, ESCURO);
      p.save(); p.beginPath(); p.roundRect(0, 0, pw, ph, 9); p.clip();
      p.fillStyle = CORES_TIME[0]; p.fillRect(0, 0, compacto ? nome : 8, ph); p.fillStyle = CORES_TIME[1]; p.fillRect(compacto ? nome + 76 : nome * 2 + 68, 0, compacto ? nome : 8, ph);
      p.fillStyle = '#ffffff14'; p.fillRect(nome * 2 + 76, 0, 99, ph); p.restore();
      const y = ph / 2 + 1, c = nome + 38;
      if (compacto) { texto(p, NOME_TIME[0].slice(0, 3).toUpperCase(), nome / 2, y, 12, 'center'); texto(p, NOME_TIME[1].slice(0, 3).toUpperCase(), c + 38 + nome / 2, y, 12, 'center'); }
      else { texto(p, NOME_TIME[0], 20, y, 17); texto(p, NOME_TIME[1], nome * 2 + 58, y, 17, 'right'); }
      texto(p, String(q.placar[0]), c - 10, y, compacto ? 19 : 25, 'right'); texto(p, '×', c, y, 14, 'center', '#aab2c8'); texto(p, String(q.placar[1]), c + 10, y, compacto ? 19 : 25);
      const rx = nome * 2 + 76 + (pw - nome * 2 - 76) / 2;
      texto(p, q.fase === 'disputa' ? 'Pên.' : rel, rx, y, compacto ? 15 : 19, 'center');
      if (mais && q.fase !== 'disputa') { caixa(p, rx - 17, ph - 2, 34, 17, 6, '#e0243a'); texto(p, mais, rx, ph + 7, 12, 'center'); }
    }), compacto ? 8 : 14, compacto ? 8 : 12);

    // ---- cobranças
    if (q.disputa) {
      const d = q.disputa, n = Math.max(5, d[0].length, d[1].length), dw = 30 + n * 20, x = m.emPe ? 8 : compacto ? 8 + pw + 8 : 14;
      po(this.disputa.usar(d.map(a => a.map(Number).join('')).join('|') + S, dw, 50, S, p => {
        caixa(p, 0, 0, dw, 50, 9, ESCURO);
        for (const k of [0, 1] as const) for (let i = -1; i < n; i++) {
          const cx = 15 + (i + 1) * 20, cy = 14 + k * 22, fez = d[k][i];
          if (i < 0) { caixa(p, cx - 6, cy - 6, 12, 12, 3, CORES_TIME[k]); continue; }
          p.beginPath(); p.arc(cx, cy, 7, 0, 7); p.fillStyle = fez === undefined ? '#ffffff26' : fez ? '#45d17b' : '#e0384b'; p.fill();
          if (fez !== undefined) texto(p, fez ? '✓' : '✕', cx, cy + 0.5, 10, 'center');
        }
      }), x, m.emPe ? 104 : compacto ? 8 : 62);
    }

    // ---- minimapa
    const { L, P } = this.campo, mw = m.emPe ? 112 : compacto ? 88 : 168, mh = (mw * P) / L, mx = m.emPe ? 8 : compacto ? w - mw - 172 : w - mw - 16, my = m.emPe ? 50 : compacto ? 6 : h - mh - 16;
    const perto = (x0: number, y0: number, x1: number, y1: number) => {
      const dentro = (x: number, y: number) => { const s = naTela(x, y); return s.x / S > x0 - 30 && s.x / S < x1 + 30 && s.y / S > y0 - 10 && s.y / S < y1 + 60; };
      return dentro(q.bola.x, q.bola.y) || meu.some(i => { const j = q.j[q.sel[i] ?? -1]; return !!j && dentro(j.x, j.y); });
    };
    const ir = (a: number, alvo: number) => a + (alvo - a) * Math.min(1, dt * 7);
    this.alfa.mapa = ir(this.alfa.mapa, perto(mx, my, mx + mw, my + mh) ? 0.3 : compacto ? 0.85 : 1);
    po(this.mapa.usar(`${mw}|${S}`, mw + 8, mh + 8, S, p => {
      caixa(p, 0, 0, mw + 8, mh + 8, 7, '#0f1420b8');
      p.strokeStyle = '#ffffff70'; p.lineWidth = 1; p.strokeRect(4, 4, mw, mh);
      p.beginPath(); p.moveTo(4 + mw / 2, 4); p.lineTo(4 + mw / 2, 4 + mh);
      for (const s of [0, 1]) p.rect(4 + (s ? mw - (this.campo.areaX / L) * mw : 0), 4 + mh / 2 - ((this.campo.areaY / P) * mh) / 2, (this.campo.areaX / L) * mw, (this.campo.areaY / P) * mh);
      p.stroke();
    }), mx - 4, my - 4, this.alfa.mapa);
    g.globalAlpha = this.alfa.mapa;
    const px = (x: number) => (mx + (x / L) * mw) * S, py = (y: number) => (my + (1 - y / P) * mh) * S, r0 = (compacto ? 2.5 : 3.6) * S, n0 = this.times[0].length;
    for (const k of [0, 1] as const) {
      g.fillStyle = k ? '#6ba4ff' : '#ff6a5f'; g.beginPath();
      q.j.forEach((j, i) => { if (!j.expulso && (i < n0 ? 0 : 1) === k) { g.moveTo(px(j.x) + r0, py(j.y)); g.arc(px(j.x), py(j.y), r0, 0, 6.3); } });
      g.fill();
    }
    for (const i of meu) { const j = q.j[q.sel[i] ?? -1]; if (!j) continue; g.strokeStyle = corPessoa(i); g.lineWidth = 1.8 * S; g.beginPath(); g.arc(px(j.x), py(j.y), r0 * 1.45, 0, 6.3); g.stroke(); }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(px(q.bola.x), py(q.bola.y), r0 * 0.75, 0, 6.3); g.fill();
    g.globalAlpha = 1;

    // ---- cartão de quem eu controlo
    const cw = 226, ch = 78, cabem = compacto ? 0 : Math.max(1, Math.floor((w - mw - 40) / (cw + 8)));
    this.alfa.cartao = ir(this.alfa.cartao, perto(14, h - ch - 14, 14 + Math.min(meu.length, cabem) * (cw + 8), h - 14) ? 0.3 : 1);
    meu.slice(0, cabem).forEach((i, pos) => {
      const e = this.escalado(q.sel[i] ?? -1), j = q.j[q.sel[i] ?? -1];
      if (!e || !j) return;
      let pc = this.cartoes.get(i);
      if (!pc) this.cartoes.set(i, pc = new Peca());
      const x = 14 + pos * (cw + 8), y = h - ch - 14;
      po(pc.usar(`${q.sel[i]}|${j.amarelo}|${meu.length}|${S}`, cw, ch, S, p => {
        caixa(p, 0, 0, cw, ch, 9, ESCURO); caixa(p, 0, 0, 5, ch, 2, corPessoa(i));
        texto(p, e.nome, 15, 17, 16, 'left', '#fff', cw - (meu.length > 1 ? 90 : 46));
        if (j.amarelo) caixa(p, cw - 22, 9, 10, 15, 2, '#ffd34d');
        if (meu.length > 1) texto(p, nomes[i] ?? '', cw - (j.amarelo ? 28 : 12), 17, 12, 'right', corPessoa(i), 62);
        ATRIBUTOS.forEach((a, k) => {
          const v = e.at[a], ax = 15 + k * 35;
          texto(p, a.toUpperCase(), ax, 37, 10, 'left', '#aab2c8'); texto(p, String(v), ax, 52, 16, 'left', v >= 80 ? '#7be07b' : v < 50 ? '#ff9a8f' : '#fff');
        });
        caixa(p, 15, 65, cw - 30, 5, 2.5, '#ffffff26');
      }), x, y, this.alfa.cartao);
      g.globalAlpha = this.alfa.cartao;
      g.fillStyle = j.folego > 0.5 ? '#54d98a' : j.folego > 0.22 ? '#ffc93d' : '#ff5a4f';
      g.beginPath(); g.roundRect((x + 15) * S, (y + 65) * S, Math.max(0.01, j.folego) * (cw - 30) * S, 5 * S, 2.5 * S); g.fill();
      g.globalAlpha = 1;
    });
    // celular em pé: só o nome e o fôlego, na faixa da torcida (deitado não sobra lugar, e o nome já está no chão)
    const meuJ = meu.length === 1 ? q.sel[meu[0]!] ?? -1 : -1, eu = this.escalado(meuJ), jEu = q.j[meuJ];
    if (m.emPe && eu && jEu) {
      const x = 128, y = 46;
      po(this.faixaNome.usar(`${meuJ}|${S}`, 132, 26, S, p => { caixa(p, 0, 0, 132, 26, 7, '#0f1420b8'); texto(p, eu.nome, 9, 11, 12, 'left', corPessoa(meu[0]!), 114); }), x, y);
      g.fillStyle = jEu.folego > 0.5 ? '#54d98a' : jEu.folego > 0.22 ? '#ffc93d' : '#ff5a4f';
      g.fillRect((x + 9) * S, (y + 20) * S, 114 * S * jEu.folego, 3 * S);
    }

    // ---- letreiro
    const l = this.letreiro;
    if (l && t < l.ate) {
      const a = (t - l.de) / 0.22, e0 = a < 1 ? 1.5 - 0.5 * a * (2 - a) : 1, sai = Math.min(1, (l.ate - t) / 0.25);
      const cabeW = Math.min(1, (w - 16) / (l.c.width / S), compacto && !m.emPe ? 0.66 : m.emPe ? 0.75 : 1);
      const ew = l.c.width * e0 * cabeW, eh = l.c.height * e0 * cabeW;
      g.globalAlpha = Math.min(1, a * 1.5) * sai;
      g.drawImage(l.c, (w * S - ew) / 2, h * S * (m.emPe ? 0.2 : 0.27) - eh / 2, ew, eh);
      g.globalAlpha = 1;
    }
  }
}
